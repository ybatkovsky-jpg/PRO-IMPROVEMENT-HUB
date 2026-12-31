import postgres from "postgres";

let pool: ReturnType<typeof postgres> | undefined;
export function validOrigin(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value === url.origin;
  } catch { return false; }
}

export function config() {
  const { DATABASE_URL, HUB_ORIGIN, HUB_SESSION_KEY, HUB_MFA_KEY } = process.env;
  if (!DATABASE_URL || !validOrigin(HUB_ORIGIN) || !HUB_SESSION_KEY || !HUB_MFA_KEY ||
      HUB_MFA_KEY === HUB_SESSION_KEY || ![HUB_MFA_KEY,HUB_SESSION_KEY].every(k => /^[a-f0-9]{64}$/.test(k))) return null;
  pool ??= postgres(DATABASE_URL, { max: 5, idle_timeout: 5, connect_timeout: 4 });
  return { db: pool, key: Buffer.from(HUB_MFA_KEY,"hex"), signing: Buffer.from(HUB_SESSION_KEY,"hex") };
}
