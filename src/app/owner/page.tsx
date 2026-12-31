"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import "./owner.css";

type Panel = {
  org: string;
  users: {id:string; login:string; is_owner:boolean; pending:boolean; disabled:boolean}[];
  products: {id:string; name:string}[];
  grants: {account_id:string; product_id:string; role:string}[];
  sessions: {account_id:string; public_ref:string; expires_at:string}[];
  events: {id:string; actor:string; target:string; action:string; happened_at:string;
    previous_role:string; next_role:string; product_id:string; session_ref:string}[];
};
const roles: Record<string,string> = {none:"Без доступа",contributor:"Участник",analyst:"Аналитик",implementer:"Исполнитель",reviewer:"Проверяющий"};
const date = (s:string) => new Date(s).toLocaleString("ru-RU");

async function load(command?: object, signal?: AbortSignal): Promise<Panel> {
  const r = await fetch("/api/owner", { method:command ? "POST":"GET", signal, cache:"no-store",
    headers:{"Content-Type":"application/json"}, body:JSON.stringify(command) });
  if (!r.ok) throw Error(r.status === 401 || r.status === 403 ?
    "Проверьте права владельца и актуальность данных." : "Сервис недоступен.");
  return r.json();
}

export default function Owner() {
  const [data,setData] = useState<Panel>();
  const [selected,select] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,notify] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    load(undefined,controller.signal).then(setData).catch(e => {
      if (!controller.signal.aborted) notify(e.message);
    });
    return () => controller.abort();
  },[]);
  const user = data?.users.find(u=>u.id===selected) ?? data?.users.find(u=>!u.is_owner) ?? data?.users[0];
  const sessions = data?.sessions.filter(s=>s.account_id===user?.id) ?? [];
  const login = (id:string) => data?.users.find(u=>u.id===id)?.login ?? id;
  async function change(command?:object) {
    setBusy(true);
    notify("");
    try {
      setData(await load(command));
      notify(command ? "Изменения сохранены" : "Данные обновлены");
    } catch (e) {
      setData(undefined);
      notify((e as Error).message);
    } finally { setBusy(false); }
  }
  return <main className="shell owner">
    <header className="topbar"><Link href="/login">← Личный кабинет</Link>
      <button disabled={busy} onClick={()=>change()}>Обновить</button></header>
    <h1>Управление доступом</h1>
    <p role="status">{message || (!data ? "Загрузка…" : "Организация · "+data.org)}</p>
    {data && user && <>
      <div className="panels">
        <section><h2>Пользователи · {data.users.length}</h2>
          {data.users.map(u=><button key={u.id} aria-pressed={user.id===u.id} disabled={busy}
            onClick={()=>{ select(u.id); notify(""); }}>{u.login}
            <small>{u.disabled?"Заблокирован":u.pending?"Ожидает активации":u.is_owner?"Владелец":"Сотрудник"}</small></button>)}
        </section>
        <section key={user.id}><h2>{user.login}</h2>
          {user.is_owner ? <p>Права владельца защищены от изменений.</p> :
          <><h3>Роли по продуктам</h3>
            {!data.products.length && <p>В организации пока нет продуктов.</p>}
            {data.products.map(p=>{
              const role = data.grants.find(g=>g.product_id===p.id && g.account_id===user.id)?.role ?? "none";
              return <form key={p.id+role} onSubmit={event=>{
                event.preventDefault();
                const value = new FormData(event.currentTarget).get("role");
                if (value !== role && confirm("Изменить доступ для "+user.login+" к продукту «"+p.name+"»?"))
                  void change({action:"role",target:user.id,product:p.id,role:value});
              }}>
                <label>{p.name}<select name="role" defaultValue={role} disabled={busy}>
                  {Object.entries(roles).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                </select></label><button disabled={busy}>Применить</button>
              </form>;
            })}</>}
          <h3>Активные сессии · {sessions.length}</h3>
          {sessions.map(s=><div className="device" key={s.public_ref}>
            <span>№ {s.public_ref.slice(0,8)} · до {date(s.expires_at)}</span>
            {!user.is_owner && <button disabled={busy} onClick={()=>{
              if (confirm("Завершить сессию "+user.login+"?")) void change({action:"revoke",target:user.id,ref:s.public_ref});
            }}>Завершить</button>}</div>)}
        </section>
      </div>
      <section><h2>Журнал действий</h2>
        {!data.events.length && <p>Изменений пока нет.</p>}
        {data.events.map(e=><article key={e.id}>
          <small>{date(e.happened_at)} · {login(e.actor)} → {login(e.target)}</small>
          {e.action==="role" ? (data.products.find(p=>p.id===e.product_id)?.name ?? e.product_id)+" · "+
            roles[e.previous_role ?? "none"]+" → "+roles[e.next_role ?? "none"] : "Завершена сессия № "+e.session_ref.slice(0,8)}
        </article>)}
      </section>
    </>}
  </main>;
}
