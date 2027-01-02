"use client";
import { useEffect, useRef, useState } from "react";
import RepositoryHistory from "./repository-history";
import { decodeRegistryView, draftFromBinding, prepareRegistryCommand, type RegistryCommand, type RegistryView } from "./repository-panel-model";

type Product = { id:string; name:string; is_active:boolean };
type LoadState = {kind:"loading"} | {kind:"error";message:string} | {kind:"ready";view:RegistryView};
const emptyDraft={owner:"",repository:"",branches:""};

function RepositoryEditor({product,onBusy}:{product:Product;onBusy:(busy:boolean)=>void}) {
  const [state,setState]=useState<LoadState>({kind:"loading"});
  const [draft,setDraft]=useState(emptyDraft);
  const [pending,setPending]=useState<RegistryCommand|null>(null);
  const [message,setMessage]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const inFlight=useRef(false);
  const url="/api/v1/products/"+encodeURIComponent(product.id)+"/repository";
  useEffect(()=>{
    const controller=new AbortController();
    async function read() {
      try {
        const response=await fetch(url,{cache:"no-store",signal:controller.signal});
        if (!response.ok) throw Error(response.status===401||response.status===403?"Нет доступа к привязке.":"Не удалось загрузить привязку.");
        const view=decodeRegistryView(await response.json());
        if (!view) throw Error("Получен неподдерживаемый ответ. Изменения заблокированы.");
        if (!controller.signal.aborted) {setState({kind:"ready",view});setDraft(draftFromBinding(view.binding));}
      } catch(error) {
        if (!controller.signal.aborted) setState({kind:"error",message:error instanceof Error?error.message:"Не удалось загрузить привязку."});
      }
    }
    void read();
    return ()=>controller.abort();
  },[url,refresh]);
  function reload() {
    setPending(null);setState({kind:"loading"});setDraft(emptyDraft);setRefresh(r=>r+1);
  }
  function review(revoke=false) {
    if(state.kind!=="ready"||busy||inFlight.current) return;
    const command=prepareRegistryCommand(state.view,revoke?null:draft);
    if(!command){setMessage("Проверьте владельца, имя и список уникальных веток feature/.");return;}
    setPending(command);setMessage("");
  }
  async function submit() {
    if(!pending||state.kind!=="ready"||!state.view.managementEnabled||inFlight.current) return;
    inFlight.current=true;setBusy(true);onBusy(true);setMessage("");
    try {
      const response=await fetch(url,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(pending)});
      if(response.status===201) setMessage("Изменение принято сервером. Привязка обновляется.");
      else if(response.status===409) setMessage("Версия изменилась. После загрузки актуальной привязки проверьте её и подтвердите заново.");
      else if(response.status===403||response.status===401) setMessage("Изменение запрещено. Права и режим будут проверены заново.");
      else if(response.status===400) setMessage("Данные отклонены сервером. Проверьте поля и ветки.");
      else setMessage("Результат не подтверждён. Проверьте актуальную привязку перед повтором.");
    } catch {setMessage("Результат не подтверждён. Проверьте актуальную привязку перед повтором.");}
    finally {inFlight.current=false;setBusy(false);onBusy(false);reload();}
  }
  return <article className="repository-editor" aria-label="Привязка репозитория">
    <h3>{product.name}</h3>
    <p role="status">{message}</p>
    {state.kind==="loading"?<p>Загрузка привязки…</p>:state.kind==="error"?<>
      <p role="alert">{state.message}</p><button type="button" onClick={reload}>Повторить загрузку привязки</button>
    </>:<>
      <p data-testid="repository-binding-version">Версия: {state.view.binding.version}</p>
      <p data-testid="repository-binding-state">{state.view.binding.state==="OWNER_CONFIRMED"?"Подтверждена":"Не настроена"}</p>
      {state.view.binding.repositoryUrl&&<p>{state.view.binding.repositoryUrl}</p>}
      {state.view.binding.allowedBranches.length>0&&<ul>{state.view.binding.allowedBranches.map(branch=><li key={branch}>{branch}</li>)}</ul>}
      {!state.view.managementEnabled?<p role="alert">Изменения отключены сервером. Доступен только просмотр.</p>:<>
        <p className="hint">Только синтетические данные. Привязка не разрешает доступ к GitHub, создание веток или запуск агента.</p>
        <form onSubmit={e=>{e.preventDefault();review();}}>
          <label>Владелец репозитория<input value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value})} maxLength={39} required disabled={busy||!!pending} autoComplete="off"/></label>
          <label>Имя репозитория<input value={draft.repository} onChange={e=>setDraft({...draft,repository:e.target.value})} maxLength={100} required disabled={busy||!!pending} autoComplete="off"/></label>
          <label>Ветки feature/ (по одной на строку)<textarea value={draft.branches} onChange={e=>setDraft({...draft,branches:e.target.value})} maxLength={2420} required disabled={busy||!!pending} rows={4}/></label>
          <button disabled={busy||!!pending}>Проверить привязку</button>
          {state.view.binding.state==="OWNER_CONFIRMED"&&<button type="button" disabled={busy||!!pending} onClick={()=>review(true)}>Проверить отзыв</button>}
        </form>
        {pending&&<div className="repository-confirmation" aria-label="Подтверждение изменения">
          <h4>{pending.configuration?"Подтвердите привязку":"Подтвердите отзыв привязки"}</h4>
          <p>Продукт: {product.name} · ожидаемая версия: {pending.expectedVersion}</p>
          {pending.configuration?<><p>Репозиторий: {pending.configuration.owner}/{pending.configuration.repository}</p>
            <ul>{pending.configuration.allowedBranches.map(branch=><li key={branch}>{branch}</li>)}</ul></>:<p>Текущая привязка будет отозвана. История сохранится.</p>}
          <button type="button" onClick={()=>void submit()} disabled={busy}>Подтвердить изменение</button>
          <button type="button" onClick={()=>setPending(null)} disabled={busy}>Отмена изменения</button>
        </div>}
      </>}
      <button type="button" disabled={busy||!!pending} onClick={reload}>Обновить привязку</button>
    </>}
  </article>;
}
export default function RepositoryPanel({products}:{products:Product[]}) {
  const [selection,setSelection]=useState("");
  const [historySelection,setHistorySelection]=useState("");
  const [busy,setBusy]=useState(false);
  const active=products.filter(p=>p.is_active);
  const product=active.find(p=>p.id===selection);
  const historyProduct=products.find(p=>p.id===historySelection);
  return <section aria-label="Репозитории продуктов">
    <h2>Репозитории продуктов</h2>
    <label>Продукт для привязки<select disabled={busy} value={product?.id??""} onChange={e=>setSelection(e.target.value)}>
      <option value="">Выберите продукт</option>
      {active.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    {product&&<RepositoryEditor key={product.id} product={product} onBusy={setBusy}/>}
    <div className="repository-history-selector">
      <h3>История привязок</h3>
      <p className="hint">Исторические записи не подтверждают текущую привязку и не предоставляют доступ к репозиторию.</p>
      <label>Продукт для просмотра истории<select value={historySelection} onChange={e=>setHistorySelection(e.target.value)}>
        <option value="">Выберите продукт</option>
        {products.map(p=><option key={p.id} value={p.id}>{p.name}{p.is_active?"":" · архив"}</option>)}
      </select></label>
      {historyProduct&&<RepositoryHistory key={historyProduct.id} product={historyProduct}/>}
    </div>
  </section>;
}
