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

function snapshot(now = Date.now()) {
  return {
    schemaVersion: 1,
    capturedAt: new Date(now).toISOString(),
    deviceModel: "Galaxy A37",
    androidVersion: "17",
    batteryLevelPercent: 80,
    batteryTemperatureC: 30.5,
    batteryHealth: 2,
    batteryStatus: 2,
    batteryPlugged: 1,
    thermalStatus: 0,
    totalRamBytes: 8 * 1024 ** 3,
    availableRamBytes: 3 * 1024 ** 3,
    totalStorageBytes: 256 * 1024 ** 3,
    freeStorageBytes: 100 * 1024 ** 3
  };
}

function makeRequest(path, body, token, method = "POST") {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  return new Request("https://bridge.example" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function setup(identity = { id: 278554431, login: "julio-cezar-s" }) {
  const kv = new MemoryKV();
  const handler = createDeviceApiHandler({
    kv,
    allowedUserId: "278554431",
    fetchIdentity: async token => {
      assert.equal(token, "gho_" + "a".repeat(30));
      return identity;
    }
  });
  return { kv, handler };
}

test("pareamento exige POST e token GitHub no cabeçalho", async () => {
  const { handler } = setup();
  assert.equal((await handler(makeRequest("/device/register", undefined, null, "GET"))).status, 405);
  assert.equal((await handler(makeRequest("/device/register", { deviceId: "A".repeat(32) }))).status, 401);
});

test("pareamento rejeita corpo inválido e propriedades adicionais", async () => {
  const { handler } = setup();
  const token = "gho_" + "a".repeat(30);
  assert.equal((await handler(makeRequest("/device/register", { deviceId: "A".repeat(32), owner: "other" }, token))).status, 400);
  const noJson = new Request("https://bridge.example/device/register", {
    method: "POST", headers: { Authorization: "Bearer " + token }, body: "{}"
  });
  assert.equal((await handler(noJson)).status, 400);
});

test("pareamento valida identidade GitHub e devolve credencial própria do aparelho", async () => {
  const { kv, handler } = setup();
  const token = "gho_" + "a".repeat(30);
  const response = await handler(makeRequest("/device/register", { deviceId: "A".repeat(32) }, token));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.match(body.credential, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(body.expiresAt);
  assert.equal([...kv.values.values()].some(value => String(value).includes(body.credential)), false);
});

test("pareamento nega qualquer ID GitHub fora da allowlist", async () => {
  const { handler } = setup({ id: 278554432, login: "impostor" });
  const token = "gho_" + "a".repeat(30);
  const response = await handler(makeRequest("/device/register", { deviceId: "B".repeat(32) }, token));
  assert.equal(response.status, 403);
});

test("sincronização exige credencial AUTO válida e aceita apenas métricas permitidas", async () => {
  const { handler } = setup();
  const token = "gho_" + "a".repeat(30);
  const pair = await handler(makeRequest("/device/register", { deviceId: "C".repeat(32) }, token));
  const credential = (await pair.json()).credential;
  const saved = await handler(makeRequest("/device/snapshot", snapshot(), credential));
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { saved: true });
  const extra = await handler(makeRequest("/device/snapshot", { ...snapshot(), location: "private" }, credential));
  assert.equal(extra.status, 400);
});

test("sincronização repetida recebe 429 e Retry-After sem nova gravação KV", async () => {
  const { kv, handler } = setup();
  const token = "gho_" + "a".repeat(30);
  const pair = await handler(makeRequest("/device/register", { deviceId: "R".repeat(32) }, token));
  const credential = (await pair.json()).credential;
  const first = await handler(makeRequest("/device/snapshot", snapshot(), credential));
  assert.equal(first.status, 200);
  const writesAfterFirst = kv.values.size;
  const second = await handler(makeRequest("/device/snapshot", snapshot(), credential));
  assert.equal(second.status, 429);
  assert.equal(second.headers.get("Retry-After"), "900");
  assert.equal((await second.json()).error, "rate_limited");
  assert.equal(kv.values.size, writesAfterFirst);
});

test("sincronização rejeita credencial ausente, inválida e rota desconhecida", async () => {
  const { handler } = setup();
  assert.equal((await handler(makeRequest("/device/snapshot", snapshot()))).status, 401);
  assert.equal((await handler(makeRequest("/device/snapshot", snapshot(), "x".repeat(43)))).status, 401);
  assert.equal((await handler(makeRequest("/device/unknown", {}))).status, 404);
});

test("respostas da API não armazenam cache", async () => {
  const { handler } = setup();
  const response = await handler(makeRequest("/device/register", { deviceId: "D".repeat(32) }, "gho_" + "a".repeat(30)));
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Pragma"), "no-cache");
});
