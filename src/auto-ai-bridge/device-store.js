"use strict";

const CREDENTIAL_TTL_SECONDS = 90 * 24 * 60 * 60;
const MAX_SNAPSHOT_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const SNAPSHOT_MIN_INTERVAL_MS = 15 * 60 * 1000;
const TOKEN_PREFIX = "device-credential:v1:";
const SNAPSHOT_PREFIX = "device-snapshot:v1:";

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(value, cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.subtle) throw new TypeError("Web Crypto indisponível.");
  const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function validateSnapshot(snapshot, now = Date.now()) {
  if (!isPlainObject(snapshot)) throw new TypeError("Diagnóstico inválido.");
  const allowed = [
    "schemaVersion", "capturedAt", "deviceModel", "androidVersion",
    "batteryLevelPercent", "batteryTemperatureC", "batteryHealth",
    "batteryStatus", "batteryPlugged", "thermalStatus",
    "totalRamBytes", "availableRamBytes", "totalStorageBytes", "freeStorageBytes"
  ];
  if (Object.keys(snapshot).some(key => !allowed.includes(key)) ||
      allowed.some(key => !Object.prototype.hasOwnProperty.call(snapshot, key))) {
    throw new TypeError("O diagnóstico contém campos ausentes ou não permitidos.");
  }
  if (snapshot.schemaVersion !== 1) throw new TypeError("Versão de diagnóstico não suportada.");
  if (typeof snapshot.capturedAt !== "string" || snapshot.capturedAt.length > 40) {
    throw new TypeError("Data do diagnóstico inválida.");
  }
  const capturedAt = Date.parse(snapshot.capturedAt);
  if (!Number.isFinite(capturedAt) || capturedAt > now + MAX_FUTURE_SKEW_MS ||
      capturedAt < now - MAX_SNAPSHOT_AGE_MS) {
    throw new TypeError("Diagnóstico expirado ou com data inválida.");
  }
  for (const key of ["deviceModel", "androidVersion"]) {
    if (typeof snapshot[key] !== "string" || snapshot[key].trim().length < 1 ||
        snapshot[key].length > 80 || /[\u0000-\u001f\u007f]/.test(snapshot[key])) {
      throw new TypeError("Identificação técnica do aparelho inválida.");
    }
  }
  const integerRanges = {
    batteryLevelPercent: [0, 100],
    batteryHealth: [1, 7],
    batteryStatus: [1, 5],
    batteryPlugged: [0, 8],
    thermalStatus: [0, 6]
  };
  for (const [key, [min, max]] of Object.entries(integerRanges)) {
    const value = snapshot[key];
    const nullable = ["batteryLevelPercent", "batteryHealth", "batteryStatus", "thermalStatus"].includes(key);
    if (!(nullable && value === null) && (!Number.isSafeInteger(value) || value < min || value > max ||
        (key === "batteryPlugged" && ![0, 1, 2, 4, 8].includes(value)))) {
      throw new TypeError("Métrica técnica inválida: " + key + ".");
    }
  }
  if (snapshot.batteryTemperatureC !== null &&
      (typeof snapshot.batteryTemperatureC !== "number" ||
       !Number.isFinite(snapshot.batteryTemperatureC) ||
       snapshot.batteryTemperatureC < -20 || snapshot.batteryTemperatureC > 100)) {
    throw new TypeError("Temperatura da bateria inválida.");
  }
  for (const key of ["totalRamBytes", "availableRamBytes", "totalStorageBytes", "freeStorageBytes"]) {
    if (!Number.isSafeInteger(snapshot[key]) || snapshot[key] < 0) {
      throw new TypeError("Capacidade técnica inválida: " + key + ".");
    }
  }
  if (snapshot.totalRamBytes < 256 * 1024 * 1024 ||
      snapshot.availableRamBytes > snapshot.totalRamBytes ||
      snapshot.totalStorageBytes < 256 * 1024 * 1024 ||
      snapshot.freeStorageBytes > snapshot.totalStorageBytes ||
      snapshot.totalStorageBytes > 100 * 1024 ** 4) {
    throw new TypeError("Capacidades de memória ou armazenamento inconsistentes.");
  }
  return Object.freeze({
    schemaVersion: 1,
    capturedAt: new Date(capturedAt).toISOString(),
    deviceModel: snapshot.deviceModel.trim(),
    androidVersion: snapshot.androidVersion.trim(),
    batteryLevelPercent: snapshot.batteryLevelPercent,
    batteryTemperatureC: snapshot.batteryTemperatureC,
    batteryHealth: snapshot.batteryHealth,
    batteryStatus: snapshot.batteryStatus,
    batteryPlugged: snapshot.batteryPlugged,
    thermalStatus: snapshot.thermalStatus,
    totalRamBytes: snapshot.totalRamBytes,
    availableRamBytes: snapshot.availableRamBytes,
    totalStorageBytes: snapshot.totalStorageBytes,
    freeStorageBytes: snapshot.freeStorageBytes
  });
}

async function issueDeviceCredential({ kv, identity, allowedUserId, deviceId, now = Date.now(), cryptoImpl = globalThis.crypto }) {
  if (!kv || typeof kv.put !== "function") throw new TypeError("Armazenamento seguro indisponível.");
  if (!identity || !Number.isSafeInteger(identity.id) || String(identity.id) !== allowedUserId) {
    throw new Error("Conta GitHub não autorizada.");
  }
  if (typeof deviceId !== "string" || !/^[A-Za-z0-9_-]{22,64}$/.test(deviceId)) {
    throw new TypeError("Identificador aleatório do aparelho inválido.");
  }
  if (!cryptoImpl?.getRandomValues || !cryptoImpl?.subtle) throw new TypeError("Web Crypto indisponível.");
  const random = new Uint8Array(32);
  cryptoImpl.getRandomValues(random);
  const credential = base64Url(random);
  const hash = await sha256Hex(credential, cryptoImpl);
  const record = {
    version: 1,
    userId: String(identity.id),
    githubLogin: String(identity.login || "").slice(0, 39),
    deviceId,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + CREDENTIAL_TTL_SECONDS * 1000
  };
  await kv.put(TOKEN_PREFIX + hash, JSON.stringify(record), { expirationTtl: CREDENTIAL_TTL_SECONDS });
  return Object.freeze({ credential, expiresAt: record.expiresAt });
}

async function authenticateDeviceCredential({ kv, credential, now = Date.now(), cryptoImpl = globalThis.crypto }) {
  if (!kv || typeof kv.get !== "function" || typeof credential !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(credential)) return null;
  const hash = await sha256Hex(credential, cryptoImpl);
  const raw = await kv.get(TOKEN_PREFIX + hash);
  if (!raw) return null;
  let record;
  try { record = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
  if (!isPlainObject(record) || record.version !== 1 ||
      !/^[1-9][0-9]{0,19}$/.test(String(record.userId)) ||
      !Number.isFinite(record.expiresAt) || record.expiresAt <= now ||
      typeof record.deviceId !== "string") return null;
  return Object.freeze({
    userId: String(record.userId),
    githubLogin: typeof record.githubLogin === "string" ? record.githubLogin : "",
    deviceId: record.deviceId
  });
}

async function revokeDeviceCredential({ kv, credential, now = Date.now(), cryptoImpl = globalThis.crypto }) {
  if (!kv || typeof kv.get !== "function" || typeof kv.delete !== "function" ||
      typeof credential !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(credential)) return false;
  const hash = await sha256Hex(credential, cryptoImpl);
  const tokenKey = TOKEN_PREFIX + hash;
  const raw = await kv.get(tokenKey);
  if (!raw) return false;
  let record;
  try { record = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return false; }
  if (!isPlainObject(record) || record.version !== 1 ||
      !/^[1-9][0-9]{0,19}$/.test(String(record.userId)) ||
      typeof record.deviceId !== "string" || !Number.isFinite(record.expiresAt) ||
      record.expiresAt <= now) return false;
  await kv.delete(tokenKey);
  const snapshotKey = SNAPSHOT_PREFIX + String(record.userId);
  const snapshotRaw = await kv.get(snapshotKey);
  if (snapshotRaw) {
    try {
      const saved = typeof snapshotRaw === "string" ? JSON.parse(snapshotRaw) : snapshotRaw;
      if (isPlainObject(saved) && saved.userId === String(record.userId) &&
          saved.deviceId === record.deviceId) await kv.delete(snapshotKey);
    } catch { }
  }
  return true;
}

async function saveDeviceSnapshot({ kv, authenticatedDevice, snapshot, now = Date.now() }) {
  if (!kv || typeof kv.put !== "function" || !authenticatedDevice ||
      !/^[1-9][0-9]{0,19}$/.test(String(authenticatedDevice.userId)) ||
      typeof authenticatedDevice.deviceId !== "string") {
    throw new TypeError("Aparelho não autenticado.");
  }
  const safeSnapshot = validateSnapshot(snapshot, now);
  const snapshotKey = SNAPSHOT_PREFIX + String(authenticatedDevice.userId);
  const previousRaw = await kv.get(snapshotKey);
  if (previousRaw) {
    try {
      const previous = typeof previousRaw === "string" ? JSON.parse(previousRaw) : previousRaw;
      const previousAt = isPlainObject(previous) && previous.userId === String(authenticatedDevice.userId)
        ? Date.parse(previous.receivedAt) : NaN;
      if (Number.isFinite(previousAt) && now - previousAt < SNAPSHOT_MIN_INTERVAL_MS) {
        const retryAfter = Math.max(1, Math.ceil((SNAPSHOT_MIN_INTERVAL_MS - (now - previousAt)) / 1000));
        const error = new Error("Aguarde antes de sincronizar novamente.");
        error.code = "snapshot_cooldown";
        error.retryAfter = retryAfter;
        throw error;
      }
    } catch (error) {
      if (error?.code === "snapshot_cooldown") throw error;
    }
  }
  const record = {
    version: 1,
    userId: String(authenticatedDevice.userId),
    deviceId: authenticatedDevice.deviceId,
    receivedAt: new Date(now).toISOString(),
    snapshot: safeSnapshot
  };
  await kv.put(snapshotKey, JSON.stringify(record), {
    expirationTtl: CREDENTIAL_TTL_SECONDS
  });
  return Object.freeze({ saved: true, receivedAt: record.receivedAt });
}

async function readDeviceSnapshot({ kv, userId, now = Date.now() }) {
  if (!kv || typeof kv.get !== "function" || !/^[1-9][0-9]{0,19}$/.test(String(userId))) return null;
  const raw = await kv.get(SNAPSHOT_PREFIX + String(userId));
  if (!raw) return null;
  let record;
  try { record = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
  if (!isPlainObject(record) || record.version !== 1 || record.userId !== String(userId) ||
      typeof record.deviceId !== "string" || !Number.isFinite(Date.parse(record.receivedAt))) return null;
  try {
    const snapshot = validateSnapshot(record.snapshot, now);
    return Object.freeze({ deviceId: record.deviceId, receivedAt: record.receivedAt, snapshot });
  } catch {
    return null;
  }
}

module.exports = Object.freeze({
  CREDENTIAL_TTL_SECONDS,
  SNAPSHOT_MIN_INTERVAL_MS,
  validateSnapshot,
  issueDeviceCredential,
  authenticateDeviceCredential,
  revokeDeviceCredential,
  saveDeviceSnapshot,
  readDeviceSnapshot
});
