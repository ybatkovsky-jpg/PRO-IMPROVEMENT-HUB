"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import "../workspace.css";

type Session={organizationId:string;organizationRole?:string;productGrants:{productId:string;role:string}[]};
type Product={id:string;name:string;is_active:boolean};
type OwnerData={products:Product[]};

export default function WorkspacePage(){
  const [session,setSession]=useState<Session>();
  const [products,setProducts]=useState<Product[]>([]);
  const [selected,setSelected]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const response=await fetch("/api/session",{cache:"no-store",signal:controller.signal});
        if(response.status===401){location.assign("/login");return;}
        if(!response.ok)throw Error("Не удалось проверить сессию.");
        const data:Session=await response.json();
        if(controller.signal.aborted)return;
        setSession(data);
        const grants=data.productGrants??[];
        if(data.organizationRole==="owner"){
          const owner=await fetch("/api/owner",{cache:"no-store",signal:controller.signal});
          if(owner.ok){
            const panel:OwnerData=await owner.json();
            if(!controller.signal.aborted)setProducts(panel.products.filter(p=>p.is_active));
          }else if(!controller.signal.aborted)setProducts(grants.map(g=>({id:g.productId,name:"Продукт "+g.productId.slice(0,8),is_active:true})));
        }else setProducts(grants.map(g=>({id:g.productId,name:"Продукт "+g.productId.slice(0,8),is_active:true})));
      }catch(e){if(!controller.signal.aborted)setError((e as Error).message||"Сервис недоступен.");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return ()=>controller.abort();
  },[]);
  const product=products.find(p=>p.id===selected)??products[0];
  return <main className="workspace-shell">
    <header className="workspace-topbar">
      <Link href="/" className="brand"><span className="brand-mark">P</span>PRO IMPROVEMENT HUB</Link>
      <div className="workspace-user"><span>{session?.organizationRole==="owner"?"Владелец":"Рабочее пространство"}</span><Link href="/login">Сессия</Link></div>
    </header>
    <section className="workspace-hero">
      <p className="eyebrow">OPERATIONAL WORKSPACE</p>
      <h1>Рабочее пространство</h1>
      <p>Замечания, запросы на улучшение, исполнение и проверяемая история — в одном процессе.</p>
    </section>
    {loading?<p className="workspace-state" role="status">Загрузка доступа…</p>:error?<p className="workspace-error" role="alert">{error}</p>:!products.length?
      <section className="workspace-empty"><h2>Нет доступных продуктов</h2><p>Попросите владельца организации назначить вам доступ к продукту.</p></section>:
      <section className="workspace-content">
        <label className="product-select">Продукт
          <select value={product?.id??""} onChange={e=>setSelected(e.target.value)}>
            {products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {product&&<div className="workspace-grid">
          <Link className="workspace-card" href={"/feedback?productId="+encodeURIComponent(product.id)}>
            <span className="workspace-card-index">01</span><h2>Обратная связь</h2><p>Входящие замечания и наблюдения. Сохраняется исходный текст и источник.</p><span className="workspace-card-link">Открыть inbox →</span>
          </Link>
          <Link className="workspace-card" href={"/requests?productId="+encodeURIComponent(product.id)}>
            <span className="workspace-card-index">02</span><h2>Запросы</h2><p>Проблемы, ожидаемый результат, приоритет и жизненный цикл запроса.</p><span className="workspace-card-link">Открыть запросы →</span>
          </Link>
          <Link className="workspace-card" href={"/board?productId="+encodeURIComponent(product.id)}>
            <span className="workspace-card-index">03</span><h2>Доска исполнения</h2><p>Рабочие задачи по запросам. Статус каждой задачи отделён от статуса запроса.</p><span className="workspace-card-link">Открыть доску →</span>
          </Link>
          {(session?.organizationRole==="owner"||session?.productGrants.some(g=>g.productId===product.id&&g.role==="reviewer"))&&<Link className="workspace-card" href={"/audit?productId="+encodeURIComponent(product.id)}>
            <span className="workspace-card-index">04</span><h2>История</h2><p>Журнал действий продукта. Только чтение, без изменения записей.</p><span className="workspace-card-link">Открыть журнал →</span>
          </Link>}
          {session?.organizationRole==="owner"&&<Link className="workspace-card" href="/owner">
            <span className="workspace-card-index">05</span><h2>Доступы и продукты</h2><p>Участники организации, роли, сессии и настройки продуктов.</p><span className="workspace-card-link">Управление →</span>
          </Link>}
        </div>}
      </section>}
    <footer className="workspace-footer"><span>PRO IMPROVEMENT HUB</span><span>SESSION-BOUND · PRODUCT-SCOPED · AUDITABLE</span></footer>
  </main>;
}
