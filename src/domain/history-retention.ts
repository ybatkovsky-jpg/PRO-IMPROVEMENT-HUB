export type RetentionEvent={version:number;event:"CONFIRMED"|"REVOKED";repositoryUrl:string|null;allowedBranches:string[];confirmedBy:string|null;confirmedAt:string|null;liveAccess:false;executionAuthorized:false};
export type RetentionPolicy={archiveAfterDays:number;now:string};
export type RetentionDecision={version:number;archiveEligible:boolean;purgeEligible:false;reason:"WITHIN_RETENTION"|"ARCHIVE_ELIGIBLE"};
const DAY=86400000;
export function evaluateHistoryRetention(events:readonly RetentionEvent[],policy:RetentionPolicy):RetentionDecision[]|null{
 if(!Number.isSafeInteger(policy.archiveAfterDays)||policy.archiveAfterDays<1||policy.archiveAfterDays>3650)return null;
 const now=Date.parse(policy.now);if(!Number.isFinite(now))return null;
 const seen=new Set<number>();let previous=Number.POSITIVE_INFINITY;
 const decisions:RetentionDecision[]=[];
 for(const event of events){
  if(!Number.isSafeInteger(event.version)||event.version<1||event.version>=previous||seen.has(event.version)||
   !(event.event==="CONFIRMED"||event.event==="REVOKED")||event.liveAccess!==false||event.executionAuthorized!==false||
   !Array.isArray(event.allowedBranches)||!event.allowedBranches.every(b=>typeof b==="string")||
   !(event.confirmedAt===null||typeof event.confirmedAt==="string"))return null;
  if(event.event==="CONFIRMED"&&(!event.repositoryUrl||!event.confirmedBy||!event.confirmedAt))return null;
  if(event.event==="REVOKED"&&(event.repositoryUrl!==null||event.allowedBranches.length))return null;
  const at=event.confirmedAt===null?NaN:Date.parse(event.confirmedAt);
  if(!Number.isFinite(at)||at>now)return null;
  const archiveEligible=now-at>=policy.archiveAfterDays*DAY;
  decisions.push({version:event.version,archiveEligible,purgeEligible:false,reason:archiveEligible?"ARCHIVE_ELIGIBLE":"WITHIN_RETENTION"});
  previous=event.version;seen.add(event.version);
 }
 return decisions;
}
export function canonicalHistory(events:readonly RetentionEvent[]):string|null{
 const decisions=evaluateHistoryRetention(events,{archiveAfterDays:1,now:"9999-12-31T23:59:59.999Z"});
 if(!decisions)return null;
 return JSON.stringify(events.map(e=>({version:e.version,event:e.event,repositoryUrl:e.repositoryUrl,
  allowedBranches:[...e.allowedBranches],confirmedBy:e.confirmedBy,confirmedAt:e.confirmedAt,
  liveAccess:e.liveAccess,executionAuthorized:e.executionAuthorized})));
}
export function verifyHistoryIntegrity(expected:readonly RetentionEvent[],observed:readonly RetentionEvent[]):boolean{
 const a=canonicalHistory(expected),b=canonicalHistory(observed);
 return a!==null&&b!==null&&a===b;
}
