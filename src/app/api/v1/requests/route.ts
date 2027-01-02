import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { createRequestInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

const priorities = ["LOW","NORMAL","HIGH","CRITICAL"] as const;
const keyPattern = /^[A-Za-z0-9._:-]{16,128}$/;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error && String(error.code)==="23505")
    return apiError(requestId,409,"CONFLICT","A request with this key already exists");
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}

export async function GET(request:NextRequest) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  const productId=new URL(request.url).searchParams.get("productId");
  const access=await authorizeProduct(auth.value,productId,"product:read");
  if(!access.ok) return access.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,org_id,product_id,request_key,title,problem,desired_outcome,
      priority,status,version,created_by,created_at,updated_at
      FROM hub_improvement_request WHERE org_id=${auth.value.principal.organizationId}
        AND product_id=${access.value.productId}
      AND (${after?.time??null}::text::timestamptz IS NULL OR (created_at,id) < (${after?.time??null}::text::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at DESC,id DESC LIMIT 101`;
    return apiSuccess(auth.value,200,recordPage(items,100));
  } catch {
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}

async function post(request:NextRequest) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["requestKey","title","problem","desiredOutcome","priority"]))
    return invalidInput(auth.value,"Request body contains unsupported fields");
  const body=parsed.value;
  const requestKey=typeof body.requestKey==="string"?body.requestKey.trim():"";
  const title=typeof body.title==="string"?body.title.trim():"";
  const problem=typeof body.problem==="string"?body.problem.trim():"";
  const desiredOutcome=typeof body.desiredOutcome==="string"?body.desiredOutcome.trim():"";
  const priority=body.priority===undefined?"NORMAL":body.priority;
  if(!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(requestKey) ||
    title.length<2 || title.length>200 || problem.length<5 || problem.length>6000 ||
    desiredOutcome.length<5 || desiredOutcome.length>6000 ||
    typeof priority!=="string" || !priorities.includes(priority as typeof priorities[number]))
    return invalidInput(auth.value,"Request key, title, problem, desired outcome or priority is invalid");
  const productId=new URL(request.url).searchParams.get("productId");
  const access=await authorizeProduct(auth.value,productId,"request:draft",true);
  if(!access.ok) return access.response;
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,productId:access.value.productId,
      actorId:auth.value.principal.userId,idempotencyKey,operation:"request.create",
      payload:{productId:access.value.productId,requestKey,title,problem,desiredOutcome,priority},
    },async tx=>{
      const item=await createRequestInTransaction(tx,{
        orgId:auth.value.principal.organizationId,productId:access.value.productId,
        actorId:auth.value.principal.userId,requestKey,title,problem,desiredOutcome,
        priority:priority as typeof priorities[number],
      });
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    return mutationFailure(auth.value.requestId,error);
  }
}

export function POST(request:NextRequest) {
  return guarded("requests",request,()=>post(request));
}
