import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sourceTag, proxyConfigured, proxyModeValid } from "./request-window";



describe("trusted proxy configuration", () => {
  it("fails closed in production when the proxy key is missing, even if direct mode is requested", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("HUB_PROXY_REQUIRED", "false");
    vi.stubEnv("HUB_SESSION_KEY", "1".repeat(64));
    vi.stubEnv("HUB_MFA_KEY", "2".repeat(64));
    delete process.env.HUB_PROXY_KEY;
    expect(proxyConfigured()).toBe(false);
  });

  it("rejects absent keys when proxy proof is mandatory", () => {
    expect(proxyModeValid(undefined, "true")).toBe(false);
  });

  it("rejects malformed or key-reused proxy secrets", () => {
    expect(proxyModeValid("short", "true")).toBe(false);
    expect(proxyModeValid("1".repeat(64), "true", "1".repeat(64), "2".repeat(64))).toBe(false);
  });
});

const current = "a".repeat(64);
const previous = "b".repeat(64);
const session = "c".repeat(64);
const mfa = "d".repeat(64);
const tag = "e".repeat(64);
const timestamp = "1700000000";

function signedHeaders(key: string, route = "login", time = timestamp) {
  const signature = createHmac("sha256",Buffer.from(key,"hex"))
    .update([route,time,tag].join(".")).digest("hex");
  return new Headers({"x-hub-source":tag,"x-hub-time":time,"x-hub-signature":signature});
}

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("proxy signing-key overlap",() => {
  it("accepts current and previous keys during rotation overlap",() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Number(timestamp)*1000));
    vi.stubEnv("NODE_ENV","test");
    vi.stubEnv("HUB_PROXY_REQUIRED","true");
    vi.stubEnv("HUB_PROXY_KEY",current);
    vi.stubEnv("HUB_PROXY_KEY_PREVIOUS",previous);
    vi.stubEnv("HUB_SESSION_KEY",session);
    vi.stubEnv("HUB_MFA_KEY",mfa);
    expect(sourceTag(signedHeaders(current),"login")).toBe(tag);
    expect(sourceTag(signedHeaders(previous),"login")).toBe(tag);
  });
  it("rejects a retired previous key",() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Number(timestamp)*1000));
    vi.stubEnv("NODE_ENV","test");
    vi.stubEnv("HUB_PROXY_REQUIRED","true");
    vi.stubEnv("HUB_PROXY_KEY",current);
    vi.stubEnv("HUB_SESSION_KEY",session);
    vi.stubEnv("HUB_MFA_KEY",mfa);
    delete process.env.HUB_PROXY_KEY_PREVIOUS;
    expect(sourceTag(signedHeaders(previous),"login")).toBe(false);
  });
  it("rejects malformed, duplicate and session/MFA-reused previous keys",() => {
    expect(proxyModeValid(current,"true",session,mfa,"not-hex")).toBe(false);
    expect(proxyModeValid(current,"true",session,mfa,current)).toBe(false);
    expect(proxyModeValid(current,"true",session,mfa,session)).toBe(false);
    expect(proxyModeValid(current,"true",session,mfa,mfa)).toBe(false);
  });
  it("rejects route and timestamp substitution",() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Number(timestamp)*1000));
    vi.stubEnv("NODE_ENV","test");
    vi.stubEnv("HUB_PROXY_REQUIRED","true");
    vi.stubEnv("HUB_PROXY_KEY",current);
    vi.stubEnv("HUB_SESSION_KEY",session);
    vi.stubEnv("HUB_MFA_KEY",mfa);
    expect(sourceTag(signedHeaders(current,"owner"),"login")).toBe(false);
    expect(sourceTag(signedHeaders(current,"login","1699999900"),"login")).toBe(false);
  });
});
