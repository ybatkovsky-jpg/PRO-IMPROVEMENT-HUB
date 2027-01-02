import { describe, expect, it } from "vitest";
import { createTrustedProxyServer, deriveSourceTag, normalizePeerAddress, sanitizeClientHeaders, signProxyAssertion } from "./trusted-proxy.mjs";

const signingKey = "a".repeat(64);
const sourceKey = "b".repeat(64);

describe("trusted proxy primitives",() => {
  it("normalizes IPv4-mapped IPv6 and rejects non-IP input",() => {
    expect(normalizePeerAddress("::ffff:192.0.2.7")).toBe("192.0.2.7");
    expect(normalizePeerAddress("2001:db8::1")).toBe("2001:db8::1");
    expect(normalizePeerAddress("not-an-ip")).toBeNull();
  });
  it("derives deterministic, keyed pseudonyms without returning the raw address",() => {
    const first = deriveSourceTag("192.0.2.7",sourceKey);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toContain("192.0.2.7");
    expect(deriveSourceTag("::ffff:192.0.2.7",sourceKey)).toBe(first);
    expect(deriveSourceTag("192.0.2.8",sourceKey)).not.toBe(first);
    expect(deriveSourceTag("192.0.2.7","c".repeat(64))).not.toBe(first);
    expect(() => deriveSourceTag("unknown",sourceKey)).toThrow();
  });
  it("strips client assertion, forwarding and hop-by-hop headers",() => {
    const result = sanitizeClientHeaders({
      host:"example.test","content-type":"application/json",
      "x-hub-source":"f".repeat(64),"x-hub-signature":"e".repeat(64),"x-hub-time":"1700000000",
      "x-forwarded-for":"203.0.113.5","x-forwarded-host":"attacker.invalid","forwarded":"for=203.0.113.5",
      "x-real-ip":"203.0.113.5",connection:"keep-alive",authorization:"Bearer test",
    });
    expect(result).toEqual({host:"example.test","content-type":"application/json",authorization:"Bearer test"});
  });
  it("refuses non-loopback upstream targets and shared signing/source keys",() => {
    expect(() => createTrustedProxyServer({
      tlsKey:Buffer.from("key"),tlsCert:Buffer.from("cert"),
      upstreamHost:"example.com",upstreamPort:3000,
      signingKey,sourceKey,externalHost:"example.test",
    })).toThrow();
    expect(() => createTrustedProxyServer({
      tlsKey:Buffer.from("key"),tlsCert:Buffer.from("cert"),
      upstreamHost:"127.0.0.1",upstreamPort:3000,
      signingKey,sourceKey:signingKey,externalHost:"example.test",
    })).toThrow();
  });
  it("binds assertions to route, timestamp and pseudonym",() => {
    const signature = signProxyAssertion("login","1700000000","c".repeat(64),signingKey);
    expect(signature).toMatch(/^[a-f0-9]{64}$/);
    expect(() => signProxyAssertion("owner","bad","c".repeat(64),signingKey)).toThrow();
    expect(() => signProxyAssertion("login","1700000000","bad",signingKey)).toThrow();
  });
});
