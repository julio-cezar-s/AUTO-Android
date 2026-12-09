"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createPairingApiHandler } = require("../src/auto-ai-bridge/pairing-api.js");

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function setup(approved = null) {
  const writes = new Map();
  const calls = [];
  const coordinator = {
    async createPairingRequest(input) {
      calls.push({ method: "create", input });
      return { created: true, expiresAt: input.now + 300000 };
    },
    async consumeApprovedPairing(input) {
      calls.push({ method: "consume", input });
      if (!approved || input.challenge !== approved.challenge ||
          input.pairingId !== approved.pairingId) return null;
      const value = approved.value;
      approved = null;
      return value;
    },
    async consumeOAuthState() { return null; },
    async approvePairing() { return false; },
    async denyPairing() { return true; }
  };
  const kv = {
    async put(key, value, options) { writes.set(key, { value, options }); },
    async get(key) { return writes.get(key)?.value ?? null; },
    async delete(key) { writes.delete(key); }
  };
  const env = {
    OAUTH_KV: kv,
    PAIRING_COORDINATOR: { getByName(name) { assert.equal(name, "auto-authorized-account-v1"); return coordinator; } },
    GITHUB_CLIENT_ID: "github-client-id",
    GITHUB_CLIENT_SECRET: "test-secret-not-real",
    ALLOWED_GITHUB_USER_ID: "278554431"
  };
  return { handler: createPairingApiHandler({ env, issuer: "https://bridge.example.test" }), calls, writes };
}

function request(path, body, method = "POST") {
  return new Request("https://bridge.example.test" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test("device registration creates a short-lived GitHub OAuth request without receiving the device secret", async () => {
  const { handler, calls } = setup();
  const response = await handler(request("/device/register", {
    deviceId: "d".repeat(32),
    challenge: "a".repeat(64)
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.pairingId, /^pair_[A-Za-z0-9_-]{32,64}$/);
  assert.match(body.authorizationUrl, /^https:\/\/github\.com\/login\/oauth\/authorize\?/);
  const authorize = new URL(body.authorizationUrl);
  assert.equal(authorize.searchParams.get("scope"), "read:user");
  assert.equal(authorize.searchParams.get("redirect_uri"), "https://bridge.example.test/device/pair/callback");
  assert.equal(calls[0].method, "create");
  assert.equal(calls[0].input.challenge, "a".repeat(64));
  assert.equal(Object.hasOwn(calls[0].input, "deviceSecret"), false);
});

test("registration rejects extra fields and malformed challenges", async () => {
  const { handler, calls } = setup();
  const extra = await handler(request("/device/register", {
    deviceId: "d".repeat(32), challenge: "a".repeat(64), githubToken: "must-not-be-accepted"
  }));
  const malformed = await handler(request("/device/register", {
    deviceId: "d".repeat(32), challenge: "not-a-hash"
  }));
  assert.equal(extra.status, 400);
  assert.equal(malformed.status, 400);
  assert.equal(calls.length, 0);
});

test("a wrong device secret receives only a pending response", async () => {
  const secret = "s".repeat(43);
  const { handler, calls } = setup({
    pairingId: "pair_" + "p".repeat(32),
    challenge: hash("different-secret"),
    value: { deviceId: "d".repeat(32), githubUserId: "278554431", githubLogin: "julio-cezar-s" }
  });
  const response = await handler(request("/device/pair/status", {
    pairingId: "pair_" + "p".repeat(32), deviceSecret: secret
  }));
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { status: "pending" });
  assert.equal(calls[0].input.challenge, hash(secret));
});

test("successful confirmation returns a credential once and stores only its hash", async () => {
  const secret = "s".repeat(43);
  const pairingId = "pair_" + "p".repeat(32);
  const { handler, writes } = setup({
    pairingId,
    challenge: hash(secret),
    value: { deviceId: "d".repeat(32), githubUserId: "278554431", githubLogin: "julio-cezar-s" }
  });
  const response = await handler(request("/device/pair/status", { pairingId, deviceSecret: secret }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "paired");
  assert.match(body.credential, /^[A-Za-z0-9_-]{43}$/);
  const entries = [...writes.entries()];
  assert.equal(entries.length, 1);
  assert.match(entries[0][0], /^device-credential:v1:[a-f0-9]{64}$/);
  assert.equal(entries[0][0].endsWith(body.credential), false);
  assert.equal(entries[0][1].value.includes(body.credential), false);
  assert.ok(entries[0][1].options.expirationTtl > 0);
});

test("pairing endpoints reject methods other than POST", async () => {
  const { handler } = setup();
  const response = await handler(request("/device/register", undefined, "GET"));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "POST");
});
