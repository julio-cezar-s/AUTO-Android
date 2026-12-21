import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      main: "./src/auto-ai-bridge/entry.mjs",
      miniflare: {
        compatibilityDate: "2026-12-05",
        bindings: {
          BRIDGE_ISSUER: "https://auto-ai-bridge.test",
          GITHUB_CLIENT_ID: "synthetic-test-client",
          ALLOWED_GITHUB_USER_ID: "synthetic-test-user"
        }
      }
    })
  ],
  test: {
    include: ["tests/auto-ai-bridge-runtime/**/*.test.js"],
    testTimeout: 15000,
    hookTimeout: 15000
  }
});
