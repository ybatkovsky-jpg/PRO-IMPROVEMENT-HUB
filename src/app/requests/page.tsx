"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import "../workspace.css";

type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type RequestItem={id:string;request_key:string;title:string;problem:string;desired_outcome:string;priority:string;status:string;version:number;created_at:string;updated_at:string};
const statusLabels:Record<string,string>={DRAFT:"Черновик",TRIAGE:"Первичная оценка",ANALYSIS:"Анализ",NEEDS_CLARIFICATION:"Нужно уточнение",READY_FOR_SPECIFICATION:"Готов к спецификации",OWNER_REVIEW:"На рассмотрении владельца",APPROVED:"Одобрен",PLANNED:"Запланирован",IMPLEMENTING:"В работе",TECHNICAL_VERIFICATION:"Техническая проверка",INDEPENDENT_REVIEW:"Независимая проверка",OWNER_ACCEPTANCE:"Приёмка владельцем",ACCEPTED:"Принят",CLOSED:"Закрыт",REJECTED:"Отклонён",DUPLICATE:"Дубликат",DEFERRED:"Отложен",BLOCKED:"Заблокирован",RETURNED_FOR_REWORK:"Возвращён на доработку",CANCELLED:"Отменён"};
const date=(value:string)=>new Date(value).toLocaleString("ru-RU");

export default function RequestsPage(){
  const [productId,setProductId]=useState("");const [items,setItems]=useState<RequestItem[]>([]);const [canDraft,setCanDraft]=useState(false);
  const [title,setTitle]=useState("");const [problem,setProblem]=useState("");const [outcome,setOutcome]=useState("");const [priority,setPriority]=useState("NORMAL");
  const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
  async function load(id:string){
    const response=await fetch("/api/v1/requests?productId="+encodeURIComponent(id),{cache:"no-store"});
    if(response.status===401){location.assign("/login");return;}
    if(!response.ok)throw Error(response.status===403?"Нет прав на просмотр запросов.":"Не удалось загрузить запросы.");
    const body=(await response.json()).data;setItems(body.items??[]);
  }
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{try{
      const r=await fetch("/api/session",{cache:"no-store",signal:controller.signal});
      if(r.status===401){location.assign("/login");return;}if(!r.ok)throw Error("Сессия недоступна.");
      const session:Session=await r.json();const requested=new URLSearchParams(location.search).get("productId");
      let grants=session.productGrants;
      if(session.organizationRole==="owner"){const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});if(owner.ok){const panel=await owner.json();grants=panel.products.filter((p:{is_active:boolean})=>p.is_active).map((p:{id:string})=>({productId:p.id,role:"owner"}));}}
      const grant=grants.find(x=>x.productId===requested)??grants[0];const id=grant?.productId;
      if(!id)throw Error("Для вашей учётной записи не назначен продукт.");
      if(!controller.signal.aborted){setProductId(id);setCanDraft(session.organizationRole==="owner"||grant.role==="analyst");await load(id);}
    }catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}
    finally{if(!controller.signal.aborted)setLoading(false);}})();
    return ()=>controller.abort();
  },[]);
  async function submit(event:FormEvent){
    event.preventDefault();if(!productId)return;setBusy(true);setError("");setNotice("");
    const requestKey="WEB-"+Date.now().toString(36).toUpperCase();
    try{
      const response=await fetch("/api/v1/requests?productId="+encodeURIComponent(productId),{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
        body:JSON.stringify({requestKey,title,problem,desiredOutcome:outcome,priority})
      });
      if(!response.ok)throw Error(response.status===403?"Роль не позволяет создавать запросы.":response.status===409?"Запрос конфликтует с существующей записью.":"Не удалось создать запрос.");
      setTitle("");setProblem("");setOutcome("");setNotice("Запрос создан как черновик.");await load(productId);
    }catch(e){setError((e as Error).message||"Сервис недоступен.");}
    finally{setBusy(false);}
  }
  return <main className="workspace-shell">
    <header className="workspace-topbar"><Link href="/workspace">← Рабочее пространство</Link><Link href={"/feedback?productId="+encodeURIComponent(productId)}>Обратная связь →</Link></header>
    <section className="workspace-hero compact"><p className="eyebrow">IMPROVEMENT REQUESTS</p><h1>Запросы на улучшение</h1><p>Статус запроса отражает решение по изменению. Он не подменяет статус отдельных задач исполнения.</p></section>
    <section className="workspace-content">
      {canDraft&&<form className="workspace-form" onSubmit={submit}>
        <div className="workspace-form-heading"><div><p className="eyebrow">NEW REQUEST</p><h2>Создать запрос</h2></div><span className="workspace-count">Черновик</span></div>
        <label>Название<input value={title} onChange={e=>setTitle(e.target.value)} minLength={2} maxLength={200} required placeholder="Краткое название"/></label>
        <label>Проблема<textarea value={problem} onChange={e=>setProblem(e.target.value)} minLength={5} maxLength={6000} required placeholder="Что происходит сейчас?"/></label>
        <label>Ожидаемый результат<textarea value={outcome} onChange={e=>setOutcome(e.target.value)} minLength={5} maxLength={6000} required placeholder="Какой результат требуется?"/></label>
        <label>Приоритет<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="LOW">Низкий</option><option value="NORMAL">Обычный</option><option value="HIGH">Высокий</option><option value="CRITICAL">Критический</option></select></label>
        <div className="workspace-form-actions"><span>Ключ формируется автоматически</span><button disabled={busy}>{busy?"Сохранение…":"Создать черновик"}</button></div>
        {notice&&<p className="workspace-success" role="status">{notice}</p>}{error&&<p className="workspace-error" role="alert">{error}</p>}
      </form>}
      {!canDraft&&<p className="workspace-state">Создание запросов доступно владельцу организации и аналитику. Вы можете просматривать запросы продукта.</p>}
      <div className="workspace-list-heading"><h2>Реестр запросов</h2><button className="workspace-secondary" disabled={loading||busy} onClick={()=>{setLoading(true);void load(productId).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Обновить</button></div>
      {loading?<p className="workspace-state">Загрузка…</p>:!items.length?<div className="workspace-empty"><h3>Запросов пока нет</h3><p>Создайте первый запрос на улучшение.</p></div>:
        <div className="workspace-list">{items.map(item=><Link className="workspace-row workspace-request-row" href={"/requests/"+item.id} key={item.id}>
          <div className="workspace-row-meta"><span>{item.request_key}</span><time>{date(item.updated_at)}</time></div>
          <h3>{item.title}</h3><p>{item.problem}</p>
          <div className="workspace-row-meta"><span className="workspace-pill">{statusLabels[item.status]??item.status}</span><span>{item.priority} · v{item.version}</span></div>
        </Link>)}</div>}
    </section>
  </main>;
}
