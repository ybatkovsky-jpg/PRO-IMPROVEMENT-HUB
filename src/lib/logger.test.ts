import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";

describe("logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes structured JSON and redacts sensitive context keys", () => {
    const output = vi.spyOn(console, "info").mockImplementation(() => undefined);

    logger.info("integration.connected", {
      productId: "product-1",
      accessToken: "must-not-appear",
      nested: { password: "must-not-appear-either", safe: "visible" },
    });

    expect(output).toHaveBeenCalledOnce();
    const record = JSON.parse(String(output.mock.calls[0][0]));
    expect(record.level).toBe("info");
    expect(record.message).toBe("integration.connected");
    expect(record.context.accessToken).toBe("[REDACTED]");
    expect(record.context.nested.password).toBe("[REDACTED]");
    expect(record.context.nested.safe).toBe("visible");
    expect(JSON.stringify(record)).not.toContain("must-not-appear");
  });
});
