"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createPkcePair,
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubIdentity,
  isAllowedGithubIdentity,
  inspectUpstreamCallback,
  renderConsentPage,
  renderGithubRedirectPage
} = require("../src/auto-ai-bridge/github-oauth.js");

test("gera PKCE S256 com verifier aleatório e challenge de 43 caracteres", async () => {
  const pair = await createPkcePair();
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.match(pair.challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(pair.verifier, pair.challenge);
  assert.notDeepEqual(await createPkcePair(), pair);
});

test("URL GitHub usa state, PKCE S256, callback exato e nenhum escopo de repositório", () => {
  const url = new URL(buildGithubAuthorizeUrl({
    clientId: "client-id",
    redirectUri: "https://bridge.example/callback",
    state: "opaque-state",
    codeChallenge: "a".repeat(43)
  }));
  assert.equal(url.origin, "https://github.com");
  assert.equal(url.pathname, "/login/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "client-id");
  assert.equal(url.searchParams.get("redirect_uri"), "https://bridge.example/callback");
  assert.equal(url.searchParams.get("state"), "opaque-state");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), "a".repeat(43));
  assert.equal(url.searchParams.get("allow_signup"), "false");
  assert.equal(url.searchParams.get("scope"), "read:user");
});

test("troca código GitHub enviando verifier e segredo apenas no POST servidor-servidor", async () => {
  let captured;
  const token = await exchangeGithubCode({
    code: "one-time-code",
    verifier: "v".repeat(43),
    redirectUri: "https://bridge.example/callback",
    clientId: "client-id",
    clientSecret: "client-secret",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return Response.json({ access_token: "gho_example", token_type: "bearer", scope: "" });
    }
  });
  assert.equal(token, "gho_example");
  assert.equal(captured.url, "https://github.com/login/oauth/access_token");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.Accept, "application/json");
  const body = new URLSearchParams(captured.options.body);
  assert.equal(body.get("code_verifier"), "v".repeat(43));
  assert.equal(body.get("client_secret"), "client-secret");
  assert.equal(body.get("redirect_uri"), "https://bridge.example/callback");
});

test("não aceita resposta de token sem access_token", async () => {
  await assert.rejects(() => exchangeGithubCode({
    code: "code", verifier: "v".repeat(43), redirectUri: "https://bridge.example/callback",
    clientId: "id", clientSecret: "secret",
    fetchImpl: async () => Response.json({ error: "bad_verification_code" }, { status: 401 })
  }), /autenticação GitHub/i);
});

test("consulta identidade pública do GitHub sem enviar token a outro host", async () => {
  let captured;
  const identity = await fetchGithubIdentity("gho_example", async (url, options) => {
    captured = { url, options };
    return Response.json({ id: 12345, login: "julio-cezar-s", type: "User" });
  });
  assert.deepEqual(identity, { id: 12345, login: "julio-cezar-s", type: "User" });
  assert.equal(captured.url, "https://api.github.com/user");
  assert.equal(captured.options.headers.Authorization, "Bearer gho_example");
  assert.equal(captured.options.headers["X-GitHub-Api-Version"], "2022-11-28");
});

test("rejeita identidade GitHub incompleta ou organização", async () => {
  await assert.rejects(() => fetchGithubIdentity("token", async () =>
    Response.json({ id: 123, login: "org", type: "Organization" })
  ), /identidade GitHub/i);
});

test("allowlist compara ID numérico imutável, nunca login informado pelo navegador", () => {
  assert.equal(isAllowedGithubIdentity({ id: 12345 }, "12345"), true);
  assert.equal(isAllowedGithubIdentity({ id: 12345, login: "other" }, "12345"), true);
  assert.equal(isAllowedGithubIdentity({ id: 12346, login: "julio-cezar-s" }, "12345"), false);
  assert.equal(isAllowedGithubIdentity({ id: 12345 }, "julio-cezar-s"), false);
  assert.equal(isAllowedGithubIdentity({ id: 12345 }, ""), false);
});

test("página de consentimento escapa metadados não confiáveis e informa host de destino", () => {
  const html = renderConsentPage({
    clientName: '<img src=x onerror=alert(1)>',
    clientDomain: "",
    redirectHost: "attacker.example",
    redirectIsLoopback: false,
    scope: ["mcp:read"]
  }, "opaque-handle");
  assert.equal(html.includes("<img src=x"), false);
  assert.match(html, /&lt;img/);
  assert.match(html, /attacker.example/);
  assert.match(html, /mcp:read/);
  const formStart = html.indexOf('<form id="consent-form" method="post" action="/authorize">');
  const formEnd = html.indexOf("</form>", formStart);
  const scopeInput = html.indexOf('name="scope" value="mcp:read"');
  const handleInput = html.indexOf('name="handle" value="opaque-handle"');
  const approveButton = html.indexOf('name="decision" value="approve"');
  const denyButton = html.indexOf('name="decision" value="deny"');
  assert.ok(formStart >= 0 && formEnd > formStart, "formulário de consentimento deve existir");
  for (const controlIndex of [scopeInput, handleInput, approveButton, denyButton]) {
    assert.ok(controlIndex > formStart && controlIndex < formEnd, "escopo, handle e decisões devem estar dentro do formulário");
  }
  assert.match(html, /name="decision" value="deny"/);
  assert.match(html, /frame-ancestors 'none'/);
  assert.match(html, /let submitted = false/);
  assert.match(html, /if \(submitted\)/);
  assert.match(html, /button\.disabled = true/);
  assert.match(html, /Aguarde\.\.\./);
  assert.match(html, /Enviando sua resposta com segurança/);
  assert.match(html, /decision\.value = submitter\.value/);
});

test("página intermediária conduz ao GitHub com link manual e destino restrito", () => {
  const target = "https://github.com/login/oauth/authorize?client_id=test&state=opaque&code_challenge=" + "a".repeat(43);
  const html = renderGithubRedirectPage(target);
  assert.match(html, /Continuar para GitHub/);
  assert.match(html, /id="continue-github"/);
  assert.match(html, /referrer" content="no-referrer"/);
  assert.match(html, /Toque uma única vez/);
  assert.doesNotMatch(html, /<script/);
  assert.throws(() => renderGithubRedirectPage("https://attacker.example/login"), /não autorizado/i);
  assert.throws(() => renderGithubRedirectPage("javascript:alert(1)"));
});

test("diagnóstico OAuth identifica cookie e transação sem expor valores sensíveis", async () => {
  const state = "state_" + "a".repeat(43);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const cookieName = `__Host-auto-bridge-upstream-${hash.slice(0, 16)}`;
  const request = new Request(`https://bridge.example/callback?state=${state}`, {
    headers: { Cookie: `${cookieName}=${hash}` }
  });
  const result = await inspectUpstreamCallback({
    request,
    kv: { get: async key => key === `transaction:${hash}` ? "encrypted-record" : null }
  });
  assert.deepEqual(result, {
    statePresent: true,
    cookiePresent: true,
    cookieMatches: true,
    transactionPresent: true,
    storageCheck: "ok"
  });
  assert.equal(JSON.stringify(result).includes(state), false);
  assert.equal(JSON.stringify(result).includes(hash), false);
});

test("diagnóstico OAuth distingue cookie ausente de transação ausente", async () => {
  const state = "state_" + "b".repeat(43);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const cookieName = `__Host-auto-bridge-upstream-${hash.slice(0, 16)}`;
  const missingCookie = await inspectUpstreamCallback({
    request: new Request(`https://bridge.example/callback?state=${state}`),
    kv: { get: async () => "encrypted-record" }
  });
  assert.equal(missingCookie.cookiePresent, false);
  assert.equal(missingCookie.transactionPresent, true);

  const wrongCookie = await inspectUpstreamCallback({
    request: new Request(`https://bridge.example/callback?state=${state}`, {
      headers: { Cookie: `${cookieName}=wrong-value` }
    }),
    kv: { get: async () => null }
  });
  assert.equal(wrongCookie.cookiePresent, true);
  assert.equal(wrongCookie.cookieMatches, false);
  assert.equal(wrongCookie.transactionPresent, false);
});

test("diagnóstico OAuth informa indisponibilidade do KV sem propagar dados", async () => {
  const result = await inspectUpstreamCallback({
    request: new Request("https://bridge.example/callback?state=state_example"),
    kv: { get: async () => { throw new Error("storage detail must not escape"); } }
  });
  assert.equal(result.storageCheck, "unavailable");
  assert.equal(result.transactionPresent, false);
});

test("diagnóstico OAuth não consulta KV quando state está ausente", async () => {
  let called = false;
  const result = await inspectUpstreamCallback({
    request: new Request("https://bridge.example/callback"),
    kv: { get: async () => { called = true; return null; } }
  });
  assert.equal(called, false);
  assert.deepEqual(result, {
    statePresent: false,
    cookiePresent: false,
    cookieMatches: false,
    transactionPresent: false,
    storageCheck: "not_checked"
  });
});
