"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import "./owner.css";

type User = {id:string;login:string;is_owner:boolean;pending:boolean;protected_access:boolean;disabled:boolean};
type Product = {id:string;name:string;is_active:boolean;updated_at:string};
type Panel = {
  org:string; organization:{id:string;name:string};
  users:User[]; products:Product[];
  repositories:{product_id:string;version:number;status:string;owner:string|null;repository:string|null;allowed_branches:string[];actor_id:string;confirmed_at:string}[];
  grants:{account_id:string;product_id:string;role:string}[];
  sessions:{account_id:string;public_ref:string;expires_at:string}[];
  events:{id:string;actor:string;target:string;actor_login:string|null;target_login:string|null;
    action:string;happened_at:string;previous_role:string|null;next_role:string|null;
    product_id:string|null;session_ref:string|null;details:Record<string,string>}[];
  invite:{login:string;token:string}|null;
};
const roles:Record<string,string>={none:"Без доступа",contributor:"Участник",analyst:"Аналитик",implementer:"Исполнитель",reviewer:"Проверяющий"};
const labels:Record<string,string>={role:"Изменение роли",revoke:"Отзыв сессии",org_update:"Изменение организации",
  product_create:"Создание продукта",product_update:"Изменение продукта",product_archive:"Архивация продукта",
  product_activate:"Восстановление продукта",invite:"Приглашение",invite_cancel:"Отмена приглашения",member_remove:"Удаление участника"};
const date=(s:string)=>new Date(s).toLocaleString("ru-RU");

async function load(command?:object,signal?:AbortSignal):Promise<Panel>{
  const r=await fetch("/api/owner",{method:command?"POST":"GET",signal,cache:"no-store",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(command)});
  if(!r.ok)throw Error(r.status===401||r.status===403?"Нет прав владельца или сессия завершена.":"Сервис недоступен.");
  return r.json();
}

export default function Owner(){
  const [data,setData]=useState<Panel>();
  const [selected,select]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,notify]=useState("");
  const [issued,setIssued]=useState<Panel["invite"]>(null);
  useEffect(()=>{
    const controller=new AbortController();
    load(undefined,controller.signal).then(setData).catch(e=>{if(!controller.signal.aborted)notify(e.message);});
    return ()=>controller.abort();
  },[]);
  const user=data?.users.find(u=>u.id===selected)??data?.users.find(u=>!u.is_owner)??data?.users[0];
  const sessions=data?.sessions.filter(s=>s.account_id===user?.id)??[];
  async function change(command?:object){
    setBusy(true);setIssued(null);notify("");
    try{
      const result=await load(command);
      setData(result);
      if(result.invite)setIssued(result.invite);
      notify(command?"Изменения сохранены":"Данные обновлены");
    }catch(e){notify((e as Error).message);}
    finally{setBusy(false);}
  }
  return <main className="shell owner">
    <header className="topbar"><Link href="/login">← Личный кабинет</Link><button disabled={busy} onClick={()=>change()}>Обновить</button></header>
    <h1>Управление организацией</h1>
    <p role="status">{message||(!data?"Загрузка…":"Настройки и участники организации")}</p>
    {data&&<>
      <section>
        <h2>Организация</h2>
        <form onSubmit={e=>{e.preventDefault();const name=new FormData(e.currentTarget).get("name");if(name!==data.organization.name)void change({action:"org_update",name});}}>
          <label>Название<input name="name" key={data.organization.name} defaultValue={data.organization.name} maxLength={120} minLength={2} required disabled={busy}/></label>
          <button disabled={busy}>Сохранить</button>
        </form>
      </section>
      <section>
        <h2>Продукты · {data.products.length}</h2>
        <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const name=new FormData(form).get("name");void change({action:"product_create",name});form.reset();}}>
          <label>Новый продукт<input name="name" minLength={2} maxLength={80} required disabled={busy} placeholder="Например, PRO Мебель"/></label>
          <button disabled={busy}>Добавить продукт</button>
        </form>
        {data.products.map(p=><form className="admin-row" key={p.id+":"+p.name} onSubmit={e=>{e.preventDefault();const name=new FormData(e.currentTarget).get("name");if(name!==p.name)void change({action:"product_update",product:p.id,name});}}>
          <label>{p.is_active?"Активен":"Архив"}<input name="name" defaultValue={p.name} maxLength={80} minLength={2} required disabled={busy||!p.is_active}/></label>
          {p.is_active&&<button disabled={busy}>Переименовать</button>}
          <button type="button" disabled={busy} onClick={()=>{if(!p.is_active||confirm("Архивация удалит все роли продукта. После восстановления их придётся назначить заново. Продолжить?"))void change({action:p.is_active?"product_archive":"product_activate",product:p.id})}}>{p.is_active?"В архив":"Восстановить"}</button>
        </form>)}
      </section>
      <section>
        <h2>Репозитории продуктов</h2>
        <p className="hint">Только локальная регистрация метаданных. GitHub не подключается; запуск агента и операции с ветками не разрешаются.</p>
        {data.products.filter(p=>p.is_active).map(p=>{
          const binding=data.repositories.find(r=>r.product_id===p.id);
          const version=binding?.version??0;
          return <article key={p.id+":"+version}>
            <h3>{p.name}</h3>
            <p>{binding?.status==="CONFIRMED"?"Подтверждён · версия "+version:"Не настроен · версия "+version}</p>
            <form onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);
              const owner=String(fields.get("repoOwner")??"");
              const repository=String(fields.get("repoName")??"");
              const allowedBranches=String(fields.get("branches")??"").split("\n").map(v=>v.trim()).filter(Boolean);
              if(confirm("Подтвердить привязку "+p.name+" → "+owner+"/"+repository+"; ветки: "+allowedBranches.join(", ")+"?"))
                void change({action:"repository_confirm",product:p.id,expectedVersion:version,confirmation:"CONFIRM_REPOSITORY_BINDING",owner,repository,allowedBranches});
            }}>
              <label>Владелец репозитория<input name="repoOwner" defaultValue={binding?.owner??""} maxLength={39} required disabled={busy}/></label>
              <label>Имя репозитория<input name="repoName" defaultValue={binding?.repository??""} maxLength={100} required disabled={busy}/></label>
              <label>Разрешённые ветки (одна строка — одна ветка)<textarea name="branches" defaultValue={binding?.allowed_branches.join("\n")??""} maxLength={2420} required disabled={busy}/></label>
              <button disabled={busy}>Подтвердить привязку</button>
              {binding?.status==="CONFIRMED"&&<button type="button" disabled={busy} onClick={()=>{
                if(confirm("Отозвать привязку "+p.name+"?"))void change({action:"repository_revoke",product:p.id,expectedVersion:version,confirmation:"REVOKE_REPOSITORY_BINDING"});
              }}>Отозвать привязку</button>}
            </form>
          </article>;
        })}
      </section>
      <div className="admin-grid">
        <section>
          <h2>Участники · {data.users.length}</h2>
          <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const login=new FormData(form).get("login");void change({action:"invite",login});form.reset();}}>
            <label>Логин нового сотрудника<input name="login" autoComplete="off" minLength={2} maxLength={100} pattern="[a-zA-Z0-9._@+-]+" required disabled={busy} placeholder="employee@example.com"/></label>
            <button disabled={busy}>Создать приглашение</button>
          </form>
          <p className="hint">Ссылка/код активации действует 15 минут. Передайте его сотруднику по защищённому каналу.</p>
          {data.users.map(u=><button className="member" key={u.id} aria-pressed={user?.id===u.id} disabled={busy} onClick={()=>{select(u.id);setIssued(null);}}>
            {u.login}<small>{u.is_owner?"Владелец":u.disabled?"Заблокирован":u.protected_access?"Настройка доступа":u.pending?"Ожидает активации":"Сотрудник"}</small>
          </button>)}
        </section>
        <section>
          <h2>{user?.login??"Участник"}</h2>
          {user?.is_owner?<p>Права владельца защищены от изменений.</p>:user&&<>
            <h3>Роли по продуктам</h3>
            {data.products.filter(p=>p.is_active).map(p=>{
              const role=data.grants.find(g=>g.product_id===p.id&&g.account_id===user.id)?.role??"none";
              return <form className="admin-row" key={user.id+p.id+role} onSubmit={e=>{e.preventDefault();const value=new FormData(e.currentTarget).get("role");if(value!==role&&confirm("Изменить доступ для "+user.login+" к "+p.name+"?"))void change({action:"role",target:user.id,product:p.id,role:value});}}>
                <label>{p.name}<select name="role" defaultValue={role} disabled={busy}>{Object.entries(roles).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button disabled={busy}>Применить</button>
              </form>;
            })}
            <h3>Активные сессии · {sessions.length}</h3>
            {sessions.map(s=><div className="device" key={s.public_ref}><span>№ {s.public_ref.slice(0,8)} · до {date(s.expires_at)}</span><button disabled={busy} onClick={()=>{if(confirm("Завершить сессию "+user.login+"?"))void change({action:"revoke",target:user.id,ref:s.public_ref});}}>Завершить</button></div>)}
            {user.protected_access?<p>До завершения настройки доступа удаление участника заблокировано.</p>:user.pending?<button disabled={busy} onClick={()=>{if(confirm("Отменить приглашение "+user.login+"?"))void change({action:"invite_cancel",target:user.id});}}>Отменить приглашение</button>
              :<button disabled={busy} onClick={()=>{if(confirm("Удалить участника "+user.login+" из этой организации? Его сессии и права в этой организации будут отозваны."))void change({action:"member_remove",target:user.id});}}>Удалить из организации</button>}
          </>}
        </section>
      </div>
      {issued&&<section className="invite-result">
        <h2>Приглашение создано</h2><p>Логин: {issued.login}. Передайте токен сотруднику по защищённому каналу. После обновления страницы он больше не будет показан.</p>
        <code>{issued.token}</code><button onClick={()=>navigator.clipboard.writeText(issued.token)}>Скопировать токен</button>
        <button type="button" onClick={()=>setIssued(null)}>Скрыть токен</button>
      </section>}
      <section><h2>Журнал действий · последние {data.events.length}</h2>
        {data.events.map(e=><article key={e.id}>
          <small>{date(e.happened_at)} · {e.actor_login??e.actor} → {e.target_login??e.details?.login??e.target}</small>
          <strong>{labels[e.action]??e.action}</strong>
          {e.action==="role"?<p>{data.products.find(p=>p.id===e.product_id)?.name??e.product_id} · {roles[e.previous_role??"none"]} → {roles[e.next_role??"none"]}</p>
            :e.details&&<p>{e.details.before?e.details.before+" → "+e.details.after:e.details.name??e.details.login??""}</p>}
        </article>)}
      </section>
    </>}
  </main>;
}
