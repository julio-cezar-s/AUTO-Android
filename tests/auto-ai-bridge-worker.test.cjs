"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createBridgeCore } = require("../src/auto-ai-bridge/core.js");
const { createWorkerHandler, MCP_PROTOCOL_VERSION, MAX_BODY_BYTES } = require("../src/auto-ai-bridge/worker.js");

function setup() {
  const core = createBridgeCore({ tools: [], authorize: async () => false });
  return createWorkerHandler(core);
}
function post(body, headers = {}) {
  return new Request("https://bridge.example/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify(body)
  });
}
function request(id, method, params = {}) {
  return { jsonrpc: "2.0", id, method, params };
}

test("health endpoint responde sem expor configuração ou credenciais", async () => {
  const response = await setup().fetch(new Request("https://bridge.example/health"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", service: "auto-ai-bridge", version: "0.1.0" });
});

test("negocia inicialização MCP sem criar sessão ou armazenar estado do cliente", async () => {
  const response = await setup().fetch(post(request(1, "initialize", {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "test-client", version: "1.0" }
  })));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.result.protocolVersion, MCP_PROTOCOL_VERSION);
  assert.deepEqual(body.result.capabilities, { tools: { listChanged: false } });
  assert.match(body.result.instructions, /somente a consulta de métricas técnicas/);
});

test("lista ferramentas vazias enquanto autenticação não estiver pronta", async () => {
  const response = await setup().fetch(post(request(2, "tools/list"), { "MCP-Protocol-Version": MCP_PROTOCOL_VERSION }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.result.tools, []);
});

test("bloqueia chamadas de ferramentas antes da autenticação OAuth", async () => {
  const response = await setup().fetch(post(request(3, "tools/call", { name: "any_tool", arguments: {} }), { "MCP-Protocol-Version": MCP_PROTOCOL_VERSION }));
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error.code, -32001);
});

test("aceita ping e notificação initialized", async () => {
  const handler = setup();
  const ping = await handler.fetch(post(request("p", "ping"), { "MCP-Protocol-Version": MCP_PROTOCOL_VERSION }));
  assert.deepEqual((await ping.json()).result, {});
  const notification = await handler.fetch(post({ jsonrpc: "2.0", method: "notifications/initialized" }, { "MCP-Protocol-Version": MCP_PROTOCOL_VERSION }));
  assert.equal(notification.status, 202);
  assert.equal(await notification.text(), "");
});

test("rejeita origem diferente para mitigar DNS rebinding", async () => {
  const response = await setup().fetch(post(request(1, "ping"), {
    Origin: "https://attacker.example",
    "MCP-Protocol-Version": MCP_PROTOCOL_VERSION
  }));
  assert.equal(response.status, 403);
});

test("rejeita método, content-type e accept incorretos", async () => {
  const handler = setup();
  assert.equal((await handler.fetch(new Request("https://bridge.example/mcp"))).status, 405);
  assert.equal((await handler.fetch(new Request("https://bridge.example/mcp", { method: "POST", body: "{}" }))).status, 415);
  assert.equal((await handler.fetch(new Request("https://bridge.example/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/plain" }, body: "{}" }))).status, 406);
});

test("rejeita versão incompatível e cabeçalho ausente em chamadas posteriores", async () => {
  const handler = setup();
  const init = await handler.fetch(post(request(1, "initialize", {
    protocolVersion: "1900-01-01", capabilities: {}, clientInfo: { name: "client", version: "1" }
  })));
  assert.equal(init.status, 400);
  const missing = await handler.fetch(post(request(2, "tools/list")));
  assert.equal(missing.status, 400);
});

test("aceita Content-Length numérico válido", async () => {
  const response = await setup().fetch(new Request("https://bridge.example/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Content-Length": "40" },
    body: JSON.stringify(request(1, "initialize", { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test-client", version: "1.0" } }))
  }));
  assert.equal(response.status, 200);
});

test("limita o corpo e rejeita JSON inválido", async () => {
  assert.equal(MAX_BODY_BYTES, 262144);
  const handler = setup();
  const invalid = await handler.fetch(new Request("https://bridge.example/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: "{"
  }));
  assert.equal(invalid.status, 400);
  const huge = await handler.fetch(new Request("https://bridge.example/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ data: "x".repeat(MAX_BODY_BYTES) })
  }));
  assert.equal(huge.status, 413);
});


test("executa ferramenta somente quando o contexto OAuth contém mcp:read", async () => {
  let receivedContext;
  const core = createBridgeCore({
    tools: [{
      name: "read_status",
      description: "Consulta status de teste.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      readOnly: true,
      handler: async (_args, context) => {
        receivedContext = context;
        return { status: "ok" };
      }
    }],
    authorize: async ({ context }) => Array.isArray(context.scopes) && context.scopes.includes("mcp:read")
  });
  const handler = createWorkerHandler(core);
  const call = post(request(9, "tools/call", { name: "read_status", arguments: {} }), {
    "MCP-Protocol-Version": MCP_PROTOCOL_VERSION
  });
  const denied = await handler.fetch(call.clone());
  assert.equal(denied.status, 401);
  const allowed = await handler.fetch(call, {
    githubUserId: 12345,
    githubLogin: "julio-cezar-s",
    scopes: ["mcp:read"]
  });
  const body = await allowed.json();
  assert.equal(allowed.status, 200);
  assert.deepEqual(body.result.content, [{ type: "text", text: "{\"status\":\"ok\"}" }]);
  assert.equal(receivedContext.githubUserId, 12345);
});
