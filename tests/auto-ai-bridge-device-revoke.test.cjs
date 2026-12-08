"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  issueDeviceCredential,
  authenticateDeviceCredential,
  saveDeviceSnapshot,
  readDeviceSnapshot,
  revokeDeviceCredential
} = require("../src/auto-ai-bridge/device-store.js");
const { createDeviceApiHandler } = require("../src/auto-ai-bridge/device-api.js");

class MemoryKV {
  constructor() { this.values = new Map(); }
  async put(key, value) { this.values.set(key, value); }
  async get(key) { return this.values.get(key) ?? null; }
  async delete(key) { this.values.delete(key); }
}

function snapshot() {
  return {
    schemaVersion: 1, capturedAt: new Date().toISOString(),
    deviceModel: "Galaxy A37", androidVersion: "17",
    batteryLevelPercent: 70, batteryTemperatureC: 30,
    batteryHealth: 2, batteryStatus: 2, batteryPlugged: 1, thermalStatus: 0,
    totalRamBytes: 8 * 1024 ** 3, availableRamBytes: 3 * 1024 ** 3,
    totalStorageBytes: 256 * 1024 ** 3, freeStorageBytes: 100 * 1024 ** 3
  };
}

test("revogar credencial remove o hash e o snapshot daquele aparelho", async () => {
  const kv = new MemoryKV();
  const issued = await issueDeviceCredential({
    kv, identity: { id: 278554431, login: "julio-cezar-s" },
    allowedUserId: "278554431", deviceId: "R".repeat(32)
  });
  const device = await authenticateDeviceCredential({ kv, credential: issued.credential });
  await saveDeviceSnapshot({ kv, authenticatedDevice: device, snapshot: snapshot() });
  assert.ok(await readDeviceSnapshot({ kv, userId: "278554431" }));
  assert.equal(await revokeDeviceCredential({ kv, credential: issued.credential }), true);
  assert.equal(await authenticateDeviceCredential({ kv, credential: issued.credential }), null);
  assert.equal(await readDeviceSnapshot({ kv, userId: "278554431" }), null);
  assert.equal(await revokeDeviceCredential({ kv, credential: issued.credential }), false);
});

test("rota de revogação exige credencial e invalida o pareamento no servidor", async () => {
  const kv = new MemoryKV();
  const handler = createDeviceApiHandler({
    kv, allowedUserId: "278554431",
    fetchIdentity: async () => ({ id: 278554431, login: "julio-cezar-s" })
  });
  const pair = await handler(new Request("https://bridge.example/device/register", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + "g".repeat(32),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ deviceId: "S".repeat(32) })
  }));
  const { credential } = await pair.json();
  const denied = await handler(new Request("https://bridge.example/device/revoke", { method: "POST" }));
  assert.equal(denied.status, 401);
  const revoked = await handler(new Request("https://bridge.example/device/revoke", {
    method: "POST", headers: { Authorization: "Bearer " + credential }
  }));
  assert.deepEqual(await revoked.json(), { revoked: true });
  assert.equal(await authenticateDeviceCredential({ kv, credential }), null);
});
