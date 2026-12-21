import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("AUTO AI Bridge no runtime Cloudflare", () => {
  it("responde ao health check sem exigir credenciais reais", async () => {
    const response = await exports.default.fetch(
      "https://auto-ai-bridge.test/health"
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      status: "ok",
      service: "auto-ai-bridge",
      authentication: "not_configured"
    });
  });
});
