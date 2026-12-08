"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createDeviceApiHandler } = require("../src/auto-ai-bridge/device-api.js");

test("a API de pareamento rejeita corpos acima do limite antes de consultar o GitHub", async () => {
  const kv = {
    async get() { return null; },
    async put() {},
    async delete() {}
  };
  let identityCalls = 0;
  const handler = createDeviceApiHandler({
    kv,
    allowedUserId: "278554431",
    fetchIdentity: async () => { identityCalls++; return { id: 278554431, login: "julio-cezar-s" }; }
  });
  const response = await handler(new Request("https://bridge.example/device/register", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + "g".repeat(32),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ deviceId: "A".repeat(32), extra: "x".repeat(5000) })
  }));
  assert.equal(response.status, 400);
  assert.equal(identityCalls, 0);
});
