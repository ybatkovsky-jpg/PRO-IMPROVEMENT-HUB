"use client";

import Link from "next/link";
import {useEffect,useState,type FormEvent} from "react";
import "../../workspace.css";
type Session={userId:string;organizationRole?:string;productGrants:{productId:string;role:string}[]};
type RequestItem={id:string;product_id:string;request_key:string;title:string;problem:string;desired_outcome:string;priority:string;status:string;version:number;created_at:string;updated_at:string};
type Version={id:string;version:number;scope_in:string[];scope_out:string[];assumptions:string[];open_questions:string[];risk:Record<string,unknown>;rationale:string;content_sha256:string;created_at:string};
type WorkItem={id:string;request_id:string;requirement_version_id:string;title:string;description:string;role:string;assignee_id:string|null;implementer_id:string|null;status:string;version:number};
type Member={id:string;login:string;disabled:boolean};
type OwnerPanel={users:Member[];grants:{account_id:string;product_id:string;role:string}[]};
const statusLabels:Record<string,string>={DRAFT:"Черновик",TRIAGE:"Первичная оценка",ANALYSIS:"Анализ",NEEDS_CLARIFICATION:"Нужно уточнение",READY_FOR_SPECIFICATION:"Готов к спецификации",OWNER_REVIEW:"На рассмотрении владельца",APPROVED:"Одобрен",PLANNED:"Запланирован",IMPLEMENTING:"В работе",TECHNICAL_VERIFICATION:"Техническая проверка",INDEPENDENT_REVIEW:"Независимая проверка",OWNER_ACCEPTANCE:"Приёмка владельцем",ACCEPTED:"Принят",CLOSED:"Закрыт",REJECTED:"Отклонён",DUPLICATE:"Дубликат",DEFERRED:"Отложен",BLOCKED:"Заблокирован",RETURNED_FOR_REWORK:"Возвращён на доработку",CANCELLED:"Отменён"};
const workNext:Record<string,string[]>={TODO:["READY","CANCELLED"],READY:["IN_PROGRESS","BLOCKED","CANCELLED"],IN_PROGRESS:["REVIEW","BLOCKED","CANCELLED"],REVIEW:["DONE","IN_PROGRESS","BLOCKED"],BLOCKED:["READY","IN_PROGRESS","CANCELLED"],DONE:[],CANCELLED:[]};
const requestNext:Record<string,string[]>={DRAFT:["TRIAGE","CANCELLED"],TRIAGE:["ANALYSIS","DUPLICATE","DEFERRED","CANCELLED"],ANALYSIS:["NEEDS_CLARIFICATION","READY_FOR_SPECIFICATION","BLOCKED","DEFERRED","CANCELLED"],NEEDS_CLARIFICATION:["ANALYSIS","CANCELLED"],READY_FOR_SPECIFICATION:["OWNER_REVIEW","RETURNED_FOR_REWORK","CANCELLED"],OWNER_REVIEW:["APPROVED","RETURNED_FOR_REWORK","REJECTED","DEFERRED"],APPROVED:["PLANNED","RETURNED_FOR_REWORK"],PLANNED:["IMPLEMENTING","BLOCKED","CANCELLED"],IMPLEMENTING:["TECHNICAL_VERIFICATION","BLOCKED","CANCELLED"],TECHNICAL_VERIFICATION:["INDEPENDENT_REVIEW","RETURNED_FOR_REWORK","BLOCKED"],INDEPENDENT_REVIEW:["OWNER_ACCEPTANCE","RETURNED_FOR_REWORK","BLOCKED"],OWNER_ACCEPTANCE:["ACCEPTED","RETURNED_FOR_REWORK","DEFERRED"],ACCEPTED:["CLOSED"],CLOSED:[],REJECTED:[],DUPLICATE:[],DEFERRED:["TRIAGE","ANALYSIS","CANCELLED"],BLOCKED:["ANALYSIS","PLANNED","IMPLEMENTING","CANCELLED"],RETURNED_FOR_REWORK:["ANALYSIS","READY_FOR_SPECIFICATION","IMPLEMENTING","CANCELLED"],CANCELLED:[]};
const date=(v:string)=>new Date(v).toLocaleString("ru-RU");
const key=()=>crypto.randomUUID();

export default function RequestDetailPage({params}:{params:Promise<{requestId:string}>}){
 const [productId,setProductId]=useState("");const [item,setItem]=useState<RequestItem>();const [versions,setVersions]=useState<Version[]>([]);const [criteria,setCriteria]=useState<Record<string,unknown>[]>([]);const [workItems,setWorkItems]=useState<WorkItem[]>([]);
 const [sectionsReady,setSectionsReady]=useState(false);
 const [session,setSession]=useState<Session>();const [isOwner,setIsOwner]=useState(false);const [canDraft,setCanDraft]=useState(false);const [canImplement,setCanImplement]=useState(false);const [implementers,setImplementers]=useState<Member[]>([]);
 const [rationale,setRationale]=useState("");const [scopeIn,setScopeIn]=useState("");const [scopeOut,setScopeOut]=useState("");const [scenario,setScenario]=useState("");const [expected,setExpected]=useState("");const [verification,setVerification]=useState("");
 const [selectedVersion,setSelectedVersion]=useState("");const [selectedImplementer,setSelectedImplementer]=useState("");const [workTitle,setWorkTitle]=useState("");const [workDescription,setWorkDescription]=useState("");
 const [approvedIds,setApprovedIds]=useState<string[]>([]);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;void(async()=>{try{
  const {requestId:id}=await params;if(!active)return;
  const sessionResponse=await fetch("/api/session",{cache:"no-store"});if(sessionResponse.status===401){location.assign("/login");return;}if(!sessionResponse.ok)throw Error("Сессия недоступна.");
  const s:Session=await sessionResponse.json();if(active)setSession(s);
  const response=await fetch("/api/v1/requests/"+id,{cache:"no-store"});if(!response.ok)throw Error(response.status===404?"Запрос не найден или недоступен.":"Не удалось загрузить запрос.");
  const detail=(await response.json()).data;const request:RequestItem=detail.item;if(active){setItem(request);setProductId(request.product_id);}
  const grant=s.productGrants.find(x=>x.productId===request.product_id);
  if(s.organizationRole!=="owner"&&!grant)throw Error("Нет доступа к продукту.");
  const owner=s.organizationRole==="owner";if(active){setIsOwner(owner);setCanDraft(owner||grant?.role==="analyst");setCanImplement(owner||grant?.role==="implementer");}
  if(owner){const ownerResponse=await fetch("/api/owner",{cache:"no-store"});if(ownerResponse.ok){const panel:OwnerPanel=await ownerResponse.json();const allowedIds=panel.grants.filter(g=>g.product_id===request.product_id&&g.role==="implementer").map(g=>g.account_id);if(active)setImplementers(panel.users.filter(u=>allowedIds.includes(u.id)&&!u.disabled));}}
  const [reqs,works]=await Promise.all([
    fetch("/api/v1/requests/"+id+"/requirements",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Не удалось загрузить требования.");return (await r.json()).data;}),
    fetch("/api/v1/requests/"+id+"/work-items",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Не удалось загрузить рабочие задачи.");return (await r.json()).data.items as WorkItem[];})
  ]);
  if(!active)return;setVersions(reqs.versions??detail.requirementVersions??[]);setCriteria(reqs.criteria??[]);setWorkItems(works);
  setSectionsReady(true);
 }catch(e){if(active)setError((e as Error).message||"Сервис недоступен.");}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[params]);

 async function saveRequirement(event:FormEvent){
  event.preventDefault();if(!item)return;setBusy(true);setError("");setNotice("");
  const body={rationale:rationale.trim(),scopeIn:scopeIn.split("\n").map(x=>x.trim()).filter(Boolean),scopeOut:scopeOut.split("\n").map(x=>x.trim()).filter(Boolean),criteria:[{key:"UI-01",scenario:scenario.trim(),expectedResult:expected.trim(),verificationMethod:verification.trim(),mandatory:true}]};
  try{const r=await fetch("/api/v1/requests/"+item.id+"/requirements",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:JSON.stringify(body)});if(!r.ok)throw Error(r.status===403?"Роль не может формировать требования.":r.status===409?"Версия конфликтует с текущим состоянием запроса.":"Не удалось сохранить версию требований.");setNotice("Новая версия требований сохранена.");location.reload();}catch(e){setError((e as Error).message||"Ошибка сохранения.");}finally{setBusy(false);}
 }
 async function approveVersion(versionId:string){
  if(!item)return;setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/v1/requests/"+item.id+"/requirements/"+versionId+"/approve",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:"{}"});if(!r.ok)throw Error(r.status===409?"Версия уже одобрена или не может быть одобрена в текущем состоянии.":"Не удалось одобрить требования.");setApprovedIds(prev=>[...prev,versionId]);setSelectedVersion(versionId);setNotice("Версия требований одобрена сервером.");}catch(e){setError((e as Error).message||"Ошибка одобрения.");}finally{setBusy(false);}
 }
 async function createWorkItem(event:FormEvent){
  event.preventDefault();if(!item||!selectedVersion||!selectedImplementer)return;setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/v1/requests/"+item.id+"/work-items",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:JSON.stringify({requirementVersionId:selectedVersion,title:workTitle.trim(),description:workDescription.trim(),role:"IMPLEMENTER",assigneeId:selectedImplementer,implementerId:selectedImplementer})});if(!r.ok)throw Error(r.status===403?"Создание задач доступно только владельцу.":r.status===409?"Требование не одобрено или задача конфликтует с текущим состоянием.":"Не удалось создать рабочую задачу.");setNotice("Рабочая задача создана.");location.reload();}catch(e){setError((e as Error).message||"Ошибка создания задачи.");}finally{setBusy(false);}
 }
 async function transitionRequest(nextStatus:string){
  if(!item)return;setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/v1/requests/"+item.id+"/transition",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:JSON.stringify({expectedVersion:item.version,nextStatus,reason:"Изменение статуса запроса владельцем через рабочее пространство"})});if(!r.ok)throw Error(r.status===409?"Версия запроса устарела или переход не разрешён. Обновите досье.":r.status===403?"Это действие доступно только владельцу.":"Не удалось изменить статус запроса.");setNotice("Статус запроса изменён.");location.reload();}catch(e){setError((e as Error).message||"Ошибка перехода.");}finally{setBusy(false);}
 }
 async function transitionWork(w:WorkItem,nextStatus:string){
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/v1/work-items/"+w.id+"/transition",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:JSON.stringify({expectedVersion:w.version,nextStatus,reason:"Изменение статуса из рабочего пространства"})});if(!r.ok)throw Error(r.status===409?"Версия устарела или переход не разрешён. Обновите досье.":r.status===403?"Нет прав на изменение этой задачи.":"Не удалось изменить статус.");setNotice("Статус рабочей задачи изменён.");location.reload();}catch(e){setError((e as Error).message||"Ошибка перехода.");}finally{setBusy(false);}
 }
 return <main className="workspace-shell"><header className="workspace-topbar"><Link href={"/requests?productId="+encodeURIComponent(productId)}>← Реестр запросов</Link><Link href={"/board?productId="+encodeURIComponent(productId)}>Доска исполнения →</Link></header>
 {loading?<p className="workspace-state">Загрузка досье…</p>:error&&!item?<p className="workspace-error" role="alert">{error}</p>:item&&<>
 <section className="workspace-hero compact"><p className="eyebrow">REQUEST DOSSIER · {item.request_key}</p><h1>{item.title}</h1><p>{item.problem}</p><div className="workspace-row-meta"><span className="workspace-pill">{statusLabels[item.status]??item.status}</span><span>{item.priority} · версия запроса {item.version} · обновлён {date(item.updated_at)}</span></div></section>
 {isOwner&&(requestNext[item.status]??[]).length>0&&<div className="workspace-form-actions"><span>Допустимые переходы запроса</span><div className="workspace-action-group">{(requestNext[item.status]??[]).map(next=><button type="button" className="workspace-secondary" key={next} disabled={busy} onClick={()=>transitionRequest(next)}>{next}</button>)}</div></div>}
 <section className="workspace-content">
 {notice&&<p className="workspace-success" role="status">{notice}</p>}{error&&<p className="workspace-error" role="alert">{error}</p>}
 <div className="workspace-dossier-grid">
  <article className="workspace-panel"><p className="eyebrow">EXPECTED OUTCOME</p><h2>Ожидаемый результат</h2><p>{item.desired_outcome}</p></article>
  <article className="workspace-panel"><p className="eyebrow">REQUEST STATE</p><h2>Статус запроса</h2><p>{statusLabels[item.status]??item.status}</p><small>Это состояние запроса, а не статус отдельной рабочей задачи.</small></article>
 </div>
 {canDraft&&<form className="workspace-form" onSubmit={saveRequirement}>
  <div className="workspace-form-heading"><div><p className="eyebrow">REQUIREMENT VERSION</p><h2>Сформировать новую версию требований</h2></div></div>
  <label>Обоснование<textarea name="rationale" required minLength={3} maxLength={4000} value={rationale} onChange={e=>setRationale(e.target.value)} placeholder="Почему нужна эта версия и какие решения она фиксирует?"/></label>
  <label>Входит в объём · по одному пункту на строку<textarea name="scopeIn" required value={scopeIn} onChange={e=>setScopeIn(e.target.value)} placeholder="Функциональность или результат, который входит в объём"/></label>
  <label>Не входит в объём · по одному пункту на строку<textarea name="scopeOut" value={scopeOut} onChange={e=>setScopeOut(e.target.value)} placeholder="Ограничения и исключения"/></label>
  <label>Сценарий проверки<textarea name="scenario" required minLength={3} value={scenario} onChange={e=>setScenario(e.target.value)} placeholder="Что именно проверяется?"/></label>
  <label>Ожидаемый результат<textarea name="expectedResult" required minLength={3} value={expected} onChange={e=>setExpected(e.target.value)} placeholder="Какой результат считается корректным?"/></label>
  <label>Метод проверки<input name="verificationMethod" required minLength={3} value={verification} onChange={e=>setVerification(e.target.value)} placeholder="Например: HTTPS browser scenario"/></label>
  <div className="workspace-form-actions"><span>Критерий UI-01 · обязательный</span><button disabled={busy}>{busy?"Сохранение…":"Сохранить версию требований"}</button></div>
 </form>}
 <div className="workspace-list-heading"><h2>Версии требований · {versions.length}</h2></div>
 {!versions.length?<div className="workspace-empty"><p>Требования ещё не сформированы.</p></div>:<div className="workspace-list">{versions.map(v=><article className="workspace-row" key={v.id}><div className="workspace-row-meta"><span>Версия {v.version}</span><time>{date(v.created_at)}</time></div><p>{v.rationale}</p><h3>Входит в объём</h3><ul>{(v.scope_in??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><h3>Не входит в объём</h3><ul>{(v.scope_out??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><small>SHA-256: {v.content_sha256}</small>{isOwner&&<div className="workspace-form-actions"><span>{approvedIds.includes(v.id)?"Одобрено в текущей сессии":"Статус одобрения проверяется сервером"}</span><button type="button" className="workspace-secondary" disabled={busy||approvedIds.includes(v.id)} onClick={()=>approveVersion(v.id)}>Одобрить версию</button></div>}</article>)}</div>}
 <div className="workspace-list-heading"><h2>Критерии приёмки · {criteria.length}</h2></div>
 {criteria.length>0&&<div className="workspace-list">{criteria.map((c,i)=><article className="workspace-row" key={String(c.id??i)}><strong>{String(c.criterion_key??"Критерий")}</strong><p>{String(c.scenario??"")}</p><p>Ожидаемый результат: {String(c.expected_result??"")}</p><small>Метод проверки: {String(c.verification_method??"")}</small></article>)}</div>}
 {isOwner&&versions.length>0&&<form className="workspace-form" onSubmit={createWorkItem}>
  <div className="workspace-form-heading"><div><p className="eyebrow">WORK ITEM</p><h2>Создать рабочую задачу</h2></div></div>
  <label>Версия требований<select required value={selectedVersion} onChange={e=>setSelectedVersion(e.target.value)}><option value="">Выберите версию</option>{versions.map(v=><option key={v.id} value={v.id}>v{v.version} · {v.id.slice(0,8)}</option>)}</select></label>
  <label>Исполнитель<select required value={selectedImplementer} onChange={e=>setSelectedImplementer(e.target.value)}><option value="">Выберите назначенного исполнителя</option>{implementers.map(u=><option key={u.id} value={u.id}>{u.login}</option>)}</select></label>
  {!implementers.length&&<p className="workspace-state">Для этого продукта пока не назначен пользователь с ролью «Исполнитель».</p>}
  <label>Название задачи<input required minLength={2} maxLength={200} value={workTitle} onChange={e=>setWorkTitle(e.target.value)} placeholder="Название рабочей задачи"/></label>
  <label>Описание<textarea maxLength={6000} value={workDescription} onChange={e=>setWorkDescription(e.target.value)} placeholder="Ожидаемый результат и границы работы"/></label>
  <div className="workspace-form-actions"><span>Создание доступно владельцу; сервер проверяет одобрение версии.</span><button disabled={busy||!implementers.length}>{busy?"Создание…":"Создать задачу"}</button></div>
 </form>}
 <div className="workspace-list-heading"><h2>Рабочие задачи · {workItems.length}</h2></div>
 {!workItems.length?<div className="workspace-empty"><p>Рабочие задачи ещё не созданы. Для их создания требуется одобренная версия требований и действие владельца.</p></div>:<div className="workspace-list">{workItems.map(w=>{const canChange=isOwner||(canImplement&&session?.userId===w.assignee_id);return <article className="workspace-row" key={w.id}><div className="workspace-row-meta"><span>{w.role}</span><span>Задача {w.status} · v{w.version}</span></div><h3>{w.title}</h3><p>{w.description}</p><small>Назначен: {w.assignee_id??"не назначен"} · Исполнитель: {w.implementer_id??"не назначен"}</small>{canChange&&(workNext[w.status]??[]).length>0&&<div className="workspace-form-actions"><span>Допустимые переходы</span><div className="workspace-action-group">{(workNext[w.status]??[]).map(next=><button type="button" className="workspace-secondary" key={next} disabled={busy} onClick={()=>transitionWork(w,next)}>{next}</button>)}</div></div>}</article>;})}</div>}
 <div className="workspace-dossier-grid">
  {sectionsReady && <>
   <Records title="Зависимости" empty="Зависимости не зарегистрированы." works={workItems} path="dependencies" isOwner={isOwner}/>
   <Records title="Доказательства" empty="Доказательства не приложены." works={workItems} path="evidence" isOwner={isOwner}/>
   <Records title="Независимая проверка" empty="Решения проверяющего отсутствуют." works={workItems} path="reviews" isOwner={isOwner}/>
   <Records title="Решения владельца" empty="Решения владельца не зарегистрированы." works={workItems} path="owner-decisions" request={isOwner?item:undefined} isOwner={isOwner}/>
  </>}
 </div>
 </section></>}
 </main>;
}

type Result = {state:"ok";items:unknown[]} | {state:"denied"|"failed"};

async function readRecords(url:string):Promise<Result>{
 try {
  const response=await fetch(url,{cache:"no-store"});
  if(response.status===401 || response.status===403)return {state:"denied"};
  if(!response.ok)return {state:"failed"};
  const items=(await response.json())?.data?.items;
  return Array.isArray(items)?{state:"ok",items}:{state:"failed"};
 } catch {
  return {state:"failed"};
 }
}

function DependencyForm({work,works,onCreated}:{work:WorkItem;works:WorkItem[];onCreated:()=>void}){
 const [predecessorId,setPredecessorId]=useState("");const [dependencyType,setDependencyType]=useState("BLOCKS");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const candidates=works.filter(item=>item.id!==work.id);
 if(!candidates.length)return null;
 async function submit(event:FormEvent){
  event.preventDefault();if(!predecessorId||busy)return;setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch("/api/v1/work-items/"+work.id+"/dependencies",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key()},body:JSON.stringify({predecessorId,dependencyType})});
   if(!response.ok){const body=await response.json().catch(()=>null);throw Error(response.status===409?body?.error?.message??"Зависимость конфликтует с графом задач.":response.status===403?"Добавлять зависимости может только владелец.":"Не удалось сохранить зависимость.");}
   setNotice("Зависимость сохранена.");setPredecessorId("");onCreated();
  }catch(e){setError((e as Error).message||"Ошибка сохранения.");}finally{setBusy(false);}
 }
 return <form className="workspace-form" data-testid={"dependency-form-"+work.id} onSubmit={submit}>
  <h3>Добавить зависимость · {work.title}</h3>
  <label>Предшествующая задача<select name="predecessorId" required value={predecessorId} onChange={e=>setPredecessorId(e.target.value)}><option value="">Выберите предшествующую задачу</option>{candidates.map(item=><option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}</select></label>
  <label>Тип зависимости<select name="dependencyType" value={dependencyType} onChange={e=>setDependencyType(e.target.value)}><option value="BLOCKS">Блокирует выполнение</option><option value="RELATES_TO">Связана с задачей</option></select></label>
  <div className="workspace-form-actions"><span>Только владелец. Циклы и область продукта проверяет сервер.</span><button disabled={busy||!predecessorId}>{busy?"Сохранение…":"Добавить зависимость"}</button></div>
  {notice&&<p className="workspace-success" role="status">{notice}</p>}
  {error&&<p className="workspace-error" role="alert">{error}</p>}
 </form>;
}

function Records({title,empty,works,path,request,isOwner}:{
 title:string;empty:string;works:WorkItem[];request?:RequestItem;isOwner:boolean;
 path:"dependencies"|"evidence"|"reviews"|"owner-decisions";
}){
 const [result,setResult]=useState<Result>();
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   if(path==="owner-decisions"){
    const response:Result=request
     ?await readRecords("/api/v1/requests/"+request.id+"/owner-decisions?productId="+encodeURIComponent(request.product_id))
     :{state:"denied"};
    if(active)setResult(response);
    return;
   }
   const rows=await Promise.all(works.map(w=>readRecords("/api/v1/work-items/"+w.id+"/"+path)));
   if(!active)return;
   // Only a complete set of responses can establish a total.
   if(rows.some(r=>r.state==="denied"))setResult({state:"denied"});
   else if(rows.some(r=>r.state==="failed"))setResult({state:"failed"});
   else {const items=rows.flatMap(r=>r.state==="ok"?r.items:[]);setResult({state:"ok",items:Array.from(new Map(items.map(item=>[(item as {id?:string}).id??JSON.stringify(item),item])).values())});}
  }
  void load();
  return ()=>{active=false;};
 },[works,path,request,attempt]);
 return <article className="workspace-panel" aria-live="polite">
  <h2>{title}{result?.state==="ok" && " · "+result.items.length}</h2>
  {!result && <small>Загрузка…</small>}
  {result?.state==="denied" && <small>Нет доступа к данным раздела.</small>}
  {result?.state==="failed" && <>
   <p role="alert">Не удалось загрузить данные раздела.</p>
   <button type="button" className="workspace-secondary" onClick={()=>{setResult(undefined);setAttempt(n=>n+1);}}>Повторить загрузку</button>
  </>}
  {result?.state==="ok" && (result.items.length
   ?result.items.map((row,i)=>{
    const value=row as {predecessor_id?:string;successor_id?:string;dependency_type?:string;id?:string};
    const predecessor=works.find(work=>work.id===value.predecessor_id)?.title??value.predecessor_id;
    const successor=works.find(work=>work.id===value.successor_id)?.title??value.successor_id;
    return <p key={value.id??i}>{path==="dependencies"?predecessor+" → "+successor+" · "+(value.dependency_type==="BLOCKS"?"Блокирует выполнение":"Связана с задачей"):JSON.stringify(row)}</p>;
   })
   :<small>{empty}</small>)}
  {result?.state==="ok"&&path==="dependencies"&&isOwner&&works.length>1&&works.map(work=>
    <DependencyForm key={work.id} work={work} works={works} onCreated={()=>setAttempt(n=>n+1)}/>
  )}
 </article>;
}
