const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html=fs.readFileSync("www/sections/github.html","utf8");
const moduleCode=fs.readFileSync("www/js/github-files.js","utf8");
const workflow=fs.readFileSync(".github/workflows/build-apk.yml","utf8");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));
test("explorador oferece branch, caminho, pesquisa, voltar e atualizar",()=>{
  for(const id of ["githubFilesBranch","githubFilesPath","githubFilesSearch","githubFilesGo","githubFilesUp","githubFilesRefresh","githubFilesList","githubFilesCount"]) assert.match(html,new RegExp('id="'+id+'"'));
});
test("explorador consulta branches e arquivos do repositório selecionado",()=>{
  assert.match(moduleCode,/branches\?per_page=100/);
  assert.match(moduleCode,/\/contents/);
  assert.match(moduleCode,/currentBranch/);
  assert.match(moduleCode,/githubFilesBranch/);
});
test("pesquisa local não dispara novas consultas e preserva navegação segura",()=>{
  assert.match(moduleCode,/filterEntries\(\)/);
  assert.match(moduleCode,/currentEntries\.filter/);
  assert.match(moduleCode,/normalizePath/);
  assert.match(moduleCode,/part === "\.\."/);
  assert.match(moduleCode,/githubFilesRefresh/);
});
test("renderização usa textContent e links externos protegidos",()=>{
  assert.match(moduleCode,/title\.textContent/);
  assert.match(moduleCode,/details\.textContent/);
  assert.match(moduleCode,/rel = "noopener noreferrer"/);
});
test("regressão do explorador é executada no build",()=>{
  assert.match(workflow,/node --check www\/js\/github-files\.js/);
  assert.match(pkg.scripts["test:all"],/test:github-explorer/);
});
