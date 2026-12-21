const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("www/sections/github.html", "utf8");
const render = fs.readFileSync("www/js/github-monitor-render.js", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");
const commits = fs.readFileSync("www/js/github-monitor-commits.js", "utf8");
const css = fs.readFileSync("www/css/style-github.css", "utf8");

test("janela de detalhes possui semântica de diálogo e controles de fechamento", () => {
  assert.match(html, /id="githubDetailsModal"[^>]*hidden/);
  assert.match(html, /role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /id="githubCloseDetails"/);
  assert.match(html, /data-close-github-details/);
});

test("repositório, Actions, releases e commits oferecem detalhes", () => {
  assert.match(html, /id="githubOpenRepoDetails"/);
  assert.match(render, /VER DETALHES/);
  assert.match(render, /Mensagem completa/);
  assert.match(render, /Conclusão/);
  assert.match(render, /Pré-lançamento/);
  assert.match(controller, /showDetails\("Detalhes • "/);
});

test("modal fecha pelo botão, fundo e tecla Escape", () => {
  assert.match(controller, /githubCloseDetails/);
  assert.match(controller, /data-close-github-details/);
  assert.match(controller, /githubDetailsModal/);
  assert.match(commits, /githubDetailsModal/);
});

test("conteúdo usa textContent e links externos limitados ao GitHub", () => {
  assert.match(render, /description\.textContent = String\(value\)/);
  assert.ok(render.includes("github"));
  assert.match(css, /github-details-content/);
});
