import {
  AuthorizationError,
  OAuthProvider,
  authorizationErrorRedirect,
  insufficientScope
} from "@cloudflare/workers-oauth-provider";
import coreModule from "./core.js";
import workerModule from "./worker.js";
import githubOAuthModule from "./github-oauth.js";
import deviceStoreModule from "./device-store.js";

const { createBridgeCore } = coreModule;
const { createWorkerHandler } = workerModule;
const {
  createPkcePair,
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubIdentity,
  isAllowedGithubIdentity,
  renderConsentPage,
  renderGithubRedirectPage
} = githubOAuthModule;
const {
  issueDeviceCredential,
  authenticateDeviceCredential,
  saveDeviceSnapshot,
  readDeviceSnapshot
} = deviceStoreModule;

const MCP_SCOPE = "mcp:read";
const SERVER_INFO = Object.freeze({ status: "ok", service: "auto-ai-bridge", version: "0.1.0" });

const core = createBridgeCore({
  tools: [{
    name: "auto_get_device_status",
    description: "Consulta o último diagnóstico técnico sincronizado pelo aparelho AUTO vinculado. Somente leitura; não retorna localização, arquivos, credenciais ou conteúdo pessoal.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    handler: async (_args, context) => {
      const userId = String(context && context.githubUserId || "");
      if (!userId || userId !== String(context.allowedGithubUserId || "")) {
        throw new Error("Conta não autorizada.");
      }
      const result = await readDeviceSnapshot({ kv: context.kv, userId });
      if (!result) return { available: false, message: "Nenhum diagnóstico recente foi sincronizado pelo AUTO." };
      const data = result.snapshot;
      return {
        available: true,
        device: { model: data.deviceModel, androidVersion: data.androidVersion },
        battery: {
          levelPercent: data.batteryLevelPercent,
          temperatureC: data.batteryTemperatureC,
          health: data.batteryHealth,
          status: data.batteryStatus,
          plugged: data.batteryPlugged
        },
        thermalStatus: data.thermalStatus,
        memory: { totalRamBytes: data.totalRamBytes, availableRamBytes: data.availableRamBytes },
        storage: { totalBytes: data.totalStorageBytes, freeBytes: data.freeStorageBytes },
        capturedAt: data.capturedAt,
        receivedAt: result.receivedAt
      };
    }
  }],
  authorize: async ({ context }) =>
    Boolean(context && Array.isArray(context.scopes) &&
      context.scopes.includes(MCP_SCOPE) &&
      String(context.githubUserId || "") === String(context.allowedGithubUserId || ""))
});
const mcpHandler = createWorkerHandler(core);

let cachedProvider;
let cachedIssuer;

function configuredIssuer(env, request) {
  if (!env || typeof env.BRIDGE_ISSUER !== "string") throw new Error("bridge_not_configured");
  let issuer;
  try {
    issuer = new URL(env.BRIDGE_ISSUER);
  } catch {
    throw new Error("bridge_not_configured");
  }
  if (issuer.protocol !== "https:" || issuer.username || issuer.password ||
      issuer.pathname !== "/" || issuer.search || issuer.hash) {
    throw new Error("bridge_not_configured");
  }
  const canonical = issuer.origin;
  if (request && new URL(request.url).origin !== canonical) throw new Error("invalid_host");
  return canonical;
}

function isConfigured(env) {
  return Boolean(env && env.OAUTH_KV && env.GITHUB_CLIENT_ID &&
    env.GITHUB_CLIENT_SECRET && env.ALLOWED_GITHUB_USER_ID);
}

function createProvider(env, issuer) {
  return new OAuthProvider({
    apiRoute: "/mcp",
    apiHandler: {
      async fetch(request, _env, ctx) {
        const scopes = ctx && ctx.auth && Array.isArray(ctx.auth.scope) ? ctx.auth.scope : [];
        if (!scopes.includes(MCP_SCOPE)) return insufficientScope(ctx.auth, [MCP_SCOPE]);
        const props = ctx && ctx.props ? ctx.props : {};
        return mcpHandler.fetch(request, {
          githubUserId: props.githubUserId,
          githubLogin: props.githubLogin,
          allowedGithubUserId: _env.ALLOWED_GITHUB_USER_ID,
          kv: _env.OAUTH_KV,
          scopes
        });
      }
    },
    defaultHandler: {
      async fetch(request, currentEnv) {
        return handleDefaultRequest(request, currentEnv);
      }
    },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    scopesSupported: [MCP_SCOPE],
    accessTokenTTL: 900,
    refreshTokenTTL: 0,
    resourceMetadata: {
      resource: `${issuer}/mcp`,
      authorization_servers: [issuer],
      resource_name: "AUTO AI Bridge"
    },
    requiredScopes: [MCP_SCOPE],
    clientIdMetadataDocumentEnabled: true,
    cookiePrefix: "__Host-auto-bridge-"
  });
}

function getProvider(env, issuer) {
  if (!cachedProvider || cachedIssuer !== issuer) {
    cachedProvider = createProvider(env, issuer);
    cachedIssuer = issuer;
  }
  return cachedProvider;
}

function plainError(message, status = 400) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

async function handleAuthorize(request, env, issuer) {
  if (!isConfigured(env)) return plainError("Autenticação ainda não configurada.", 503);
  const oauth = env.OAUTH_PROVIDER;

  if (request.method === "GET") {
    let authRequest;
    try {
      authRequest = await oauth.parseAuthRequest(request);
    } catch (error) {
      if (error instanceof AuthorizationError) {
        if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
        return plainError("Solicitação de autorização inválida.", 400);
      }
      throw error;
    }

    const details = await oauth.describeConsent(authRequest);
    const consent = await oauth.beginConsent(authRequest);
    consent.headers.set("Content-Type", "text/html; charset=utf-8");
    consent.headers.set("Cache-Control", "no-store");
    consent.headers.set("Referrer-Policy", "no-referrer");
    return new Response(renderConsentPage(details, consent.handle), {
      status: 200,
      headers: consent.headers
    });
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  const form = await request.formData();
  const handle = String(form.get("handle") || "");
  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 303, headers: denied.headers });
  }

  const selectedScopes = form.getAll("scope").map(String).filter(scope => scope === MCP_SCOPE);
  if (!selectedScopes.includes(MCP_SCOPE)) {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 303, headers: denied.headers });
  }
  const approved = await oauth.approveConsent(request, handle, { scope: selectedScopes });
  if (!approved.request.scope.includes(MCP_SCOPE)) {
    return plainError("Permissão de leitura obrigatória não concedida.", 403);
  }
  const pkce = await createPkcePair();
  const callbackUri = `${issuer}/callback`;
  const upstream = await oauth.beginUpstream(approved.request, {
    data: { verifier: pkce.verifier },
    headers: approved.headers
  });
  const location = buildGithubAuthorizeUrl({
    clientId: env.GITHUB_CLIENT_ID,
    redirectUri: callbackUri,
    state: upstream.state,
    codeChallenge: pkce.challenge
  });
  upstream.headers.delete("Location");
  upstream.headers.set("Content-Type", "text/html; charset=utf-8");
  upstream.headers.set("Cache-Control", "no-store");
  upstream.headers.set("Referrer-Policy", "no-referrer");
  upstream.headers.set("X-Content-Type-Options", "nosniff");
  return new Response(renderGithubRedirectPage(location), { status: 200, headers: upstream.headers });
}

async function handleGithubCallback(request, env, issuer) {
  if (!isConfigured(env)) return plainError("Autenticação ainda não configurada.", 503);
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });

  const oauth = env.OAUTH_PROVIDER;
  let resumed;
  try {
    resumed = await oauth.finishUpstream(request);
  } catch (error) {
    if (error instanceof AuthorizationError) return plainError("Retorno OAuth inválido ou expirado. Inicie a conexão novamente.", 400);
    throw error;
  }

  const params = new URL(request.url).searchParams;
  if (params.has("error") || !params.get("code")) {
    resumed.headers.set("Location", authorizationErrorRedirect(resumed.request, "access_denied"));
    return new Response(null, { status: 302, headers: resumed.headers });
  }

  try {
    const accessToken = await exchangeGithubCode({
      code: params.get("code"),
      verifier: resumed.data.verifier,
      redirectUri: `${issuer}/callback`,
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET
    });
    const identity = await fetchGithubIdentity(accessToken);
    if (!isAllowedGithubIdentity(identity, env.ALLOWED_GITHUB_USER_ID)) {
      resumed.headers.set("Location", authorizationErrorRedirect(resumed.request, "access_denied"));
      return new Response(null, { status: 302, headers: resumed.headers });
    }

    const { redirectTo } = await oauth.completeAuthorization({
      request: resumed.request,
      userId: String(identity.id),
      metadata: { githubLogin: identity.login },
      scope: [MCP_SCOPE],
      props: { githubUserId: identity.id, githubLogin: identity.login }
    });
    resumed.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: resumed.headers });
  } catch {
    resumed.headers.set("Location", authorizationErrorRedirect(resumed.request, "access_denied"));
    return new Response(null, { status: 302, headers: resumed.headers });
  }
}

function deviceJson(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

function bearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._~-]{20,500})$/.exec(header);
  return match ? match[1] : "";
}

async function readDeviceJson(request, maxBytes = 4096) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    throw new Error("invalid_content_type");
  }
  const rawLength = request.headers.get("Content-Length");
  if (rawLength !== null && (!/^\\d+$/.test(rawLength) || Number(rawLength) > maxBytes)) {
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

async function handleDeviceRegister(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const githubToken = bearerToken(request);
  if (!githubToken) return deviceJson({ error: "unauthorized" }, 401);
  let body;
  try {
    body = await readDeviceJson(request);
    if (Object.keys(body).length !== 1 || typeof body.deviceId !== "string") throw new Error("invalid_body");
  } catch {
    return deviceJson({ error: "invalid_request" }, 400);
  }
  try {
    const identity = await fetchGithubIdentity(githubToken);
    if (!isAllowedGithubIdentity(identity, env.ALLOWED_GITHUB_USER_ID)) {
      return deviceJson({ error: "forbidden" }, 403);
    }
    const issued = await issueDeviceCredential({
      kv: env.OAUTH_KV,
      identity,
      allowedUserId: env.ALLOWED_GITHUB_USER_ID,
      deviceId: body.deviceId
    });
    return deviceJson({ credential: issued.credential, expiresAt: new Date(issued.expiresAt).toISOString() });
  } catch {
    return deviceJson({ error: "pairing_failed" }, 401);
  }
}

async function handleDeviceSnapshot(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const credential = bearerToken(request);
  if (!credential) return deviceJson({ error: "unauthorized" }, 401);
  const authenticatedDevice = await authenticateDeviceCredential({ kv: env.OAUTH_KV, credential });
  if (!authenticatedDevice) return deviceJson({ error: "unauthorized" }, 401);
  try {
    const snapshot = await readDeviceJson(request, 16 * 1024);
    await saveDeviceSnapshot({ kv: env.OAUTH_KV, authenticatedDevice, snapshot });
    return deviceJson({ saved: true });
  } catch {
    return deviceJson({ error: "invalid_snapshot" }, 400);
  }
}

async function handleDefaultRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/health") {
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    return Response.json(SERVER_INFO, {
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
    });
  }

  let issuer;
  try {
    issuer = configuredIssuer(env, request);
  } catch {
    return plainError("Serviço indisponível ou host não autorizado.", 503);
  }
  if (!isConfigured(env)) return plainError("Bridge ainda não configurado.", 503);

  if (url.pathname === "/device/register") return handleDeviceRegister(request, env);
  if (url.pathname === "/device/snapshot") return handleDeviceSnapshot(request, env);
  if (url.pathname === "/authorize") return handleAuthorize(request, env, issuer);
  if (url.pathname === "/callback") return handleGithubCallback(request, env, issuer);
  return plainError("Not Found", 404);
}

export default {
  async fetch(request, env, ctx) {
    let issuer;
    try {
      issuer = configuredIssuer(env, request);
    } catch {
      if (new URL(request.url).pathname === "/health") {
        return Response.json(SERVER_INFO, { headers: { "Cache-Control": "no-store" } });
      }
      return plainError("Serviço indisponível ou host não autorizado.", 503);
    }
    if (!isConfigured(env)) {
      if (new URL(request.url).pathname === "/health") {
        return Response.json({ ...SERVER_INFO, authentication: "not_configured" }, {
          headers: { "Cache-Control": "no-store" }
        });
      }
      return plainError("Bridge ainda não configurado.", 503);
    }
    return getProvider(env, issuer).fetch(request, env, ctx);
  }
};
