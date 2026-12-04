const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("www/sections/github.html", "utf8");
const repositories = fs.readFileSync("www/js/github-monitor-repositories.js", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");
const css = fs.readFileSync("www/css/style-github.css", "utf8");

test("interface oferece pesquisa, linguagem, visibilidade e situação", () => {
  for (const id of ["githubRepositorySearch", "githubRepositoryLanguage", "githubRepositoryVisibility", "githubRepositoryState", "githubRepositoryFiltersClear", "githubRepositoryFilterCount"]) {
    assert.ok(html.includes('id="' + id + '"'), "controle ausente: " + id);
  }
});

test("filtros consideram nome, proprietário, descrição e metadados", () => {
  assert.match(repositories, /repo\.name, repo\.full_name, repo\.description/);
  assert.match(repositories, /repo\.language/);
  assert.match(repositories, /repo\.private/);
  assert.match(repositories, /repo\.archived/);
});

test("catálogo preserva repositório atual e filtros aplicam-se também ao cache", () => {
  assert.match(repositories, /setRepositoryCatalog\(repositories, preferredRepository\)/);
  assert.match(repositories, /fora dos filtros/);
  assert.match(repositories, /this\.applyRepositoryFilters\(\)/);
  assert.match(repositories, /this\.setRepositoryCatalog\(Array\.isArray\(cached\?\.data\)/);
});

test("estilos são responsivos para telas pequenas", () => {
  assert.match(css, /github-repository-filters/);
  assert.match(css, /max-width: 360px/);
  assert.match(controller, /githubRepositoryFiltersClear/);
});
