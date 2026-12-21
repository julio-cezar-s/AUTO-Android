const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("www/sections/github.html", "utf8");
const commits = fs.readFileSync("www/js/github-monitor-commits.js", "utf8");
const render = fs.readFileSync("www/js/github-monitor-render.js", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");
const css = fs.readFileSync("www/css/style-github.css", "utf8");

test("histórico oferece pesquisa e carregamento adicional", () => {
  assert.match(html, /id="githubCommitSearch"/);
  assert.match(html, /id="githubCommitsLoadMore"[^>]*hidden/);
  assert.match(commits, /per_page=20&page=/);
  assert.match(commits, /loadMoreCommits\(\)/);
});

test("paginação mantém commits anteriores e impede requisições simultâneas", () => {
  assert.match(commits, /this\.commitHistory\.concat\(batch\)/);
  assert.match(commits, /this\.loadingCommits/);
  assert.match(commits, /this\.commitContext !== context/);
});

test("pesquisa filtra mensagem, autor, e-mail e SHA sem nova chamada à API", () => {
  assert.match(render, /commit\.commit\?\.message/);
  assert.match(render, /commit\.commit\?\.author\?\.name/);
  assert.match(render, /commit\.commit\?\.author\?\.email/);
  assert.match(render, /commit\.sha/);
  assert.match(controller, /commitSearch\.addEventListener\("input"/);
});

test("botão de carregar mais e estilos responsivos estão conectados", () => {
  assert.match(controller, /loadMoreCommits\.addEventListener\("click"/);
  assert.match(css, /githubCommitsLoadMore/);
});
