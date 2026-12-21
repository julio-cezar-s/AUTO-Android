const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html=fs.readFileSync("www/sections/github.html","utf8");
const index=fs.readFileSync("www/index.html","utf8");
const startup=fs.readFileSync("www/js/startup.js","utf8");
const files=fs.readFileSync("www/js/github-files.js","utf8");
const editor=fs.readFileSync("www/js/github-editor.js","utf8");
const workflow=fs.readFileSync(".github/workflows/build-apk.yml","utf8");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));
test("editor modal has content, commit message, save and status controls",()=>{
  for(const id of ["githubEditorModal","githubEditorContent","githubEditorCommitMessage","githubEditorSave","githubEditorStatus"]) assert.match(html,new RegExp('id="'+id+'"'));
});
test("editor is loaded and initialized by application startup",()=>{
  assert.match(index,/js\/github-editor\.js/);
  assert.match(startup,/\["githubEditor", "init", false\]/);
});
test("explorer offers editing only for files and enforces the size limit",()=>{
  assert.match(files,/EDITAR ARQUIVO/);
  assert.match(files,/githubEditor\?\.openFile/);
  assert.match(files,/512 \* 1024/);
});
test("editor reads text and saves with file SHA, branch and commit message",()=>{
  assert.match(editor,/TextDecoder\("utf-8", \{ fatal: true \}\)/);
  assert.match(editor,/this\.api\(endpoint, "PUT"/);
  assert.match(editor,/sha: current\.sha/);
  assert.match(editor,/branch: current\.branch/);
  assert.match(editor,/message,/);
  assert.match(editor,/content: this\.encodeBase64\(content\)/);
});
test("writing requires confirmation and device authentication",()=>{
  assert.match(editor,/window\.confirm/);
  assert.match(editor,/auth\.authenticate/);
  assert.match(editor,/allowDeviceCredential: true/);
});
test("editor has bounded size and does not expose create or delete operations",()=>{
  assert.match(editor,/maxBytes: 512 \* 1024/);
  assert.doesNotMatch(editor,/this\.api\([^)]*, "(POST|DELETE)"/);
});
test("editor syntax and regression test run in build",()=>{
  assert.match(workflow,/node --check www\/js\/github-editor\.js/);
  assert.match(pkg.scripts["test:all"],/test:github-editor/);
});
