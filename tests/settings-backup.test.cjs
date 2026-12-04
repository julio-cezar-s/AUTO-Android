const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("www/js/settings-backup.js", "utf8");
const context = {
  window: { AUTO: {} },
  document: {},
  console,
  Map,
  Object,
  Array,
  String,
  Date,
  Number,
  Error,
  RegExp,
  JSON
};
vm.runInNewContext(source, context);
const backup = context.window.AUTO.settingsBackup;

test("mantém somente configurações compatíveis e não sensíveis", () => {
  const controls = new Map([["theme", "select-one"], ["alerts", "checkbox"], ["name", "text"]]);
  const result = backup.sanitizeSettings({
    theme: { type: "select-one", value: "dark" },
    alerts: { type: "checkbox", value: true },
    name: { type: "text", value: "AUTO" }
  }, controls);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    theme: { type: "select-one", value: "dark" },
    alerts: { type: "checkbox", value: true },
    name: { type: "text", value: "AUTO" }
  });
});

test("descarta chaves desconhecidas e credenciais", () => {
  const controls = new Map([
    ["theme", "text"],
    ["githubToken", "password"],
    ["supabaseToken", "password"]
  ]);
  const result = backup.sanitizeSettings({
    theme: { type: "text", value: "dark" },
    githubToken: { type: "password", value: "ghp_secret" },
    supabaseToken: { type: "password", value: "sbp_secret" },
    unknown: { type: "text", value: "ignored" }
  }, controls);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    theme: { type: "text", value: "dark" }
  });
});

test("rejeita estrutura de configurações inválida", () => {
  assert.throws(() => backup.sanitizeSettings([], new Map()), /lista válida/);
  assert.throws(() => backup.sanitizeSettings(null, new Map()), /lista válida/);
});

test("descarta valores com tipo incompatível ou excessivamente longos", () => {
  const controls = new Map([["theme", "text"], ["volume", "number"]]);
  const result = backup.sanitizeSettings({
    theme: { type: "checkbox", value: true },
    volume: { type: "number", value: "1".repeat(10001) }
  }, controls);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {});
});

test("limita a quantidade de configurações aceitas", () => {
  const controls = new Map();
  const settings = {};
  for (let i = 0; i < 501; i++) {
    const key = "setting" + i;
    controls.set(key, "text");
    settings[key] = { type: "text", value: "x" };
  }
  assert.throws(() => backup.sanitizeSettings(settings, controls), /demais/);
});
