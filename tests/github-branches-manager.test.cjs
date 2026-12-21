const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("www/sections/github.html", "utf8");
const index = fs.readFileSync("www/index.html", "utf8");
const branches = fs.readFileSync("www/js/github-monitor-branches.js", "utf8");
const controller = fs.readFileSync("www/js/github-monitor-controller.js", "utf8");
const commits = fs.readFileSync("www/js/github-monitor-commits.js", "utf8");
const css = fs.readFileSync("www/css/style-github.css", "utf8");

test("gerenciador de branches abre sob demanda e oferece pesquisa", () => {
  assert.match(html, /id="githubOpenBranches"/);
  assert.match(html, /id="githubBranchesModal"[^>]*hidden/);
  assert.match(html, /id="githubBranchSearch"/);
  assert.match(index, /github-monitor-branches\.js/);
  assert.match(controller, /openBranchesButton\.addEventListener/);
});

test("lista consulta branches e exibe padrão, proteção e SHA", () => {
  assert.match(branches, /\/branches\?per_page=100/);
  assert.match(branches, /branch\.protected/);
  assert.match(branches, /branch\.commit\?\.sha/);
  assert.match(branches, /branchDefaultName/);
  assert.match(branches, /textContent = branch\.name/);
});

test("ações abrem histórico da branch escolhida sem alterar o repositório", () => {
  assert.match(branches, /openBranchHistory\(branch\.name\)/);
  assert.match(branches, /localStorage\.setItem\(this\.branchStorageKey, branchName\)/);
  assert.match(branches, /this\.loadCommits\(1\)/);
  assert.match(commits, /async loadCommits\(page = 1\)/);
});

test("lista é filtrável e os estilos de ações estão presentes", () => {
  assert.match(branches, /toLocaleLowerCase\("pt-BR"\)/);
  assert.match(controller, /githubCloseBranches/);
  assert.match(css, /github-branch-item/);
});
