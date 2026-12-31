import { afterEach, describe, expect, it, vi } from "vitest";
import { proxyConfigured, proxyModeValid } from "./request-window";

afterEach(() => {
  vi.unstubAllEnvs();
});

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
