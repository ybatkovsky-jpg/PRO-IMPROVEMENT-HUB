import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { executeIdempotent, linkFeedbackToRequestInTransaction } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, isUuid, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type RouteContext={params:Promise<{feedbackId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
const linkTypes=["ORIGINATES","SUPPORTS","DUPLICATE_OF","CONTRADICTS","SPLIT_FROM"] as const;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error && String(error.code)==="23505")
    return apiError(requestId,409,"CONFLICT","This feedback/request link already exists");
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}

async function post(request:NextRequest,feedbackId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  if(!isUuid(feedbackId)) return apiError(auth.value.requestId,400,"INVALID_FEEDBACK_ID","A valid feedbackId is required");
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const [feedback]=await auth.value.db`SELECT id,org_id,product_id FROM hub_feedback
    WHERE id=${feedbackId} AND org_id=${auth.value.principal.organizationId}`;
  if(!feedback) return apiError(auth.value.requestId,404,"NOT_FOUND","Feedback not found");
  const access=await authorizeProduct(auth.value,feedback.product_id,"request:draft",true);
  if(!access.ok) return access.response;
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["requestId","linkType"]) ||
    typeof parsed.value.requestId!=="string" || !isUuid(parsed.value.requestId) ||
    typeof parsed.value.linkType!=="string" || !linkTypes.includes(parsed.value.linkType as typeof linkTypes[number]))
    return invalidInput(auth.value,"A valid requestId and linkType are required");
  const requestId=parsed.value.requestId;
  const linkType=parsed.value.linkType as typeof linkTypes[number];
  const [target]=await auth.value.db`SELECT id FROM hub_improvement_request
    WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId} AND product_id=${feedback.product_id}`;
  if(!target) return apiError(auth.value.requestId,404,"NOT_FOUND","Request not found in this product");
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,productId:feedback.product_id,
      actorId:auth.value.principal.userId,idempotencyKey,operation:"feedback.link",
      payload:{feedbackId,requestId,linkType},
    },async tx=>{
      const link=await linkFeedbackToRequestInTransaction(tx,{
        orgId:auth.value.principal.organizationId,productId:feedback.product_id,
        actorId:auth.value.principal.userId,feedbackId,requestId,linkType,
      });
      return {status:201,body:{link}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    return mutationFailure(auth.value.requestId,error);
  }
}

export function POST(request:NextRequest,context:RouteContext) {
  return guarded("feedback",request,async()=>{
    const {feedbackId}=await context.params;
    return post(request,feedbackId);
  });
}
