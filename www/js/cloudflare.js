window.AUTO = window.AUTO || {};

window.AUTO.cloudflare = {
  initialized: false,
  unlocked: false,
  accounts: [],
  resourceCache: { workers: {}, pages: {}, zones: {} },
  storageCache: { r2: {}, d1: {}, kv: {} },
  zoneView: null,
  dnsView: null,
  sslView: null,
  securityAuditView: null,
  cacheCdnView: null,
  overviewUpdatedAt: null,
  historyKey: "auto.cloudflare.diagnostics.v1",
  plugin() { return window.AUTO.nativePlugins?.AutoCloudflare; },
  biometric() { return window.AUTO.nativePlugins?.BiometricAuth; },
  capacitor() { return window.AUTO.nativePlugins?.Capacitor; },
  nativeHttp() { return window.AUTO.nativePlugins?.CapacitorHttp; },
  el(id) { return document.getElementById(id); },
  status(message) {
    const node = this.el("cloudflareStatus");
    if (node) node.textContent = message;
  },
  authenticate(reason) {
    const biometric = this.biometric();
    if (!biometric?.authenticate) throw new Error("Autenticação do Android indisponível. Atualize o APK.");
    return biometric.authenticate({
      reason, allowDeviceCredential: true,
      androidTitle: "Proteção da Cloudflare",
      androidSubtitle: "Use biometria ou a credencial do aparelho",
      androidConfirmationRequired: false
    });
  },
  async saveToken() {
    const input = this.el("cloudflareToken");
    const token = input?.value?.trim() || "";
    if (!token) return this.status("Informe o API Token antes de salvar. Campo vazio nunca apaga a credencial.");
    if (token.length < 20 || token.length > 500) return this.status("O token informado parece inválido. Confira e tente novamente.");
    const plugin = this.plugin();
    if (!plugin?.saveToken || !plugin?.hasToken) return this.status("Armazenamento nativo da Cloudflare indisponível. Instale o APK atualizado.");
    const button = this.el("cloudflareSaveToken");
    if (button) button.disabled = true;
    try {
      await plugin.saveToken({ token });
      const saved = await plugin.hasToken();
      if (!saved?.exists) throw new Error("O Android não confirmou a gravação. A credencial anterior foi preservada.");
      input.value = "";
      this.status("API Token criptografado e protegido no Android Keystore.");
      await this.checkSavedToken();
    } catch (error) {
      this.status(error?.message || "Não foi possível salvar o token protegido.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async getToken() {
    const plugin = this.plugin();
    if (!plugin?.getToken) throw new Error("Armazenamento nativo da Cloudflare indisponível. Atualize o APK.");
    const result = await plugin.getToken();
    const token = String(result?.token || "");
    if (!token) throw new Error("Nenhum API Token Cloudflare protegido foi encontrado. Abra Configurar acesso para adicionar.");
    return token;
  },
  parseResponseData(value) {
    if (typeof value !== "string") return value;
    try { return value ? JSON.parse(value) : null; }
    catch (_) { return value; }
  },
  async apiRequest(path, token) {
    const url = "https://api.cloudflare.com/client/v4" + path;
    const headers = { Authorization: "Bearer " + token, Accept: "application/json" };
    const started = globalThis.performance?.now ? performance.now() : Date.now();
    let status, data;
    const capacitor = this.capacitor();
    const nativeHttp = this.nativeHttp();
    if (capacitor?.isNativePlatform?.() && nativeHttp?.get) {
      const response = await nativeHttp.get({ url, headers, connectTimeout: 12000, readTimeout: 18000 });
      status = Number(response?.status || 0);
      data = this.parseResponseData(response?.data);
    } else {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), 18000) : null;
      try {
        const response = await fetch(url, { method: "GET", headers, cache: "no-store", signal: controller?.signal });
        status = response.status;
        data = this.parseResponseData(await response.text());
      } catch (error) {
        const message = error?.name === "AbortError"
          ? "A Cloudflare demorou demais para responder. Verifique a conexão e tente novamente."
          : "Não foi possível alcançar a API Cloudflare. Verifique a internet, DNS ou bloqueio de rede.";
        throw Object.assign(new Error(message), { elapsedMs: Math.max(0, Math.round((globalThis.performance?.now ? performance.now() : Date.now()) - started)) });
      } finally {
        if (timeout !== null) clearTimeout(timeout);
      }
    }
    const elapsedMs = Math.max(0, Math.round((globalThis.performance?.now ? performance.now() : Date.now()) - started));
    const detail = Array.isArray(data?.errors) ? data.errors.map(item => item?.message).filter(Boolean).join("; ") : "";
    if (status === 401) throw Object.assign(new Error("Token inválido, expirado ou revogado. Gere um novo API Token."), { status, elapsedMs });
    if (status === 403) throw Object.assign(new Error("Permissão insuficiente para esta consulta. Confira as permissões de leitura e o escopo de recursos do token."), { status, elapsedMs });
    if (status === 429) throw Object.assign(new Error("Limite de requisições da Cloudflare atingido. Aguarde e tente novamente."), { status, elapsedMs });
    if (status >= 500) throw Object.assign(new Error("Instabilidade temporária na API Cloudflare (HTTP " + status + "). Tente novamente mais tarde."), { status, elapsedMs });
    if (status < 200 || status >= 300) throw Object.assign(new Error("Cloudflare respondeu com HTTP " + status + (detail ? ": " + detail : ".")), { status, elapsedMs });
    if (!data || data.success !== true) throw Object.assign(new Error(detail || "A Cloudflare retornou uma resposta inesperada."), { status, elapsedMs });
    this.lastRequestElapsedMs = elapsedMs;
    return { data, status, elapsedMs };
  },
  async requestAccounts(token) {
    const response = await this.apiRequest("/accounts", token);
    if (!Array.isArray(response.data.result)) throw new Error("A Cloudflare retornou uma lista de contas em formato inesperado.");
    return response.data.result;
  },
  readHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(this.historyKey) || "[]");
      return Array.isArray(value) ? value.slice(0, 10) : [];
    } catch (_) { return []; }
  },
  saveHistory(entry) {
    const safe = {
      date: new Date().toISOString(),
      outcome: String(entry.outcome || "unknown").slice(0, 24),
      token: String(entry.token || "not_checked").slice(0, 24),
      accountRead: String(entry.accountRead || "not_checked").slice(0, 24),
      elapsedMs: Number.isFinite(entry.elapsedMs) ? Math.max(0, Math.round(entry.elapsedMs)) : null,
      message: String(entry.message || "").slice(0, 180)
    };
    try {
      const history = [safe, ...this.readHistory()].slice(0, 10);
      localStorage.setItem(this.historyKey, JSON.stringify(history));
      this.renderHistory();
    } catch (_) {
      const node = this.el("cloudflareHistory");
      if (node) node.textContent = "Não foi possível salvar o histórico local neste aparelho.";
    }
  },
  renderHistory() {
    const list = this.el("cloudflareHistory");
    if (!list) return;
    list.replaceChildren();
    const history = this.readHistory();
    if (!history.length) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhum diagnóstico realizado ainda.";
      list.appendChild(empty);
      return;
    }
    history.forEach(item => {
      const row = document.createElement("div");
      row.className = "cloudflare-history-item";
      const title = document.createElement("strong");
      title.textContent = item.outcome === "success" ? "Diagnóstico aprovado" : "Diagnóstico com falha";
      const detail = document.createElement("span");
      const date = new Date(item.date);
      detail.textContent = (Number.isNaN(date.getTime()) ? "Data desconhecida" : date.toLocaleString()) +
        " • Token: " + item.token + " • Account Read: " + item.accountRead +
        (item.elapsedMs === null ? "" : " • " + item.elapsedMs + " ms");
      const message = document.createElement("p");
      message.textContent = item.message;
      row.append(title, detail, message);
      list.appendChild(row);
    });
  },
  async diagnose() {
    const button = this.el("cloudflareDiagnose");
    if (button) button.disabled = true;
    const connection = this.el("cloudflareConnection");
    this.status("Aguardando autenticação para executar o diagnóstico...");
    let tokenState = "not_checked";
    let accountState = "not_checked";
    let elapsed = 0;
    try {
      const token = await this.getToken();
      this.status("Verificando validade do API Token...");
      const verified = await this.apiRequest("/user/tokens/verify", token);
      tokenState = verified.data.result?.status || "unknown";
      elapsed += verified.elapsedMs;
      if (tokenState !== "active") throw Object.assign(new Error("O token foi reconhecido, mas seu status é " + tokenState + ". Gere ou reative um token."), { diagnosticToken: tokenState });
      this.status("Token ativo. Testando acesso de leitura às contas...");
      this.lastRequestElapsedMs = 0;
      const accounts = await this.requestAccounts(token);
      accountState = "passed";
      elapsed += Math.max(0, Number(this.lastRequestElapsedMs || 0));
      this.renderAccounts(accounts);
      if (connection) connection.textContent = "Conectada";
      const message = "Token ativo; leitura de contas aprovada (" + accounts.length + " conta(s)).";
      this.status(message + " Tempo medido: " + elapsed + " ms.");
      this.saveHistory({ outcome: "success", token: "active", accountRead: "passed", elapsedMs: elapsed, message });
    } catch (error) {
      if (error?.diagnosticToken) tokenState = error.diagnosticToken;
      if (error?.status === 401) tokenState = "invalid";
      if (error?.status === 403 && accountState === "not_checked") accountState = "denied";
      if (Number.isFinite(error?.elapsedMs)) elapsed += error.elapsedMs;
      if (connection) connection.textContent = "Não conectada";
      const message = error?.message || "Falha inesperada durante o diagnóstico.";
      this.status(message);
      this.saveHistory({ outcome: "failure", token: tokenState, accountRead: accountState, elapsedMs: elapsed || null, message });
    } finally {
      if (button) button.disabled = false;
    }
  },
  async refresh() {
    return this.diagnose();
  },
  renderOverview() {
    const workers = Object.values(this.resourceCache.workers).reduce((total, items) => total + items.length, 0);
    const pages = Object.values(this.resourceCache.pages).reduce((total, items) => total + items.length, 0);
    const values = {
      cloudflareOverviewAccounts: this.accounts.length ? String(this.accounts.length) : "—",
      cloudflareOverviewWorkers: String(workers),
      cloudflareOverviewPages: String(pages),
      cloudflareOverviewZones: String(Object.values(this.resourceCache.zones).reduce((total, items) => total + items.length, 0)),
      cloudflareOverviewR2: String(Object.values(this.storageCache.r2).reduce((total, items) => total + items.length, 0)),
      cloudflareOverviewD1: String(Object.values(this.storageCache.d1).reduce((total, items) => total + items.length, 0)),
      cloudflareOverviewKV: String(Object.values(this.storageCache.kv).reduce((total, items) => total + items.length, 0)),
      cloudflareOverviewUpdated: this.overviewUpdatedAt
        ? "Última atualização: " + new Date(this.overviewUpdatedAt).toLocaleString()
        : "Aguardando primeira consulta de recursos"
    };
    Object.entries(values).forEach(([id, value]) => {
      const node = this.el(id);
      if (node) node.textContent = value;
    });
  },
  renderAccounts(accounts) {
    this.accounts = Array.isArray(accounts) ? accounts : [];
    this.resourceCache = { workers: {}, pages: {}, zones: {} };
    this.storageCache = { r2: {}, d1: {}, kv: {} };
    this.zoneView = null;
    const zones = this.el("cloudflareZones");
    if (zones) { zones.replaceChildren(); zones.hidden = true; }
    this.overviewUpdatedAt = new Date().toISOString();
    const count = this.el("cloudflareAccountCount");
    const list = this.el("cloudflareAccounts");
    if (count) count.textContent = String(accounts.length);
    if (!list) return;
    list.replaceChildren();
    const title = document.createElement("h3");
    title.textContent = "Contas disponíveis";
    list.appendChild(title);
    accounts.forEach(account => {
      const item = document.createElement("div");
      item.className = "cloudflare-account";
      const name = document.createElement("strong");
      name.textContent = account.name || "Conta sem nome";
      const id = document.createElement("span");
      id.textContent = account.id || "";
      item.append(name, id);
      const actions = document.createElement("div");
      actions.className = "cloudflare-account-actions";
      [
        ["workers", "CONSULTAR WORKERS"],
        ["pages", "CONSULTAR PAGES"],
        ["zones", "CONSULTAR DOMÍNIOS / ZONAS"],
        ["storage", "EXPLORAR R2 / D1 / KV"]
      ].forEach(([resource, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-blue cloudflare-resource-button";
        button.dataset.cloudflareResource = resource;
        button.dataset.accountId = String(account.id || "");
        button.textContent = label;
        button.disabled = !account.id;
        actions.appendChild(button);
      });
      item.append(id, actions);
      list.appendChild(item);
    });
    list.hidden = accounts.length === 0;
    this.renderOverview();
  },
  async loadZones(accountId, page = 1, search = "", status = "") {
    const account = this.accounts.find(item => String(item.id || "") === String(accountId));
    if (!account) return;
    const container = this.el("cloudflareZones");
    if (!container) return;
    this.zoneView = { accountId: String(accountId), accountName: account.name || "Conta Cloudflare", page, search, status, totalPages: 1 };
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando domínios e zonas…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const params = ["account.id=" + encodeURIComponent(String(accountId)), "page=" + page, "per_page=50", "order=name", "direction=asc"];
      if (search) params.push("name=" + encodeURIComponent(search));
      if (status) params.push("status=" + encodeURIComponent(status));
      const response = await this.apiRequest("/zones?" + params.join("&"), token);
      if (!Array.isArray(response.data.result)) throw new Error("A Cloudflare retornou uma lista de zonas em formato inesperado.");
      const info = response.data.result_info || {};
      this.zoneView.totalPages = Math.max(1, Number(info.total_pages || 1));
      this.resourceCache.zones[String(accountId)] = response.data.result;
      this.overviewUpdatedAt = new Date().toISOString();
      this.renderOverview();
      this.renderZones(response.data.result, info);
      this.status(response.data.result.length + " domínio(s)/zona(s) encontrados na página " + page + " de " + this.zoneView.totalPages + ".");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.status === 403
        ? "Sem permissão para listar domínios e zonas. No API Token, habilite Zone → Zone → Read (Zone Zone Read) no escopo das zonas desejadas."
        : (error?.message || "Não foi possível consultar domínios e zonas.");
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderZones(items, info = {}) {
    const container = this.el("cloudflareZones");
    const state = this.zoneView;
    if (!container || !state) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Domínios e zonas • " + state.accountName;
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Consulta somente leitura. Exibindo até 50 zonas por página.";
    container.appendChild(note);

    const filters = document.createElement("div");
    filters.className = "cloudflare-zone-filters";
    const search = document.createElement("input");
    search.id = "cloudflareZoneSearch";
    search.type = "search";
    search.value = state.search;
    search.placeholder = "Pesquisar domínio";
    search.setAttribute("aria-label", "Pesquisar domínio");
    const status = document.createElement("select");
    status.id = "cloudflareZoneStatus";
    status.setAttribute("aria-label", "Filtrar por status");
    [["", "Todos os status"], ["active", "Ativo"], ["pending", "Pendente"], ["initializing", "Inicializando"], ["moved", "Movido"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = value === state.status;
      status.appendChild(option);
    });
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn-blue";
    apply.dataset.cloudflareZoneAction = "apply";
    apply.textContent = "FILTRAR";
    filters.append(search, status, apply);
    container.appendChild(filters);

    const pagination = document.createElement("div");
    pagination.className = "cloudflare-zone-pagination";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "btn-blue";
    previous.dataset.cloudflareZoneAction = "previous";
    previous.textContent = "ANTERIOR";
    previous.disabled = state.page <= 1;
    const pageLabel = document.createElement("span");
    pageLabel.textContent = "Página " + state.page + " de " + state.totalPages + (Number.isFinite(Number(info.total_count)) ? " • " + info.total_count + " zonas" : "");
    const next = document.createElement("button");
    next.type = "button";
    next.className = "btn-blue";
    next.dataset.cloudflareZoneAction = "next";
    next.textContent = "PRÓXIMA";
    next.disabled = state.page >= state.totalPages;
    pagination.append(previous, pageLabel, next);
    container.appendChild(pagination);

    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhum domínio ou zona corresponde aos filtros.";
      container.appendChild(empty);
      return;
    }
    items.forEach(zone => {
      const card = document.createElement("article");
      card.className = "cloudflare-account cloudflare-zone-card";
      const name = document.createElement("strong");
      name.textContent = zone.name || "Domínio sem nome";
      const details = document.createElement("span");
      const statusLabels = { active: "Ativo", pending: "Pendente", initializing: "Inicializando", moved: "Movido" };
      details.textContent = "Status: " + (statusLabels[zone.status] || zone.status || "Não informado") +
        " • Tipo: " + (zone.type || "Não informado") +
        " • Plano: " + (zone.plan?.name || zone.plan?.legacy_id || "Não informado");
      const account = document.createElement("span");
      account.textContent = "Conta: " + (zone.account?.name || state.accountName) + (zone.paused ? " • Zona pausada" : "");
      const auditButton = document.createElement("button");
      auditButton.type = "button";
      auditButton.className = "btn-blue cloudflare-resource-button";
      auditButton.dataset.cloudflareAuditZone = String(zone.id || "");
      auditButton.dataset.cloudflareAuditZoneName = String(zone.name || "");
      auditButton.textContent = "AUDITAR SEGURANÇA";
      auditButton.disabled = !zone.id;
      const sslButton = document.createElement("button");
      sslButton.type = "button";
      sslButton.className = "btn-blue cloudflare-resource-button";
      sslButton.dataset.cloudflareSslZone = String(zone.id || "");
      sslButton.dataset.cloudflareSslZoneName = String(zone.name || "");
      sslButton.textContent = "MONITORAR SSL/TLS";
      sslButton.disabled = !zone.id;
      const cacheButton = document.createElement("button");
      cacheButton.type = "button";
      cacheButton.className = "btn-blue cloudflare-resource-button";
      cacheButton.dataset.cloudflareCacheZone = String(zone.id || "");
      cacheButton.dataset.cloudflareCacheZoneName = String(zone.name || "");
      cacheButton.textContent = "MONITORAR CACHE / CDN";
      cacheButton.disabled = !zone.id;
      const analyticsRange = document.createElement("select");
      analyticsRange.className = "cloudflare-analytics-range";
      analyticsRange.dataset.cloudflareAnalyticsRange = String(zone.id || "");
      [["1h", "Última hora"], ["24h", "Últimas 24 horas"], ["7d", "Últimos 7 dias"], ["30d", "Últimos 30 dias"]].forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        analyticsRange.appendChild(option);
      });
      const analyticsButton = document.createElement("button");
      analyticsButton.type = "button";
      analyticsButton.className = "btn-blue cloudflare-resource-button";
      analyticsButton.dataset.cloudflareAnalyticsZone = String(zone.id || "");
      analyticsButton.dataset.cloudflareAnalyticsZoneName = String(zone.name || "");
      analyticsButton.textContent = "MONITORAR TRÁFEGO";
      analyticsButton.disabled = !zone.id;
      const dnsButton = document.createElement("button");
      dnsButton.type = "button";
      dnsButton.className = "btn-blue cloudflare-resource-button";
      dnsButton.dataset.cloudflareDnsZone = String(zone.id || "");
      dnsButton.dataset.cloudflareDnsZoneName = String(zone.name || "");
      dnsButton.textContent = "CONSULTAR REGISTROS DNS";
      dnsButton.disabled = !zone.id;
      card.append(name, details, account, analyticsRange, analyticsButton, auditButton, sslButton, cacheButton, dnsButton);
      if (Array.isArray(zone.name_servers) && zone.name_servers.length) {
        const nameservers = document.createElement("span");
        nameservers.textContent = "Nameservers: " + zone.name_servers.join(", ");
        card.appendChild(nameservers);
      }
      if (zone.activated_on) {
        const activated = document.createElement("span");
        activated.textContent = "Ativado em: " + new Date(zone.activated_on).toLocaleString();
        card.appendChild(activated);
      }
      container.appendChild(card);
    });
  },
  async auditZoneSecurity(zoneId, zoneName) {
    if (!zoneId || !zoneName) return;
    const container = this.el("cloudflareSecurityAudit");
    if (!container) return;
    this.securityAuditView = { zoneId: String(zoneId), zoneName: String(zoneName) };
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Auditando configurações de segurança, firewall e WAF…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const base = "/zones/" + encodeURIComponent(String(zoneId));
      const endpoints = [
        ["settings", base + "/settings"],
        ["firewall", base + "/firewall/rules?page=1&per_page=50"],
        ["rulesets", base + "/rulesets?per_page=50"]
      ];
      const results = await Promise.allSettled(endpoints.map(([, path]) => this.apiRequest(path, token)));
      const data = {};
      const errors = {};
      results.forEach((result, index) => {
        const key = endpoints[index][0];
        if (result.status === "fulfilled") data[key] = result.value.data;
        else errors[key] = result.reason?.status === 403
          ? (key === "settings" ? "Sem permissão Zone Settings Read."
            : key === "firewall" ? "Sem permissão Firewall Services Read."
            : "Sem permissão Zone WAF Read ou Rulesets Read.")
          : (result.reason?.message || "Consulta indisponível.");
      });
      this.renderSecurityAudit(data, errors);
      this.status("Auditoria de segurança de " + zoneName + ": " + Object.keys(data).length + " de 3 consultas concluídas.");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.message || "Não foi possível executar a auditoria de segurança.";
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderSecurityAudit(data = {}, errors = {}) {
    const container = this.el("cloudflareSecurityAudit");
    const state = this.securityAuditView;
    if (!container || !state) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Auditoria de segurança • " + state.zoneName;
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Somente leitura. A auditoria mostra configurações e metadados das regras; não testa ataques, não verifica falsos positivos e não altera proteções.";
    container.appendChild(note);

    const settings = Array.isArray(data.settings?.result) ? data.settings.result : [];
    const settingMap = new Map(settings.filter(item => item && typeof item.id === "string").map(item => [item.id, item.value]));
    const settingLabels = {
      security_level: "Nível de segurança",
      waf: "WAF",
      browser_check: "Verificação de integridade do navegador",
      bot_fight_mode: "Bot Fight Mode",
      challenge_ttl: "Duração do desafio",
      security_header: "Cabeçalho de segurança"
    };
    const formatValue = value => {
      if (value === true) return "Ativado";
      if (value === false) return "Desativado";
      if (value === null || value === undefined || value === "") return "Não informado";
      const map = { essentially_off: "Essencialmente desativado", low: "Baixo", medium: "Médio", high: "Alto", under_attack: "Sob ataque", on: "Ativado", off: "Desativado", strict: "Estrito", js_challenge: "Desafio JavaScript", managed_challenge: "Desafio gerenciado", block: "Bloquear", challenge: "Desafiar", log: "Registrar" };
      return map[String(value).toLowerCase()] || String(value);
    };
    const settingsCard = document.createElement("article");
    settingsCard.className = "cloudflare-account cloudflare-security-card";
    const settingsTitle = document.createElement("strong");
    settingsTitle.textContent = "Proteções da zona";
    settingsCard.appendChild(settingsTitle);
    if (data.settings) {
      let found = 0;
      Object.entries(settingLabels).forEach(([id, label]) => {
        if (!settingMap.has(id)) return;
        found++;
        const line = document.createElement("span");
        line.textContent = label + ": " + formatValue(settingMap.get(id));
        settingsCard.appendChild(line);
      });
      if (!found) {
        const empty = document.createElement("span");
        empty.textContent = "A API não retornou os indicadores de segurança esperados.";
        settingsCard.appendChild(empty);
      }
    } else {
      const error = document.createElement("span");
      error.textContent = errors.settings || "Configurações indisponíveis.";
      settingsCard.appendChild(error);
    }
    container.appendChild(settingsCard);

    const firewallRules = Array.isArray(data.firewall?.result) ? data.firewall.result : null;
    const firewallCard = document.createElement("article");
    firewallCard.className = "cloudflare-account cloudflare-security-card";
    const firewallTitle = document.createElement("strong");
    firewallTitle.textContent = "Regras de firewall (até 50)";
    firewallCard.appendChild(firewallTitle);
    if (firewallRules) {
      const active = firewallRules.filter(rule => rule.paused !== true).length;
      const paused = firewallRules.length - active;
      const summary = document.createElement("span");
      summary.textContent = firewallRules.length + " regra(s) listada(s) • " + active + " ativa(s) • " + paused + " pausada(s)";
      firewallCard.appendChild(summary);
      if (!firewallRules.length) {
        const empty = document.createElement("span");
        empty.textContent = "Nenhuma regra de firewall retornada nesta página.";
        firewallCard.appendChild(empty);
      }
      firewallRules.forEach(rule => {
        const item = document.createElement("div");
        item.className = "cloudflare-security-rule";
        const title = document.createElement("strong");
        title.textContent = rule.description || "Regra sem descrição";
        const details = document.createElement("span");
        details.textContent = "Ação: " + formatValue(rule.action) + " • " + (rule.paused ? "Pausada" : "Ativa") +
          (rule.priority === undefined ? "" : " • Prioridade: " + rule.priority);
        item.append(title, details);
        if (rule.filter?.expression) {
          const expression = document.createElement("span");
          expression.textContent = "Expressão: " + String(rule.filter.expression);
          item.appendChild(expression);
        }
        firewallCard.appendChild(item);
      });
    } else {
      const error = document.createElement("span");
      error.textContent = errors.firewall || "Regras de firewall indisponíveis.";
      firewallCard.appendChild(error);
    }
    container.appendChild(firewallCard);

    const rulesets = Array.isArray(data.rulesets?.result) ? data.rulesets.result : null;
    const wafCard = document.createElement("article");
    wafCard.className = "cloudflare-account cloudflare-security-card";
    const wafTitle = document.createElement("strong");
    wafTitle.textContent = "WAF e Rulesets (até 50)";
    wafCard.appendChild(wafTitle);
    if (rulesets) {
      const relevant = rulesets.filter(item => /firewall|ddos|sbfm|waf/i.test([item.phase, item.name, item.kind].join(" ")));
      const summary = document.createElement("span");
      summary.textContent = rulesets.length + " ruleset(s) listados • " + relevant.length + " relacionado(s) a WAF, firewall ou DDoS";
      wafCard.appendChild(summary);
      if (!rulesets.length) {
        const empty = document.createElement("span");
        empty.textContent = "Nenhum ruleset retornado para esta zona.";
        wafCard.appendChild(empty);
      }
      rulesets.forEach(item => {
        const line = document.createElement("span");
        line.textContent = (item.name || "Ruleset sem nome") + " • Fase: " + (item.phase || "não informada") +
          " • Tipo: " + (item.kind || "não informado") +
          (item.last_updated ? " • Atualizado: " + new Date(item.last_updated).toLocaleString() : "");
        wafCard.appendChild(line);
      });
    } else {
      const error = document.createElement("span");
      error.textContent = errors.rulesets || "Rulesets/WAF indisponíveis.";
      wafCard.appendChild(error);
    }
    container.appendChild(wafCard);
  },
  async loadCacheCdn(zoneId, zoneName) {
    if (!zoneId || !zoneName) return;
    const container = this.el("cloudflareCacheCdn");
    if (!container) return;
    this.cacheCdnView = { zoneId: String(zoneId), zoneName: String(zoneName) };
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando cache, CDN e regras de cache…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const base = "/zones/" + encodeURIComponent(String(zoneId));
      const endpoints = [
        ["settings", base + "/settings"],
        ["reserve", base + "/cache/cache_reserve"],
        ["regional", base + "/cache/regional_tiered_cache"],
        ["smart", base + "/cache/tiered_cache_smart_topology_enable"],
        ["variants", base + "/cache/variants"],
        ["rules", base + "/rulesets/phases/http_request_cache_settings/entrypoint"]
      ];
      const results = await Promise.allSettled(endpoints.map(([, path]) => this.apiRequest(path, token)));
      const data = {};
      const errors = {};
      results.forEach((result, index) => {
        const key = endpoints[index][0];
        if (result.status === "fulfilled") data[key] = result.value.data.result;
        else errors[key] = result.reason?.status === 403
          ? (key === "rules" ? "Sem permissão Cache Settings Read." : "Sem permissão Zone Settings Read.")
          : (result.reason?.message || "Consulta indisponível.");
      });
      this.renderCacheCdn(data, errors);
      this.status("Monitoramento de cache/CDN de " + zoneName + ": " + Object.keys(data).length + " de 6 consultas concluídas.");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.message || "Não foi possível consultar cache e CDN.";
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderCacheCdn(data = {}, errors = {}) {
    const container = this.el("cloudflareCacheCdn");
    const state = this.cacheCdnView;
    if (!container || !state) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Monitoramento de cache e CDN • " + state.zoneName;
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Somente leitura. As configurações e regras são consultadas na Cloudflare; esta tela não executa purga de cache, não altera regras e não mede hit ratio ou tráfego em tempo real.";
    container.appendChild(note);

    const settingMap = new Map();
    if (Array.isArray(data.settings)) data.settings.forEach(item => {
      if (item && typeof item.id === "string") settingMap.set(item.id, item.value);
    });
    const labels = {
      cache_level: "Nível de cache",
      browser_cache_ttl: "TTL do cache do navegador",
      development_mode: "Modo de desenvolvimento",
      origin_cache_control: "Respeitar Cache-Control da origem",
      always_online: "Always Online",
      brotli: "Compressão Brotli",
      polish: "Polish (otimização de imagens)",
      mirage: "Mirage (otimização de imagens)",
      rocket_loader: "Rocket Loader",
      early_hints: "Early Hints",
      sort_query_string_for_cache: "Ordenar parâmetros da URL para cache"
    };
    const formatValue = value => {
      if (value === true) return "Ativado";
      if (value === false) return "Desativado";
      if (value === null || value === undefined || value === "") return "Não informado";
      if (typeof value === "number") {
        if (value >= 86400 && value % 86400 === 0) return (value / 86400) + " dia(s)";
        if (value >= 3600 && value % 3600 === 0) return (value / 3600) + " hora(s)";
        if (value >= 60 && value % 60 === 0) return (value / 60) + " minuto(s)";
      }
      const map = { basic: "Básico", simplified: "Simplificado", aggressive: "Agressivo", no_query_string: "Sem query string", ignore_query_string: "Ignorar query string", standard: "Padrão", on: "Ativado", off: "Desativado" };
      return map[String(value).toLowerCase()] || String(value);
    };
    const settingsCard = document.createElement("article");
    settingsCard.className = "cloudflare-account cloudflare-cache-card";
    const settingsTitle = document.createElement("strong");
    settingsTitle.textContent = "Configurações de cache e CDN";
    settingsCard.appendChild(settingsTitle);
    if (Array.isArray(data.settings)) {
      let found = 0;
      Object.entries(labels).forEach(([id, label]) => {
        if (!settingMap.has(id)) return;
        found++;
        const line = document.createElement("span");
        line.textContent = label + ": " + formatValue(settingMap.get(id));
        settingsCard.appendChild(line);
      });
      if (!found) {
        const empty = document.createElement("span");
        empty.textContent = "A API não retornou as configurações de cache esperadas.";
        settingsCard.appendChild(empty);
      }
    } else {
      const error = document.createElement("span");
      error.textContent = errors.settings || "Configurações indisponíveis.";
      settingsCard.appendChild(error);
    }
    container.appendChild(settingsCard);

    const featureLabels = [
      ["reserve", "Cache Reserve"],
      ["regional", "Regional Tiered Cache"],
      ["smart", "Smart Tiered Cache"]
    ];
    featureLabels.forEach(([key, label]) => {
      const card = document.createElement("article");
      card.className = "cloudflare-account cloudflare-cache-card";
      const title = document.createElement("strong");
      title.textContent = label;
      card.appendChild(title);
      if (data[key] && typeof data[key] === "object") {
        const line = document.createElement("span");
        line.textContent = "Status: " + formatValue(data[key].value) +
          (data[key].editable === false ? " • Gerenciado pela Cloudflare" : "");
        card.appendChild(line);
        if (data[key].modified_on) {
          const modified = document.createElement("span");
          modified.textContent = "Última alteração informada: " + new Date(data[key].modified_on).toLocaleString();
          card.appendChild(modified);
        }
      } else {
        const error = document.createElement("span");
        error.textContent = errors[key] || "Informação indisponível.";
        card.appendChild(error);
      }
      container.appendChild(card);
    });

    const variantsCard = document.createElement("article");
    variantsCard.className = "cloudflare-account cloudflare-cache-card";
    const variantsTitle = document.createElement("strong");
    variantsTitle.textContent = "Cache de variantes de imagem";
    variantsCard.appendChild(variantsTitle);
    if (data.variants && typeof data.variants === "object") {
      const value = data.variants.value || {};
      const active = Object.entries(value).filter(([, types]) => Array.isArray(types) && types.length);
      const line = document.createElement("span");
      line.textContent = active.length
        ? active.map(([extension, types]) => extension.toUpperCase() + ": " + types.join(", ")).join(" • ")
        : "Nenhuma variante de imagem configurada.";
      variantsCard.appendChild(line);
    } else {
      const error = document.createElement("span");
      error.textContent = errors.variants || "Configuração de variantes indisponível.";
      variantsCard.appendChild(error);
    }
    container.appendChild(variantsCard);

    const rulesCard = document.createElement("article");
    rulesCard.className = "cloudflare-account cloudflare-cache-card";
    const rulesTitle = document.createElement("strong");
    rulesTitle.textContent = "Regras de cache (Cache Rules)";
    rulesCard.appendChild(rulesTitle);
    if (data.rules && typeof data.rules === "object") {
      const rules = Array.isArray(data.rules.rules) ? data.rules.rules : [];
      const summary = document.createElement("span");
      summary.textContent = rules.length + " regra(s) no ruleset de cache.";
      rulesCard.appendChild(summary);
      if (!rules.length) {
        const empty = document.createElement("span");
        empty.textContent = "Nenhuma regra retornada para esta fase.";
        rulesCard.appendChild(empty);
      }
      rules.forEach(rule => {
        const item = document.createElement("div");
        item.className = "cloudflare-cache-rule";
        const name = document.createElement("strong");
        name.textContent = rule.description || "Regra sem descrição";
        const details = document.createElement("span");
        details.textContent = "Ação: " + (rule.action || "não informada") +
          " • " + (rule.enabled === false ? "Desativada" : "Ativa");
        item.append(name, details);
        if (rule.expression) {
          const expression = document.createElement("span");
          expression.textContent = "Expressão: " + String(rule.expression);
          item.appendChild(expression);
        }
        rulesCard.appendChild(item);
      });
    } else {
      const error = document.createElement("span");
      error.textContent = errors.rules || "Regras de cache indisponíveis.";
      rulesCard.appendChild(error);
    }
    container.appendChild(rulesCard);
  },
  async loadSslTls(zoneId, zoneName) {
    if (!zoneId || !zoneName) return;
    const container = this.el("cloudflareSslTls");
    if (!container) return;
    this.sslView = { zoneId: String(zoneId), zoneName: String(zoneName) };
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando configurações SSL/TLS e certificados…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const endpoints = [
        ["settings", "/zones/" + encodeURIComponent(String(zoneId)) + "/settings"],
        ["universal", "/zones/" + encodeURIComponent(String(zoneId)) + "/ssl/universal/settings"],
        ["certificates", "/zones/" + encodeURIComponent(String(zoneId)) + "/ssl/certificate_packs?page=1&per_page=20"]
      ];
      const results = await Promise.allSettled(endpoints.map(([, path]) => this.apiRequest(path, token)));
      const data = {};
      const errors = {};
      results.forEach((result, index) => {
        const key = endpoints[index][0];
        if (result.status === "fulfilled") data[key] = result.value.data.result;
        else errors[key] = result.reason?.status === 403
          ? (key === "settings"
            ? "Sem permissão Zone Settings Read."
            : "Sem permissão SSL and Certificates Read.")
          : (result.reason?.message || "Consulta indisponível.");
      });
      this.renderSslTls(data, errors);
      const successCount = Object.keys(data).length;
      this.status("Monitoramento SSL/TLS de " + zoneName + ": " + successCount + " de 3 consultas concluídas.");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.message || "Não foi possível consultar SSL/TLS.";
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderSslTls(data = {}, errors = {}) {
    const container = this.el("cloudflareSslTls");
    const state = this.sslView;
    if (!container || !state) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Monitoramento SSL/TLS • " + state.zoneName;
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Somente leitura. Exibe as configurações da zona e os pacotes de certificados conhecidos pela Cloudflare. Não substitui uma verificação externa da validade do HTTPS no navegador.";
    container.appendChild(note);

    const settingMap = new Map();
    if (Array.isArray(data.settings)) data.settings.forEach(item => {
      if (item && typeof item.id === "string") settingMap.set(item.id, item.value);
    });
    const labels = {
      ssl: "Modo SSL/TLS",
      min_tls_version: "Versão mínima TLS",
      tls_1_3: "TLS 1.3",
      always_use_https: "Sempre usar HTTPS",
      automatic_https_rewrites: "Reescrita automática HTTPS",
      opportunistic_encryption: "Criptografia oportunista"
    };
    const displayValue = value => {
      if (value === true) return "Ativado";
      if (value === false) return "Desativado";
      if (value === null || value === undefined || value === "") return "Não informado";
      const normalized = String(value);
      const modes = { off: "Desativado", flexible: "Flexível", full: "Completo", strict: "Completo (estrito)", auto: "Automático", custom: "Personalizado" };
      return modes[normalized.toLowerCase()] || normalized;
    };
    const settingsCard = document.createElement("article");
    settingsCard.className = "cloudflare-account cloudflare-ssl-card";
    const settingsTitle = document.createElement("strong");
    settingsTitle.textContent = "Configurações da zona";
    settingsCard.appendChild(settingsTitle);
    if (data.settings) {
      Object.entries(labels).forEach(([id, label]) => {
        if (!settingMap.has(id)) return;
        const line = document.createElement("span");
        line.textContent = label + ": " + displayValue(settingMap.get(id));
        settingsCard.appendChild(line);
      });
      if (settingsCard.children.length === 1) {
        const empty = document.createElement("span");
        empty.textContent = "A API não retornou as configurações SSL/TLS esperadas.";
        settingsCard.appendChild(empty);
      }
    } else {
      const error = document.createElement("span");
      error.textContent = errors.settings || "Configurações indisponíveis.";
      settingsCard.appendChild(error);
    }
    container.appendChild(settingsCard);

    const universalCard = document.createElement("article");
    universalCard.className = "cloudflare-account cloudflare-ssl-card";
    const universalTitle = document.createElement("strong");
    universalTitle.textContent = "Universal SSL";
    universalCard.appendChild(universalTitle);
    if (data.universal) {
      const enabled = document.createElement("span");
      enabled.textContent = "Status: " + (data.universal.enabled === true ? "Ativado" : data.universal.enabled === false ? "Desativado" : "Não informado");
      universalCard.appendChild(enabled);
    } else {
      const error = document.createElement("span");
      error.textContent = errors.universal || "Status Universal SSL indisponível.";
      universalCard.appendChild(error);
    }
    container.appendChild(universalCard);

    const certificatesTitle = document.createElement("h3");
    certificatesTitle.textContent = "Pacotes de certificados (até 20)";
    container.appendChild(certificatesTitle);
    if (!Array.isArray(data.certificates)) {
      const error = document.createElement("p");
      error.textContent = errors.certificates || "Não foi possível consultar os certificados.";
      container.appendChild(error);
      return;
    }
    if (!data.certificates.length) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhum pacote de certificado foi retornado para esta zona.";
      container.appendChild(empty);
      return;
    }
    data.certificates.forEach(pack => {
      const card = document.createElement("article");
      card.className = "cloudflare-account cloudflare-ssl-card";
      const title = document.createElement("strong");
      title.textContent = (pack.type || "Certificado") + " • " + (pack.status || "Status não informado");
      const hosts = document.createElement("span");
      hosts.textContent = "Domínios: " + (Array.isArray(pack.hosts) ? pack.hosts.join(", ") : "Não informado");
      card.append(title, hosts);
      const certificates = Array.isArray(pack.certificates) ? pack.certificates : [];
      if (certificates.length) certificates.forEach(cert => {
        const line = document.createElement("span");
        const expires = cert.expires_on ? new Date(cert.expires_on).toLocaleDateString() : "validade não informada";
        line.textContent = "Certificado: " + (cert.status || "status não informado") +
          " • Emissor: " + (cert.issuer || "não informado") + " • Expira: " + expires;
        card.appendChild(line);
      });
      else {
        const line = document.createElement("span");
        line.textContent = "Detalhes dos certificados não retornados neste pacote.";
        card.appendChild(line);
      }
      if (Array.isArray(pack.validation_errors) && pack.validation_errors.length) {
        const warning = document.createElement("span");
        warning.textContent = "Avisos de validação: " + pack.validation_errors.map(item => item.message || "").filter(Boolean).join(" • ");
        card.appendChild(warning);
      }
      container.appendChild(card);
    });
  },
  async loadDnsRecords(zoneId, zoneName, page = 1, type = "", search = "", proxied = "") {
    if (!zoneId || !zoneName) return;
    const container = this.el("cloudflareDns");
    if (!container) return;
    this.dnsView = { zoneId: String(zoneId), zoneName: String(zoneName), page, type, search, proxied, totalPages: 1, totalCount: null };
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando registros DNS…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const params = ["page=" + page, "per_page=50", "order=name", "direction=asc"];
      if (type) params.push("type=" + encodeURIComponent(type));
      if (search) params.push("name.contains=" + encodeURIComponent(search));
      if (proxied !== "") params.push("proxied=" + encodeURIComponent(proxied));
      const response = await this.apiRequest("/zones/" + encodeURIComponent(String(zoneId)) + "/dns_records?" + params.join("&"), token);
      if (!Array.isArray(response.data.result)) throw new Error("A Cloudflare retornou uma lista de registros DNS em formato inesperado.");
      const info = response.data.result_info || {};
      this.dnsView.totalPages = Math.max(1, Number(info.total_pages || 1));
      this.dnsView.totalCount = Number.isFinite(Number(info.total_count)) ? Number(info.total_count) : null;
      this.renderDnsRecords(response.data.result, info);
      this.status(response.data.result.length + " registro(s) DNS encontrados para " + zoneName + " • página " + page + " de " + this.dnsView.totalPages + ".");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.status === 403
        ? "Sem permissão para consultar registros DNS. No API Token, habilite Zone → DNS → Read (DNS Read) no escopo desta zona."
        : (error?.message || "Não foi possível consultar os registros DNS.");
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderDnsRecords(items, info = {}) {
    const container = this.el("cloudflareDns");
    const state = this.dnsView;
    if (!container || !state) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Registros DNS • " + state.zoneName;
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Consulta somente leitura. Até 50 registros por página. Os valores exibidos são configurações DNS da zona.";
    container.appendChild(note);

    const filters = document.createElement("div");
    filters.className = "cloudflare-dns-filters";
    const search = document.createElement("input");
    search.id = "cloudflareDnsSearch";
    search.type = "search";
    search.value = state.search;
    search.placeholder = "Pesquisar nome do registro";
    search.setAttribute("aria-label", "Pesquisar nome do registro DNS");
    const type = document.createElement("select");
    type.id = "cloudflareDnsType";
    type.setAttribute("aria-label", "Filtrar por tipo de registro DNS");
    [["", "Todos os tipos"], ...["A","AAAA","CAA","CERT","CNAME","DNSKEY","DS","HTTPS","LOC","MX","NAPTR","NS","OPENPGPKEY","PTR","SMIMEA","SRV","SSHFP","SVCB","TLSA","TXT","URI"].map(value => [value, value])].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = value === state.type;
      type.appendChild(option);
    });
    const proxied = document.createElement("select");
    proxied.id = "cloudflareDnsProxied";
    proxied.setAttribute("aria-label", "Filtrar por proxy Cloudflare");
    [["", "Proxy: todos"], ["true", "Com proxy"], ["false", "Sem proxy"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = value === state.proxied;
      proxied.appendChild(option);
    });
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "btn-blue";
    apply.dataset.cloudflareDnsAction = "apply";
    apply.textContent = "FILTRAR";
    filters.append(search, type, proxied, apply);
    container.appendChild(filters);

    const pagination = document.createElement("div");
    pagination.className = "cloudflare-zone-pagination";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "btn-blue";
    previous.dataset.cloudflareDnsAction = "previous";
    previous.textContent = "ANTERIOR";
    previous.disabled = state.page <= 1;
    const pageLabel = document.createElement("span");
    pageLabel.textContent = "Página " + state.page + " de " + state.totalPages + (state.totalCount === null ? "" : " • " + state.totalCount + " registros");
    const next = document.createElement("button");
    next.type = "button";
    next.className = "btn-blue";
    next.dataset.cloudflareDnsAction = "next";
    next.textContent = "PRÓXIMA";
    next.disabled = state.page >= state.totalPages;
    pagination.append(previous, pageLabel, next);
    container.appendChild(pagination);

    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhum registro DNS corresponde aos filtros.";
      container.appendChild(empty);
      return;
    }
    items.forEach(record => {
      const card = document.createElement("article");
      card.className = "cloudflare-account cloudflare-dns-card";
      const title = document.createElement("strong");
      title.textContent = (record.type || "DNS") + " • " + (record.name || "Nome não informado");
      const content = document.createElement("span");
      let recordContent = record.content;
      if ((recordContent === undefined || recordContent === null || recordContent === "") && record.data) {
        try { recordContent = JSON.stringify(record.data); } catch (_) { recordContent = ""; }
      }
      content.textContent = "Conteúdo: " + (recordContent === undefined || recordContent === null || recordContent === "" ? "Não informado" : String(recordContent));
      const details = document.createElement("span");
      const ttl = Number(record.ttl);
      details.textContent = "TTL: " + (ttl === 1 ? "Automático" : (Number.isFinite(ttl) && ttl > 0 ? ttl + " s" : "Não informado")) +
        " • Proxy: " + (record.proxied === true ? "Ativado" : record.proxied === false ? "Desativado" : "Não aplicável");
      card.append(title, content, details);
      const priority = record.priority ?? record.data?.priority;
      if (priority !== undefined && priority !== null) {
        const priorityNode = document.createElement("span");
        priorityNode.textContent = "Prioridade: " + String(priority);
        card.appendChild(priorityNode);
      }
      if (record.comment) {
        const comment = document.createElement("span");
        comment.textContent = "Comentário: " + String(record.comment);
        card.appendChild(comment);
      }
      container.appendChild(card);
    });
  },
  async loadResources(accountId, resource) {
    const account = this.accounts.find(item => String(item.id || "") === String(accountId));
    if (!account || !["workers", "pages"].includes(resource)) return;
    const container = this.el("cloudflareResources");
    if (!container) return;
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = resource === "workers" ? "Consultando Workers…" : "Consultando projetos Pages…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const encodedAccount = encodeURIComponent(String(accountId));
      const path = resource === "workers"
        ? "/accounts/" + encodedAccount + "/workers/scripts"
        : "/accounts/" + encodedAccount + "/pages/projects?page=1&per_page=10";
      const response = await this.apiRequest(path, token);
      if (!Array.isArray(response.data.result)) {
        throw new Error("A Cloudflare retornou uma lista de recursos em formato inesperado.");
      }
      this.resourceCache[resource][String(accountId)] = response.data.result;
      this.overviewUpdatedAt = new Date().toISOString();
      this.renderOverview();
      this.renderResources(resource, response.data.result, account.name || "Conta Cloudflare", String(accountId));
      const label = resource === "workers" ? "Workers" : "projetos Pages";
      this.status(response.data.result.length + " " + label + " encontrados em " + (account.name || "sua conta") + ".");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.status === 403
        ? (resource === "workers"
          ? "Sem permissão para listar Workers. No API Token, habilite Workers Scripts Read ou Workers Metadata Read-Only."
          : "Sem permissão para listar Pages. No API Token, habilite Pages Read ou Pages Metadata Read.")
        : (error?.message || "Não foi possível consultar os recursos.");
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderResources(resource, items, accountName, accountId) {
    const container = this.el("cloudflareResources");
    if (!container) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = (resource === "workers" ? "Workers" : "Cloudflare Pages") + " • " + accountName;
    container.appendChild(heading);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhum recurso encontrado nesta conta.";
      container.appendChild(empty);
      return;
    }
    items.forEach(item => {
      const card = document.createElement("div");
      card.className = "cloudflare-account";
      const name = document.createElement("strong");
      name.textContent = resource === "workers"
        ? (item.id || "Worker sem nome")
        : (item.name || "Projeto sem nome");
      const details = document.createElement("span");
      if (resource === "workers") {
        const updated = item.modified_on || item.created_on || item.compatibility_date;
        details.textContent = updated ? "Última informação: " + String(updated) : "Script Worker";
      } else {
        const deployment = item.canonical_deployment || {};
        const url = deployment.url || item.subdomain || "";
        details.textContent = [item.production_branch ? "Branch: " + item.production_branch : "", url ? "URL: " + url : "", item.created_on ? "Criado em: " + item.created_on : ""].filter(Boolean).join(" • ") || "Projeto Pages";
      }
      card.append(name, details);
      if (resource === "pages") {
        const inspect = document.createElement("button");
        inspect.type = "button";
        inspect.className = "btn-blue cloudflare-resource-button";
        inspect.textContent = "EXPLORAR PAGES";
        inspect.dataset.cloudflarePagesInspect = "true";
        inspect.dataset.cloudflarePagesAccount = String(accountId || "");
        inspect.dataset.cloudflarePagesName = String(item.name || "");
        card.appendChild(inspect);
      }
      if (resource === "workers") {
        const inspect = document.createElement("button");
        inspect.type = "button";
        inspect.className = "btn-blue cloudflare-resource-button";
        inspect.textContent = "EXPLORAR WORKER";
        inspect.dataset.cloudflareWorkerInspect = "true";
        inspect.dataset.cloudflareWorkerAccount = String(accountId || "");
        inspect.dataset.cloudflareWorkerName = String(item.id || "");
        card.appendChild(inspect);
      }
      container.appendChild(card);
    });
    if (resource === "pages" && items.length === 10) {
      const note = document.createElement("p");
      note.className = "github-monitor-note";
      note.textContent = "Exibindo até 10 projetos nesta consulta.";
      container.appendChild(note);
    }
  },
  async loadStorageResources(accountId) {
    const account = this.accounts.find(item => String(item.id || "") === String(accountId));
    if (!account) return;
    const container = this.el("cloudflareStorageResources");
    if (!container) return;
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando buckets R2, bancos D1 e namespaces KV…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const encoded = encodeURIComponent(String(accountId));
      const requests = [
        ["r2", "/accounts/" + encoded + "/r2/buckets?per_page=50&order=name&direction=asc"],
        ["d1", "/accounts/" + encoded + "/d1/database?page=1&per_page=50"],
        ["kv", "/accounts/" + encoded + "/storage/kv/namespaces?page=1&per_page=50&order=title&direction=asc"]
      ];
      const results = await Promise.allSettled(requests.map(([, path]) => this.apiRequest(path, token)));
      const resources = {};
      requests.forEach(([kind], index) => {
        const response = results[index];
        if (response.status === "fulfilled") {
          const result = response.value?.data?.result;
          resources[kind] = kind === "r2"
            ? (Array.isArray(result?.buckets) ? result.buckets : [])
            : (Array.isArray(result) ? result : []);
        } else {
          resources[kind] = [];
        }
      });
      this.storageCache = this.storageCache || { r2: {}, d1: {}, kv: {} };
      ["r2", "d1", "kv"].forEach(kind => {
        if (results[requests.findIndex(item => item[0] === kind)].status === "fulfilled") {
          this.storageCache[kind][String(accountId)] = resources[kind];
        }
      });
      this.overviewUpdatedAt = new Date().toISOString();
      this.renderOverview();
      this.renderStorageResources(account.name || "Conta Cloudflare", resources, requests.map(([kind], index) => ({
        kind,
        error: results[index].status === "rejected" ? results[index].reason : null
      })));
      const available = results.filter(item => item.status === "fulfilled").length;
      this.status("R2, D1 e KV: " + available + " de 3 consultas disponíveis em " + (account.name || "sua conta") + ".");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.message || "Não foi possível consultar os recursos de armazenamento.";
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderStorageResources(accountName, resources, states) {
    const container = this.el("cloudflareStorageResources");
    if (!container) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Explorador R2 • D1 • KV — " + accountName;
    container.appendChild(heading);
    const sections = [
      { kind: "r2", title: "R2 • Buckets", values: resources.r2, permission: "Workers R2 Storage Read" },
      { kind: "d1", title: "D1 • Bancos de dados", values: resources.d1, permission: "D1 Read" },
      { kind: "kv", title: "Workers KV • Namespaces", values: resources.kv, permission: "Workers KV Storage Read" }
    ];
    sections.forEach(section => {
      const block = document.createElement("section");
      block.className = "cloudflare-account";
      const title = document.createElement("strong");
      title.textContent = section.title;
      block.appendChild(title);
      const state = states.find(item => item.kind === section.kind);
      if (state?.error) {
        const error = document.createElement("p");
        error.textContent = state.error?.status === 403
          ? "Permissão necessária: " + section.permission + "."
          : (state.error?.message || "Consulta indisponível.");
        block.appendChild(error);
      } else if (!section.values.length) {
        const empty = document.createElement("p");
        empty.textContent = "Nenhum recurso encontrado ou nenhum item retornado nesta página.";
        block.appendChild(empty);
      } else {
        const count = document.createElement("p");
        count.textContent = section.values.length + " recurso(s) nesta página (limite de 50).";
        block.appendChild(count);
        section.values.slice(0, 50).forEach(item => {
          const row = document.createElement("div");
          row.className = "cloudflare-storage-item";
          const name = document.createElement("strong");
          name.textContent = section.kind === "r2"
            ? (item.name || "Bucket sem nome")
            : section.kind === "d1"
              ? (item.name || "Banco sem nome")
              : (item.title || item.id || "Namespace sem nome");
          row.appendChild(name);
          const details = document.createElement("span");
          if (section.kind === "r2") {
            details.textContent = [
              item.location ? "Localização: " + item.location : "",
              item.jurisdiction ? "Jurisdição: " + item.jurisdiction : "",
              item.storage_class ? "Classe: " + item.storage_class : "",
              item.creation_date ? "Criado em: " + item.creation_date : ""
            ].filter(Boolean).join(" • ") || "Bucket R2";
          } else if (section.kind === "d1") {
            details.textContent = [
              item.uuid || item.id ? "ID: " + (item.uuid || item.id) : "",
              item.version ? "Versão: " + item.version : "",
              item.num_tables !== undefined ? "Tabelas: " + item.num_tables : "",
              item.file_size !== undefined ? "Tamanho: " + item.file_size + " bytes" : "",
              item.created_at ? "Criado em: " + item.created_at : ""
            ].filter(Boolean).join(" • ") || "Banco D1";
          } else {
            details.textContent = [
              item.id ? "ID: " + item.id : "",
              item.jurisdiction ? "Jurisdição: " + item.jurisdiction : "",
              item.mode ? "Modo: " + item.mode : ""
            ].filter(Boolean).join(" • ") || "Namespace Workers KV";
          }
          row.appendChild(details);
          block.appendChild(row);
        });
      }
      container.appendChild(block);
    });
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Somente metadados. Não são consultados valores de objetos R2, registros D1 ou valores de chaves KV. Cada serviço exibe até 50 itens por consulta.";
    container.appendChild(note);
  },
  async loadPagesDetails(accountId, projectName) {
    const account = this.accounts.find(item => String(item.id || "") === String(accountId));
    if (!account || !/^[a-z0-9][a-z0-9-]*$/.test(String(projectName || ""))) return;
    const container = this.el("cloudflarePagesDetails");
    if (!container) return;
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando projeto, domínios e implantações do Pages " + projectName + "…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const base = "/accounts/" + encodeURIComponent(String(accountId)) + "/pages/projects/" + encodeURIComponent(String(projectName));
      const requests = [
        ["Projeto e configuração", base],
        ["Implantações recentes", base + "/deployments?page=1&per_page=10"],
        ["Domínios personalizados", base + "/domains?page=1&per_page=50"]
      ];
      const results = await Promise.allSettled(requests.map(([, path]) => this.apiRequest(path, token)));
      const details = requests.map(([label], index) => ({
        label,
        result: results[index].status === "fulfilled" ? results[index].value?.data?.result : null,
        error: results[index].status === "rejected" ? results[index].reason : null
      }));
      this.renderPagesDetails(projectName, account.name || "Conta Cloudflare", details);
      const available = details.filter(item => !item.error && item.result !== undefined).length;
      this.status("Pages " + projectName + ": " + available + " de " + details.length + " consultas disponíveis.");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.status === 403
        ? "Sem permissão para consultar Pages. Habilite Pages Metadata Read ou Pages Read no API Token."
        : (error?.message || "Não foi possível consultar este projeto Pages.");
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderPagesDetails(projectName, accountName, details) {
    const container = this.el("cloudflarePagesDetails");
    if (!container) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Gerenciador Pages • " + projectName;
    container.appendChild(heading);
    const subtitle = document.createElement("p");
    subtitle.className = "github-monitor-note";
    subtitle.textContent = accountName + " • Consulta somente leitura. Valores de variáveis, tokens e secrets nunca são exibidos.";
    container.appendChild(subtitle);
    const appendText = (parent, label, value) => {
      const row = document.createElement("p");
      row.textContent = label + ": " + (value === undefined || value === null || value === "" ? "Não informado" : String(value));
      parent.appendChild(row);
    };
    details.forEach(section => {
      const block = document.createElement("section");
      block.className = "cloudflare-account";
      const title = document.createElement("strong");
      title.textContent = section.label;
      block.appendChild(title);
      if (section.error) {
        const error = document.createElement("p");
        error.textContent = section.error?.status === 403
          ? "Permissão Pages Read insuficiente para esta consulta."
          : (section.error?.message || "Consulta indisponível.");
        block.appendChild(error);
      } else if (section.label === "Projeto e configuração") {
        const project = section.result || {};
        const config = project.build_config || {};
        const deployment = project.latest_deployment || project.canonical_deployment || {};
        appendText(block, "Status", deployment.latest_stage?.status || deployment.status || "Não informado");
        appendText(block, "Branch de produção", project.production_branch);
        appendText(block, "Framework", config.build_system || config.framework || deployment.build_config?.build_system || "Não informado");
        appendText(block, "Comando de build", config.build_command);
        appendText(block, "Diretório raiz", config.root_dir);
        appendText(block, "Diretório de saída", config.destination_dir);
        appendText(block, "Build caching", config.build_caching === true ? "Ativado" : config.build_caching === false ? "Desativado" : "Não informado");
        appendText(block, "Functions", project.uses_functions === true ? "Sim" : project.uses_functions === false ? "Não" : "Não informado");
        appendText(block, "Criado em", project.created_on);
        const domains = Array.isArray(project.domains) ? project.domains : [];
        appendText(block, "Domínios associados", domains.join(", ") || "Nenhum informado");
        appendText(block, "URL de produção", deployment.url || "");
        appendText(block, "Última implantação", deployment.id || "");
        appendText(block, "Analytics", config.web_analytics_tag ? "Configurado" : "Não informado");
      } else if (section.label === "Implantações recentes") {
        const deployments = Array.isArray(section.result) ? section.result : (Array.isArray(section.result?.result) ? section.result.result : []);
        appendText(block, "Implantações retornadas", deployments.length);
        deployments.slice(0, 10).forEach((deployment, index) => {
          const metadata = deployment.deployment_trigger?.metadata || deployment.source?.config || {};
          appendText(block, "Implantação " + (index + 1), deployment.short_id || deployment.id);
          appendText(block, "Ambiente / status", (deployment.environment || "—") + " • " + (deployment.latest_stage?.status || deployment.status || "Não informado"));
          appendText(block, "Branch", metadata.branch || "");
          appendText(block, "Commit", metadata.commit_hash || "");
          appendText(block, "Criada em", deployment.created_on);
          appendText(block, "URL", deployment.url || (Array.isArray(deployment.aliases) ? deployment.aliases[0] : ""));
        });
      } else if (section.label === "Domínios personalizados") {
        const domains = Array.isArray(section.result) ? section.result : (Array.isArray(section.result?.result) ? section.result.result : []);
        appendText(block, "Domínios retornados", domains.length);
        domains.slice(0, 50).forEach(domain => {
          appendText(block, domain.name || "Domínio", domain.status || "Status não informado");
          appendText(block, "Validação", domain.validation_data?.method || domain.validation_data?.status || "");
        });
      }
      container.appendChild(block);
    });
  },
  async loadWorkerDetails(accountId, scriptName) {
    const account = this.accounts.find(item => String(item.id || "") === String(accountId));
    if (!account || !scriptName) return;
    const container = this.el("cloudflareWorkerDetails");
    if (!container) return;
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando configurações e histórico do Worker " + scriptName + "…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const base = "/accounts/" + encodeURIComponent(String(accountId)) + "/workers/scripts/" + encodeURIComponent(String(scriptName));
      const requests = [
        ["Configurações e bindings", base + "/settings"],
        ["Implantações", base + "/deployments"],
        ["Versões", base + "/versions?page=1&per_page=10"],
        ["Agendamentos Cron", base + "/schedules"],
        ["Subdomínio workers.dev", base + "/subdomain"]
      ];
      const results = await Promise.allSettled(requests.map(([, path]) => this.apiRequest(path, token)));
      const details = requests.map(([label], index) => ({
        label,
        result: results[index].status === "fulfilled" ? results[index].value?.data?.result : null,
        error: results[index].status === "rejected" ? results[index].reason : null
      }));
      this.renderWorkerDetails(scriptName, account.name || "Conta Cloudflare", details);
      const available = details.filter(item => !item.error && item.result !== undefined).length;
      this.status("Detalhes do Worker " + scriptName + ": " + available + " de " + details.length + " consultas disponíveis.");
    } catch (error) {
      container.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error?.status === 403
        ? "Sem permissão para consultar detalhes. Habilite Workers Scripts Read (somente leitura) no token."
        : (error?.message || "Não foi possível consultar os detalhes deste Worker.");
      container.appendChild(message);
      this.status(message.textContent);
    }
  },
  renderWorkerDetails(scriptName, accountName, details) {
    const container = this.el("cloudflareWorkerDetails");
    if (!container) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Explorador de Worker • " + scriptName;
    container.appendChild(heading);
    const subtitle = document.createElement("p");
    subtitle.className = "github-monitor-note";
    subtitle.textContent = accountName + " • Informações somente leitura. Conteúdo do código e valores de secrets não são exibidos.";
    container.appendChild(subtitle);
    const appendText = (parent, label, value) => {
      const row = document.createElement("p");
      row.textContent = label + ": " + (value === undefined || value === null || value === "" ? "Não informado" : String(value));
      parent.appendChild(row);
    };
    details.forEach(section => {
      const block = document.createElement("section");
      block.className = "cloudflare-account";
      const title = document.createElement("strong");
      title.textContent = section.label;
      block.appendChild(title);
      if (section.error) {
        const error = document.createElement("p");
        error.textContent = section.error?.status === 403
          ? "Permissão insuficiente (Workers Scripts Read)."
          : (section.error?.message || "Consulta indisponível.");
        block.appendChild(error);
      } else {
        const data = section.result;
        if (section.label === "Configurações e bindings") {
          const metadata = data?.metadata || {};
          appendText(block, "Compatibilidade", data?.compatibility_date || metadata?.compatibility_date);
          appendText(block, "Última alteração", data?.created_on || metadata?.created_on);
          appendText(block, "Cache do Worker", data?.placement?.mode || data?.cache_options?.enabled === true ? "Ativo/configurado" : (data?.cache_options?.enabled === false ? "Desativado" : "Não informado"));
          const bindings = Array.isArray(data?.bindings) ? data.bindings : [];
          appendText(block, "Bindings", bindings.length);
          bindings.slice(0, 30).forEach(binding => appendText(block, "Binding " + (binding.name || "sem nome"), binding.type || "tipo não informado"));
          const flags = Array.isArray(data?.compatibility_flags) ? data.compatibility_flags : [];
          appendText(block, "Compatibility flags", flags.join(", ") || "Nenhuma informada");
        } else if (section.label === "Implantações") {
          const deployments = Array.isArray(data?.deployments) ? data.deployments : (Array.isArray(data) ? data : []);
          appendText(block, "Implantações retornadas", deployments.length);
          deployments.slice(0, 10).forEach((deployment, index) => {
            appendText(block, "Implantação " + (index + 1), deployment.id);
            appendText(block, "Criada em", deployment.created_on);
            appendText(block, "Estratégia", deployment.strategy || deployment.source);
            (Array.isArray(deployment.versions) ? deployment.versions : []).slice(0, 5).forEach(version => appendText(block, "Versão / tráfego", (version.version_id || "—") + " • " + (version.percentage ?? "—") + "%"));
          });
        } else if (section.label === "Versões") {
          const versions = Array.isArray(data?.result) ? data.result : (Array.isArray(data) ? data : []);
          appendText(block, "Versões retornadas", versions.length);
          versions.slice(0, 10).forEach(version => {
            appendText(block, "Versão " + (version.number ?? ""), version.id);
            appendText(block, "Criada em", version.metadata?.created_on);
            appendText(block, "Origem", version.metadata?.source);
            appendText(block, "Autor", version.metadata?.author_email || version.metadata?.author_id);
          });
        } else if (section.label === "Agendamentos Cron") {
          const schedules = Array.isArray(data?.schedules) ? data.schedules : [];
          appendText(block, "Agendamentos", schedules.length);
          schedules.slice(0, 20).forEach(schedule => appendText(block, "Cron", schedule.cron));
        } else if (section.label === "Subdomínio workers.dev") {
          appendText(block, "workers.dev habilitado", data?.enabled === true ? "Sim" : data?.enabled === false ? "Não" : "Não informado");
          appendText(block, "URLs de preview", data?.previews_enabled === true ? "Habilitadas" : data?.previews_enabled === false ? "Desabilitadas" : "Não informado");
        }
      }
      container.appendChild(block);
    });
  },
  async analyticsGraphqlRequest(query, variables, token) {
    const url = "https://api.cloudflare.com/client/v4/graphql";
    const headers = { Authorization: "Bearer " + token, Accept: "application/json", "Content-Type": "application/json" };
    const body = JSON.stringify({ query, variables });
    let status = 0;
    let data;
    const capacitor = this.capacitor();
    const nativeHttp = this.nativeHttp();
    if (capacitor?.isNativePlatform?.() && nativeHttp?.post) {
      const response = await nativeHttp.post({ url, headers, data: body, connectTimeout: 12000, readTimeout: 18000 });
      status = Number(response?.status || 0);
      data = this.parseResponseData(response?.data);
    } else {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), 18000) : null;
      try {
        const response = await fetch(url, { method: "POST", headers, body, cache: "no-store", signal: controller?.signal });
        status = response.status;
        data = this.parseResponseData(await response.text());
      } catch (error) {
        throw new Error(error?.name === "AbortError"
          ? "A consulta de estatísticas excedeu o tempo limite."
          : "Não foi possível alcançar a API GraphQL Analytics da Cloudflare.");
      } finally {
        if (timeout !== null) clearTimeout(timeout);
      }
    }
    if (status === 401) throw Object.assign(new Error("Token inválido ou expirado para Analytics."), { status });
    if (status === 403) throw Object.assign(new Error("Sem permissão Account Analytics Read para consultar estatísticas desta zona."), { status });
    if (status === 429) throw Object.assign(new Error("Limite de consultas Analytics atingido. Aguarde e tente novamente."), { status });
    if (status < 200 || status >= 300) throw Object.assign(new Error("GraphQL Analytics respondeu com HTTP " + status + "."), { status });
    if (Array.isArray(data?.errors) && data.errors.length) {
      const detail = data.errors.map(item => item?.message).filter(Boolean).join("; ");
      throw new Error(detail || "A Cloudflare retornou erro na consulta GraphQL Analytics.");
    }
    if (!data?.data?.viewer) throw new Error("A resposta GraphQL Analytics não contém dados de visualização.");
    return data.data;
  },
  async loadZoneAnalytics(zoneId, zoneName, range = "24h") {
    if (!zoneId || !zoneName || !["1h", "24h", "7d", "30d"].includes(range)) return;
    const container = this.el("cloudflareZoneAnalytics");
    if (!container) return;
    container.hidden = false;
    container.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Consultando estatísticas de tráfego de " + zoneName + "…";
    container.appendChild(loading);
    try {
      const token = await this.getToken();
      const end = new Date();
      const start = new Date(end.getTime() - ({ "1h": 3600000, "24h": 86400000, "7d": 604800000, "30d": 2592000000 }[range]));
      const query = "query AutoZoneAnalytics($zoneTag: string, $start: Time, $end: Time) { viewer { zones(filter: { zoneTag: $zoneTag }) { httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $start, datetime_lt: $end }) { sum { requests bytes cachedRequests cachedBytes threats pageViews } uniq { uniques } } } } }";
      const result = await this.analyticsGraphqlRequest(query, {
        zoneTag: String(zoneId), start: start.toISOString(), end: end.toISOString()
      }, token);
      const zones = result?.viewer?.zones;
      if (!Array.isArray(zones) || !zones.length) throw new Error("A Cloudflare não retornou estatísticas para esta zona. Verifique se a zona está disponível para Analytics.");
      const groups = zones[0]?.httpRequestsAdaptiveGroups;
      if (!Array.isArray(groups) || !groups.length) throw new Error("Não há dados agregados disponíveis para o período selecionado.");
      this.renderZoneAnalytics(groups[0], { zoneId: String(zoneId), zoneName: String(zoneName), range, start, end });
      this.status("Estatísticas de " + zoneName + " atualizadas para o período de " + range + ".");
    } catch (error) {
      container.replaceChildren();
      const heading = document.createElement("h3");
      heading.textContent = "Estatísticas de tráfego • " + zoneName;
      const message = document.createElement("p");
      message.textContent = error?.message || "Não foi possível consultar estatísticas de tráfego.";
      container.append(heading, message);
      this.status(message.textContent);
    }
  },
  renderZoneAnalytics(group = {}, state = {}) {
    const container = this.el("cloudflareZoneAnalytics");
    if (!container) return;
    container.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "Estatísticas de tráfego • " + (state.zoneName || "Domínio");
    container.appendChild(heading);
    const note = document.createElement("p");
    note.className = "github-monitor-note";
    note.textContent = "Dados agregados da Cloudflare para " + state.range + " • " + state.start.toLocaleString() + " até " + state.end.toLocaleString() + ". Consulta somente leitura; disponibilidade e retenção dependem do plano e do dataset.";
    container.appendChild(note);
    const sum = group.sum || {};
    const uniq = group.uniq || {};
    const requests = Number(sum.requests || 0);
    const cachedRequests = Number(sum.cachedRequests || 0);
    const cachedBytes = Number(sum.cachedBytes || 0);
    const bytes = Number(sum.bytes || 0);
    const cacheRatio = requests > 0 ? (cachedRequests / requests) * 100 : null;
    const formatBytes = value => {
      if (!Number.isFinite(value) || value < 0) return "Não informado";
      if (value >= 1073741824) return (value / 1073741824).toFixed(2) + " GB";
      if (value >= 1048576) return (value / 1048576).toFixed(2) + " MB";
      if (value >= 1024) return (value / 1024).toFixed(2) + " KB";
      return value + " B";
    };
    const metrics = [
      ["Requisições", requests.toLocaleString("pt-BR")],
      ["Transferência total", formatBytes(bytes)],
      ["Requisições atendidas pelo cache", cachedRequests.toLocaleString("pt-BR")],
      ["Taxa de requisições em cache", cacheRatio === null ? "Não informado" : cacheRatio.toFixed(2) + "%"],
      ["Dados servidos pelo cache", formatBytes(cachedBytes)],
      ["Visitantes únicos estimados", Number(uniq.uniques || 0).toLocaleString("pt-BR")],
      ["Visualizações de página", Number(sum.pageViews || 0).toLocaleString("pt-BR")],
      ["Ameaças detectadas", Number(sum.threats || 0).toLocaleString("pt-BR")]
    ];
    const grid = document.createElement("div");
    grid.className = "cloudflare-analytics-grid";
    metrics.forEach(([label, value]) => {
      const card = document.createElement("article");
      card.className = "cloudflare-account";
      const title = document.createElement("span");
      title.textContent = label;
      const number = document.createElement("strong");
      number.textContent = value;
      card.append(title, number);
      grid.appendChild(card);
    });
    container.appendChild(grid);
  },
  async checkSavedToken() {
    const node = this.el("cloudflareCredentialStatus");
    if (!node) return;
    try {
      const plugin = this.plugin();
      if (!plugin?.hasToken) throw new Error("Armazenamento nativo disponível somente no APK Android atualizado.");
      const result = await plugin.hasToken();
      node.textContent = result?.exists ? "API Token protegido salvo neste aparelho." : "Nenhum API Token salvo.";
    } catch (error) {
      node.textContent = error?.message || "Não foi possível verificar a credencial protegida.";
    }
  },
  async removeToken() {
    if (!window.confirm("Remover o API Token Cloudflare protegido deste aparelho?")) return;
    try {
      await this.authenticate("Confirme sua identidade para remover o API Token da Cloudflare.");
      const plugin = this.plugin();
      if (!plugin?.deleteToken) throw new Error("Armazenamento nativo da Cloudflare indisponível.");
      await plugin.deleteToken();
      const connection = this.el("cloudflareConnection");
      const count = this.el("cloudflareAccountCount");
      const list = this.el("cloudflareAccounts");
      if (connection) connection.textContent = "Não conectada";
      if (count) count.textContent = "—";
      this.accounts = [];
      this.resourceCache = { workers: {}, pages: {}, zones: {} };
      this.zoneView = null;
      this.dnsView = null;
      this.sslView = null;
      this.securityAuditView = null;
      this.cacheCdnView = null;
      const securityAudit = this.el("cloudflareSecurityAudit");
      if (securityAudit) { securityAudit.replaceChildren(); securityAudit.hidden = true; }
      const ssl = this.el("cloudflareSslTls");
      if (ssl) { ssl.replaceChildren(); ssl.hidden = true; }
      const dns = this.el("cloudflareDns");
      if (dns) { dns.replaceChildren(); dns.hidden = true; }
      const zones = this.el("cloudflareZones");
      if (zones) { zones.replaceChildren(); zones.hidden = true; }
      this.overviewUpdatedAt = null;
      this.renderOverview();
      if (list) { list.replaceChildren(); list.hidden = true; }
      this.status("API Token removido do armazenamento seguro.");
      await this.checkSavedToken();
    } catch (error) {
      this.status(error?.message || "Não foi possível remover o token.");
    }
  },
  async init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("cloudflareRefresh")?.addEventListener("click", () => this.refresh());
    this.el("cloudflareDiagnose")?.addEventListener("click", () => this.diagnose());
    this.el("cloudflareSaveToken")?.addEventListener("click", () => this.saveToken());
    this.el("cloudflareRemoveToken")?.addEventListener("click", () => this.removeToken());
    this.el("cloudflareDns")?.addEventListener("click", event => {
      const button = event.target.closest("[data-cloudflare-dns-action]");
      if (!button || !this.dnsView) return;
      const state = this.dnsView;
      if (button.dataset.cloudflareDnsAction === "apply") {
        this.loadDnsRecords(state.zoneId, state.zoneName, 1,
          this.el("cloudflareDnsType")?.value || "",
          this.el("cloudflareDnsSearch")?.value?.trim() || "",
          this.el("cloudflareDnsProxied")?.value || "");
      } else if (button.dataset.cloudflareDnsAction === "previous" && state.page > 1) {
        this.loadDnsRecords(state.zoneId, state.zoneName, state.page - 1, state.type, state.search, state.proxied);
      } else if (button.dataset.cloudflareDnsAction === "next" && state.page < state.totalPages) {
        this.loadDnsRecords(state.zoneId, state.zoneName, state.page + 1, state.type, state.search, state.proxied);
      }
    });
    this.el("cloudflareZones")?.addEventListener("click", event => {
      const analyticsButton = event.target.closest("[data-cloudflare-analytics-zone]");
      if (analyticsButton && !analyticsButton.disabled) {
        const card = analyticsButton.closest(".cloudflare-zone-card");
        const range = card?.querySelector("[data-cloudflare-analytics-range]")?.value || "24h";
        this.loadZoneAnalytics(analyticsButton.dataset.cloudflareAnalyticsZone, analyticsButton.dataset.cloudflareAnalyticsZoneName, range);
        return;
      }
      const auditButton = event.target.closest("[data-cloudflare-audit-zone]");
      if (auditButton && !auditButton.disabled) {
        this.auditZoneSecurity(auditButton.dataset.cloudflareAuditZone, auditButton.dataset.cloudflareAuditZoneName);
        return;
      }
      const cacheButton = event.target.closest("[data-cloudflare-cache-zone]");
      if (cacheButton && !cacheButton.disabled) {
        this.loadCacheCdn(cacheButton.dataset.cloudflareCacheZone, cacheButton.dataset.cloudflareCacheZoneName);
        return;
      }
      const sslButton = event.target.closest("[data-cloudflare-ssl-zone]");
      if (sslButton && !sslButton.disabled) {
        this.loadSslTls(sslButton.dataset.cloudflareSslZone, sslButton.dataset.cloudflareSslZoneName);
        return;
      }
      const dnsButton = event.target.closest("[data-cloudflare-dns-zone]");
      if (dnsButton && !dnsButton.disabled) {
        this.loadDnsRecords(dnsButton.dataset.cloudflareDnsZone, dnsButton.dataset.cloudflareDnsZoneName);
        return;
      }
      const button = event.target.closest("[data-cloudflare-zone-action]");
      if (!button || !this.zoneView) return;
      const state = this.zoneView;
      if (button.dataset.cloudflareZoneAction === "apply") {
        this.loadZones(state.accountId, 1, this.el("cloudflareZoneSearch")?.value?.trim() || "", this.el("cloudflareZoneStatus")?.value || "");
      } else if (button.dataset.cloudflareZoneAction === "previous" && state.page > 1) {
        this.loadZones(state.accountId, state.page - 1, state.search, state.status);
      } else if (button.dataset.cloudflareZoneAction === "next" && state.page < state.totalPages) {
        this.loadZones(state.accountId, state.page + 1, state.search, state.status);
      }
    });
    this.el("cloudflareResources")?.addEventListener("click", event => {
      const pagesButton = event.target.closest("[data-cloudflare-pages-inspect]");
      if (pagesButton && !pagesButton.disabled) {
        this.loadPagesDetails(pagesButton.dataset.cloudflarePagesAccount, pagesButton.dataset.cloudflarePagesName);
        return;
      }
      const button = event.target.closest("[data-cloudflare-worker-inspect]");
      if (!button || button.disabled) return;
      this.loadWorkerDetails(button.dataset.cloudflareWorkerAccount, button.dataset.cloudflareWorkerName);
    });
    this.el("cloudflareAccounts")?.addEventListener("click", event => {
      const button = event.target.closest("[data-cloudflare-resource]");
      if (!button || button.disabled) return;
      if (button.dataset.cloudflareResource === "zones") this.loadZones(button.dataset.accountId);
      else if (button.dataset.cloudflareResource === "storage") this.loadStorageResources(button.dataset.accountId);
      else this.loadResources(button.dataset.accountId, button.dataset.cloudflareResource);
    });
    const settings = this.el("cloudflareSettings");
    settings?.addEventListener("click", async event => {
      if (!event.target.closest("summary")) return;
      event.preventDefault();
      if (this.unlocked) {
        settings.open = false;
        this.unlocked = false;
        return;
      }
      try {
        await this.authenticate("Confirme sua identidade para abrir as configurações protegidas da Cloudflare.");
        this.unlocked = true;
        settings.open = true;
        await this.checkSavedToken();
      } catch (_) {
        settings.open = false;
        this.unlocked = false;
        this.status("Acesso não autorizado. As configurações permaneceram fechadas.");
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (settings) settings.open = false;
        this.unlocked = false;
      }
    });
    this.checkSavedToken();
    this.renderHistory();
  }
};
