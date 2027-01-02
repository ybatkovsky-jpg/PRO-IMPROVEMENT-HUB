import type { NextRequest } from "next/server";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,invalidInput,isUuid } from "@/security/api";
import { guarded } from "@/security/request-window";

type Cursor={createdAt:string;id:string};
function decodeCursor(value:string):Cursor|null{
  try{
    if(!/^[A-Za-z0-9_-]{16,512}$/.test(value))return null;
    const parsed=JSON.parse(Buffer.from(value,"base64url").toString("utf8")) as Record<string,unknown>;
    if(typeof parsed.createdAt!=="string"||!Number.isFinite(Date.parse(parsed.createdAt))||
      typeof parsed.id!=="string"||!/^\d{1,20}$/.test(parsed.id))return null;
    return {createdAt:new Date(parsed.createdAt).toISOString(),id:parsed.id};
  }catch{return null;}
}
function encodeCursor(value:unknown):string{
  const row=value as {created_at:unknown;id:unknown};
  const createdAt=row.created_at instanceof Date?row.created_at:new Date(String(row.created_at));
  return Buffer.from(JSON.stringify({createdAt:createdAt.toISOString(),id:String(row.id)})).toString("base64url");
}
async function get(request:NextRequest){
  const auth=await authenticateApi(request);
  if(!auth.ok)return auth.response;
  const url=new URL(request.url);
  const productId=url.searchParams.get("productId");
  const targetType=url.searchParams.get("targetType");
  const targetId=url.searchParams.get("targetId");
  const action=url.searchParams.get("action");
  const limitValue=url.searchParams.get("limit");
  const cursorValue=url.searchParams.get("cursor");
  const limit=limitValue===null?50:Number(limitValue);
  if(!isUuid(productId))return invalidInput(auth.value,"A valid productId query parameter is required");
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)return invalidInput(auth.value,"limit must be an integer from 1 to 100");
  if((targetType===null)!==(targetId===null)||
    (targetType!==null&&!/^[a-z][a-z0-9_]{1,79}$/.test(targetType))||
    (targetId!==null&&!isUuid(targetId))||
    (action!==null&&!/^[a-z][a-z0-9._:-]{1,119}$/.test(action)))
    return invalidInput(auth.value,"Audit filters are invalid");
  const cursor=cursorValue===null?null:decodeCursor(cursorValue);
  if(cursorValue!==null&&!cursor)return invalidInput(auth.value,"cursor is invalid");
  const access=await authorizeProduct(auth.value,productId,"audit:read");
  if(!access.ok)return access.response;
  try{
    const rows=await auth.value.db`SELECT id::text AS id,actor_type,actor_id,action,target_type,target_id,
      before_digest,after_digest,reason,correlation_id,created_at
      FROM hub_audit_event
      WHERE org_id=${auth.value.principal.organizationId} AND product_id=${productId}
        AND (${targetType}::text IS NULL OR target_type=${targetType})
        AND (${targetId}::uuid IS NULL OR target_id=${targetId})
        AND (${action}::text IS NULL OR action=${action})
        AND (${cursor?.createdAt??null}::timestamptz IS NULL OR
          (created_at,id)<(${cursor?.createdAt??null}::timestamptz,${cursor?.id??null}::bigint))
      ORDER BY created_at DESC,id DESC LIMIT ${limit+1}`;
    const hasMore=rows.length>limit;
    const items=hasMore?rows.slice(0,limit):rows;
    const last=items[items.length-1];
    const nextCursor=hasMore&&last?encodeCursor({created_at:last.created_at as Date|string,id:String(last.id)}):null;
    return apiSuccess(auth.value,200,{items,nextCursor});
  }catch{
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function GET(request:NextRequest){
  return guarded("requests",request,()=>get(request));
}
