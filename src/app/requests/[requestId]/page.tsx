"use client";

import Link from "next/link";
import {fetchAll} from "@/app/fetch-all";
import {Records,type WorkItem,type Submit} from "./acceptance";
import "./dossier.css";
import {useRef,useEffect,useState,type FormEvent} from "react";
import "../../workspace.css";
type Session={userId:string;organizationRole?:string;productGrants:{productId:string;role:string}[]};
type RequestItem={id:string;product_id:string;request_key:string;title:string;problem:string;desired_outcome:string;priority:string;status:string;version:number;created_at:string;updated_at:string};
type Version={id:string;version:number;scope_in:string[];scope_out:string[];assumptions:string[];open_questions:string[];risk:Record<string,unknown>;rationale:string;content_sha256:string;created_at:string};
type Member={id:string;login:string;disabled:boolean};
type OwnerPanel={users:Member[];grants:{account_id:string;product_id:string;role:string}[]};
const statusLabels:Record<string,string>={DRAFT:"Черновик",TRIAGE:"Первичная оценка",ANALYSIS:"Анализ",NEEDS_CLARIFICATION:"Нужно уточнение",READY_FOR_SPECIFICATION:"Готов к спецификации",OWNER_REVIEW:"На рассмотрении владельца",APPROVED:"Одобрен",PLANNED:"Запланирован",IMPLEMENTING:"В работе",TECHNICAL_VERIFICATION:"Техническая проверка",INDEPENDENT_REVIEW:"Независимая проверка",OWNER_ACCEPTANCE:"Приёмка владельцем",ACCEPTED:"Принят",CLOSED:"Закрыт",REJECTED:"Отклонён",DUPLICATE:"Дубликат",DEFERRED:"Отложен",BLOCKED:"Заблокирован",RETURNED_FOR_REWORK:"Возвращён на доработку",CANCELLED:"Отменён"};
const workNext:Record<string,string[]>={TODO:["READY","CANCELLED"],READY:["IN_PROGRESS","BLOCKED","CANCELLED"],IN_PROGRESS:["REVIEW","BLOCKED","CANCELLED"],REVIEW:["DONE","IN_PROGRESS","BLOCKED"],BLOCKED:["READY","IN_PROGRESS","CANCELLED"],DONE:[],CANCELLED:[]};
const requestNext:Record<string,string[]>={DRAFT:["TRIAGE","CANCELLED"],TRIAGE:["ANALYSIS","DUPLICATE","DEFERRED","CANCELLED"],ANALYSIS:["NEEDS_CLARIFICATION","READY_FOR_SPECIFICATION","BLOCKED","DEFERRED","CANCELLED"],NEEDS_CLARIFICATION:["ANALYSIS","CANCELLED"],READY_FOR_SPECIFICATION:["OWNER_REVIEW","RETURNED_FOR_REWORK","CANCELLED"],OWNER_REVIEW:["APPROVED","RETURNED_FOR_REWORK","REJECTED","DEFERRED"],APPROVED:["PLANNED","RETURNED_FOR_REWORK"],PLANNED:["IMPLEMENTING","BLOCKED","CANCELLED"],IMPLEMENTING:["TECHNICAL_VERIFICATION","BLOCKED","CANCELLED"],TECHNICAL_VERIFICATION:["INDEPENDENT_REVIEW","RETURNED_FOR_REWORK","BLOCKED"],INDEPENDENT_REVIEW:["OWNER_ACCEPTANCE","RETURNED_FOR_REWORK","BLOCKED"],OWNER_ACCEPTANCE:["ACCEPTED","RETURNED_FOR_REWORK","DEFERRED"],ACCEPTED:["CLOSED"],CLOSED:[],REJECTED:[],DUPLICATE:[],DEFERRED:["TRIAGE","ANALYSIS","CANCELLED"],BLOCKED:["ANALYSIS","PLANNED","IMPLEMENTING","CANCELLED"],RETURNED_FOR_REWORK:["ANALYSIS","READY_FOR_SPECIFICATION","IMPLEMENTING","CANCELLED"],CANCELLED:[]};
const date=(v:string)=>new Date(v).toLocaleString("ru-RU");


export default function RequestDetailPage({params}:{params:Promise<{requestId:string}>}){
 const [productId,setProductId]=useState("");const [item,setItem]=useState<RequestItem>();const [versions,setVersions]=useState<Version[]>([]);const [criteria,setCriteria]=useState<Record<string,unknown>[]>([]);const [workItems,setWorkItems]=useState<WorkItem[]>([]);
 const [sectionsReady,setSectionsReady]=useState(false);
 const [session,setSession]=useState<Session>();const [isOwner,setIsOwner]=useState(false);const [canDraft,setCanDraft]=useState(false);const [canImplement,setCanImplement]=useState(false);const [implementers,setImplementers]=useState<Member[]>([]);
 const [rationale,setRationale]=useState("");const [scopeIn,setScopeIn]=useState("");const [scopeOut,setScopeOut]=useState("");const [scenario,setScenario]=useState("");const [expected,setExpected]=useState("");const [verification,setVerification]=useState("");
 const [selectedVersion,setSelectedVersion]=useState("");const [selectedImplementer,setSelectedImplementer]=useState("");const [workTitle,setWorkTitle]=useState("");const [workDescription,setWorkDescription]=useState("");
 const [approvedIds,setApprovedIds]=useState<string[]>([]);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;void(async()=>{try{
  const {requestId:id}=await params;if(!active)return;
  const sessionResponse=await fetch("/api/session",{cache:"no-store"});if(sessionResponse.status===401){location.replace("/login");return;}if(!sessionResponse.ok)throw Error("Сессия недоступна.");
  const s:Session=await sessionResponse.json();if(active)setSession(s);
  const response=await fetch("/api/v1/requests/"+id,{cache:"no-store"});if(response.status===401){location.replace("/login");return;}if(!response.ok)throw Error(response.status===404?"Запрос не найден или недоступен.":"Не удалось загрузить запрос.");
  const detail=(await response.json()).data;const request:RequestItem=detail.item;
  const grant=s.productGrants.find(x=>x.productId===request.product_id);
  if(s.organizationRole!=="owner"&&!grant)throw Error("Нет доступа к продукту.");
  const owner=s.organizationRole==="owner";if(active){setIsOwner(owner);setCanDraft(owner||grant?.role==="analyst");setCanImplement(owner||grant?.role==="implementer");}
  if(owner){const ownerResponse=await fetch("/api/owner",{cache:"no-store"});if(ownerResponse.ok){const panel:OwnerPanel=await ownerResponse.json();const allowedIds=panel.grants.filter(g=>g.product_id===request.product_id&&g.role==="implementer").map(g=>g.account_id);if(active)setImplementers(panel.users.filter(u=>allowedIds.includes(u.id)&&!u.disabled));}}
  const [reqs,works]=await Promise.all([
    fetch("/api/v1/requests/"+id+"/requirements",{cache:"no-store"}).then(async r=>{if(r.status===401)location.replace("/login");if(!r.ok)throw Error("Не удалось загрузить требования.");return (await r.json()).data;}),
    fetchAll("/api/v1/requests/"+id+"/work-items").then(async r=>{if(r.status===401)location.replace("/login");if(!r.ok)throw Error("Не удалось загрузить рабочие задачи.");return (await r.json()).data.items as WorkItem[];})
  ]);
  if(!active)return;setVersions(reqs.versions??detail.requirementVersions??[]);setCriteria(reqs.criteria??[]);setWorkItems(works);
  setItem(request);setProductId(request.product_id);setSectionsReady(true);
 }catch(e){if(active)setError(e instanceof TypeError?"Связь прервана. Обновите досье.":(e as Error).message||"Сервис недоступен.");}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[params]);

 const pending=useRef(new Map<string,string>());
 const [expired,setExpired]=useState(false);
 const [offline,setOffline]=useState(false);
 useEffect(()=>{
  const update=()=>setOffline(!navigator.onLine);
  update();
  window.addEventListener("online",update);
  window.addEventListener("offline",update);
  return ()=>{
   window.removeEventListener("online",update);
   window.removeEventListener("offline",update);
  };
 },[]);
 const submit:Submit=async(path,data,conflict,success,onSaved)=>{
  if(busy||expired)return;
  setBusy(true);
  setError("");
  setNotice("");
  const body=JSON.stringify(data);
  const fingerprint=path+"\n"+body;
  try{
   // A transport failure may hide a committed transaction. Keep its key for retries.
   const key=pending.current.get(fingerprint)??crypto.randomUUID();
   pending.current.set(fingerprint,key);
   const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key},body});
   if(!response.ok){
    if(response.status===401)setExpired(true);
    if(response.status===409){
     const result=await response.json().catch(()=>null);
     throw Error(result?.error?.code==="ALREADY_APPROVED"?"Версия уже одобрена. Обновите досье.":conflict);
    }
    throw Error(response.status===401?"Сессия истекла. Войдите снова.":
      response.status===403?"Нет прав на это действие.":
      response.status===404?"Запись не найдена или недоступна.":
      response.status===429?"Превышен лимит запросов. Повторите позже.":
      response.status>=500?"Сервис недоступен. Повторите отправку.":
      "Проверьте заполнение полей и размер данных.");
   }
   pending.current.delete(fingerprint);
   setNotice(success);
   if(onSaved)onSaved();
   else location.reload();
  }catch(e){
   setError(e instanceof TypeError?"Связь прервана. Повторите отправку после восстановления соединения.":(e as Error).message);
  }finally{setBusy(false);}
 };
 async function saveRequirement(event:FormEvent){
  event.preventDefault();
  if(!item)return;
  const lines=(value:string)=>value.split("\n").map(x=>x.trim()).filter(Boolean);
  await submit("/api/v1/requests/"+item.id+"/requirements",{
   rationale:rationale.trim(),scopeIn:lines(scopeIn),scopeOut:lines(scopeOut),
   criteria:[{key:"UI-01",scenario:scenario.trim(),expectedResult:expected.trim(),verificationMethod:verification.trim(),mandatory:true}]
  },"Версия конфликтует с состоянием запроса. Обновите досье.","Новая версия требований сохранена.");
 }
 async function approveVersion(versionId:string){
  if(!item)return;
  await submit("/api/v1/requests/"+item.id+"/requirements/"+versionId+"/approve",{},
   "Версия устарела или уже одобрена. Обновите досье.","Версия требований одобрена сервером.",()=>{
    setApprovedIds(prev=>[...prev,versionId]);
    setSelectedVersion(versionId);
   });
 }
 async function createWorkItem(event:FormEvent){
  event.preventDefault();
  if(!item||!selectedVersion||!selectedImplementer)return;
  await submit("/api/v1/requests/"+item.id+"/work-items",{
   requirementVersionId:selectedVersion,title:workTitle.trim(),description:workDescription.trim(),
   role:"IMPLEMENTER",assigneeId:selectedImplementer,implementerId:selectedImplementer
  },"Убедитесь, что версия требований одобрена. Обновите досье.","Рабочая задача создана.");
 }
 async function transitionRequest(nextStatus:string){
  if(!item)return;
  await submit("/api/v1/requests/"+item.id+"/transition",{
   expectedVersion:item.version,nextStatus,reason:"Изменение статуса запроса владельцем через рабочее пространство"
  },"Версия запроса устарела или переход не разрешён. Обновите досье.","Статус запроса изменён.");
 }
 async function transitionWork(w:WorkItem,nextStatus:string){
  await submit("/api/v1/work-items/"+w.id+"/transition",{
   expectedVersion:w.version,nextStatus,reason:"Изменение статуса из рабочего пространства"
  },"Версия задачи устарела или переход не разрешён. Обновите досье.","Статус рабочей задачи изменён.");
 }
 const role=isOwner?"owner":session?.productGrants.find(g=>g.productId===productId)?.role??"";
 return <main className="workspace-shell dossier"><header className="workspace-topbar"><Link href={"/requests?productId="+encodeURIComponent(productId)}>← Реестр запросов</Link><Link href={"/board?productId="+encodeURIComponent(productId)}>Доска исполнения →</Link></header>
 {offline&&<div className="workspace-error dossier-warning" role="status">Нет соединения. Повторите отправку после восстановления сети.</div>}
 {notice&&<p className="workspace-success" role="status">{notice}</p>}
 {error&&<div className="workspace-error dossier-warning" role="alert">{error}
  {expired?<Link href="/login">Войти снова</Link>:<button type="button" className="workspace-secondary" onClick={()=>location.reload()}>Обновить досье</button>}
 </div>}
 {loading?<p className="workspace-state">Загрузка досье…</p>:item&&<>
 <section className="workspace-hero compact"><p className="eyebrow">REQUEST DOSSIER · {item.request_key}</p><h1>{item.title}</h1><p>{item.problem}</p><div className="workspace-row-meta"><span className="workspace-pill">{statusLabels[item.status]??item.status}</span><span>{item.priority} · версия запроса {item.version} · обновлён {date(item.updated_at)}</span></div></section>
 {isOwner&&(requestNext[item.status]??[]).length>0&&<div className="workspace-form-actions"><span>Допустимые переходы запроса</span><div className="workspace-action-group">{(requestNext[item.status]??[]).map(next=><button type="button" className="workspace-secondary" key={next} disabled={busy||expired} onClick={()=>transitionRequest(next)}>{next}</button>)}</div></div>}
 <section className="workspace-content">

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
  <div className="workspace-form-actions"><span>Критерий UI-01 · обязательный</span><button disabled={busy||expired}>{busy?"Сохранение…":"Сохранить версию требований"}</button></div>
 </form>}
 <div className="workspace-list-heading"><h2>Версии требований · {versions.length}</h2></div>
 {!versions.length?<div className="workspace-empty"><p>Требования ещё не сформированы.</p></div>:<div className="workspace-list">{versions.map(v=><article className="workspace-row" key={v.id}><div className="workspace-row-meta"><span>Версия {v.version}</span><time>{date(v.created_at)}</time></div><p>{v.rationale}</p><h3>Входит в объём</h3><ul>{(v.scope_in??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><h3>Не входит в объём</h3><ul>{(v.scope_out??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><small>SHA-256: {v.content_sha256}</small>{isOwner&&<div className="workspace-form-actions"><span>{approvedIds.includes(v.id)?"Одобрено в текущей сессии":"Статус одобрения проверяется сервером"}</span><button type="button" className="workspace-secondary" disabled={busy||expired||approvedIds.includes(v.id)||v.id!==versions[0]?.id} onClick={()=>approveVersion(v.id)}>Одобрить версию</button></div>}</article>)}</div>}
 <div className="workspace-list-heading"><h2>Критерии приёмки · {criteria.length}</h2></div>
 {criteria.length>0&&<div className="workspace-list">{criteria.map((c,i)=><article className="workspace-row" key={String(c.id??i)}><strong>{String(c.criterion_key??"Критерий")}</strong><p>{String(c.scenario??"")}</p><p>Ожидаемый результат: {String(c.expected_result??"")}</p><small>Метод проверки: {String(c.verification_method??"")}</small></article>)}</div>}
 {isOwner&&versions.length>0&&<form className="workspace-form" onSubmit={createWorkItem}>
  <div className="workspace-form-heading"><div><p className="eyebrow">WORK ITEM</p><h2>Создать рабочую задачу</h2></div></div>
  <label>Версия требований<select required value={selectedVersion} onChange={e=>setSelectedVersion(e.target.value)}><option value="">Выберите версию</option>{versions.map(v=><option key={v.id} value={v.id}>v{v.version} · {v.id.slice(0,8)}</option>)}</select></label>
  <label>Исполнитель<select aria-label="Исполнитель" required value={selectedImplementer} onChange={e=>setSelectedImplementer(e.target.value)}><option value="">Выберите назначенного исполнителя</option>{implementers.map(u=><option key={u.id} value={u.id}>{u.login}</option>)}</select></label>
  {!implementers.length&&<p className="workspace-state">Для этого продукта пока не назначен пользователь с ролью «Исполнитель».</p>}
  <label>Название задачи<input required minLength={2} maxLength={200} value={workTitle} onChange={e=>setWorkTitle(e.target.value)} placeholder="Название рабочей задачи"/></label>
  <label>Описание<textarea maxLength={6000} value={workDescription} onChange={e=>setWorkDescription(e.target.value)} placeholder="Ожидаемый результат и границы работы"/></label>
  <div className="workspace-form-actions"><span>Создание доступно владельцу; сервер проверяет одобрение версии.</span><button disabled={busy||expired||!implementers.length}>{busy?"Создание…":"Создать задачу"}</button></div>
 </form>}
 <div className="workspace-list-heading"><h2>Рабочие задачи · {workItems.length}</h2></div>
 {!workItems.length?<div className="workspace-empty"><p>Рабочие задачи ещё не созданы. Для их создания требуется одобренная версия требований и действие владельца.</p></div>:<div className="workspace-list">{workItems.map(w=>{const canChange=isOwner||(canImplement&&session?.userId===w.assignee_id);return <article className="workspace-row" key={w.id}><div className="workspace-row-meta"><span>{w.role}</span><span>Задача {w.status} · v{w.version}</span></div><h3>{w.title}</h3><p>{w.description}</p><small>Назначен: {w.assignee_id??"не назначен"} · Исполнитель: {w.implementer_id??"не назначен"}</small>{canChange&&(workNext[w.status]??[]).length>0&&<div className="workspace-form-actions"><span>Допустимые переходы</span><div className="workspace-action-group">{(workNext[w.status]??[]).map(next=><button type="button" className="workspace-secondary" key={next} disabled={busy||expired} onClick={()=>transitionWork(w,next)}>{next}</button>)}</div></div>}</article>;})}</div>}
 <div className="workspace-dossier-grid">
  {sectionsReady&&session&&(["dependencies","evidence","reviews","owner-decisions"] as const).map(path=>
    <Records key={path} path={path} works={workItems} request={item} role={role} userId={session.userId} busy={busy||expired} submit={submit}/>
  )}
 </div>
 </section></>}
 </main>;
}
