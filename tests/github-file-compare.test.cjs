const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html=fs.readFileSync("www/sections/github.html","utf8");
const index=fs.readFileSync("www/index.html","utf8");
const startup=fs.readFileSync("www/js/startup.js","utf8");
const moduleCode=fs.readFileSync("www/js/github-file-compare.js","utf8");
const workflow=fs.readFileSync(".github/workflows/build-apk.yml","utf8");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));

test("comparador possui modal, dois arquivos e seleção de branches",()=>{
  for(const id of ["githubOpenFileCompare","githubFileCompareModal","githubCompareBranchA","githubCompareBranchB","githubComparePathA","githubComparePathB","githubCompareRun","githubCompareResults"]) assert.match(html,new RegExp('id="'+id+'"'));
});
test("comparador carrega sob demanda, valida caminhos e lê conteúdo sem executar HTML",()=>{
  assert.match(moduleCode,/branches\?per_page=100/);
  assert.match(moduleCode,/\/contents\//);
  assert.match(moduleCode,/normalizePath/);
  assert.match(moduleCode,/TextDecoder/);
  assert.match(moduleCode,/textContent\s*=\s*row\.line/);
  assert.match(moduleCode,/maxBytes:\s*1024\s*\*\s*1024/);
  assert.match(moduleCode,/maxLines:\s*800/);
});
test("diff limita o processamento e classifica linhas adicionadas/removidas",()=>{
  assert.match(moduleCode,/new Uint16Array/);
  assert.match(moduleCode,/type:"added"/);
  assert.match(moduleCode,/type:"removed"/);
  assert.match(moduleCode,/diff\.slice\(0,600\)/);
});
test("módulo é carregado, inicializado e validado na compilação",()=>{
  assert.match(index,/github-file-compare\.js/);
  assert.match(startup,/githubFileCompare/);
  assert.match(workflow,/node --check www\/js\/github-file-compare\.js/);
  assert.match(pkg.scripts["test:all"],/test:github-compare/);
  assert.equal(pkg.version,"1.3.0");
});
