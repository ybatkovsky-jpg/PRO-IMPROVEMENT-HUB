import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";

export default mergeConfig(base,defineConfig({
  test: { include: ["src/domain/repository-binding.integration.ts","src/domain/repository-binding-restore.integration.ts"] },
}));
