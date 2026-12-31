import type { NextRequest } from "next/server";
import { digest,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{requestId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
const decisionTypes=["APPROVE_SCOPE","ACCEPT","ACCEPT_WITH_CONDITIONS","RETURN","REJECT","DEFER"] as const;
async function load(request:NextRequest,id:string,action:"product:read"|"request:approve") {
  const auth=await authenticateApi(request);if(!auth.ok)return auth;
  if(!isUuid(id))return {ok:false as const,response:apiError(auth.value.requestId,400,"INVALID_REQUEST_ID","A valid requestId is required")};
  const [item]=await auth.value.db`SELECT id,org_id,product_id,status FROM hub_improvement_request
    WHERE id=${id} AND org_id=${auth.value.principal.organizationId}`;
  if(!item)return {ok:false as const,response:apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found")};
  const access=await authorizeProduct(auth.value,item.product_id,action,true);if(!access.ok)return access;
  return {ok:true as const,value:{...auth.value,item}};
}
export async function GET(request:NextRequest,context:RouteContext){
  const {requestId}=await context.params;const loaded=await load(request,requestId,"product:read");if(!loaded.ok)return loaded.response;
  try{
    const rows=await loaded.value.db`SELECT id,request_id,requirement_version_id,decision_type,rationale,actor_id,created_at
      FROM hub_owner_decision WHERE request_id=${requestId} AND org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.item.product_id} ORDER BY created_at DESC,id DESC LIMIT 100`;
    return apiSuccess(loaded.value,200,{decisions:rows});
  }catch{return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");}
}
async function post(request:NextRequest,requestId:string){
  const loaded=await load(request,requestId,"request:approve");if(!loaded.ok)return loaded.response;
  if(!mutationHeadersAllowed(request))return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(loaded.value,request);if(!parsed.ok)return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["requirementVersionId","decisionType","rationale"]))
    return invalidInput(loaded.value,"Decision body contains unsupported fields");
  const b=parsed.value;
  if(typeof b.requirementVersionId!=="string"||!isUuid(b.requirementVersionId)||
    typeof b.decisionType!=="string"||!decisionTypes.includes(b.decisionType as typeof decisionTypes[number])||
    typeof b.rationale!=="string"||b.rationale.trim().length<10||b.rationale.length>10000)
    return invalidInput(loaded.value,"Decision fields are invalid");
  if(!["OWNER_REVIEW","OWNER_ACCEPTANCE"].includes(loaded.value.item.status))
    return apiError(loaded.value.requestId,409,"DECISION_STATE","Owner decisions require OWNER_REVIEW or OWNER_ACCEPTANCE");
  if(["ACCEPT","ACCEPT_WITH_CONDITIONS"].includes(decisionType)&&loaded.value.item.status!=="OWNER_ACCEPTANCE")
    return apiError(loaded.value.requestId,409,"DECISION_STATE","Acceptance decisions require OWNER_ACCEPTANCE");
  const requirementVersionId=b.requirementVersionId as string;
  const decisionType=b.decisionType as typeof decisionTypes[number];
  const rationale=(b.rationale as string).trim();
  const key=request.headers.get("idempotency-key")??"";if(!keyPattern.test(key))return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  try{
    const result=await executeIdempotent(loaded.value.db,{
      orgId:loaded.value.principal.organizationId,productId:loaded.value.item.product_id,actorId:loaded.value.principal.userId,
      idempotencyKey:key,operation:"request.owner_decision",payload:{requestId,requirementVersionId,decisionType,rationale},
    },async tx=>{
      const [row]=await tx`INSERT INTO hub_owner_decision(request_id,requirement_version_id,org_id,product_id,decision_type,rationale,actor_id)
        VALUES (${requestId},${requirementVersionId},${loaded.value.principal.organizationId},${loaded.value.item.product_id},
          ${decisionType},${rationale},${loaded.value.principal.userId}) RETURNING *`;
      await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,after_digest,reason)
        VALUES (${row.org_id},${row.product_id},'USER',${loaded.value.principal.userId},'request.owner_decision','request',${requestId},${digest(row)},${rationale})`;
      return {status:201,body:{decision:row}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  }catch(error){
    const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
    if(code==="42501"||code==="23514"||code==="23503")return apiError(loaded.value.requestId,409,"DECISION_REJECTED","Owner decision violates request state, review or scope requirements");
    return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest,context:RouteContext){
  return guarded("requests",request,async()=>{const {requestId}=await context.params;return post(request,requestId);});
}
