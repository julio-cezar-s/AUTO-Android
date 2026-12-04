"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = relative => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
const html = read("www/sections/supabase.html");
const css = read("www/css/style-supabase.css");
const index = read("www/index.html");

test("mantém os identificadores funcionais da integração Supabase", () => {
  const ids = [
    "supabaseProjectPicker", "supabaseSettings", "supabaseDatabasePanel",
    "supabaseExplorerPanel", "supabaseProjectSelect", "supabaseRefresh",
    "supabaseSaveToken", "supabaseRemoveToken", "supabaseRunSql",
    "supabaseSqlResults", "supabaseExplorerLoadSchemas",
    "supabaseExplorerRecordResults", "supabaseExplorerExportCsv",
    "supabaseExplorerCopyJson", "supabaseExplorerColumnOptions"
  ];
  for (const id of ids) assert.match(html, new RegExp('id="' + id + '"'));
});

test("organiza conexão e ferramentas em grupos visuais separados", () => {
  assert.match(html, /supabase-connection-grid/);
  assert.match(html, /CONEXÃO DO PROJETO/);
  assert.match(html, /FERRAMENTAS DO BANCO/);
  assert.match(html, /supabase-overview/);
});

test("preserva os avisos de segurança e o modo somente leitura", () => {
  assert.match(html, /armazenamento seguro/);
  assert.match(html, /Não use uma chave sb_secret ou service_role/);
  assert.match(html, /somente leitura/);
  assert.match(html, /fora das políticas RLS habituais/);
});

test("carrega a folha de estilos dedicada da área Supabase", () => {
  assert.match(index, /css\/style-supabase\.css/);
  assert.match(css, /\.supabase-connection-grid/);
  assert.match(css, /@media\(max-width:560px\)/);
});

test("não remove nem altera os módulos de lógica existentes", () => {
  assert.match(index, /js\/supabase-projects\.js/);
  assert.match(index, /js\/supabase-database\.js/);
});
