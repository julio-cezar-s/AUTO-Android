"use strict";

const {
  issueDeviceCredential,
  authenticateDeviceCredential,
  revokeDeviceCredential,
  saveDeviceSnapshot
} = require("./device-store.js");

function json(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...extraHeaders
    }
  });
}

function getBearer(request) {
  const value = request.headers.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._~-]{20,500})$/.exec(value);
  return match ? match[1] : "";
}

async function readJson(request, maxBytes) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    throw new Error("invalid_content_type");
  }
  const length = request.headers.get("Content-Length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    throw new Error("body_too_large");
  }
  if (!request.body) throw new Error("invalid_body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("body_too_large");
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      (Object.getPrototypeOf(parsed) !== Object.prototype && Object.getPrototypeOf(parsed) !== null)) {
    throw new Error("invalid_body");
  }
  return parsed;
}

function createDeviceApiHandler(options = {}) {
  const { kv, allowedUserId, fetchIdentity } = options;
  if (!kv || typeof kv.get !== "function" || typeof kv.put !== "function" || typeof kv.delete !== "function" ||
      typeof allowedUserId !== "string" || typeof fetchIdentity !== "function") {
    throw new TypeError("Configuração da API de dispositivos inválida.");
  }

  return async function handleDeviceApi(request) {
    const url = new URL(request.url);
    if (url.pathname === "/device/register") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      const githubToken = getBearer(request);
      if (!githubToken) return json({ error: "unauthorized" }, 401);
      let body;
      try {
        body = await readJson(request, 4096);
        if (Object.keys(body).length !== 1 || typeof body.deviceId !== "string") throw new Error("invalid_body");
      } catch {
        return json({ error: "invalid_request" }, 400);
      }
      try {
        const identity = await fetchIdentity(githubToken);
        if (!identity || !Number.isSafeInteger(identity.id) || String(identity.id) !== allowedUserId) {
          return json({ error: "forbidden" }, 403);
        }
        const issued = await issueDeviceCredential({
          kv, identity, allowedUserId, deviceId: body.deviceId
        });
        return json({
          credential: issued.credential,
          expiresAt: new Date(issued.expiresAt).toISOString()
        });
      } catch {
        return json({ error: "pairing_failed" }, 401);
      }
    }

    if (url.pathname === "/device/revoke") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      const credential = getBearer(request);
      if (!credential) return json({ error: "unauthorized" }, 401);
      const revoked = await revokeDeviceCredential({ kv, credential });
      return json({ revoked });
    }

    if (url.pathname === "/device/snapshot") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      const credential = getBearer(request);
      if (!credential) return json({ error: "unauthorized" }, 401);
      const authenticatedDevice = await authenticateDeviceCredential({ kv, credential });
      if (!authenticatedDevice || authenticatedDevice.userId !== allowedUserId) {
        return json({ error: "unauthorized" }, 401);
      }
      try {
        const snapshot = await readJson(request, 16 * 1024);
        await saveDeviceSnapshot({ kv, authenticatedDevice, snapshot });
        return json({ saved: true });
      } catch (error) {
        if (error?.code === "snapshot_cooldown") {
          return json({ error: "rate_limited", retryAfter: error.retryAfter }, 429, {
            "Retry-After": String(error.retryAfter)
          });
        }
        return json({ error: "invalid_snapshot" }, 400);
      }
    }

    return json({ error: "not_found" }, 404);
  };
}

module.exports = Object.freeze({ createDeviceApiHandler });
