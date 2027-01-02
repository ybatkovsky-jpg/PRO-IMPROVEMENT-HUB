export type HistoryItem={version:number;event:"CONFIRMED"|"REVOKED";repositoryUrl:string|null;allowedBranches:string[];confirmedBy:string|null;confirmedAt:string|null;liveAccess:false;executionAuthorized:false};
export type HistoryPage={productId:string;historyOnly:true;items:HistoryItem[];nextBeforeVersion:number|null};
const url=/^https:\/\/github\.com\/[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9._-]{0,99}$/;
const branch=/^feature\/[A-Za-z0-9](?:[A-Za-z0-9_/-]*[A-Za-z0-9_-])?$/;
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function decodeHistoryPage(v:unknown,id:string):HistoryPage|null{
 if(!rec(v)||!rec(v.data))return null;const d=v.data;
 if(d.productId!==id||d.historyOnly!==true||!Array.isArray(d.items)||
 !(d.nextBeforeVersion===null||(Number.isSafeInteger(d.nextBeforeVersion)&&Number(d.nextBeforeVersion)>0&&Number(d.nextBeforeVersion)<=2147483647)))return null;
 const keys="allowedBranches confirmedAt confirmedBy event executionAuthorized liveAccess repositoryUrl version".split(" ");
 const items:HistoryItem[]=[];
 for(const x of d.items){
  if(!rec(x)||Object.keys(x).sort().join("|")!==keys.join("|")||!Number.isSafeInteger(x.version)||Number(x.version)<1||
   !(x.event==="CONFIRMED"||x.event==="REVOKED")||!(x.repositoryUrl===null||(typeof x.repositoryUrl==="string"&&url.test(x.repositoryUrl)))||
   !Array.isArray(x.allowedBranches)||!x.allowedBranches.every(b=>typeof b==="string"&&b.length<=120&&branch.test(b)&&!b.includes("//"))||
   new Set(x.allowedBranches).size!==x.allowedBranches.length||!(x.confirmedBy===null||typeof x.confirmedBy==="string")||
   !(x.confirmedAt===null||(typeof x.confirmedAt==="string"&&Number.isFinite(Date.parse(x.confirmedAt))))||
   x.liveAccess!==false||x.executionAuthorized!==false)return null;
  if(x.event==="CONFIRMED"&&(!x.repositoryUrl||!x.allowedBranches.length||!x.confirmedBy||!x.confirmedAt))return null;
  if(x.event==="REVOKED"&&(x.repositoryUrl!==null||x.allowedBranches.length))return null;
  items.push({version:Number(x.version),event:x.event,repositoryUrl:x.repositoryUrl,allowedBranches:[...x.allowedBranches] as string[],
   confirmedBy:x.confirmedBy as string|null,confirmedAt:x.confirmedAt as string|null,liveAccess:false,executionAuthorized:false});
 }
 if(items.length>50||new Set(items.map(x=>x.version)).size!==items.length||items.some((x,i)=>i>0&&items[i-1].version<=x.version)||
  (d.nextBeforeVersion!==null&&(!items.length||Number(d.nextBeforeVersion)!==items[items.length-1].version)))return null;
 return {productId:id,historyOnly:true,items,nextBeforeVersion:d.nextBeforeVersion as number|null};
}
export function historyHttpError(s:number):string{
 if(s===401)return "Сессия завершена. Войдите снова.";
 if(s===403)return "Просмотр истории доступен только действующему владельцу организации.";
 if(s===404)return "Продукт не найден в текущей организации.";
 if(s===429)return "Превышен лимит запросов. Повторите позже.";
 if(s===503)return "Сервис временно недоступен. Повторите позже.";
 return "Не удалось загрузить историю. Данные не подтверждены.";
}