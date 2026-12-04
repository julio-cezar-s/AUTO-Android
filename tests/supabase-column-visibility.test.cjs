"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "../www/js/supabase-database.js"),
  "utf8"
);
const windowStub = { AUTO: {} };
vm.runInNewContext(source, { window: windowStub });

const getVisible = windowStub.AUTO.supabaseDatabase.getVisibleExplorerColumns.bind(
  windowStub.AUTO.supabaseDatabase
);

test("usa todas as colunas por padrão", () => {
  assert.deepEqual(Array.from(getVisible(["id", "nome", "email"], null)), ["id", "nome", "email"]);
});

test("mantém a ordem original ao selecionar parcialmente", () => {
  assert.deepEqual(
    Array.from(getVisible(["id", "nome", "email"], ["email", "id"])),
    ["id", "email"]
  );
});

test("retorna lista vazia quando nenhuma coluna está selecionada", () => {
  assert.deepEqual(Array.from(getVisible(["id", "nome"], [])), []);
});

test("ignora colunas selecionadas que não existem na resposta", () => {
  assert.deepEqual(Array.from(getVisible(["id", "nome"], ["email", "nome"])), ["nome"]);
});

test("limita a visualização às primeiras 30 colunas", () => {
  const columns = Array.from({ length: 35 }, (_, index) => "coluna_" + (index + 1));
  assert.equal(getVisible(columns, null).length, 30);
  assert.equal(getVisible(columns, null)[29], "coluna_30");
  assert.deepEqual(Array.from(getVisible(columns, ["coluna_31", "coluna_2"])), ["coluna_2"]);
});

test("a tela contém os controles de seleção de colunas", () => {
  const html = fs.readFileSync(
    path.join(__dirname, "../www/sections/supabase.html"),
    "utf8"
  );
  assert.match(html, /id="supabaseExplorerColumnOptions"/);
  assert.match(html, /id="supabaseExplorerSelectAllColumns"/);
  assert.match(html, /id="supabaseExplorerClearColumns"/);
});

test("trata entradas inválidas como lista vazia", () => {
  assert.deepEqual(Array.from(getVisible(null, null)), []);
  assert.deepEqual(Array.from(getVisible(["id", "nome"], "id")), []);
});
