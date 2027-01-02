"use client";
import {useEffect,useRef,useState} from "react";
import {decodeHistoryPage,historyHttpError,type HistoryItem} from "./repository-history-model";
type Product={id:string;name:string;is_active:boolean};
type State={kind:"idle"}|{kind:"loading"}|{kind:"error";message:string}|{kind:"ready"};
const limit=2;
export default function RepositoryHistory({product}:{product:Product}){
 const [state,setState]=useState<State>({kind:"idle"}),[items,setItems]=useState<HistoryItem[]>([]);
 const [cursor,setCursor]=useState<number|null>(null),[busy,setBusy]=useState(false);
 const controller=useRef<AbortController|null>(null),lock=useRef(false),generation=useRef(0);
 useEffect(()=>()=>{generation.current++;controller.current?.abort();},[]);
 async function load(before:number|null,append:boolean){
  if(lock.current)return;lock.current=true;controller.current?.abort();
  const c=new AbortController();controller.current=c;const g=++generation.current;
  setBusy(true);setState(append?{kind:"ready"}:{kind:"loading"});
  try{
   const u="/api/v1/products/"+encodeURIComponent(product.id)+"/repository/history?limit="+limit+(before===null?"":"&beforeVersion="+before);
   const r=await fetch(u,{method:"GET",cache:"no-store",signal:c.signal,headers:{Accept:"application/json"}});
   if(!r.ok)throw Error(historyHttpError(r.status));
   const page=decodeHistoryPage(await r.json(),product.id);if(!page)throw Error("Получена некорректная история. Просмотр заблокирован.");
   if(append&&(before===null||page.items.some(item=>item.version>=before)||
      page.items.some(item=>items.some(existing=>existing.version===item.version))))
     throw Error("Нарушен порядок или обнаружен повтор версии истории. Просмотр остановлен.");
   if(c.signal.aborted||g!==generation.current)return;
   setItems(append?[...items,...page.items]:page.items);setCursor(page.nextBeforeVersion);setState({kind:"ready"});
  }catch(e){if(!c.signal.aborted&&g===generation.current)setState({kind:"error",message:e instanceof Error?e.message:"Не удалось загрузить историю."});}
  finally{if(g===generation.current){lock.current=false;setBusy(false);}}
 }
 function open(){setItems([]);setCursor(null);void load(null,false);}
 return <div className="repository-history" aria-label={"История привязок "+product.name}>
  <p className="repository-history-warning" role="note">Исторические записи — только сведения о прошлых событиях. Они не подтверждают текущую привязку, не дают доступ к GitHub и не разрешают восстановление или запуск.</p>
  {state.kind==="idle"&&<button type="button" onClick={open} disabled={busy}>Показать историю</button>}
  {state.kind==="loading"&&<p role="status">Загрузка истории…</p>}
  {state.kind==="error"&&<div>
   <p role="alert">{state.message}</p>
   {items.map(x=><article className="repository-history-item" key={x.version}>
    <strong>Версия {x.version} · {x.event==="CONFIRMED"?"Подтверждение":"Отзыв"}</strong>
    {x.repositoryUrl&&<p>Репозиторий: <span>{x.repositoryUrl}</span></p>}
    {x.allowedBranches.length>0&&<p>Разрешённые ветки: {x.allowedBranches.join(", ")}</p>}
    <small>Историческая запись · не является текущей настройкой</small>
   </article>)}
   <button type="button" onClick={()=>void load(items.length?cursor:null,items.length>0)} disabled={busy}>Повторить загрузку</button>
  </div>}
  {state.kind==="ready"&&<>
   <p role="status">{items.length?"Записей: "+items.length:"История пуста."}</p>
   {items.map(x=><article className="repository-history-item" key={x.version}>
    <strong>Версия {x.version} · {x.event==="CONFIRMED"?"Подтверждение":"Отзыв"}</strong>
    {x.repositoryUrl&&<p>Репозиторий: <span>{x.repositoryUrl}</span></p>}
    {x.allowedBranches.length>0&&<p>Разрешённые ветки: {x.allowedBranches.join(", ")}</p>}
    <p>Кто: {x.confirmedBy??"Не указан"} · Когда: {x.confirmedAt?new Date(x.confirmedAt).toLocaleString("ru-RU"):"Не указано"}</p>
    <small>Историческая запись · не является текущей настройкой</small>
   </article>)}
   {cursor!==null&&<button type="button" onClick={()=>void load(cursor,true)} disabled={busy}>Загрузить ещё</button>}
   <button type="button" onClick={open} disabled={busy}>Обновить историю</button>
  </>}
 </div>;
}