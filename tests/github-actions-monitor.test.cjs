const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("www/sections/github.html", "utf8");
const index = fs.readFileSync("www/index.html", "utf8");
const actions = fs.readFileSync("www/js/github-monitor-actions.js", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");

test("monitor oferece pesquisa, filtro e paginação de execuções", () => {
  assert.match(html, /id="githubRunsSearch"/);
  assert.match(html, /id="githubRunsStatusFilter"/);
  assert.match(html, /id="githubRunsLoadMore"/);
  assert.match(actions, /loadMoreRuns\(\)/);
  assert.match(actions, /per_page=10&page=/);
  assert.match(controller, /actions\/runs\?per_page=10&page=1/);
});

test("detalhes de execução e consulta sob demanda de jobs/etapas", () => {
  assert.match(actions, /loadRunJobs\(run\)/);
  assert.match(actions, /\/actions\/runs\//);
  assert.match(actions, /\/jobs\?per_page=100/);
  assert.match(actions, /job\.steps/);
  assert.match(actions, /textContent = step\.name/);
});

test("módulo é carregado e os controles estão conectados", () => {
  assert.match(index, /github-monitor-actions\.js/);
  assert.match(controller, /runsSearch\.addEventListener/);
  assert.match(controller, /runsStatusFilter\.addEventListener/);
  assert.match(controller, /runsLoadMore\.addEventListener/);
});
