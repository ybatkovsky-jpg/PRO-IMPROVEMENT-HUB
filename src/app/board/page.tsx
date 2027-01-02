"use client";

import {fetchAll} from "../fetch-all";
import Link from "next/link";
import {useEffect,useState} from "react";
import "../workspace.css";
type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type RequestItem={id:string;request_key:string;title:string;status:string;version:number};
type WorkItem={id:string;request_id:string;title:string;description:string;role:string;assignee_id:string|null;implementer_id:string|null;status:string;version:number};
const requestStatus:Record<string,string>={DRAFT:"Черновик",TRIAGE:"Первичная оценка",ANALYSIS:"Анализ",OWNER_REVIEW:"На рассмотрении",APPROVED:"Одобрен",PLANNED:"Запланирован",IMPLEMENTING:"В работе",TECHNICAL_VERIFICATION:"Техническая проверка",INDEPENDENT_REVIEW:"Независимая проверка",OWNER_ACCEPTANCE:"Приёмка владельцем",ACCEPTED:"Принят",CLOSED:"Закрыт",REJECTED:"Отклонён",BLOCKED:"Заблокирован",DEFERRED:"Отложен"};
export default function BoardPage(){
 const [productId,setProductId]=useState("");const [requests,setRequests]=useState<RequestItem[]>([]);const [items,setItems]=useState<WorkItem[]>([]);
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 async function load(id:string){
  const r=await fetchAll("/api/v1/requests?productId="+encodeURIComponent(id),{cache:"no-store"});if(r.status===401){location.assign("/login");return;}if(!r.ok)throw Error("Не удалось загрузить запросы.");
  const data=(await r.json()).data?.items??[];setRequests(data);
  const groups:WorkItem[][]=[];
  for(let start=0;start<data.length;start+=6){
   groups.push(...await Promise.all(data.slice(start,start+6).map(async(request:RequestItem)=>{const response=await fetchAll("/api/v1/requests/"+request.id+"/work-items",{cache:"no-store"});if(!response.ok)throw Error("Не удалось загрузить задачи запроса "+request.request_key);return (await response.json()).data?.items??[];})));
  }
  setItems(groups.flat());
 }
 useEffect(()=>{const controller=new AbortController();void(async()=>{try{const r=await fetch("/api/session",{cache:"no-store",signal:controller.signal});if(r.status===401){location.assign("/login");return;}if(!r.ok)throw Error("Сессия недоступна.");const s:Session=await r.json();const requested=new URLSearchParams(location.search).get("productId");let grants=s.productGrants;if(s.organizationRole==="owner"){const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});if(owner.ok){const panel=await owner.json();grants=panel.products.filter((p:{is_active:boolean})=>p.is_active).map((p:{id:string})=>({productId:p.id,role:"owner"}));}}const id=grants.find(x=>x.productId===requested)?.productId??grants[0]?.productId;if(!id)throw Error("Продукт не назначен.");setProductId(id);await load(id);}catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}finally{if(!controller.signal.aborted)setLoading(false);}})();return()=>controller.abort();},[]);
 const requestsById=new Map(requests.map(r=>[r.id,r]));
 const columns=["TODO","READY","IN_PROGRESS","REVIEW","DONE","BLOCKED","CANCELLED"].filter(status=>items.some(item=>item.status===status));
 const labels:Record<string,string>={TODO:"К выполнению",CANCELLED:"Отменено",READY:"Готово к работе",IN_PROGRESS:"В работе",REVIEW:"На проверке",DONE:"Завершено",BLOCKED:"Заблокировано"};
 return <main className="workspace-shell"><header className="workspace-topbar"><Link href="/workspace">← Рабочее пространство</Link><Link href={"/requests?productId="+encodeURIComponent(productId)}>Запросы →</Link></header>
 <section className="workspace-hero compact"><p className="eyebrow">EXECUTION BOARD</p><h1>Доска исполнения</h1><p>Состояние запроса и состояние каждой рабочей задачи показаны отдельно.</p></section>
 <section className="workspace-content"><div className="workspace-board-meta"><span>{requests.length} запросов</span><span>{items.length} рабочих задач</span><button className="workspace-secondary" disabled={loading} onClick={()=>{setLoading(true);void load(productId).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Обновить</button></div>
 {loading?<p className="workspace-state">Загрузка доски…</p>:error?<p className="workspace-error" role="alert">{error}</p>:!items.length?<div className="workspace-empty"><h2>Рабочих задач пока нет</h2><p>Задачи появляются после одобрения требования и создания задачи владельцем.</p></div>:
 <div className="workspace-board">{columns.map(status=><section className="workspace-column" key={status}><h2>{labels[status]}</h2><span className="workspace-count">{items.filter(i=>i.status===status).length}</span>{items.filter(i=>i.status===status).map(item=>{const request=requestsById.get(item.request_id);return <article className="workspace-task" key={item.id}><span>{request?.request_key??"Запрос"}</span><h3>{item.title}</h3><p>{item.description}</p><div className="workspace-row-meta"><span>{requestStatus[request?.status??""]??request?.status??"—"}</span><span>Задача {item.status} · v{item.version}</span></div><small>{item.role} · {item.implementer_id?"Исполнитель назначен":"Исполнитель не назначен"}</small><Link href={"/requests/"+item.request_id}>Открыть запрос →</Link></article>;})}</section>)}</div>}
 </section></main>;
}
