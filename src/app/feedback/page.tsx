"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import "../workspace.css";

type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type Feedback={id:string;source_type:string;original_text:string;created_at:string;source_metadata:Record<string,unknown>};
const sourceLabels:Record<string,string>={MANUAL:"Вручную",WEB:"Сайт",EMAIL:"Почта",IMPORT:"Импорт",INTEGRATION:"Интеграция"};
const date=(value:string)=>new Date(value).toLocaleString("ru-RU");

export default function FeedbackPage(){
  const [productId,setProductId]=useState("");
  const [items,setItems]=useState<Feedback[]>([]);
  const [sourceType,setSourceType]=useState("MANUAL");
  const [originalText,setOriginalText]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  async function load(id:string){
    const response=await fetch("/api/v1/feedback?productId="+encodeURIComponent(id),{cache:"no-store"});
    if(response.status===401){location.assign("/login");return;}
    if(!response.ok)throw Error(response.status===403?"Нет прав на просмотр обратной связи.":"Не удалось загрузить обратную связь.");
    const body=(await response.json()).data;setItems(body.items??[]);
  }
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const sessionResponse=await fetch("/api/session",{cache:"no-store",signal:controller.signal});
        if(sessionResponse.status===401){location.assign("/login");return;}
        if(!sessionResponse.ok)throw Error("Сессия недоступна.");
        const session:Session=await sessionResponse.json();
        const requested=new URLSearchParams(location.search).get("productId");
        let grants=session.productGrants;
        if(session.organizationRole==="owner"){const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});if(owner.ok){const panel=await owner.json();grants=panel.products.filter((p:{is_active:boolean})=>p.is_active).map((p:{id:string})=>({productId:p.id,role:"owner"}));}}
        const grant=grants.find(x=>x.productId===requested)??grants[0];const id=grant?.productId;
        if(!id)throw Error("Для вашей учётной записи не назначен продукт.");
        if(!controller.signal.aborted){setProductId(id);await load(id);}
      }catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return ()=>controller.abort();
  },[]);
  async function submit(event:FormEvent){
    event.preventDefault();if(!productId||!originalText.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/v1/feedback?productId="+encodeURIComponent(productId),{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
        body:JSON.stringify({sourceType,originalText:originalText.trim(),sourceMetadata:{channel:"browser-workspace"}})
      });
      if(!response.ok)throw Error(response.status===403?"Роль не позволяет создавать замечания.":response.status===409?"Конфликт сохранения. Обновите список.":"Не удалось сохранить замечание.");
      setOriginalText("");setNotice("Замечание сохранено.");await load(productId);
    }catch(e){setError((e as Error).message||"Сервис недоступен.");}
    finally{setBusy(false);}
  }
  return <main className="workspace-shell">
    <header className="workspace-topbar"><Link href="/workspace">← Рабочее пространство</Link><Link href={"/requests?productId="+encodeURIComponent(productId)}>Запросы →</Link></header>
    <section className="workspace-hero compact"><p className="eyebrow">FEEDBACK INBOX</p><h1>Обратная связь</h1><p>Исходные замечания фиксируются отдельно от запросов и не перезаписываются.</p></section>
    <section className="workspace-content">
      <form className="workspace-form" onSubmit={submit}>
        <div className="workspace-form-heading"><div><p className="eyebrow">NEW ITEM</p><h2>Зафиксировать замечание</h2></div><span className="workspace-count">{items.length} записей</span></div>
        <label>Источник<select value={sourceType} onChange={e=>setSourceType(e.target.value)}><option value="MANUAL">Вручную</option><option value="WEB">Сайт</option><option value="EMAIL">Почта</option><option value="IMPORT">Импорт</option><option value="INTEGRATION">Интеграция</option></select></label>
        <label>Исходный текст<textarea value={originalText} onChange={e=>setOriginalText(e.target.value)} minLength={1} maxLength={10000} required placeholder="Опишите наблюдение, проблему или предложение…"/></label>
        <div className="workspace-form-actions"><span>{originalText.length}/10000</span><button disabled={busy||!originalText.trim()}>{busy?"Сохранение…":"Сохранить замечание"}</button></div>
        {notice&&<p className="workspace-success" role="status">{notice}</p>}
        {error&&<p className="workspace-error" role="alert">{error}</p>}
      </form>
      <div className="workspace-list-heading"><h2>Входящие</h2><button className="workspace-secondary" disabled={loading||busy} onClick={()=>{setLoading(true);void load(productId).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Обновить</button></div>
      {loading?<p className="workspace-state">Загрузка…</p>:error&&!items.length?<p className="workspace-error">{error}</p>:!items.length?<div className="workspace-empty"><h3>Пока нет замечаний</h3><p>Первая запись появится после сохранения.</p></div>:
        <div className="workspace-list">{items.map(item=><article className="workspace-row" key={item.id}>
          <div className="workspace-row-meta"><span>{sourceLabels[item.source_type]??item.source_type}</span><time>{date(item.created_at)}</time></div>
          <p>{item.original_text}</p><small>ID: {item.id}</small>
        </article>)}</div>}
    </section>
  </main>;
}
