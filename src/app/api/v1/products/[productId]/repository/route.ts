import type { NextRequest } from "next/server";
import { parseBindingCommand, readRepositoryContext, confirmRepositoryBinding, syntheticRegistryEnabled } from "@/domain/repository-binding";
import { WorkflowError } from "@/domain/workflow";
import { digest, executeIdempotent } from "@/domain/workflow-service";
import { deriveRepositoryEventKey } from "@/domain/repository-event-key";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,invalidInput,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type Context={params:Promise<{productId:string}>};
export async function GET(request:NextRequest,context:Context) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  const {productId}=await context.params;
  const access=await authorizeProduct(auth.value,productId,"repository:read",true);
  if(!access.ok) return access.response;
  try {
    return apiSuccess(auth.value,200,{binding:await readRepositoryContext(auth.value.db,auth.value.principal.organizationId,productId),
      managementEnabled:auth.value.principal.organizationRole==="owner" && syntheticRegistryEnabled()});
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
export function POST(request:NextRequest,context:Context) {
  return guarded("owner",request,async()=>{
    const auth=await authenticateApi(request);
    if(!auth.ok) return auth.response;
    const {productId}=await context.params;
    if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
    const access=await authorizeProduct(auth.value,productId,"profile:manage",true);
    if(!access.ok) return access.response;
    if(!syntheticRegistryEnabled()) return apiError(auth.value.requestId,403,"REGISTRY_DISABLED","Repository registration is not enabled");
    const parsed=await readApiBody(auth.value,request);
    if(!parsed.ok) return parsed.response;
    const command=parseBindingCommand(parsed.value);
    const key=request.headers.get("idempotency-key")??"";
    if(!command||!/^[A-Za-z0-9._:-]{16,128}$/.test(key))
      return invalidInput(auth.value,"Explicit confirmation, exact binding, expected version and valid idempotency key required");
    const scope={orgId:auth.value.principal.organizationId,productId,actorId:auth.value.principal.userId};
    try {
      const payload={productId,...command};
      const requestSha=digest(payload);
      const eventKey=deriveRepositoryEventKey({...scope,idempotencyKey:key});
      if(!eventKey) return invalidInput(auth.value,"Invalid durable repository request identity");
      const syntheticReceiptTtl=syntheticRegistryEnabled() && process.env.HUB_TEST_REPOSITORY_RECEIPT_TTL_SECONDS==="1" ? 1 : undefined;
      const result=await executeIdempotent(auth.value.db,{...scope,idempotencyKey:key,operation:"repository.confirm",
        payload,receiptTtlSeconds:syntheticReceiptTtl},async tx=>{
        // Durable mapping is checked after the generic receipt lookup. It survives receipt TTL.
        // Advisory locking in executeIdempotent serializes the full org/actor/key/operation namespace.
        const [prior]=await tx\`SELECT product_id,request_sha256,response_status,response_body
          FROM hub_repository_event_request
          WHERE org_id=${scope.orgId} AND actor_id=${scope.actorId}
            AND idempotency_key=${key} AND operation='repository.confirm'\`;
        if(prior){
          if(prior.product_id!==scope.productId || prior.request_sha256!==requestSha)
            throw new WorkflowError("IDEMPOTENCY_CONFLICT","Repository request key is permanently bound to another product or payload");
          return {status:Number(prior.response_status),body:prior.response_body as {binding:unknown}};
        }
        const binding=await confirmRepositoryBinding(tx,scope,command);
        const [audit]=await tx\`SELECT id FROM hub_audit_event
          WHERE org_id=${scope.orgId} AND product_id=${scope.productId} AND actor_id=${scope.actorId}
            AND action=${command.configuration?"repository.confirm":"repository.revoke"}
            AND target_type='repository_binding' AND target_id=${scope.productId}
            AND after_digest=${digest(binding)}
          ORDER BY id DESC LIMIT 1\`;
        if(!audit) throw new Error("Repository binding audit event missing");
        const responseBody={binding};
        await tx\`INSERT INTO hub_repository_event_request(
          org_id,actor_id,idempotency_key,operation,product_id,request_sha256,command_kind,
          binding_version,event_key,audit_event_id,response_status,response_body
        ) VALUES (
          ${scope.orgId},${scope.actorId},${key},'repository.confirm',${scope.productId},${requestSha},
          ${command.configuration?"CONFIRM":"REVOKE"},${binding.version},${eventKey},${audit.id},
          201,${tx.json(responseBody)}::jsonb
        )\`;
        return {status:201,body:responseBody};
      });
      return apiSuccess(auth.value,result.status,result.body);
    } catch(error) {
      if(error instanceof WorkflowError) return apiError(auth.value.requestId,error.code==="OWNER_REQUIRED"?403:409,error.code,error.message);
      return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
    }
  });
}
