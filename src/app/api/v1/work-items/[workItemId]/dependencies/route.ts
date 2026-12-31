import type { NextRequest } from "next/server";
import { digest,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
const dependencyTypes=["BLOCKS","RELATES_TO"] as const;
async function load(request:NextRequest,id:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth;
  const access=await authorizeWorkItem(auth.value,id,"product:read");
  if(!access.ok) return access;
  return {ok:true as const,value:{...auth.value,scope:access.value}};
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {workItemId}=await context.params;
  const loaded=await load(request,workItemId);
  if(!loaded.ok) return loaded.response;
  try {
    const rows=await loaded.value.db`SELECT id,predecessor_id,successor_id,dependency_type,created_by,created_at
      FROM hub_work_item_dependency WHERE org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.scope.productId}
        AND (predecessor_id=${workItemId} OR successor_id=${workItemId})
      ORDER BY created_at,id LIMIT 200`;
    return apiSuccess(loaded.value,200,{dependencies:rows});
  } catch { return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,workItemId:string) {
  const loaded=await load(request,workItemId);
  if(!loaded.ok) return loaded.response;
  if(!mutationHeadersAllowed(request)) return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const owner=await authorizeWorkItem(loaded.value,workItemId,"work:create");
  if(!owner.ok) return owner.response;
  const parsed=await readApiBody(loaded.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["predecessorId","dependencyType"]))
    return invalidInput(loaded.value,"Dependency body contains unsupported fields");
  const predecessorId=parsed.value.predecessorId;
  const dependencyType=parsed.value.dependencyType??"BLOCKS";
  if(typeof predecessorId!=="string"||!isUuid(predecessorId)||!dependencyTypes.includes(dependencyType as typeof dependencyTypes[number]))
    return invalidInput(loaded.value,"Dependency fields are invalid");
  const predecessorIdValue=predecessorId as string;
  const dependencyTypeValue=dependencyType as typeof dependencyTypes[number];
  const key=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(key)) return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(loaded.value.db,{
      orgId:loaded.value.principal.organizationId,productId:loaded.value.scope.productId,
      actorId:loaded.value.principal.userId,idempotencyKey:key,operation:"work_item.dependency.add",
      payload:{predecessorId:predecessorIdValue,successorId:workItemId,dependencyType:dependencyTypeValue},
    },async tx=>{
      const [row]=await tx`INSERT INTO hub_work_item_dependency(org_id,product_id,predecessor_id,successor_id,dependency_type,created_by)
        SELECT p.org_id,p.product_id,p.id,s.id,${dependencyTypeValue},${loaded.value.principal.userId}
        FROM hub_work_item p JOIN hub_work_item s ON s.id=${workItemId}
          AND s.org_id=p.org_id AND s.product_id=p.product_id AND s.request_id=p.request_id
        WHERE p.id=${predecessorIdValue} AND p.org_id=${loaded.value.principal.organizationId}
          AND p.product_id=${loaded.value.scope.productId}
        RETURNING *`;
      if(!row) throw new Error("DEPENDENCY_SCOPE");
      await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,after_digest,reason)
        VALUES (${row.org_id},${row.product_id},'USER',${loaded.value.principal.userId},
          'work_item.dependency.add','work_item_dependency',${row.id},${digest(row)}::text,'')`;
      return {status:201,body:{dependency:row}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  } catch(error) {
    const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
    if(code==="23505"||code==="23514"||String(error).includes("DEPENDENCY_SCOPE"))
      return apiError(loaded.value.requestId,409,"DEPENDENCY_CONFLICT","Dependency is duplicate, cyclic or outside the request scope");
    return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("workItems",request,async()=>{const {workItemId}=await context.params;return post(request,workItemId);});
}
