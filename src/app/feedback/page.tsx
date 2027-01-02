"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import "../workspace.css";
import { fetchAll } from "@/app/fetch-all";
import { checkSession, useIntakePost } from "@/app/feedback/intake";

type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type Feedback={id:string;source_type:string;original_text:string;created_at:string;source_metadata:Record<string,unknown>};
const sourceLabels:Record<string,string>={MANUAL:"Вручную",WEB:"Сайт",EMAIL:"Почта",IMPORT:"Импорт",INTEGRATION:"Интеграция"};
const date=(value:string)=>new Date(value).toLocaleString("ru-RU");

export default function FeedbackPage(){
  const post=useIntakePost();
  const [productId,setProductId]=useState("");
  const [canDraft,setCanDraft]=useState(false);
  const [items,setItems]=useState<Feedback[]>([]);
  const [sourceType,setSourceType]=useState("MANUAL");
  const [originalText,setOriginalText]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  async function load(id:string){
    const response=await fetchAll("/api/v1/feedback?productId="+encodeURIComponent(id));
    checkSession(response);
    if(!response.ok)throw Error(response.status===403?"Нет прав на просмотр обратной связи.":"Не удалось загрузить обратную связь.");
    const body=(await response.json()).data;setItems(body.items??[]);
  }
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const sessionResponse=await fetch("/api/session",{cache:"no-store",signal:controller.signal});
        checkSession(sessionResponse);
        if(!sessionResponse.ok)throw Error("Сессия недоступна.");
        const session:Session=await sessionResponse.json();
        const requested=new URLSearchParams(location.search).get("productId");
        let grants=session.productGrants;
        if(session.organizationRole==="owner"){const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});checkSession(owner);if(owner.ok){const panel=await owner.json();grants=panel.products.filter((p:{is_active:boolean})=>p.is_active).map((p:{id:string})=>({productId:p.id,role:"owner"}));}}
        const grant=requested?grants.find(x=>x.productId===requested):grants[0];const id=grant?.productId;
        if(!id)throw Error("Для вашей учётной записи не назначен продукт.");
        if(!controller.signal.aborted){setProductId(id);setCanDraft(session.organizationRole==="owner"||grant.role==="analyst");await load(id);}
      }catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return ()=>controller.abort();
  },[]);
  async function submit(event:FormEvent){
    event.preventDefault();if(busy||!productId||!originalText.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      await post("/api/v1/feedback?productId="+encodeURIComponent(productId),
        {sourceType,originalText:originalText.trim(),sourceMetadata:{channel:"browser-workspace"}},
        "Конфликт сохранения. Обновите список.");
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
        <label>Источник<select disabled={!productId||busy} value={sourceType} onChange={e=>setSourceType(e.target.value)}><option value="MANUAL">Вручную</option><option value="WEB">Сайт</option><option value="EMAIL">Почта</option><option value="IMPORT">Импорт</option><option value="INTEGRATION">Интеграция</option></select></label>
        <label>Исходный текст<textarea disabled={!productId||busy} value={originalText} onChange={e=>setOriginalText(e.target.value)} minLength={1} maxLength={10000} required placeholder="Опишите наблюдение, проблему или предложение…"/></label>
        <div className="workspace-form-actions"><span>{originalText.length}/10000</span><button disabled={!productId||busy||!originalText.trim()}>{busy?"Сохранение…":"Сохранить замечание"}</button></div>
        {notice&&<p className="workspace-success" role="status">{notice}</p>}
        {error&&<p className="workspace-error" role="alert">{error}</p>}
      </form>
      <div className="workspace-list-heading"><h2>Входящие</h2><button className="workspace-secondary" disabled={loading||busy} onClick={()=>{if(!productId){location.reload();return;}setError("");setLoading(true);void load(productId).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Обновить</button></div>
      {loading?<p className="workspace-state">Загрузка…</p>:error&&!items.length?<p className="workspace-error">{error}</p>:!items.length?<div className="workspace-empty"><h3>Пока нет замечаний</h3><p>Первая запись появится после сохранения.</p></div>:
        <div className="workspace-list">{items.map(item=><article className="workspace-row" key={item.id}>
          <div className="workspace-row-meta"><span>{sourceLabels[item.source_type]??item.source_type}</span><time>{date(item.created_at)}</time></div>
          <p>{item.original_text}</p><div className="workspace-row-meta"><small>ID: {item.id}</small>
            <Link href={"/requests?productId="+encodeURIComponent(productId)+"&feedbackId="+item.id}>
              {canDraft?"Связать с запросом":"Связанные запросы"}
            </Link>
          </div>
        </article>)}</div>}
    </section>
  </main>;
}
