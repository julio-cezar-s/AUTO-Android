"use strict";

const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
const GITHUB_USER_URL = "https://api.github.com/user";
const GITHUB_API_VERSION = "2022-11-28";

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createPkcePair(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl || !cryptoImpl.subtle || typeof cryptoImpl.getRandomValues !== "function") {
    throw new TypeError("Web Crypto indisponível.");
  }
  const random = new Uint8Array(32);
  cryptoImpl.getRandomValues(random);
  const verifier = base64Url(random);
  const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

function buildGithubAuthorizeUrl({ clientId, redirectUri, state, codeChallenge }) {
  if (![clientId, redirectUri, state, codeChallenge].every(value => typeof value === "string" && value.length > 0)) {
    throw new TypeError("Parâmetros OAuth GitHub incompletos.");
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) throw new TypeError("Desafio PKCE inválido.");
  const callback = new URL(redirectUri);
  if (callback.protocol !== "https:" || callback.username || callback.password || callback.hash) {
    throw new TypeError("Callback OAuth deve usar HTTPS.");
  }
  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callback.toString());
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("allow_signup", "false");
  return url.toString();
}

async function exchangeGithubCode({ code, verifier, redirectUri, clientId, clientSecret, fetchImpl = fetch }) {
  if (![code, verifier, redirectUri, clientId, clientSecret].every(value => typeof value === "string" && value.length > 0)) {
    throw new TypeError("Parâmetros de autenticação GitHub incompletos.");
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier
  });
  let response;
  try {
    response = await fetchImpl(GITHUB_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "AUTO-AI-Bridge"
      },
      body: body.toString()
    });
  } catch {
    throw new Error("Não foi possível concluir a autenticação GitHub.");
  }
  if (!response || !response.ok) throw new Error("Não foi possível concluir a autenticação GitHub.");
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Resposta inválida do serviço de autenticação GitHub.");
  }
  if (!payload || typeof payload.access_token !== "string" || !payload.access_token || payload.error) {
    throw new Error("Não foi possível concluir a autenticação GitHub.");
  }
  return payload.access_token;
}

async function fetchGithubIdentity(accessToken, fetchImpl = fetch) {
  if (typeof accessToken !== "string" || !accessToken) throw new TypeError("Token GitHub ausente.");
  let response;
  try {
    response = await fetchImpl(GITHUB_USER_URL, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": "AUTO-AI-Bridge"
      }
    });
  } catch {
    throw new Error("Não foi possível validar a identidade GitHub.");
  }
  if (!response || !response.ok) throw new Error("Não foi possível validar a identidade GitHub.");
  let user;
  try {
    user = await response.json();
  } catch {
    throw new Error("Resposta inválida de identidade GitHub.");
  }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 ||
      typeof user.login !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(user.login) ||
      user.type !== "User") {
    throw new Error("Identidade GitHub inválida.");
  }
  return { id: user.id, login: user.login, type: user.type };
}

async async function inspectUpstreamCallback({ request, kv, cryptoImpl = globalThis.crypto }) {
  const state = new URL(request.url).searchParams.get("state") || "";
  const result = {
    statePresent: Boolean(state),
    cookiePresent: false,
    cookieMatches: false,
    transactionPresent: false,
    storageCheck: "not_checked"
  };
  if (!state) return result;

  if (!cryptoImpl || !cryptoImpl.subtle) {
    result.storageCheck = "crypto_unavailable";
    return result;
  }

  const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(state));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const cookieName = `__Host-auto-bridge-upstream-${hash.slice(0, 16)}`;
  const cookieHeader = request.headers.get("Cookie") || "";
  let cookieValue;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === cookieName) {
      cookieValue = part.slice(separator + 1).trim();
      break;
    }
  }
  result.cookiePresent = typeof cookieValue === "string" && cookieValue.length > 0;
  result.cookieMatches = result.cookiePresent && cookieValue === hash;

  try {
    const stored = await kv.get(`transaction:${hash}`);
    result.transactionPresent = typeof stored === "string" && stored.length > 0;
    result.storageCheck = "ok";
  } catch {
    result.storageCheck = "unavailable";
  }
  return result;
}

function isAllowedGithubIdentity(identity, allowedUserId) {
  return Boolean(identity && Number.isSafeInteger(identity.id) && identity.id > 0 &&
    typeof allowedUserId === "string" && /^[1-9][0-9]{0,19}$/.test(allowedUserId) &&
    String(identity.id) === allowedUserId);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}


function renderGithubRedirectPage(authorizeUrl) {
  if (typeof authorizeUrl !== "string" || !authorizeUrl) {
    throw new TypeError("Destino OAuth GitHub inválido.");
  }
  const destination = new URL(authorizeUrl);
  if (destination.origin !== "https://github.com" ||
      destination.pathname !== "/login/oauth/authorize" ||
      destination.username || destination.password || destination.hash) {
    throw new TypeError("Destino OAuth GitHub não autorizado.");
  }
  const safeUrl = escapeHtml(destination.toString());
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><title>Continuar para GitHub</title></head><body><main><h1>Autorização do AUTO</h1><p>Sua aprovação foi recebida. Toque uma única vez no botão abaixo para abrir o GitHub e concluir a identificação da conta.</p><p><a id="continue-github" href="${safeUrl}">Continuar para GitHub</a></p></main></body></html>`;
}

function renderConsentPage(details, handle) {
  if (!details || typeof details !== "object" || typeof handle !== "string" || !handle) {
    throw new TypeError("Dados de consentimento inválidos.");
  }
  const name = escapeHtml(details.clientName || "Cliente MCP");
  const host = escapeHtml(details.redirectHost || "destino não identificado");
  const domain = details.clientDomain
    ? `<p>Domínio verificado do cliente: <strong>${escapeHtml(details.clientDomain)}</strong>.</p>`
    : "<p>O nome deste cliente não foi verificado por domínio.</p>";
  const scopes = Array.isArray(details.scope) ? details.scope : [];
  const scopeInputs = scopes.map(scope =>
    `<label><input type="checkbox" name="scope" value="${escapeHtml(scope)}" checked> ${escapeHtml(scope)}</label>`
  ).join("<br>");
  const loopbackWarning = details.redirectIsLoopback
    ? "<p><strong>Atenção:</strong> o token será enviado a um aplicativo local no seu dispositivo. Continue somente se você iniciou esta conexão.</p>"
    : "";
  const nonceBytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(nonceBytes);
  const nonce = base64Url(nonceBytes);
  const submitGuard = `<script nonce="${nonce}">
    (() => {
      const form = document.getElementById("consent-form");
      if (!form) return;
      let submitted = false;
      form.addEventListener("submit", event => {
        if (submitted) {
          event.preventDefault();
          return;
        }
        submitted = true;
        const submitter = event.submitter;
        if (submitter && submitter.name === "decision") {
          const decision = document.createElement("input");
          decision.type = "hidden";
          decision.name = "decision";
          decision.value = submitter.value;
          form.appendChild(decision);
          submitter.removeAttribute("name");
        }
        for (const button of form.querySelectorAll('button[type="submit"]')) {
          button.disabled = true;
          button.textContent = "Aguarde...";
        }
        const status = document.getElementById("submit-status");
        if (status) status.hidden = false;
      });
    })();
  </script>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"><meta name="referrer" content="no-referrer"><title>Autorizar AUTO AI Bridge</title></head><body><main><h1>Autorizar acesso?</h1><p>O cliente <strong>${name}</strong> está solicitando acesso somente de leitura ao AUTO.</p>${domain}<p>Os tokens serão enviados para <strong>${host}</strong>.</p><form id="consent-form" method="post" action="/authorize">${loopbackWarning}<fieldset><legend>Permissões solicitadas</legend>${scopeInputs || "<p>Nenhuma permissão adicional.</p>"}</fieldset><input type="hidden" name="handle" value="${escapeHtml(handle)}"><button type="submit" name="decision" value="approve">Permitir</button><button type="submit" name="decision" value="deny">Negar</button><p id="submit-status" role="status" aria-live="polite" hidden>Enviando sua resposta com segurança. Aguarde...</p></form>${submitGuard}</main></body></html>`;
}

module.exports = Object.freeze({
  createPkcePair,
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubIdentity,
  isAllowedGithubIdentity,
  inspectUpstreamCallback,
  renderConsentPage,
  renderGithubRedirectPage
});
