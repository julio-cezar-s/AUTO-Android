"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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
  assert.match(html, /Android Keystore/);
  assert.match(html, /Não use chaves sb_secret, service_role/);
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

test("exibe painel geral com informações reais do projeto selecionado", () => {
  for (const id of [
    "supabaseDashboardProjectName", "supabaseDashboardProjectRef",
    "supabaseDashboardProjectCount", "supabaseDashboardRegion",
    "supabaseDashboardStatus", "supabaseDashboardOrganization"
  ]) assert.match(html, new RegExp('id="' + id + '"'));
  const projects = read("www/js/supabase-projects.js");
  assert.match(projects, /updateDashboard\(project\)/);
  assert.match(projects, /project\?\.organization_id/);
  assert.match(projects, /project\?\.region/);
  assert.match(projects, /project\?\.status/);
  assert.match(projects, /textContent/);
});

test("painel atualiza sem novas chamadas de rede ou consultas SQL", () => {
  const projects = read("www/js/supabase-projects.js");
  const method = projects.slice(projects.indexOf("  updateDashboard("), projects.indexOf("  updateSelected("));
  assert.doesNotMatch(method, /fetch\(|requestReadOnly|CapacitorHttp/);
  assert.match(html, /Nenhuma consulta adicional é executada automaticamente/);
});


test("oferece janela acessível para detalhes do projeto e registros", () => {
  for (const id of ["supabaseProjectDetails", "supabaseDetailsModal", "supabaseDetailsTitle", "supabaseDetailsClose", "supabaseDetailsBody"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  const projects = read("www/js/supabase-projects.js");
  assert.match(projects, /openProjectDetails\(\)/);
  assert.match(projects, /showDetails\(title, data\)/);
  assert.match(projects, /JSON\.stringify\(data/);
  assert.match(projects, /event\.key === "Escape"/);
  const database = read("www/js/supabase-database.js");
  assert.match(database, /supabase-record-row/);
  assert.match(database, /supabaseProjects\?\.showDetails/);
  assert.match(css, /\.supabase-details-modal/);
});

test("a janela de detalhes não cria novas consultas nem altera dados", () => {
  const projects = read("www/js/supabase-projects.js");
  const method = projects.slice(projects.indexOf("  openProjectDetails()"), projects.indexOf("  closeDetails()"));
  assert.doesNotMatch(method, /fetch\(|requestReadOnly|CapacitorHttp|\.post\(/);
  assert.match(html, /VER DETALHES DO PROJETO/);
});


test("pesquisa geral percorre as colunas carregadas com parâmetro SQL", () => {
  assert.match(html, /id="supabaseExplorerGlobalSearch"/);
  const database = read("www/js/supabase-database.js");
  assert.match(database, /globalSearchTerm/);
  assert.match(database, /state\.columns\.map\(column => this\.sqlIdentifier\(column\)/);
  assert.match(database, /parameters\.push\(pattern\)/);
  assert.match(database, /event\.key === "Enter"/);
  assert.match(database, /globalSearch\.value = ""/);
});

test("renderizador SQL não referencia targetId fora do explorador", () => {
  const database = read("www/js/supabase-database.js");
  const renderer = database.slice(database.indexOf("  renderResults(data)"), database.indexOf("  async run(queryOverride)"));
  assert.doesNotMatch(renderer, /targetId/);
});


test("consulta status e políticas RLS sob demanda, com parâmetros e sem escrita", () => {
  assert.match(html, /id="supabaseExplorerRls"/);
  assert.match(html, /id="supabaseExplorerRlsResults"/);
  const database = read("www/js/supabase-database.js");
  const method = database.slice(database.indexOf("  async inspectExplorerRls()"), database.indexOf("  async loadExplorerColumns()"));
  assert.match(method, /relrowsecurity/);
  assert.match(method, /relforcerowsecurity/);
  assert.match(method, /pg_catalog\.pg_policies/);
  assert.match(method, /\[schema, table\]/);
  assert.match(method, /renderExplorerRows\("supabaseExplorerRlsResults"/);
  assert.doesNotMatch(method, /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE)\b/i);
  assert.match(css, /supabase-rls-enabled/);
});


test("mantém histórico SQL limitado à memória da sessão e separado por conta e projeto", () => {
  for (const id of ["supabaseSqlHistoryList", "supabaseClearSqlHistory", "supabaseSqlHistoryTitle"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /apenas na memória desta sessão/);
  const database = read("www/js/supabase-database.js");
  assert.match(database, /sqlHistory: \[\]/);
  assert.match(database, /addSqlHistory\(accountId, projectRef, query, metadata = \{\}\)/);
  assert.match(database, /slice\(0, 20\)/);
  assert.match(database, /item\.accountId === accountId && item\.projectRef === ref/);
  assert.match(database, /clearSqlHistory\(\)/);
  assert.match(database, /supabaseClearSqlHistory.*addEventListener/);
  assert.doesNotMatch(database, /localStorage|sessionStorage|IndexedDB|Capacitor Preferences/);
});


test("histórico SQL registra metadados e mantém até 20 consultas por conta e projeto", () => {
  const database = read("www/js/supabase-database.js");
  assert.match(database, /executedAt: metadata\.executedAt/);
  assert.match(database, /durationMs: Date\.now\(\) - startedAt/);
  assert.match(database, /rowCount: count/);
  assert.match(database, /sameProject\.slice\(0, 19\)/);
  assert.match(database, /otherHistories/);\n  assert.match(database, /item\.accountId !== accountId \|\| item\.projectRef !== projectRef/);
  assert.match(database, /toLocaleString\(\)/);
  assert.match(html, /Até 20 consultas bem-sucedidas por conta e projeto/);
});

 

test("separa e apaga o histórico quando duas contas acessam o mesmo projeto", () => {
  const source = read("www/js/supabase-database.js");
  const makeNode = () => ({
    children: [], textContent: "", value: "", disabled: false,
    replaceChildren(...items) { this.children = items; this.textContent = ""; },
    append(...items) { this.children.push(...items); },
    appendChild(item) { this.children.push(item); },
    addEventListener() {},
    setAttribute() {},
    focus() {}
  });
  const nodes = {
    supabaseProjectSelect: Object.assign(makeNode(), { value: "abcdefghijklmnopqrst" }),
    supabaseSqlHistoryList: makeNode(),
    supabaseClearSqlHistory: makeNode(),
    supabaseSqlStatus: makeNode()
  };
  const projects = { activeAccountId: "conta-a" };
  const windowStub = { AUTO: { supabaseProjects: projects } };
  const context = {
    window: windowStub,
    document: {
      getElementById: id => nodes[id] || null,
      createElement: () => makeNode()
    }
  };
  vm.runInNewContext(source, context);
  const database = windowStub.AUTO.supabaseDatabase;
  database.addSqlHistory("conta-a", nodes.supabaseProjectSelect.value, "SELECT 'segredo-a'");
  database.addSqlHistory("conta-b", nodes.supabaseProjectSelect.value, "SELECT 'segredo-b'");

  database.renderSqlHistory();
  let previews = nodes.supabaseSqlHistoryList.children.map(row => row.children[1].textContent);
  assert.deepEqual(previews, ["SELECT 'segredo-a'"]);

  projects.activeAccountId = "conta-b";
  database.renderSqlHistory();
  previews = nodes.supabaseSqlHistoryList.children.map(row => row.children[1].textContent);
  assert.deepEqual(previews, ["SELECT 'segredo-b'"]);

  database.clearSqlHistory();
  assert.equal(database.sqlHistory.length, 1);
  assert.equal(database.sqlHistory[0].accountId, "conta-a");

  projects.activeAccountId = "conta-a";
  database.renderSqlHistory();
  previews = nodes.supabaseSqlHistoryList.children.map(row => row.children[1].textContent);
  assert.deepEqual(previews, ["SELECT 'segredo-a'"]);
});

test("auditoria de segurança do esquema verifica RLS, políticas e privilégios sem escrita", () => {
  for (const id of ["supabaseExplorerSecurityAudit", "supabaseExplorerSecurityAuditStatus", "supabaseExplorerSecurityAuditResults"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  const database = read("www/js/supabase-database.js");
  const method = database.slice(database.indexOf("  async auditSchemaSecurity()"), database.indexOf("  async inspectExplorerRls()"));
  assert.match(method, /relrowsecurity/);
  assert.match(method, /relforcerowsecurity/);
  assert.match(method, /pg_catalog\.pg_policies/);
  assert.match(method, /has_table_privilege/);
  assert.match(method, /current_user AS inspected_role/);
  assert.match(method, /\[schema\]/);
  assert.doesNotMatch(method, /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE)\s+(INTO|SET|TABLE|SCHEMA|FROM)?\b/i);
  assert.match(database, /securityAuditButton/);
});

 
test("monitoramento consulta logs oficiais sob demanda e em modo somente leitura", () => {
  for (const id of ["supabaseProjectMonitor", "supabaseMonitorSource", "supabaseMonitorRange", "supabaseMonitorRefresh", "supabaseMonitorStatus", "supabaseMonitorResults"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  const projects = read("www/js/supabase-projects.js");
  const method = projects.slice(projects.indexOf("  async loadProjectLogs()"), projects.indexOf("  renderProjectLogs(rows)"));
  assert.match(method, /analytics\/endpoints\/logs/);
  assert.match(method, /iso_timestamp_start/);
  assert.match(method, /iso_timestamp_end/);
  assert.match(method, /analytics_logs_read/);
  assert.match(method, /LIMIT 100/);
  assert.match(method, /allowedSources/);
  assert.match(method, /nativeHttp\.get/);
  assert.doesNotMatch(method, /\.post\(|\.put\(|\.delete\(|INSERT INTO|ALTER TABLE|DROP TABLE/i);
  assert.match(projects, /supabaseMonitorRefresh.*addEventListener/);
  assert.match(css, /supabaseMonitorResults table/);
});

 
test("comparador compara metadados de duas tabelas sem executar alterações", () => {
  for (const id of ["supabaseCompareTableA", "supabaseCompareTableB", "supabaseCompareStructures", "supabaseCompareStatus", "supabaseCompareResults"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /duas tabelas do mesmo esquema e projeto/);
  const database = read("www/js/supabase-database.js");
  const method = database.slice(database.indexOf("  async loadComparisonTableMetadata("), database.indexOf("  async inspectExplorerRls()"));
  assert.match(method, /information_schema\.columns/);
  assert.match(method, /information_schema\.table_constraints/);
  assert.match(method, /pg_catalog\.pg_indexes/);
  assert.match(method, /pg_catalog\.pg_policies/);
  assert.match(method, /Promise\.all/);
  assert.match(method, /compareMetadataRows/);
  assert.match(method, /textContent/);
  assert.doesNotMatch(method, /\.post\(|\.put\(|\.delete\(|INSERT INTO|UPDATE\s+\w+|ALTER TABLE|DROP TABLE|CREATE TABLE/i);
  assert.match(database, /supabaseCompareStructures.*addEventListener/);
  assert.match(css, /supabase-compare-category/);
});


test("oferece gerenciamento de múltiplas contas Supabase sem remover os controles existentes", () => {
  for (const id of [
    "supabaseAccountSelect", "supabaseActiveAccount", "supabaseActivateAccount",
    "supabaseAccountName", "supabaseMigrateLegacy", "supabaseSaveToken", "supabaseRemoveToken", "supabaseUpdateAccount"
  ]) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(html, /ADICIONAR CONTA/);
  assert.match(html, /ATUALIZAR CONTA ATIVA/);
  assert.match(html, /IMPORTAR CREDENCIAL ANTIGA/);
  assert.match(html, /PATs\) com escopo restrito/);
  assert.match(html, /Não use chaves sb_secret, service_role/);
});

test("credenciais de cada conta usam Android Keystore e criptografia autenticada", () => {
  const native = read("android-custom/AutoSupabasePlugin.java");
  for (const method of ["listAccounts", "hasAccountToken", "saveAccountToken", "getAccountToken", "deleteAccount"]) {
    assert.ok(native.includes("public void " + method + "(PluginCall call)"));
  }
  assert.ok(native.includes('Cipher.getInstance("AES/GCM/NoPadding")'));
  assert.ok(native.includes("ACCOUNTS_KEY_ALIAS"));
  assert.ok(native.includes(".setUserAuthenticationRequired(true)"));
  assert.ok(native.includes(".setInvalidatedByBiometricEnrollment(true)"));
  assert.ok(native.includes("ACCOUNT_TOKEN_PREFIX + accountId"));
  const listing = native.slice(native.indexOf("public void listAccounts"), native.indexOf("public void hasAccountToken"));
  assert.ok(listing.includes('item.put("id"'));
  assert.ok(listing.includes('item.put("name"'));
  assert.ok(!listing.includes('item.put("token"'));
});

test("a conta ativa controla as requisições e mantém o projeto selecionado isolado por conta", () => {
  const projects = read("www/js/supabase-projects.js");
  assert.ok(projects.includes("getAccountToken({ accountId: this.activeAccountId })"));
  assert.ok(projects.includes('"auto.supabase.selectedProject.v2." + this.activeAccountId'));
  assert.ok(projects.includes('"auto.supabase.activeAccount.v1"'));
  assert.ok(projects.includes("async activateAccount()"));
  assert.ok(projects.includes("async removeToken()"));
  assert.ok(projects.includes("async migrateLegacyToken()"));
  assert.ok(projects.includes("hasAccountToken({ accountId })"));
  assert.ok(projects.includes("await secure.deleteToken()"));
  assert.ok(projects.includes("async getToken()"));
  const database = read("www/js/supabase-database.js");
  assert.ok(database.includes("projects.getToken()"));
  assert.ok(projects.includes("this.getToken()"));
});


test("valida PAT antes de gravar ou substituir uma credencial", () => {
  const projects = read("www/js/supabase-projects.js");
  const add = projects.slice(projects.indexOf("async saveToken()"), projects.indexOf("async updateActiveAccount()"));
  const update = projects.slice(projects.indexOf("async updateActiveAccount()"), projects.indexOf("async loadAccounts()"));
  assert.ok(add.indexOf("validatePersonalToken(token)") >= 0);
  assert.ok(add.indexOf("validatePersonalToken(token)") < add.indexOf("saveAccountToken({ accountId, name, token })"));
  assert.ok(update.indexOf("validatePersonalToken(token)") >= 0);
  assert.ok(update.indexOf("validatePersonalToken(token)") < update.indexOf("saveAccountToken({ accountId: active.id, name, token })"));
  assert.match(projects, /Token inválido ou sem permissão/);
});

test("limpa resultados do banco e dos logs ao alternar a conta ativa", () => {
  const projects = read("www/js/supabase-projects.js");
  const database = read("www/js/supabase-database.js");
  assert.match(projects, /resetWorkspaceForAccountSwitch\(\)/);
  assert.match(database, /resetForAccountSwitch\(\)/);
  assert.match(database, /supabaseExplorerRecordResults/);
  assert.match(database, /supabaseSqlResults/);
  assert.match(projects, /supabaseMonitorResults/);
});


test("protege contas novas com biometria forte ou credencial do aparelho sem perder compatibilidade antiga", () => {
  const native = read("android-custom/AutoSupabasePlugin.java");
  assert.match(native, /ACCOUNTS_KEY_ALIAS_V2/);
  assert.match(native, /setUserAuthenticationParameters\(30,/);
  assert.match(native, /KeyProperties\.AUTH_BIOMETRIC_STRONG \| KeyProperties\.AUTH_DEVICE_CREDENTIAL/);
  assert.match(native, /Authenticators\.BIOMETRIC_STRONG/);
  assert.match(native, /Authenticators\.DEVICE_CREDENTIAL/);
  assert.match(native, /ACCOUNT_TOKEN_VERSION_PREFIX \+ accountId, "2"/);
  assert.match(native, /getOrCreateAccountsKey\(\)/);
  assert.match(native, /getOrCreateAccountsKeyV2\(\)/);
  assert.match(native, /authenticateAccountManagement\(call, accountId\)/);
});

test("invalida operações pendentes ao trocar a conta ativa", () => {
  const projects = read("www/js/supabase-projects.js");
  const database = read("www/js/supabase-database.js");
  assert.match(projects, /accountSessionVersion: 0/);
  assert.match(projects, /this\.accountSessionVersion \+= 1/);
  assert.match(projects, /const isCurrent = \(\) => this\.activeAccountId === accountId/);
  assert.match(projects, /this\.projectRequestId === requestId/);
  assert.match(projects, /this\.logsRequestId === requestId/);
  assert.match(database, /const sessionVersion = projects\.accountSessionVersion/);
  assert.match(database, /Consulta descartada porque a conta ou o projeto foi alterado/);
});


test("descarta consulta se a conta mudar enquanto o token ainda está sendo liberado", async () => {
  const source = read("www/js/supabase-database.js");
  let releaseToken;
  let fetchCalls = 0;
  const select = { value: "abcdefghijklmnopqrst" };
  const projects = {
    activeAccountId: "conta-a",
    accountSessionVersion: 1,
    getToken: () => new Promise(resolve => { releaseToken = resolve; })
  };
  const windowStub = { AUTO: { supabaseProjects: projects } };
  const context = {
    window: windowStub,
    document: { getElementById: id => id === "supabaseProjectSelect" ? select : null },
    fetch: async () => { fetchCalls += 1; return { status: 200, text: async () => "[]" }; }
  };
  vm.runInNewContext(source, context);
  const pending = windowStub.AUTO.supabaseDatabase.requestReadOnly(select.value, "SELECT 1");
  projects.activeAccountId = "conta-b";
  projects.accountSessionVersion = 2;
  releaseToken("token-da-conta-a");
  await assert.rejects(pending, /conta ou o projeto foi alterado/);
  assert.equal(fetchCalls, 0);
});

test("descarta resposta SQL que chega depois da troca de conta", async () => {
  const source = read("www/js/supabase-database.js");
  let releaseResponse;
  let fetchStarted;
  const started = new Promise(resolve => { fetchStarted = resolve; });
  const select = { value: "abcdefghijklmnopqrst" };
  const projects = {
    activeAccountId: "conta-a",
    accountSessionVersion: 4,
    getToken: async () => "token-da-conta-a"
  };
  const windowStub = { AUTO: { supabaseProjects: projects } };
  const context = {
    window: windowStub,
    document: { getElementById: id => id === "supabaseProjectSelect" ? select : null },
    fetch: () => {
      fetchStarted();
      return new Promise(resolve => { releaseResponse = resolve; });
    }
  };
  vm.runInNewContext(source, context);
  const pending = windowStub.AUTO.supabaseDatabase.requestReadOnly(select.value, "SELECT 1");
  await started;
  projects.activeAccountId = "conta-b";
  projects.accountSessionVersion = 5;
  releaseResponse({ status: 200, text: async () => '[{"private":"resultado da conta A"}]' });
  await assert.rejects(pending, /conta ou o projeto foi alterado/);
});
