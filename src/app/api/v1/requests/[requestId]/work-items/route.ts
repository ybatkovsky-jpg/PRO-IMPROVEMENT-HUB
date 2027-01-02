import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { createWorkItemInTransaction,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{requestId:string}>};
const roles=["ANALYST","IMPLEMENTER","REVIEWER","CONTRIBUTOR"] as const;
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
function failure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23505")
    return apiError(requestId,409,"CONFLICT","Work item conflicts with an existing record");
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}
async function loadRequest(request:NextRequest,requestId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth;
  if(!isUuid(requestId)) return {ok:false as const,response:apiError(auth.value.requestId,400,"INVALID_REQUEST_ID","A valid requestId is required")};
  const [item]=await auth.value.db`SELECT id,org_id,product_id,status FROM hub_improvement_request
    WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId}`;
  if(!item) return {ok:false as const,response:apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found")};
  return {ok:true as const,value:{...auth.value,item}};
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {requestId}=await context.params;
  const loaded=await loadRequest(request,requestId);
  if(!loaded.ok) return loaded.response;
  const access=await authorizeProduct(loaded.value,loaded.value.item.product_id,"product:read");
  if(!access.ok) return access.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(loaded.value,"Invalid cursor");
    const items=await loaded.value.db`SELECT created_at::text AS page_time,id,request_id,requirement_version_id,title,description,role,
      assignee_id,implementer_id,status,version,created_by,created_at,updated_at
      FROM hub_work_item WHERE request_id=${requestId} AND org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.item.product_id}
      AND (${after?.time??null}::timestamptz IS NULL OR (created_at,id) > (${after?.time??null}::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at,id LIMIT 101`;
    return apiSuccess(loaded.value,200,recordPage(items,100));
  } catch { return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,requestId:string) {
  const loaded=await loadRequest(request,requestId);
  if(!loaded.ok) return loaded.response;
  if(!mutationHeadersAllowed(request)) return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const access=await authorizeProduct(loaded.value,loaded.value.item.product_id,"work:create",true);
  if(!access.ok) return access.response;
  const parsed=await readApiBody(loaded.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["requirementVersionId","title","description","role","assigneeId","implementerId"]))
    return invalidInput(loaded.value,"Work item body contains unsupported fields");
  const body=parsed.value;
  const requirementVersionId=body.requirementVersionId;
  const title=body.title;
  const description=body.description??"";
  const role=body.role;
  const assigneeId=body.assigneeId??null;
  const implementerId=body.implementerId??null;
  if(typeof requirementVersionId!=="string"||!isUuid(requirementVersionId)||
    typeof title!=="string"||title.trim().length<2||title.length>200||
    typeof description!=="string"||description.length>6000||
    typeof role!=="string"||!roles.includes(role as typeof roles[number])||
    (assigneeId!==null&&(typeof assigneeId!=="string"||!isUuid(assigneeId)))||
    (implementerId!==null&&(typeof implementerId!=="string"||!isUuid(implementerId))))
    return invalidInput(loaded.value,"Work item fields are invalid");
  const key=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(key)) return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  const input={orgId:loaded.value.principal.organizationId,productId:loaded.value.item.product_id,
    actorId:loaded.value.principal.userId,requestId,requirementVersionId,title:title.trim(),description:description.trim(),
    role:role as typeof roles[number],assigneeId:assigneeId as string|null,implementerId:implementerId as string|null};
  try {
    const result=await executeIdempotent(loaded.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"work_item.create",payload:input,
    },async tx=>{
      const item=await createWorkItemInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  } catch(error) { return failure(loaded.value.requestId,error); }
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("workItems",request,async()=>{
    const {requestId}=await context.params;
    return post(request,requestId);
  });
}
