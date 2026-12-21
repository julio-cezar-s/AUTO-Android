"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createDeviceApiHandler } = require("../src/auto-ai-bridge/device-api.js");

test("pareamento desativado rejeita requisições sem consultar o GitHub", async () => {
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
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "pairing_temporarily_unavailable" });
  assert.equal(identityCalls, 0);
});
