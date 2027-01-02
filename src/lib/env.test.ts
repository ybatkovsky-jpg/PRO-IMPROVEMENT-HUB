import { describe, expect, it } from "vitest";
import { readRuntimeConfig } from "./env";

describe("readRuntimeConfig", () => {
  it("uses safe development defaults", () => {
    expect(readRuntimeConfig({}).port).toBe(3000);
    expect(readRuntimeConfig({}).nodeEnv).toBe("development");
  });

  it("accepts a valid PostgreSQL URL", () => {
    expect(
      readRuntimeConfig({
        NODE_ENV: "test",
        PORT: "4310",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/hub",
      }),
    ).toEqual({
      nodeEnv: "test",
      port: 4310,
      databaseUrl: "postgresql://user:pass@localhost:5432/hub",
    });
  });

  it("rejects an invalid port", () => {
    expect(() => readRuntimeConfig({ PORT: "70000" })).toThrow(/PORT/);
  });

  it("rejects unsupported database schemes", () => {
    expect(() =>
      readRuntimeConfig({ DATABASE_URL: "mysql://localhost/hub" }),
    ).toThrow(/DATABASE_URL/);
  });

  it("rejects unknown runtime environments", () => {
    expect(() => readRuntimeConfig({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });
});
