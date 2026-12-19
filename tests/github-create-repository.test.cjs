const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("www/js/github-monitor-api.js", "utf8");
const html = fs.readFileSync("www/sections/github.html", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");


function setup({ token = "test-token", fetchImpl, native = true, unlocked = true } = {}) {
  const monitor = {
    sessionToken: token,
    getToken: async () => token,
    isNative: () => native
  };
  const context = {
    window: { AUTO: { githubMonitor: monitor, githubSecure: { unlocked } } },
    fetch: fetchImpl || (async () => ({ ok: true, status: 201, json: async () => ({
      id: 42, name: "projeto-teste", full_name: "julio-cezar-s/projeto-teste",
      private: true, html_url: "https://github.com/julio-cezar-s/projeto-teste",
      default_branch: "main"
    }) }))
  };
  vm.runInNewContext(source, context);
  return monitor;
}

test("criação envia POST autenticado à API oficial com opções corretas", async () => {
  let request;
  const monitor = setup({ fetchImpl: async (url, options) => {
    request = { url, options };
    return { ok: true, status: 201, json: async () => ({
      id: 42, name: "projeto-teste", full_name: "julio-cezar-s/projeto-teste",
      private: false, html_url: "https://github.com/julio-cezar-s/projeto-teste",
      default_branch: "main"
    }) };
  }});
  const result = await monitor.createRepository({
    name: "projeto-teste", description: "Projeto de estudo",
    isPrivate: false, initializeReadme: true
  });
  assert.equal(request.url, "https://api.github.com/user/repos");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(request.options.body), {
    name: "projeto-teste", description: "Projeto de estudo",
    private: false, auto_init: true
  });
  assert.equal(result.full_name, "julio-cezar-s/projeto-teste");
});

test("não envia solicitação sem credencial", async () => {
  const monitor = setup({ token: "" });
  await assert.rejects(monitor.createRepository({ name: "teste" }), /credencial GitHub protegida/);
});

test("valida nome e descrição antes de acessar a rede", async () => {
  let called = false;
  const monitor = setup({ fetchImpl: async () => { called = true; } });
  await assert.rejects(monitor.createRepository({ name: "../invalido" }), /Nome inválido/);
  await assert.rejects(monitor.createRepository({ name: "valido", description: "x".repeat(351) }), /350 caracteres/);
  assert.equal(called, false);
});

test("trata falta da permissão de criação sem expor a credencial", async () => {
  const monitor = setup({ fetchImpl: async () => ({
    ok: false, status: 403, json: async () => ({ message: "Resource not accessible by integration" })
  }) });
  await assert.rejects(monitor.createRepository({ name: "teste" }), /Repository creation: write/);
});

test("trata nome já existente sem repetir automaticamente a criação", async () => {
  let calls = 0;
  const monitor = setup({ fetchImpl: async () => {
    calls++;
    return { ok: false, status: 422, json: async () => ({
      message: "Validation Failed", errors: [{ message: "name already exists" }]
    }) };
  }});
  await assert.rejects(monitor.createRepository({ name: "duplicado" }), /Já existe um repositório/);
  assert.equal(calls, 1);
});

test("trata falha de rede com mensagem segura", async () => {
  const monitor = setup({ fetchImpl: async () => { throw new Error("network details"); } });
  await assert.rejects(monitor.createRepository({ name: "teste" }), /Verifique a conexão/);
});

test("bloqueia criação fora do aplicativo Android", async () => {
  const monitor = setup({ native: false });
  await assert.rejects(
    monitor.createRepository({ name: "teste" }),
    /aplicativo Android/
  );
});

test("bloqueia criação enquanto a área GitHub está bloqueada", async () => {
  const monitor = setup({ unlocked: false });
  await assert.rejects(
    monitor.createRepository({ name: "teste" }),
    /Desbloqueie a área GitHub/
  );
});


test("formulário de criação apresenta campos, opções e retorno acessível", () => {
  for (const id of [
    "githubCreateRepositoryForm", "githubNewRepositoryName",
    "githubNewRepositoryDescription", "githubNewRepositoryVisibility",
    "githubNewRepositoryReadme", "githubCreateRepositorySubmit",
    "githubCreateRepositoryStatus"
  ]) assert.ok(html.includes('id="' + id + '"'), "controle ausente: " + id);
  assert.match(html, /<option value="private" selected>Privado<\/option>/);
  assert.match(html, /<option value="public">Público<\/option>/);
});

test("formulário confirma a criação e reutiliza a API protegida existente", () => {
  assert.match(controller, /window\.confirm\(confirmation\)/);
  assert.match(controller, /this\.createRepository\(\{ name, description, isPrivate, initializeReadme \}\)/);
  assert.match(controller, /submitButton\.disabled = true/);
  assert.match(controller, /noopener noreferrer/);
  assert.match(controller, /created\.html_url/);
});
