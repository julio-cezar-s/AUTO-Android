"use strict";

const {
  createPkcePair,
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubIdentity,
  isAllowedGithubIdentity
} = require("./github-oauth.js");
const { issueDeviceCredential } = require("./device-store.js");

const ACCOUNT_COORDINATOR = "auto-authorized-account-v1";
const NO_STORE = Object.freeze({
  "Cache-Control": "no-store",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
});

function json(body, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomId(prefix, bytes = 24) {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return prefix + base64Url(value);
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function readJson(request, maxBytes = 2048) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    throw new Error("invalid_request");
  }
  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null &&
      (!/^\\d+$/.test(contentLength) || Number(contentLength) > maxBytes)) {
    throw new Error("invalid_request");
  }
  if (!request.body) throw new Error("invalid_request");

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("invalid_request");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  if (total < 2) throw new Error("invalid_request");
  const value = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new Error("invalid_request");
  }
  return value;
}

function htmlPage(title, message) {
  const escape = value => String(value).replace(/[&<>"]/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  })[c]);
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(title)}</title></head><body><main><h1>${escape(title)}</h1><p>${escape(message)}</p><p>Você pode voltar ao aplicativo AUTO.</p></main></body></html>`,
    { status: 200, headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8" } }
  );
}

function getCoordinator(env) {
  if (!env.PAIRING_COORDINATOR || typeof env.PAIRING_COORDINATOR.getByName !== "function") {
    throw new Error("pairing_unavailable");
  }
  return env.PAIRING_COORDINATOR.getByName(ACCOUNT_COORDINATOR);
}

function createPairingApiHandler({ env, issuer }) {
  if (!env || !env.OAUTH_KV || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET ||
      !env.ALLOWED_GITHUB_USER_ID || !issuer) {
    throw new TypeError("Configuração de pareamento indisponível.");
  }

  return async function handlePairingApi(request) {
    const url = new URL(request.url);

    if (url.pathname === "/device/register") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      let input;
      try { input = await readJson(request); } catch { return json({ error: "invalid_request" }, 400); }
      if (Object.keys(input).some(key => !["deviceId", "challenge"].includes(key)) ||
          typeof input.deviceId !== "string" || !/^[A-Za-z0-9_-]{32,64}$/.test(input.deviceId) ||
          typeof input.challenge !== "string" || !/^[a-f0-9]{64}$/.test(input.challenge)) {
        return json({ error: "invalid_request" }, 400);
      }

      try {
        const pkce = await createPkcePair();
        const pairingId = randomId("pair_");
        const state = randomId("state_", 32);
        const now = Date.now();
        const coordinator = getCoordinator(env);
        const created = await coordinator.createPairingRequest({
          pairingId,
          state,
          deviceId: input.deviceId,
          challenge: input.challenge,
          pkceVerifier: pkce.verifier,
          now
        });
        const authorizationUrl = buildGithubAuthorizeUrl({
          clientId: env.GITHUB_CLIENT_ID,
          redirectUri: `${issuer}/callback`,
          state,
          codeChallenge: pkce.challenge
        });
        return json({ pairingId, authorizationUrl, expiresAt: created.expiresAt });
      } catch {
        return json({ error: "pairing_unavailable" }, 503);
      }
    }

    if (url.pathname === "/device/pair/status") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      let input;
      try { input = await readJson(request); } catch { return json({ error: "invalid_request" }, 400); }
      if (Object.keys(input).some(key => !["pairingId", "deviceSecret"].includes(key)) ||
          typeof input.pairingId !== "string" || !/^pair_[A-Za-z0-9_-]{32,64}$/.test(input.pairingId) ||
          typeof input.deviceSecret !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(input.deviceSecret)) {
        return json({ error: "invalid_request" }, 400);
      }

      try {
        const challenge = await sha256Hex(input.deviceSecret);
        const approved = await getCoordinator(env).consumeApprovedPairing({
          pairingId: input.pairingId,
          challenge,
          now: Date.now()
        });
        if (!approved) return json({ status: "pending" }, 202);

        const identity = {
          id: Number(approved.githubUserId),
          login: approved.githubLogin || ""
        };
        if (!isAllowedGithubIdentity(identity, env.ALLOWED_GITHUB_USER_ID)) {
          return json({ error: "authorization_failed" }, 403);
        }
        const issued = await issueDeviceCredential({
          kv: env.OAUTH_KV,
          identity,
          allowedUserId: env.ALLOWED_GITHUB_USER_ID,
          deviceId: approved.deviceId
        });
        return json({ status: "paired", credential: issued.credential, expiresAt: issued.expiresAt });
      } catch {
        return json({ error: "pairing_unavailable" }, 503);
      }
    }

    if (url.pathname === "/callback") {
      if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
      const params = url.searchParams;
      const state = params.get("state") || "";
      if (!/^state_[A-Za-z0-9_-]{40,80}$/.test(state)) {
        return htmlPage("Pareamento inválido", "Não foi possível validar esta solicitação. Inicie novamente pelo AUTO.");
      }

      let pending;
      try {
        pending = await getCoordinator(env).consumeOAuthState({ state, now: Date.now() });
      } catch {
        return htmlPage("Serviço indisponível", "Não foi possível concluir o pareamento. Inicie novamente pelo AUTO.");
      }
      if (!pending) return htmlPage("Solicitação expirada", "Inicie um novo pareamento pelo aplicativo AUTO.");
      if (params.has("error") || !params.get("code")) {
        try {
          await getCoordinator(env).denyPairing({ pairingId: pending.pairingId, now: Date.now() });
        } catch { }
        return htmlPage("Pareamento cancelado", "A autorização não foi concluída. Você pode iniciar novamente pelo AUTO.");
      }

      try {
        const accessToken = await exchangeGithubCode({
          code: params.get("code"),
          verifier: pending.pkceVerifier,
          redirectUri: `${issuer}/callback`,
          clientId: env.GITHUB_CLIENT_ID,
          clientSecret: env.GITHUB_CLIENT_SECRET
        });
        const identity = await fetchGithubIdentity(accessToken);
        if (!isAllowedGithubIdentity(identity, env.ALLOWED_GITHUB_USER_ID)) {
          await getCoordinator(env).denyPairing({ pairingId: pending.pairingId, now: Date.now() });
          return htmlPage("Conta não autorizada", "Use a conta GitHub autorizada para este AUTO.");
        }
        const approved = await getCoordinator(env).approvePairing({
          pairingId: pending.pairingId,
          githubUserId: String(identity.id),
          githubLogin: identity.login,
          allowedUserId: env.ALLOWED_GITHUB_USER_ID,
          now: Date.now()
        });
        if (!approved) return htmlPage("Solicitação expirada", "Inicie um novo pareamento pelo aplicativo AUTO.");
        return htmlPage("Autorização aprovada", "O aparelho AUTO pode concluir o pareamento. Volte ao aplicativo.");
      } catch {
        try {
          await getCoordinator(env).denyPairing({ pairingId: pending.pairingId, now: Date.now() });
        } catch { }
        return htmlPage("Falha na autorização", "Não foi possível validar a conta GitHub. Inicie novamente pelo AUTO.");
      }
    }

    return json({ error: "not_found" }, 404);
  };
}

module.exports = Object.freeze({ createPairingApiHandler });
