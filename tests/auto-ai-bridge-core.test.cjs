"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createBridgeCore, MAX_ARGUMENT_BYTES, MAX_RESULT_BYTES } = require("../src/auto-ai-bridge/core.js");

function readTool(handler = async () => ({ status: "ok" }), extra = {}) {
  return {
    name: "auto_status",
    description: "Consulta o estado básico do AUTO.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    handler,
    ...extra
  };
}

test("lista somente ferramentas explicitamente marcadas como somente leitura", () => {
  const core = createBridgeCore({
    tools: [readTool()],
    authorize: async () => true
  });
  assert.deepEqual(core.listTools(), [{
    name: "auto_status",
    description: "Consulta o estado básico do AUTO.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }]);
});

test("recusa ferramentas sem marcação explícita de somente leitura", () => {
  assert.throws(() => createBridgeCore({
    tools: [readTool(undefined, { readOnly: false })],
    authorize: async () => true
  }), /somente leitura/);
});

test("recusa nomes inválidos e ferramentas duplicadas", () => {
  assert.throws(() => createBridgeCore({
    tools: [readTool(undefined, { name: "Auto Status" })],
    authorize: async () => true
  }), /Nome de ferramenta/);
  assert.throws(() => createBridgeCore({
    tools: [readTool(), readTool()],
    authorize: async () => true
  }), /duplicado/);
});

test("exige política de autorização e bloqueia chamadas sem permissão", async () => {
  assert.throws(() => createBridgeCore({ tools: [] }), /autorização/);
  const core = createBridgeCore({ tools: [readTool()], authorize: async () => false });
  const result = await core.callTool({ name: "auto_status" });
  assert.equal(result.isError, true);
  assert.equal(result.content[0].text, "Acesso não autorizado.");
});

test("não executa ferramentas desconhecidas nem argumentos inválidos", async () => {
  let calls = 0;
  const core = createBridgeCore({
    tools: [readTool(async () => { calls++; return {}; })],
    authorize: async () => true
  });
  assert.equal((await core.callTool({ name: "missing" })).isError, true);
  assert.equal((await core.callTool({ name: "auto_status", arguments: [] })).isError, true);
  assert.equal(calls, 0);
});

test("autoriza e executa ferramenta somente leitura com argumentos isolados", async () => {
  let authorizedName;
  const core = createBridgeCore({
    tools: [readTool(async args => ({ received: args.query }))],
    authorize: async request => { authorizedName = request.toolName; return true; }
  });
  const result = await core.callTool({ name: "auto_status", arguments: { query: "health" } });
  assert.equal(authorizedName, "auto_status");
  assert.equal(result.isError, false);
  assert.deepEqual(JSON.parse(result.content[0].text), { received: "health" });
});

test("não revela detalhes internos quando autorização ou ferramenta falham", async () => {
  const authFailure = createBridgeCore({
    tools: [readTool()],
    authorize: async () => { throw new Error("secret-token-123"); }
  });
  const handlerFailure = createBridgeCore({
    tools: [readTool(async () => { throw new Error("database-password"); })],
    authorize: async () => true
  });
  const a = await authFailure.callTool({ name: "auto_status" });
  const b = await handlerFailure.callTool({ name: "auto_status" });
  assert.equal(a.content[0].text, "Autorização indisponível.");
  assert.equal(b.content[0].text, "Não foi possível concluir a consulta.");
  assert.doesNotMatch(JSON.stringify([a, b]), /secret-token|database-password/);
});

test("limita tamanho de argumentos e resultados", async () => {
  const core = createBridgeCore({
    tools: [readTool(async () => "x".repeat(MAX_RESULT_BYTES))],
    authorize: async () => true
  });
  const oversizedArgs = { data: "x".repeat(MAX_ARGUMENT_BYTES) };
  const rejectedArgs = await core.callTool({ name: "auto_status", arguments: oversizedArgs });
  assert.equal(rejectedArgs.isError, true);

  const rejectedResult = await core.callTool({ name: "auto_status" });
  assert.equal(rejectedResult.isError, true);
  assert.equal(rejectedResult.content[0].text, "Não foi possível concluir a consulta.");
});

test("rejeita configuração e schema inválidos", () => {
  assert.throws(() => createBridgeCore(null), /Configuração inválida/);
  assert.throws(() => createBridgeCore({
    tools: [readTool(undefined, { inputSchema: { type: "array" } })],
    authorize: async () => true
  }), /Schema de entrada/);
});
