export type RuntimeEnvironment = "development" | "test" | "production";

export interface RuntimeConfig {
  nodeEnv: RuntimeEnvironment;
  port: number;
  databaseUrl?: string;
}

export function readRuntimeConfig(
  source: Readonly<Record<string, string | undefined>> = process.env,
): RuntimeConfig {
  const rawEnv = source.NODE_ENV ?? "development";
  if (!["development", "test", "production"].includes(rawEnv)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  const rawPort = source.PORT ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  const databaseUrl = source.DATABASE_URL?.trim();
  if (databaseUrl && !/^postgres(?:ql)?:\/\//i.test(databaseUrl)) {
    throw new Error("DATABASE_URL must use the postgres or postgresql scheme");
  }

  return {
    nodeEnv: rawEnv as RuntimeEnvironment,
    port,
    ...(databaseUrl ? { databaseUrl } : {}),
  };
}
