"use client";

import Link from "next/link";
import {useEffect,useState} from "react";
import "../../workspace.css";
type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type RequestItem={id:string;product_id:string;request_key:string;title:string;problem:string;desired_outcome:string;priority:string;status:string;version:number;created_at:string;updated_at:string};
type Version={id:string;version:number;scope_in:string[];scope_out:string[];assumptions:string[];open_questions:string[];risk:Record<string,unknown>;rationale:string;content_sha256:string;created_at:string};
type WorkItem={id:string;title:string;description:string;role:string;assignee_id:string|null;implementer_id:string|null;status:string;version:number};
type Child={items:Record<string,unknown>[]};
const statusLabels:Record<string,string>={DRAFT:"Черновик",TRIAGE:"Первичная оценка",ANALYSIS:"Анализ",NEEDS_CLARIFICATION:"Нужно уточнение",READY_FOR_SPECIFICATION:"Готов к спецификации",OWNER_REVIEW:"На рассмотрении владельца",APPROVED:"Одобрен",PLANNED:"Запланирован",IMPLEMENTING:"В работе",TECHNICAL_VERIFICATION:"Техническая проверка",INDEPENDENT_REVIEW:"Независимая проверка",OWNER_ACCEPTANCE:"Приёмка владельцем",ACCEPTED:"Принят",CLOSED:"Закрыт",REJECTED:"Отклонён",DUPLICATE:"Дубликат",DEFERRED:"Отложен",BLOCKED:"Заблокирован",RETURNED_FOR_REWORK:"Возвращён на доработку",CANCELLED:"Отменён"};
const date=(v:string)=>new Date(v).toLocaleString("ru-RU");
export default function RequestDetailPage({params}:{params:Promise<{requestId:string}>}){
 const [requestId,setRequestId]=useState("");const [productId,setProductId]=useState("");const [item,setItem]=useState<RequestItem>();const [versions,setVersions]=useState<Version[]>([]);const [criteria,setCriteria]=useState<Record<string,unknown>[]>([]);const [workItems,setWorkItems]=useState<WorkItem[]>([]);
 const [dependencies,setDependencies]=useState<Record<string,unknown>[]>([]);const [evidence,setEvidence]=useState<Record<string,unknown>[]>([]);const [reviews,setReviews]=useState<Record<string,unknown>[]>([]);const [decisions,setDecisions]=useState<Record<string,unknown>[]>([]);
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 useEffect(()=>{let active=true;void(async()=>{try{
  const {requestId:id}=await params;if(!active)return;setRequestId(id);
  const sessionResponse=await fetch("/api/session",{cache:"no-store"});if(sessionResponse.status===401){location.assign("/login");return;}if(!sessionResponse.ok)throw Error("Сессия недоступна.");
  const session:Session=await sessionResponse.json();
  const response=await fetch("/api/v1/requests/"+id,{cache:"no-store"});if(!response.ok)throw Error(response.status===404?"Запрос не найден или недоступен.":"Не удалось загрузить запрос.");
  const detail=(await response.json()).data;const request:RequestItem=detail.item;setItem(request);setProductId(request.product_id);
  const grant=session.productGrants.find(x=>x.productId===request.product_id);
  if(session.organizationRole!=="owner"&&!grant)throw Error("Нет доступа к продукту.");
  const [reqs,works]=await Promise.all([
    fetch("/api/v1/requests/"+id+"/requirements",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Не удалось загрузить требования.");return (await r.json()).data;}),
    fetch("/api/v1/requests/"+id+"/work-items",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Не удалось загрузить рабочие задачи.");return (await r.json()).data.items as WorkItem[];})
  ]);
  if(!active)return;setVersions(reqs.versions??detail.requirementVersions??[]);setCriteria(reqs.criteria??[]);setWorkItems(works);
  const childResults=await Promise.all(works.map(async w=>{
    const [d,e,r]=await Promise.all([
      fetch("/api/v1/work-items/"+w.id+"/dependencies",{cache:"no-store"}).then(async x=>x.ok?(await x.json()).data.items??[]:[]),
      fetch("/api/v1/work-items/"+w.id+"/evidence",{cache:"no-store"}).then(async x=>x.ok?(await x.json()).data.items??[]:[]),
      fetch("/api/v1/work-items/"+w.id+"/reviews",{cache:"no-store"}).then(async x=>x.ok?(await x.json()).data.items??[]:[])
    ]);return {d,e,r};
  }));
  if(active){setDependencies(childResults.flatMap(x=>x.d));setEvidence(childResults.flatMap(x=>x.e));setReviews(childResults.flatMap(x=>x.r));}
  if(session.organizationRole==="owner"){
    const d=await fetch("/api/v1/requests/"+id+"/owner-decisions?productId="+encodeURIComponent(request.product_id),{cache:"no-store"});
    if(d.ok&&active)setDecisions((await d.json()).data.items??[]);
  }
 }catch(e){if(active)setError((e as Error).message||"Сервис недоступен.");}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[params]);
 return <main className="workspace-shell"><header className="workspace-topbar"><Link href={"/requests?productId="+encodeURIComponent(productId)}>← Реестр запросов</Link><Link href={"/board?productId="+encodeURIComponent(productId)}>Доска исполнения →</Link></header>
 {loading?<p className="workspace-state">Загрузка досье…</p>:error?<p className="workspace-error" role="alert">{error}</p>:item&&<>
 <section className="workspace-hero compact"><p className="eyebrow">REQUEST DOSSIER · {item.request_key}</p><h1>{item.title}</h1><p>{item.problem}</p><div className="workspace-row-meta"><span className="workspace-pill">{statusLabels[item.status]??item.status}</span><span>{item.priority} · версия запроса {item.version} · обновлён {date(item.updated_at)}</span></div></section>
 <section className="workspace-content">
 <div className="workspace-dossier-grid">
  <article className="workspace-panel"><p className="eyebrow">EXPECTED OUTCOME</p><h2>Ожидаемый результат</h2><p>{item.desired_outcome}</p></article>
  <article className="workspace-panel"><p className="eyebrow">REQUEST STATE</p><h2>Статус запроса</h2><p>{statusLabels[item.status]??item.status}</p><small>Это состояние запроса, а не статус отдельной рабочей задачи.</small></article>
 </div>
 <div className="workspace-list-heading"><h2>Версии требований · {versions.length}</h2></div>
 {!versions.length?<div className="workspace-empty"><p>Требования ещё не сформированы.</p></div>:<div className="workspace-list">{versions.map(v=><article className="workspace-row" key={v.id}><div className="workspace-row-meta"><span>Версия {v.version}</span><time>{date(v.created_at)}</time></div><p>{v.rationale}</p><h3>Входит в объём</h3><ul>{(v.scope_in??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><h3>Не входит в объём</h3><ul>{(v.scope_out??[]).map((x,i)=><li key={i}>{x}</li>)}</ul><small>SHA-256: {v.content_sha256}</small></article>)}</div>}
 <div className="workspace-list-heading"><h2>Критерии приёмки · {criteria.length}</h2></div>
 {criteria.length>0&&<div className="workspace-list">{criteria.map((c,i)=><article className="workspace-row" key={String(c.id??i)}><strong>{String(c.criterion_key??"Критерий")}</strong><p>{String(c.scenario??"")}</p><p>Ожидаемый результат: {String(c.expected_result??"")}</p><small>Метод проверки: {String(c.verification_method??"")}</small></article>)}</div>}
 <div className="workspace-list-heading"><h2>Рабочие задачи · {workItems.length}</h2></div>
 {!workItems.length?<div className="workspace-empty"><p>Рабочие задачи ещё не созданы. Для их создания требуется одобренная версия требований и действие владельца.</p></div>:<div className="workspace-list">{workItems.map(w=><article className="workspace-row" key={w.id}><div className="workspace-row-meta"><span>{w.role}</span><span>Задача {w.status} · v{w.version}</span></div><h3>{w.title}</h3><p>{w.description}</p><small>Назначен: {w.assignee_id??"не назначен"} · Исполнитель: {w.implementer_id??"не назначен"}</small></article>)}</div>}
 <div className="workspace-dossier-grid">
  <article className="workspace-panel"><h2>Зависимости · {dependencies.length}</h2>{dependencies.length?dependencies.map((d,i)=><p key={i}>{JSON.stringify(d)}</p>):<small>Зависимости не зарегистрированы.</small>}</article>
  <article className="workspace-panel"><h2>Доказательства · {evidence.length}</h2>{evidence.length?evidence.map((e,i)=><p key={i}>{JSON.stringify(e)}</p>):<small>Доказательства не приложены.</small>}</article>
  <article className="workspace-panel"><h2>Независимая проверка · {reviews.length}</h2>{reviews.length?reviews.map((r,i)=><p key={i}>{JSON.stringify(r)}</p>):<small>Решения проверяющего отсутствуют.</small>}</article>
  <article className="workspace-panel"><h2>Решения владельца · {decisions.length}</h2>{decisions.length?decisions.map((d,i)=><p key={i}>{JSON.stringify(d)}</p>):<small>Решения владельца не зарегистрированы или недоступны этой роли.</small>}</article>
 </div>
 </section></>}
 </main>;
}
