import { useRef } from "react";

export function checkSession(response: Response) {
  if (response.status === 401) {
    location.replace("/login");
    throw Error("Сессия истекла. Войдите снова.");
  }
}

// Keep one immutable attempt per form while the outcome of the write is unknown.
export function useIntakePost() {
  const pending = useRef<{ signature: string; key: string } | null>(null);
  return async function post(
    url: string,
    fields: Record<string, unknown>,
    conflict: string,
    createDraft = false
  ) {
    const signature = JSON.stringify([url, fields]);
    if (pending.current?.signature !== signature) {
      pending.current = { signature, key: crypto.randomUUID() };
    }
    const { key } = pending.current;
    const body = createDraft ? { ...fields, requestKey: "WEB-" + key.toUpperCase() } : fields;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify(body)
      });
      checkSession(response);
      if (response.status === 409) {
        pending.current = null;
        throw Error(conflict);
      }
      if (response.status === 403) throw Error("Роль не позволяет выполнить это действие.");
      if (response.status === 404) throw Error("Запись недоступна. Обновите список.");
      if (response.status === 400 || response.status === 413 || response.status === 422) {
        throw Error("Проверьте длину и содержание полей.");
      }
      if (response.status === 429) throw Error("Слишком много запросов. Повторите через минуту.");
      if (!response.ok) throw Error("Сервис недоступен. Повторите отправку без изменения данных.");
      const data = (await response.json()).data;
      const id: string = data.item?.id ?? data.link?.id;
      if (!id) throw Error("Сохранение не подтверждено. Повторите отправку без изменения данных.");
      pending.current = null;
      return id;
    } catch (error) {
      if (error instanceof TypeError || error instanceof SyntaxError) {
        throw Error("Ответ не получен. Проверьте соединение и повторите отправку без изменения данных.");
      }
      throw error;
    }
  };
}
