import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { createRequirementVersionInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, isUuid, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type RouteContext={params:Promise<{requestId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error && String(error.code)==="23505")
    return apiError(requestId,409,"CONFLICT","The requirement version or criterion already exists");
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}
function stringArray(value:unknown,maxItems=100,maxLength=1000):value is string[] {
  return Array.isArray(value) && value.length<=maxItems &&
    value.every(item=>typeof item==="string" && item.trim().length>0 && item.length<=maxLength);
}
function validCriterion(value:unknown):value is {
  key:string;scenario:string;expectedResult:string;verificationMethod:string;mandatory?:boolean;
} {
  if(!isRecord(value)||!hasOnlyKeys(value,["key","scenario","expectedResult","verificationMethod","mandatory"])) return false;
  return typeof value.key==="string" && /^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(value.key) &&
    typeof value.scenario==="string" && value.scenario.trim().length>=3 && value.scenario.length<=4000 &&
    typeof value.expectedResult==="string" && value.expectedResult.trim().length>=3 && value.expectedResult.length<=4000 &&
    typeof value.verificationMethod==="string" && value.verificationMethod.trim().length>=3 && value.verificationMethod.length<=1000 &&
    (value.mandatory===undefined || typeof value.mandatory==="boolean");
}

async function loadRequest(request:NextRequest,requestId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth;
  if(!isUuid(requestId)) return {ok:false as const,response:apiError(auth.value.requestId,400,"INVALID_REQUEST_ID","A valid requestId is required")};
  const [item]=await auth.value.db`SELECT id,org_id,product_id,status,version,request_key
    FROM hub_improvement_request WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId}`;
  if(!item) return {ok:false as const,response:apiError(auth.value.requestId,404,"NOT_FOUND","Request not found")};
  return {ok:true as const,value:{...auth.value,item}};
}

export async function GET(request:NextRequest,context:RouteContext) {
  const {requestId}=await context.params;
  const loaded=await loadRequest(request,requestId);
  if(!loaded.ok) return loaded.response;
  const access=await authorizeProduct(loaded.value,loaded.value.item.product_id,"product:read");
  if(!access.ok) return access.response;
  try {
    const versions=await loaded.value.db`SELECT id,version,scope_in,scope_out,assumptions,open_questions,risk,
      rationale,content_sha256,created_by,created_at
      FROM hub_requirement_version WHERE request_id=${requestId}
        AND org_id=${loaded.value.principal.organizationId} AND product_id=${loaded.value.item.product_id}
      ORDER BY version DESC`;
    const criteria=await loaded.value.db`SELECT id,requirement_version_id,criterion_key,scenario,expected_result,
      verification_method,mandatory,sort_order FROM hub_acceptance_criterion
      WHERE request_id=${requestId} AND org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.item.product_id} ORDER BY sort_order`;
    return apiSuccess(loaded.value,200,{versions,criteria});
  } catch {
    return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}

async function post(request:NextRequest,requestId:string) {
  const loaded=await loadRequest(request,requestId);
  if(!loaded.ok) return loaded.response;
  if(!mutationHeadersAllowed(request)) return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const access=await authorizeProduct(loaded.value,loaded.value.item.product_id,"request:draft",true);
  if(!access.ok) return access.response;
  const parsed=await readApiBody(loaded.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["rationale","scopeIn","scopeOut","assumptions","openQuestions","risk","criteria"]))
    return invalidInput(loaded.value,"Requirement body contains unsupported fields");
  const body=parsed.value;
  const rationale=body.rationale;
  const scopeIn=body.scopeIn;
  const scopeOut=body.scopeOut;
  if(typeof rationale!=="string" || rationale.trim().length<3 || rationale.length>4000 ||
    !stringArray(scopeIn,100,1000) || !Array.isArray(scopeOut) ||
    !(scopeOut.length===0 || stringArray(scopeOut,100,1000)) ||
    (body.assumptions!==undefined && !(Array.isArray(body.assumptions) && (body.assumptions.length===0 || stringArray(body.assumptions,100,1000)))) ||
    (body.openQuestions!==undefined && !(Array.isArray(body.openQuestions) && (body.openQuestions.length===0 || stringArray(body.openQuestions,100,1000)))) ||
    (body.risk!==undefined && !isRecord(body.risk)) ||
    !Array.isArray(body.criteria) || body.criteria.length<1 || body.criteria.length>50 ||
    !body.criteria.every(validCriterion))
    return invalidInput(loaded.value,"Requirement rationale, scope, risk or acceptance criteria are invalid");
  const keys=(body.criteria as Array<{key:string}>).map(x=>x.key);
  if(new Set(keys).size!==keys.length) return invalidInput(loaded.value,"Acceptance criterion keys must be unique");
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(loaded.value.db,{
      orgId:loaded.value.principal.organizationId,productId:loaded.value.item.product_id,
      actorId:loaded.value.principal.userId,idempotencyKey,operation:"requirement.version.create",
      payload:{requestId,body},
    },async tx=>{
      const item=await createRequirementVersionInTransaction(tx,{
        orgId:loaded.value.principal.organizationId,productId:loaded.value.item.product_id,
        actorId:loaded.value.principal.userId,requestId,rationale:rationale.trim(),
        scopeIn:scopeIn.map(x=>x.trim()),scopeOut:(scopeOut as string[]).map(x=>x.trim()),
        assumptions:((body.assumptions??[]) as string[]).map(x=>x.trim()),
        openQuestions:((body.openQuestions??[]) as string[]).map(x=>x.trim()),
        risk:(body.risk??{}) as Record<string,unknown>,
        criteria:body.criteria as Array<{key:string;scenario:string;expectedResult:string;verificationMethod:string;mandatory?:boolean}>,
      });
      return {status:201,body:{item}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  } catch(error) {
    return mutationFailure(loaded.value.requestId,error);
  }
}

export function POST(request:NextRequest,context:RouteContext) {
  return guarded("requests",request,async()=>{
    const {requestId}=await context.params;
    return post(request,requestId);
  });
}
