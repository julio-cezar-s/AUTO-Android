"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  CREDENTIAL_TTL_SECONDS,
  SNAPSHOT_MIN_INTERVAL_MS,
  validateSnapshot,
  issueDeviceCredential,
  authenticateDeviceCredential,
  saveDeviceSnapshot,
  readDeviceSnapshot
} = require("../src/auto-ai-bridge/device-store.js");

class MemoryKV {
  constructor() { this.values = new Map(); }
  async put(key, value, options) { this.values.set(key, value); this.lastPutOptions = options; }
  async get(key) { return this.values.get(key) ?? null; }
}

function sampleSnapshot(now = Date.now()) {
  return {
    schemaVersion: 1,
    capturedAt: new Date(now).toISOString(),
    deviceModel: "Galaxy A37",
    androidVersion: "17",
    batteryLevelPercent: 85,
    batteryTemperatureC: 31.5,
    batteryHealth: 2,
    batteryStatus: 2,
    batteryPlugged: 1,
    thermalStatus: 0,
    totalRamBytes: 8 * 1024 ** 3,
    availableRamBytes: 3 * 1024 ** 3,
    totalStorageBytes: 256 * 1024 ** 3,
    freeStorageBytes: 120 * 1024 ** 3
  };
}

test("valida e reduz o diagnóstico à allowlist de métricas técnicas", () => {
  const safe = validateSnapshot(sampleSnapshot());
  assert.equal(safe.deviceModel, "Galaxy A37");
  assert.equal(safe.schemaVersion, 1);
  assert.equal(Object.hasOwn(safe, "location"), false);
  assert.equal(Object.hasOwn(safe, "files"), false);
  assert.equal(Object.hasOwn(safe, "token"), false);
});

test("rejeita campos pessoais ou desconhecidos e propriedades ausentes", () => {
  const extra = { ...sampleSnapshot(), location: "Pimenta Bueno" };
  assert.throws(() => validateSnapshot(extra), /campos ausentes ou não permitidos/);
  const missing = sampleSnapshot();
  delete missing.batteryStatus;
  assert.throws(() => validateSnapshot(missing), /campos ausentes ou não permitidos/);
});

test("rejeita timestamp antigo, futuro e métricas fora dos limites", () => {
  const now = Date.now();
  assert.throws(() => validateSnapshot(sampleSnapshot(now - 25 * 60 * 60 * 1000), now), /expirado/);
  assert.throws(() => validateSnapshot(sampleSnapshot(now + 10 * 60 * 1000), now), /expirado/);
  assert.throws(() => validateSnapshot({ ...sampleSnapshot(now), batteryLevelPercent: 101 }, now), /Métrica técnica/);
  assert.throws(() => validateSnapshot({ ...sampleSnapshot(now), freeStorageBytes: 999999999999999 }, now), /Capacidades/);
});

test("emite credencial aleatória, guarda somente o hash no KV e aplica TTL", async () => {
  const kv = new MemoryKV();
  const now = Date.now();
  const issued = await issueDeviceCredential({
    kv,
    identity: { id: 278554431, login: "julio-cezar-s" },
    allowedUserId: "278554431",
    deviceId: "A".repeat(32),
    now
  });
  assert.match(issued.credential, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(issued.expiresAt, now + CREDENTIAL_TTL_SECONDS * 1000);
  assert.equal(kv.lastPutOptions.expirationTtl, CREDENTIAL_TTL_SECONDS);
  const stored = [...kv.values.entries()][0];
  assert.ok(stored[0].startsWith("device-credential:v1:"));
  assert.equal(stored[0].includes(issued.credential), false);
  assert.equal(stored[1].includes(issued.credential), false);
  const authenticated = await authenticateDeviceCredential({ kv, credential: issued.credential, now });
  assert.equal(authenticated.userId, "278554431");
  assert.equal(authenticated.deviceId, "A".repeat(32));
});

test("recusa usuário não autorizado e identificador de aparelho previsível/curto", async () => {
  const kv = new MemoryKV();
  await assert.rejects(() => issueDeviceCredential({
    kv, identity: { id: 999 }, allowedUserId: "278554431", deviceId: "A".repeat(32)
  }), /não autorizada/);
  await assert.rejects(() => issueDeviceCredential({
    kv, identity: { id: 278554431 }, allowedUserId: "278554431", deviceId: "device-1"
  }), /Identificador aleatório/);
});

test("autentica credencial, salva snapshot e consulta apenas dados do usuário autorizado", async () => {
  const kv = new MemoryKV();
  const now = Date.now();
  const issued = await issueDeviceCredential({
    kv, identity: { id: 278554431, login: "julio-cezar-s" },
    allowedUserId: "278554431", deviceId: "B".repeat(32), now
  });
  const authenticated = await authenticateDeviceCredential({ kv, credential: issued.credential, now });
  assert.deepEqual(authenticated, {
    userId: "278554431", githubLogin: "julio-cezar-s", deviceId: "B".repeat(32)
  });
  const saved = await saveDeviceSnapshot({
    kv, authenticatedDevice: authenticated, snapshot: sampleSnapshot(now), now
  });
  assert.equal(saved.saved, true);
  const read = await readDeviceSnapshot({ kv, userId: "278554431", now });
  assert.equal(read.snapshot.deviceModel, "Galaxy A37");
  assert.equal(await readDeviceSnapshot({ kv, userId: "123456", now }), null);
});

test("limita gravações de diagnóstico a uma por intervalo de 15 minutos", async () => {
  const kv = new MemoryKV();
  const now = Date.now();
  const authenticatedDevice = { userId: "278554431", deviceId: "F".repeat(32) };
  await saveDeviceSnapshot({ kv, authenticatedDevice, snapshot: sampleSnapshot(now), now });
  const writesAfterFirst = kv.values.size;
  await assert.rejects(
    () => saveDeviceSnapshot({ kv, authenticatedDevice, snapshot: sampleSnapshot(now + 60_000), now: now + 60_000 }),
    error => error.code === "snapshot_cooldown" && error.retryAfter === 840
  );
  assert.equal(kv.values.size, writesAfterFirst);
  const nextAllowed = now + SNAPSHOT_MIN_INTERVAL_MS;
  const saved = await saveDeviceSnapshot({
    kv, authenticatedDevice, snapshot: sampleSnapshot(nextAllowed), now: nextAllowed
  });
  assert.equal(saved.saved, true);
});

test("credencial expirada ou desconhecida não autentica", async () => {
  const kv = new MemoryKV();
  const now = Date.now();
  const issued = await issueDeviceCredential({
    kv, identity: { id: 278554431 }, allowedUserId: "278554431",
    deviceId: "C".repeat(32), now
  });
  assert.equal(await authenticateDeviceCredential({
    kv, credential: issued.credential, now: issued.expiresAt + 1
  }), null);
  assert.equal(await authenticateDeviceCredential({ kv, credential: "x".repeat(43), now }), null);
});

test("snapshot não pode ser gravado sem autenticação ou com conteúdo inválido", async () => {
  const kv = new MemoryKV();
  await assert.rejects(() => saveDeviceSnapshot({
    kv, authenticatedDevice: null, snapshot: sampleSnapshot()
  }), /não autenticado/);
  await assert.rejects(() => saveDeviceSnapshot({
    kv, authenticatedDevice: { userId: "278554431", deviceId: "D".repeat(32) },
    snapshot: { ...sampleSnapshot(), clipboard: "conteúdo pessoal" }
  }), /campos ausentes ou não permitidos/);
});

test("snapshot expirado ou corrompido não é disponibilizado pela consulta", async () => {
  const kv = new MemoryKV();
  const now = Date.now();
  const key = "device-snapshot:v1:278554431";
  await kv.put(key, JSON.stringify({
    version: 1, userId: "278554431", deviceId: "E".repeat(32),
    receivedAt: new Date(now).toISOString(),
    snapshot: sampleSnapshot(now - 25 * 60 * 60 * 1000)
  }));
  assert.equal(await readDeviceSnapshot({ kv, userId: "278554431", now }), null);
});
