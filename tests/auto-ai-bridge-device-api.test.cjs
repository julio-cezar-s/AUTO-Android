"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createDeviceApiHandler } = require("../src/auto-ai-bridge/device-api.js");

class MemoryKV {
  constructor() { this.values = new Map(); }
  async put(key, value, options) { this.values.set(key, value); this.lastPutOptions = options; }
  async get(key) { return this.values.get(key) ?? null; }
  async delete(key) { this.values.delete(key); }
}

function setup() {
  const kv = new MemoryKV();
  const handler = createDeviceApiHandler({
    kv,
    allowedUserId: "278554431"
  });
  return { kv, handler };
}

test("pareamento permanece desativado e não aceita token pessoal do GitHub", async () => {
  const { kv, handler } = setup();
  const response = await handler(new Request("https://bridge.example/device/register", {
    method: "POST",
    headers: {
      Authorization: "Bearer gho_" + "a".repeat(30),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ deviceId: "A".repeat(32) })
  }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "pairing_temporarily_unavailable" });
  assert.equal(kv.values.size, 0);
});

test("pareamento informa método permitido sem processar credenciais", async () => {
  const { handler } = setup();
  const response = await handler(new Request("https://bridge.example/device/register", {
    method: "GET"
  }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});

test("sincronização exige credencial AUTO válida", async () => {
  const { handler } = setup();
  const response = await handler(new Request("https://bridge.example/device/snapshot", {
    method: "POST",
    headers: { Authorization: "Bearer " + "x".repeat(43), "Content-Type": "application/json" },
    body: "{}"
  }));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("rota desconhecida não fica acessível", async () => {
  const { handler } = setup();
  const response = await handler(new Request("https://bridge.example/device/unknown", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  }));
  assert.equal(response.status, 404);
});

test("respostas da API não armazenam cache", async () => {
  const { handler } = setup();
  const response = await handler(new Request("https://bridge.example/device/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  }));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Pragma"), "no-cache");
});
