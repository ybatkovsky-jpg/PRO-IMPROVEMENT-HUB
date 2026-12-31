import type { NextRequest } from "next/server";
import { guarded } from "@/security/request-window";
import { createRequirementVersionInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { WorkflowError } from "@/domain/workflow";
import { apiError,apiSuccess,authenticateApi,authorizeRequest,hasOnlyKeys,isRecord,
  mutationHeadersAllowed,readApiBody,invalidInput } from "@/security/api";

function stringArray(value:unknown,maxItems:number,maxLength:number) {
  return Array.isArray(value) && value.length<=maxItems &&
    value.every(item=>typeof item==="string" && item.trim().length>0 && item.length<=maxLength);
}
function criteriaValid(value:unknown):value is Array<{
  key:string;scenario:string;expectedResult:string;verificationMethod:string;mandatory?:boolean;
}> {
  if(!Array.isArray(value)||value.length<1||value.length>50) return false;
  const keys=new Set<string>();
  return value.every(item=>{
    if(!isRecord(item)||!hasOnlyKeys(item,["key","scenario","expectedResult","verificationMethod","mandatory"])) return false;
    const {key,scenario,expectedResult,verificationMethod,mandatory}=item;
    if(typeof key!=="string"||!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(key)||keys.has(key)||
      typeof scenario!=="string"||scenario.trim().length<1||scenario.length>10000||
      typeof expectedResult!=="string"||expectedResult.trim().length<1||expectedResult.length>10000||
      typeof verificationMethod!=="string"||verificationMethod.trim().length<1||verificationMethod.length>2000||
      (mandatory!==undefined&&typeof mandatory!=="boolean")) return false;
    keys.add(key); return true;
  });
}
export async function GET(request:NextRequest) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  const url=new URL(request.url);
  const scope=await authorizeRequest(auth.value,url.searchParams.get("productId"),url.searchParams.get("requestId"),"product:read");
  if(!scope.ok) return scope.response;
  try {
    const items=await auth.value.db`SELECT rv.id,rv.request_id,rv.version,rv.scope_in,rv.scope_out,rv.assumptions,
      rv.open_questions,rv.risk,rv.rationale,rv.content_sha256,rv.created_by,rv.created_at,
      EXISTS(SELECT 1 FROM hub_requirement_approval a WHERE a.requirement_version_id=rv.id) AS approved,
      coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',c.id,'key',c.criterion_key,'scenario',c.scenario,'expectedResult',c.expected_result,
        'verificationMethod',c.verification_method,'mandatory',c.mandatory,'sortOrder',c.sort_order
      ) ORDER BY c.sort_order) FROM hub_acceptance_criterion c WHERE c.requirement_version_id=rv.id),'[]'::jsonb) AS criteria
      FROM hub_requirement_version rv WHERE rv.request_id=${scope.value.requestId}
        AND rv.org_id=${auth.value.principal.organizationId} AND rv.product_id=${scope.value.productId}
      ORDER BY rv.version DESC LIMIT 50`;
    return apiSuccess(auth.value,200,{items});
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_OR_CONTENT_TYPE","Origin or content type is not permitted");
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["rationale","scopeIn","scopeOut","assumptions","openQuestions","risk","criteria"]))
    return invalidInput(auth.value,"Unknown requirement fields are not accepted");
  const body=parsed.value, assumptions=body.assumptions??[],openQuestions=body.openQuestions??[],risk=body.risk??{};
  if(typeof body.rationale!=="string"||body.rationale.trim().length<1||body.rationale.length>20000||
    !stringArray(body.scopeIn,100,1000)||!stringArray(body.scopeOut,100,1000)||
    !stringArray(assumptions,100,1000)||!stringArray(openQuestions,100,1000)||
    !isRecord(risk)||JSON.stringify(risk).length>4096||!criteriaValid(body.criteria)) return invalidInput(auth.value);
  const url=new URL(request.url);
  const scope=await authorizeRequest(auth.value,url.searchParams.get("productId"),url.searchParams.get("requestId"),"request:draft");
  if(!scope.ok) return scope.response;
  const key=request.headers.get("idempotency-key");
  if(!key||!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={
    orgId:auth.value.principal.organizationId,productId:scope.value.productId,actorId:auth.value.principal.userId,
    requestId:scope.value.requestId,rationale:body.rationale.trim(),scopeIn:body.scopeIn as unknown[],
    scopeOut:body.scopeOut as unknown[],assumptions:assumptions as unknown[],openQuestions:openQuestions as unknown[],
    risk:risk as Record<string,unknown>,criteria:body.criteria,
  };
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"requirement.version.create",payload:input,
    },async tx=>{
      const item=await createRequirementVersionInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&error.code==="23505")
      return apiError(auth.value.requestId,409,"REQUIREMENT_CONFLICT","Requirement version conflicts with an existing record");
    if(process.env.CI) console.error("Requirement API mutation failed",{
      name:error&&typeof error==="object"&&"name" in error?String(error.name):"Error",
      code:error&&typeof error==="object"&&"code" in error?String(error.code):"unknown",
    });
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest) { return guarded("requirement",request,()=>post(request)); }
