"use client";

import Link from "next/link";
import {useEffect,useState} from "react";
import "../workspace.css";
type Session={organizationRole?:string;productGrants:{productId:string;role:string}[]};
type Audit={id:string;actor_type:string;actor_id:string;action:string;target_type:string;target_id:string;before_digest:string|null;after_digest:string|null;reason:string|null;created_at:string};
const date=(v:string)=>new Date(v).toLocaleString("ru-RU");
export default function AuditPage(){
 const [productId,setProductId]=useState("");const [items,setItems]=useState<Audit[]>([]);const [,setCursor]=useState("");const [next,setNext]=useState<string|null>(null);
 const [action,setAction]=useState("");const [targetType,setTargetType]=useState("");const [targetId,setTargetId]=useState("");
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [allowed,setAllowed]=useState(false);
 async function load(id:string,after?:string){
  if(Boolean(targetType.trim())!==Boolean(targetId.trim()))throw Error("Укажите тип и ID объекта вместе.");
  const params=new URLSearchParams({productId:id,limit:"50"});if(action.trim())params.set("action",action.trim());if(targetType.trim()&&targetId.trim()){params.set("targetType",targetType.trim());params.set("targetId",targetId.trim());}if(after)params.set("cursor",after);
  const r=await fetch("/api/v1/audit-events?"+params.toString(),{cache:"no-store"});if(r.status===401){location.assign("/login");return;}if(!r.ok)throw Error(r.status===403?"Роль не имеет доступа к журналу аудита.":"Не удалось загрузить журнал.");
  const body=(await r.json()).data;setItems(prev=>after?[...prev,...body.items]:body.items);setNext(body.nextCursor??null);setCursor(after??"");
 }
 useEffect(()=>{const controller=new AbortController();void(async()=>{try{const r=await fetch("/api/session",{cache:"no-store",signal:controller.signal});if(r.status===401){location.assign("/login");return;}if(!r.ok)throw Error("Сессия недоступна.");const s:Session=await r.json();const requested=new URLSearchParams(location.search).get("productId");let grants=s.productGrants;if(s.organizationRole==="owner"){const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});if(owner.ok){const panel=await owner.json();grants=panel.products.filter((p:{is_active:boolean})=>p.is_active).map((p:{id:string})=>({productId:p.id,role:"owner"}));}}const grant=grants.find(x=>x.productId===requested)??grants[0];if(!grant)throw Error("Продукт не назначен.");const canRead=s.organizationRole==="owner"||grant.role==="reviewer";setAllowed(canRead);setProductId(grant.productId);if(!canRead)throw Error("Журнал доступен владельцу организации и проверяющему продукта.");await load(grant.productId);}catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}finally{if(!controller.signal.aborted)setLoading(false);}})();return()=>controller.abort();},[]);
 async function filter(){if(!productId)return;setLoading(true);setNext(null);setCursor("");setItems([]);setError("");try{await load(productId);}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 async function more(){if(!productId||!next)return;setLoading(true);setError("");try{await load(productId,next);}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 return <main className="workspace-shell"><header className="workspace-topbar"><Link href="/workspace">← Рабочее пространство</Link><Link href={"/requests?productId="+encodeURIComponent(productId)}>Запросы →</Link></header>
 <section className="workspace-hero compact"><p className="eyebrow">IMMUTABLE HISTORY</p><h1>Журнал аудита</h1><p>Только чтение. Отображаются метаданные и контрольные суммы, исходные тела запросов не раскрываются.</p></section>
 <section className="workspace-content">{allowed&&<div className="workspace-filter">
 <label>Действие<input value={action} onChange={e=>{setNext(null);setAction(e.target.value)}} placeholder="request.owner_decision"/></label>
 <label>Тип объекта<input value={targetType} onChange={e=>{setNext(null);setTargetType(e.target.value)}} placeholder="request"/></label>
 <label>ID объекта<input value={targetId} onChange={e=>{setNext(null);setTargetId(e.target.value)}} placeholder="UUID"/></label>
 <button onClick={filter} disabled={loading}>Применить фильтр</button></div>}
 {loading?<p className="workspace-state">Загрузка…</p>:error?<p className="workspace-error" role="alert">{error}</p>:!items.length?<div className="workspace-empty"><h2>Событий нет</h2><p>Для выбранного продукта и фильтра записи не найдены.</p></div>:
 <div className="workspace-list">{items.map(row=><article className="workspace-row" key={row.id}><div className="workspace-row-meta"><span>{row.action}</span><time>{date(row.created_at)}</time></div><p>{row.actor_type} · {row.target_type} · {row.target_id}</p><small>Событие {row.id} · actor {row.actor_id}</small>{row.reason&&<p>{row.reason}</p>}<div className="workspace-digests"><small>До: {row.before_digest??"—"}</small><small>После: {row.after_digest??"—"}</small></div></article>)}</div>}
 {next&&<div className="workspace-more"><button className="workspace-secondary" disabled={loading} onClick={more}>Следующая страница →</button><span>Показано событий · {items.length}</span></div>}
 </section></main>;
}
