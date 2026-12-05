const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("www/js/cloudflare.js", "utf8");
const html = fs.readFileSync("www/sections/cloudflare.html", "utf8");
const pluginSource = fs.readFileSync("android-custom/AutoCloudflarePlugin.java", "utf8");
const bridgeSource = fs.readFileSync("src/capacitor-plugins.js", "utf8");
const workflowSource = fs.readFileSync(".github/workflows/build-apk.yml", "utf8");

test("Cloudflare usa plugin nativo dedicado e não armazenamento genérico", () => {
  assert.match(source, /AutoCloudflare/);
  assert.doesNotMatch(source, /nativePlugins\?\.SecureStorage|setKeyPrefix|secureStorage\(/);
  assert.match(bridgeSource, /registerPlugin\("AutoCloudflare"\)/);
});

test("credencial Cloudflare usa Android Keystore, AES-GCM e biometria", () => {
  assert.match(pluginSource, /auto_cloudflare_token_v1/);
  assert.match(pluginSource, /auto_cloudflare_secure/);
  assert.match(pluginSource, /AES\/GCM\/NoPadding/);
  assert.match(pluginSource, /BiometricPrompt/);
});

test("diagnóstico verifica token e testa leitura de contas sem escrita", () => {
  assert.match(source, /\/user\/tokens\/verify/);
  assert.match(source, /apiRequest\("\/accounts"/);
  assert.match(source, /async diagnose\(/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});

test("histórico limita 10 registros e não persiste credenciais", () => {
  assert.match(source, /slice\(0, 10\)/);
  assert.match(source, /auto\.cloudflare\.diagnostics\.v1/);
  assert.doesNotMatch(source, /localStorage\.setItem\([^\n]*(?:token|secret|credential)/i);
});

test("interface apresenta diagnóstico e histórico local", () => {
  assert.match(html, /id="cloudflareDiagnose"/);
  assert.match(html, /id="cloudflareHistory"/);
  assert.match(html, /não revela a lista completa de permissões/i);
});

test("consulta Workers e Pages usa somente endpoints GET e exige ação explícita", () => {
  assert.match(source, /\/workers\/scripts/);
  assert.match(source, /\/pages\/projects\?page=1&per_page=10/);
  assert.match(source, /async loadResources\(/);
  assert.match(source, /CONSULTAR WORKERS/);
  assert.match(source, /CONSULTAR PAGES/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
  assert.match(html, /id="cloudflareResources"/);
  assert.match(html, /id="cloudflareOverviewAccounts"/);
  assert.match(html, /id="cloudflareOverviewWorkers"/);
  assert.match(html, /id="cloudflareOverviewPages"/);
  assert.match(source, /renderOverview\(\)/);
  assert.match(source, /resourceCache/);
  assert.match(html, /Workers Scripts Read/);
  assert.match(html, /Pages Read/);
});


test("monitoramento de cache e CDN consulta configurações e regras somente por GET", () => {
  assert.match(source, /async loadCacheCdn\(/);
  assert.match(source, /\/cache\/cache_reserve/);
  assert.match(source, /\/cache\/regional_tiered_cache/);
  assert.match(source, /\/cache\/tiered_cache_smart_topology_enable/);
  assert.match(source, /http_request_cache_settings/);
  assert.match(source, /renderCacheCdn\(/);
  assert.match(source, /MONITORAR CACHE \/ CDN/);
  assert.match(html, /id="cloudflareCacheCdn"/);
  assert.match(html, /Cache Settings Read/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});

test("workflow inclui teste de regressão Cloudflare", () => {
  assert.match(workflowSource, /node --check www\/js\/cloudflare\.js/);
  assert.match(workflowSource, /npm run test:all/);
  assert.match(workflowSource, /AutoCloudflarePlugin\.java/);
});

test("gerenciador de domínios e zonas consulta somente leitura, por conta e com paginação", () => {
  assert.match(source, /async loadZones\(/);
  assert.match(source, /\/zones\?/);
  assert.match(source, /account\.id=/);
  assert.match(source, /per_page=50/);
  assert.match(source, /cloudflareZoneSearch/);
  assert.match(source, /cloudflareZoneStatus/);
  assert.match(source, /cloudflareZoneAction/);
  assert.match(source, /Zone Zone Read/);
  assert.match(html, /id="cloudflareZones"/);
  assert.match(html, /id="cloudflareOverviewZones"/);
  assert.match(source, /CONSULTAR DOMÍNIOS \/ ZONAS/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("explorador DNS consulta registros somente leitura por zona, com filtros e paginação", () => {
  assert.match(source, /async loadDnsRecords\(/);
  assert.match(source, /\/dns_records\?/);
  assert.match(source, /per_page=50/);
  assert.match(source, /name\.contains=/);
  assert.match(source, /cloudflareDnsType/);
  assert.match(source, /cloudflareDnsProxied/);
  assert.match(source, /cloudflareDnsAction/);
  assert.match(source, /CONSULTAR REGISTROS DNS/);
  assert.match(source, /DNS Read/);
  assert.match(source, /renderDnsRecords\(/);
  assert.match(html, /id="cloudflareDns"/);
  assert.match(html, /Zone → DNS → Read/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("monitoramento SSL/TLS consulta configurações e certificados somente por GET", () => {
  assert.match(source, /async loadSslTls\(/);
  assert.match(source, /\/settings"/);
  assert.match(source, /\/ssl\/universal\/settings/);
  assert.match(source, /\/ssl\/certificate_packs\?page=1&per_page=20/);
  assert.match(source, /Zone Settings Read/);
  assert.match(source, /SSL and Certificates Read/);
  assert.match(source, /MONITORAR SSL\/TLS/);
  assert.match(source, /renderSslTls\(/);
  assert.match(html, /id="cloudflareSslTls"/);
  assert.match(html, /SSL and Certificates → Read/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("auditoria de segurança consulta configurações, firewall e WAF somente por GET", () => {
  assert.match(source, /async auditZoneSecurity\(/);
  assert.match(source, /\/firewall\/rules\?page=1&per_page=50/);
  assert.match(source, /\/rulesets\?per_page=50/);
  assert.match(source, /Zone Settings Read/);
  assert.match(source, /Firewall Services Read/);
  assert.match(source, /Zone WAF Read/);
  assert.match(source, /AUDITAR SEGURANÇA/);
  assert.match(source, /renderSecurityAudit\(/);
  assert.match(html, /id="cloudflareSecurityAudit"/);
  assert.match(html, /Firewall Services Read/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("estatísticas de tráfego usam GraphQL Analytics, sem endpoint REST descontinuado", () => {
  assert.match(source, /async analyticsGraphqlRequest\(/);
  assert.match(source, /https:\/\/api\.cloudflare\.com\/client\/v4\/graphql/);
  assert.match(source, /httpRequestsAdaptiveGroups/);
  assert.match(source, /async loadZoneAnalytics\(/);
  assert.match(source, /renderZoneAnalytics\(/);
  assert.doesNotMatch(source, /\/analytics\/dashboard/);
  assert.match(source, /method:\s*["']POST["']/);
  assert.match(source, /https:\/\/api\.cloudflare\.com\/client\/v4\/graphql/);
  assert.match(html, /Account Analytics Read/);
  assert.match(html, /id="cloudflareZoneAnalytics"/);
  assert.match(source, /MONITORAR TRÁFEGO/);
});


test("explorador avançado de Workers consulta detalhes somente por GET", () => {
  assert.match(source, /async loadWorkerDetails\(/);
  assert.match(source, /renderWorkerDetails\(/);
  assert.match(source, /base \+ "\/settings"/);
  assert.match(source, /base \+ "\/deployments"/);
  assert.match(source, /base \+ "\/versions\?page=1&per_page=10"/);
  assert.match(source, /base \+ "\/schedules"/);
  assert.match(source, /base \+ "\/subdomain"/);
  assert.match(source, /EXPLORAR WORKER/);
  assert.match(source, /cloudflareWorkerInspect/);
  assert.match(html, /id="cloudflareWorkerDetails"/);
  assert.match(html, /Workers Scripts Read/);
  assert.match(html, /Não lê código-fonte nem valores de secrets/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("gerenciador Pages consulta projeto, implantações e domínios somente por GET", () => {
  assert.match(source, /async loadPagesDetails\(/);
  assert.match(source, /renderPagesDetails\(/);
  assert.match(source, /base \+ "\/deployments\?page=1&per_page=10"/);
  assert.match(source, /base \+ "\/domains\?page=1&per_page=50"/);
  assert.match(source, /EXPLORAR PAGES/);
  assert.match(source, /cloudflarePagesInspect/);
  assert.match(source, /cloudflarePagesDetails/);
  assert.match(html, /id="cloudflarePagesDetails"/);
  assert.match(source, /valores de variáveis, tokens e secrets nunca são exibidos/i);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});


test("explorador R2, D1 e KV consulta metadados somente por GET", () => {
  assert.match(source, /async loadStorageResources\(/);
  assert.match(source, /renderStorageResources\(/);
  assert.match(source, /\/r2\/buckets\?per_page=50/);
  assert.match(source, /\/d1\/database\?page=1&per_page=50/);
  assert.match(source, /\/storage\/kv\/namespaces\?page=1&per_page=50/);
  assert.match(source, /EXPLORAR R2 \/ D1 \/ KV/);
  assert.match(source, /cloudflareStorageResources/);
  assert.match(source, /cloudflareOverviewR2/);
  assert.match(source, /cloudflareOverviewD1/);
  assert.match(source, /cloudflareOverviewKV/);
  assert.match(html, /id="cloudflareStorageResources"/);
  assert.match(source, /Não são consultados valores de objetos R2, registros D1 ou valores de chaves KV/);
  assert.doesNotMatch(source, /method:\s*["'](?:PUT|PATCH|DELETE)["']/);
});
