import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { annotateFeedbackInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, isUuid, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type RouteContext={params:Promise<{feedbackId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error && String(error.code)==="23505")
    return apiError(requestId,409,"CONFLICT","The annotation already exists");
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
  const access=await authorizeProduct(auth.value,feedback.product_id,"feedback:annotate");
  if(!access.ok) return access.response;
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["body"]) ||
    typeof parsed.value.body!=="string" || parsed.value.body.trim().length<1 || parsed.value.body.length>10000)
    return invalidInput(auth.value,"Annotation body must contain 1–10000 characters");
  const body=parsed.value.body.trim();
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,productId:feedback.product_id,
      actorId:auth.value.principal.userId,idempotencyKey,operation:"feedback.annotate",
      payload:{feedbackId,body},
    },async tx=>{
      const annotation=await annotateFeedbackInTransaction(tx,{
        orgId:auth.value.principal.organizationId,productId:feedback.product_id,
        actorId:auth.value.principal.userId,feedbackId,body,
      });
      return {status:201,body:{annotation}};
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
