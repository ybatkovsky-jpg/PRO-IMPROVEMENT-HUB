import type { NextRequest } from "next/server";
import { RequestStatus, WorkflowError } from "@/domain/workflow";
import { executeIdempotent, transitionRequestInTransaction } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, isUuid, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type RouteContext={params:Promise<{requestId:string}>};
const statuses:readonly RequestStatus[]=[
  "DRAFT","TRIAGE","ANALYSIS","NEEDS_CLARIFICATION","READY_FOR_SPECIFICATION","OWNER_REVIEW",
  "APPROVED","PLANNED","IMPLEMENTING","TECHNICAL_VERIFICATION","INDEPENDENT_REVIEW",
  "OWNER_ACCEPTANCE","ACCEPTED","CLOSED","REJECTED","DUPLICATE","DEFERRED","BLOCKED",
  "RETURNED_FOR_REWORK","CANCELLED",
];
const ownerOnlyStatuses=new Set<RequestStatus>(["APPROVED","REJECTED","OWNER_ACCEPTANCE","ACCEPTED","CLOSED"]);
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error) {
    const code=String(error.code);
    if(code==="23505"||code==="23514") return apiError(requestId,409,"INVALID_TRANSITION","The requested transition conflicts with current workflow state");
  }
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}

async function post(request:NextRequest,requestId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  if(!isUuid(requestId)) return apiError(auth.value.requestId,400,"INVALID_REQUEST_ID","A valid requestId is required");
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["expectedVersion","nextStatus","reason"]))
    return invalidInput(auth.value,"Transition body contains unsupported fields");
  const body=parsed.value;
  const reason=body.reason;
  if(!Number.isSafeInteger(body.expectedVersion) || Number(body.expectedVersion)<1 ||
    typeof body.nextStatus!=="string" || !statuses.includes(body.nextStatus as RequestStatus) ||
    typeof reason!=="string" || reason.trim().length<3 || reason.length>2000)
    return invalidInput(auth.value,"Expected version, next status or reason is invalid");
  const nextStatus=body.nextStatus as RequestStatus;
  const [item]=await auth.value.db`SELECT id,org_id,product_id,status,version FROM hub_improvement_request
    WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId}`;
  if(!item) return apiError(auth.value.requestId,404,"NOT_FOUND","Request not found");
  const action=ownerOnlyStatuses.has(nextStatus)?"request:approve":"request:draft";
  const access=await authorizeProduct(auth.value,item.product_id,action,true);
  if(!access.ok) return access.response;
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,productId:item.product_id,
      actorId:auth.value.principal.userId,idempotencyKey,operation:"request.transition",
      payload:{requestId,expectedVersion:Number(body.expectedVersion),nextStatus,reason:reason.trim()},
    },async tx=>{
      const updated=await transitionRequestInTransaction(tx,{
        orgId:auth.value.principal.organizationId,productId:item.product_id,
        actorId:auth.value.principal.userId,requestId,expectedVersion:Number(body.expectedVersion),
        nextStatus,reason:reason.trim(),
      });
      return {status:200,body:{item:updated}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    return mutationFailure(auth.value.requestId,error);
  }
}

export function POST(request:NextRequest,context:RouteContext) {
  return guarded("requests",request,async()=>{
    const {requestId}=await context.params;
    return post(request,requestId);
  });
}
