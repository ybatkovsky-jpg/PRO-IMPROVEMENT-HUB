import { describe, expect, it } from "vitest";
import { MAX_JSON_BODY_BYTES, readJsonBody } from "./request-body";

describe("bounded JSON request body", () => {
  it("parses a valid UTF-8 JSON object", async () => {
    const request = new Request("https://hub.example/api", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "invite", login: "test" }),
    });
    const result = await readJsonBody(request);
    expect(result).toEqual({ ok: true, value: { action: "invite", login: "test" } });
  });

  it("rejects a declared body above the byte limit before reading", async () => {
    const request = new Request("https://hub.example/api", {
      method: "POST", headers: { "content-length": String(MAX_JSON_BODY_BYTES + 1) },
      body: "{}",
    });
    expect(await readJsonBody(request)).toEqual({ ok: false, status: 413 });
  });

  it("rejects an oversized streamed body without buffering it all", async () => {
    const request = new Request("https://hub.example/api", {
      method: "POST", body: "x".repeat(MAX_JSON_BODY_BYTES + 1),
    });
    expect(await readJsonBody(request)).toEqual({ ok: false, status: 413 });
  });

  it("rejects malformed JSON", async () => {
    const request = new Request("https://hub.example/api", { method: "POST", body: "{" });
    expect(await readJsonBody(request)).toEqual({ ok: false, status: 400 });
  });

  it("rejects invalid UTF-8", async () => {
    const request = new Request("https://hub.example/api", {
      method: "POST", body: new Uint8Array([0xff, 0xfe]),
    });
    expect(await readJsonBody(request)).toEqual({ ok: false, status: 400 });
  });

  it("rejects an absent body and an invalid configured cap", async () => {
    const request = new Request("https://hub.example/api", { method: "POST" });
    expect(await readJsonBody(request)).toEqual({ ok: false, status: 400 });
    expect(await readJsonBody(request, 0)).toEqual({ ok: false, status: 400 });
  });
});
