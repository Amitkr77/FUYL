import path from "node:path";
import { defineConfig } from "vitest/config";

// Run through `npm test` (scripts/vitest.mjs) on Windows; see that file.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["src/**/*.test.ts"] },
});
