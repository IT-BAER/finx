import { defineConfig } from "vitest/config";

// The tests cover pure helpers only, so the node environment is enough (no jsdom).
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify("test") },
  test: {
    environment: "node",
    include: ["src/**/*.test.{js,jsx}"],
  },
});
