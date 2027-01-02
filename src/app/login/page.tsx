"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type Setup = { secret: string; ticket: string; login: string; organizationId: string };
type Actor = { organizationId: string; organizationRole?: string; productGrants: unknown[] };

export default function Login() {
  const [mode, setMode] = useState<"login" | "start" | "finish">("login");
  const [setup, setSetup] = useState<Setup>();
  const [login, setLogin] = useState("");
  const [org, setOrg] = useState("");
  const [actor, setActor] = useState<Actor>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");

  async function current() {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (response.ok) setActor(await response.json());
    else if (response.status !== 401) throw Error();
    return response.ok;
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetch("/api/session", { cache: "no-store", signal }).then(async response => {
      if (response.status === 401) return;
      if (!response.ok) throw Error();
      const session = await response.json();
      if (!signal.aborted) setActor(session);
    }).catch(() => {
      if (!signal.aborted) setMessage("Сервис входа недоступен.");
    }).finally(() => {
      if (!signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch(mode === "login" ? "/api/session" : "/api/access", {
        method: actor ? "DELETE" : "POST", headers: { "Content-Type": "application/json" },
        body: actor ? undefined : JSON.stringify({ ...data, action: mode, token: setup?.ticket ?? data.token }),
      });
      if (response.status >= 500) throw Error();
      if (!response.ok) {
        setMessage(mode === "login" ? "Проверьте данные и код. После пяти ошибок вход блокируется на 15 минут."
          : "Проверьте код. Если прошло 15 минут, запросите новый код у оператора.");
      } else if (actor) {
        setActor(undefined);
      } else if (mode === "start") {
        const result = await response.json();
        setSetup(result);
        setLogin(result.login);
        setOrg(result.organizationId);
        setMode("finish");
      } else if (mode === "finish") {
        setSetup(undefined);
        setMode("login");
        setMessage("Доступ настроен. Для входа дождитесь следующего кода в приложении.");
      } else if (!await current()) {
        setMessage("Не удалось открыть сессию. Проверьте настройки cookie.");
      }
    } catch { setMessage("Сервис недоступен. Повторите попытку позже."); }
    finally { setBusy(false); }
  }

  return <main className="access">
    <Link href="/" className="brand"><span className="brand-mark">P</span>PRO IMPROVEMENT HUB</Link>
    <section>
      <p className="eyebrow">{actor ? "СЕССИЯ АКТИВНА" : mode === "login" ? "ЛИЧНЫЙ КАБИНЕТ" : mode === "start" ? "ШАГ 1 ИЗ 2" : "ШАГ 2 ИЗ 2"}</p>
      <h1>{actor ? "Вход выполнен" : mode === "login" ? "Вход" : mode === "start" ? "Настройка доступа" : "Подключите MFA"}</h1>
      <form method="post" key={actor ? "active" : mode} onSubmit={submit}>
        {actor ? <p>Организация<br/>{actor.organizationId}<br/>{actor.organizationRole === "owner" ? "Владелец" : "Доступно продуктов — " + actor.productGrants.length}</p>
          : mode === "start" ? <>
            <p>Для первого входа или восстановления запросите у оператора одноразовый код. Он действует 15 минут. После выдачи кода восстановления прежний вход отключается.</p>
            <label>Код оператора<input required name="token" autoComplete="off" type="password" /></label>
          </> : <>
            {setup ? <>
              <p>Добавьте аккаунт {setup.login} в приложение-аутентификатор по ключу. Выберите код на основе времени. Сохраните идентификатор организации для входа.</p>
              <span>Организация</span><code>{org}</code>
              <span>Секретный ключ</span><code data-testid="seed">{setup.secret}</code>
              <p>Не передавайте ключ другим людям. Завершите настройку до закрытия страницы.</p>
            </> : <>
              <label>Организация<input required name="organizationId" defaultValue={org} placeholder="Идентификатор организации" /></label>
              <label>Логин<input required name="login" autoComplete="username" defaultValue={login} /></label>
            </>}
            <label>{setup ? "Новый пароль · от 15 символов" : "Пароль"}<input name="password" required type="password" minLength={setup ? 15 : 1} maxLength={512} autoComplete={setup ? "new-password" : "current-password"} /></label>
            <label>Код из приложения<input required name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" placeholder="000000" /></label>
          </>}
        <div role="status">{message}</div>
        <button disabled={busy}>{busy ? "Подождите…" : actor ? "Выйти" : mode === "login" ? "Войти" : mode === "start" ? "Продолжить" : "Сохранить доступ"}</button>
      </form>
      {actor && <Link href="/workspace" className="switch" style={{display:"block"}}>Рабочее пространство →</Link>}
      {actor?.organizationRole === "owner" && <Link href="/owner" className="switch" style={{display:"block"}}>Управление доступом →</Link>}
      {!actor && <button className="switch" disabled={busy} onClick={() => {
        setMode(mode === "login" ? "start" : "login"); setSetup(undefined); setMessage("");
      }}>{mode === "login" ? "Первый вход или восстановление" : "Вернуться ко входу"}</button>}
    </section>
  </main>;
}
