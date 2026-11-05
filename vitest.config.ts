import { defineConfig } from "vitest/config";

// Only the platform-neutral core and translator are unit-tested here; no React Native imports.
export default defineConfig({
  test: {
    include: ["src/core/**/*.test.ts", "src/i18n/**/*.test.ts"],
    environment: "node",
  },
});
