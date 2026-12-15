window.AUTO = window.AUTO || {};

window.AUTO.supabaseProjects = {
  initialized: false,
  settingsUnlocked: false,
  selectedKey: "auto.supabase.selectedProject.v1",
  activeAccountId: "",
  accountSessionVersion: 0,
  projectRequestId: 0,
  logsRequestId: 0,
  accounts: [],
  projects: [],
  plugin() { return window.AUTO.nativePlugins?.AutoSupabase; },
  biometric() { return window.AUTO.nativePlugins?.BiometricAuth; },
  el(id) { return document.getElementById(id); },
  status(message) {
    const node = this.el("supabaseStatus");
    if (node) node.textContent = message;
  },
  async authenticate(reason) {
    const biometric = this.biometric();
    if (!biometric?.authenticate) throw new Error("Autenticação do Android indisponível. Atualize o APK.");
    await biometric.authenticate({
      reason,
      allowDeviceCredential: true,
      androidTitle: "Proteção do Supabase",
      androidSubtitle: "Use biometria ou a credencial do aparelho",
      androidConfirmationRequired: false
    });
  },
  async validatePersonalToken(token) {
    const url = "https://api.supabase.com/v1/projects";
    const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
    const capacitor = window.AUTO.nativePlugins?.Capacitor;
    const nativeHttp = window.AUTO.nativePlugins?.CapacitorHttp;
    let status;
    let data;
    if (capacitor?.isNativePlatform?.() && nativeHttp?.get) {
      const response = await nativeHttp.get({ url, headers, connectTimeout: 15000, readTimeout: 20000 });
      status = Number(response?.status || 0);
      data = response?.data;
    } else {
      const response = await fetch(url, { method: "GET", headers, cache: "no-store" });
      status = response.status;
      const body = await response.text();
      try { data = body ? JSON.parse(body) : null; } catch (_) { data = body; }
    }
    if (status === 401 || status === 403) throw new Error("Token inválido ou sem permissão para listar projetos. A credencial anterior foi preservada.");
    if (status === 429) throw new Error("A API do Supabase limitou a validação. Tente novamente mais tarde; a credencial anterior foi preservada.");
    if (status < 200 || status >= 300) throw new Error("Não foi possível validar o token (HTTP " + status + "). A credencial anterior foi preservada.");
    if (typeof data === "string") { try { data = JSON.parse(data); } catch (_) {} }
    if (!Array.isArray(data)) throw new Error("A API do Supabase retornou uma resposta inesperada. A credencial anterior foi preservada.");
    return data.filter(project => project && project.id && project.name);
  },
  newAccountId() {
    const bytes = new Uint8Array(16);
    if (!window.crypto?.getRandomValues) throw new Error("Gerador seguro de identificadores indisponível.");
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  },
  async saveToken() {
    const input = this.el("supabaseToken");
    const nameInput = this.el("supabaseAccountName");
    const token = input?.value?.trim() || "";
    const name = nameInput?.value?.trim() || "";
    if (!name || name.length > 48) return this.status("Informe um nome para a conta (até 48 caracteres).");
    if (!token) return this.status("Informe o Personal Access Token. Campo vazio nunca apaga credenciais existentes.");
    if (token.length < 20 || !/^sbp_[A-Za-z0-9_-]{16,490}$/.test(token)) {
      return this.status("O token parece inválido. Use um Personal Access Token (PAT) do Supabase.");
    }
    const button = this.el("supabaseSaveToken");
    if (button) button.disabled = true;
    try {
      const secure = this.plugin();
      if (!secure?.saveAccountToken || !secure?.hasAccountToken) {
        throw new Error("Gerenciador nativo de contas indisponível. Instale o APK atualizado.");
      }
      const validatedProjects = await this.validatePersonalToken(token);
      const accountId = this.newAccountId();
      await secure.saveAccountToken({ accountId, name, token });
      const check = await secure.hasAccountToken({ accountId });
      if (!check?.exists) throw new Error("O Android não confirmou a gravação. Nenhuma credencial anterior foi removida.");
      if (input) input.value = "";
      if (nameInput) nameInput.value = "";
      this.activeAccountId = accountId;
      localStorage.setItem("auto.supabase.activeAccount.v1", accountId);
      this.projects = [];
      this.resetWorkspaceForAccountSwitch();
      await this.loadAccounts();
      this.projects = validatedProjects;
      this.renderProjects();
      this.status("Conta " + name + " validada e adicionada. " + this.projects.length + " projeto(s) disponível(is).");
    } catch (error) {
      this.status(error?.message || "Não foi possível salvar a nova conta.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async updateActiveAccount() {
    const active = this.accounts.find(item => item.id === this.activeAccountId);
    if (!active) return this.status("Selecione uma conta ativa para atualizar.");
    const name = this.el("supabaseAccountName")?.value?.trim() || "";
    const token = this.el("supabaseToken")?.value?.trim() || "";
    if (!name || name.length > 48) return this.status("Informe o novo nome da conta (até 48 caracteres).");
    if (!/^sbp_[A-Za-z0-9_-]{16,490}$/.test(token)) return this.status("Informe um Personal Access Token válido para atualizar a conta.");
    const button = this.el("supabaseUpdateAccount");
    if (button) button.disabled = true;
    try {
      const secure = this.plugin();
      if (!secure?.saveAccountToken || !secure?.hasAccountToken) throw new Error("Atualização segura indisponível. Atualize o APK.");
      const validatedProjects = await this.validatePersonalToken(token);
      this.resetWorkspaceForAccountSwitch();
      await secure.saveAccountToken({ accountId: active.id, name, token });
      const check = await secure.hasAccountToken({ accountId: active.id });
      if (!check?.exists) throw new Error("O Android não confirmou a atualização da conta.");
      const nameInput = this.el("supabaseAccountName");
      const tokenInput = this.el("supabaseToken");
      if (nameInput) nameInput.value = "";
      if (tokenInput) tokenInput.value = "";
      await this.loadAccounts();
      this.projects = validatedProjects;
      this.renderProjects();
      this.status("Conta atualizada e validada. As outras contas foram preservadas.");
    } catch (error) {
      this.status(error?.message || "Não foi possível atualizar a conta.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async loadAccounts() {
    const secure = this.plugin();
    if (!secure?.listAccounts) throw new Error("Gerenciador nativo de contas Supabase indisponível. Atualize o APK.");
    const result = await secure.listAccounts();
    this.accounts = Array.isArray(result?.accounts) ? result.accounts.filter(item =>
      item && /^[A-Za-z0-9_-]{8,64}$/.test(item.id || "") && typeof item.name === "string" && item.name.trim()
    ) : [];
    const saved = localStorage.getItem("auto.supabase.activeAccount.v1") || "";
    this.activeAccountId = this.accounts.some(item => item.id === saved) ? saved : (this.accounts[0]?.id || "");
    if (this.activeAccountId) localStorage.setItem("auto.supabase.activeAccount.v1", this.activeAccountId);
    else localStorage.removeItem("auto.supabase.activeAccount.v1");
    this.renderAccounts();
    await this.checkSavedToken();
    return this.accounts;
  },
  renderAccounts() {
    const select = this.el("supabaseAccountSelect");
    if (select) {
      select.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = this.accounts.length ? "Selecione uma conta..." : "Nenhuma conta cadastrada";
      select.appendChild(placeholder);
      this.accounts.forEach(account => {
        const option = document.createElement("option");
        option.value = account.id;
        option.textContent = account.name + (account.id === this.activeAccountId ? " • ativa" : "");
        select.appendChild(option);
      });
      select.value = this.activeAccountId;
    }
    const active = this.accounts.find(item => item.id === this.activeAccountId);
    const label = this.el("supabaseActiveAccount");
    if (label) label.textContent = active ? "Conta ativa: " + active.name : "Nenhuma conta ativa.";
    const activate = this.el("supabaseActivateAccount");
    if (activate) activate.disabled = !this.accounts.some(item => item.id === select?.value) || select?.value === this.activeAccountId;
    const remove = this.el("supabaseRemoveToken");
    if (remove) remove.disabled = !active && !this.legacyTokenExists;
    const update = this.el("supabaseUpdateAccount");
    if (update) update.disabled = !active;
  },
  resetWorkspaceForAccountSwitch() {
    this.accountSessionVersion += 1;
    window.AUTO.supabaseDatabase?.resetForAccountSwitch?.();
    const logs = this.el("supabaseMonitorResults");
    const logStatus = this.el("supabaseMonitorStatus");
    if (logs) logs.textContent = "Selecione um projeto para consultar os logs.";
    if (logStatus) logStatus.textContent = "Conta alterada. Atualize os logs para consultar o projeto selecionado.";
  },
  async activateAccount() {
    const select = this.el("supabaseAccountSelect");
    const accountId = String(select?.value || "");
    if (!this.accounts.some(item => item.id === accountId)) return this.status("Selecione uma conta cadastrada.");
    this.activeAccountId = accountId;
    localStorage.setItem("auto.supabase.activeAccount.v1", accountId);
    this.projects = [];
    this.renderProjects();
    this.resetWorkspaceForAccountSwitch();
    this.renderAccounts();
    this.status("Conta alterada. Confirme sua identidade para carregar os projetos.");
    await this.refreshProjects();
  },
  async migrateLegacyToken() {
    const secure = this.plugin();
    if (!secure?.hasToken || !secure?.getToken || !secure?.saveAccountToken || !secure?.hasAccountToken) {
      return this.status("A migração segura não está disponível neste APK.");
    }
    try {
      const legacy = await secure.hasToken();
      if (!legacy?.exists) return this.status("Não há credencial antiga para importar.");
      const result = await secure.getToken();
      const token = result?.token || "";
      if (!/^sbp_[A-Za-z0-9_-]{16,490}$/.test(token)) throw new Error("A credencial antiga não pôde ser validada.");
      const accountId = this.newAccountId();
      const name = "Conta importada";
      await secure.saveAccountToken({ accountId, name, token });
      const check = await secure.hasAccountToken({ accountId });
      if (!check?.exists) throw new Error("A nova credencial não foi confirmada. A credencial antiga foi preservada.");
      let legacyCleanupFailed = false;
      try {
        await secure.deleteToken();
      } catch (_) {
        legacyCleanupFailed = true;
      }
      this.activeAccountId = accountId;
      localStorage.setItem("auto.supabase.activeAccount.v1", accountId);
      this.projects = [];
      this.resetWorkspaceForAccountSwitch();
      const previousProject = localStorage.getItem(this.selectedKey);
      if (previousProject) localStorage.setItem("auto.supabase.selectedProject.v2." + accountId, previousProject);
      await this.loadAccounts();
      this.projects = [];
      this.renderProjects();
      this.status(legacyCleanupFailed
        ? "Conta importada. A credencial antiga permaneceu salva como cópia de segurança; remova-a após confirmar o acesso."
        : "Credencial antiga importada para o gerenciador de contas protegido.");
      await this.refreshProjects();
    } catch (error) {
      this.status(error?.message || "Não foi possível importar a credencial antiga. Ela foi preservada.");
    }
  },
  legacyTokenExists: false,
  async getToken() {
    const secure = this.plugin();
    if (this.activeAccountId) {
      if (!secure?.getAccountToken) throw new Error("Leitura protegida de contas indisponível. Atualize o APK.");
      const result = await secure.getAccountToken({ accountId: this.activeAccountId });
      const token = result?.token || "";
      if (!token) throw new Error("A conta ativa não possui uma credencial protegida válida.");
      return token;
    }
    if (!secure?.getToken) throw new Error("Armazenamento nativo do Supabase indisponível. Atualize o APK.");
    const result = await secure.getToken();
    const token = result?.token || "";
    if (!token) throw new Error("Cadastre uma conta Supabase para continuar.");
    return token;
  },
  async refreshProjects() {
    const select = this.el("supabaseProjectSelect");
    const refresh = this.el("supabaseRefresh");
    const accountId = this.activeAccountId;
    const sessionVersion = this.accountSessionVersion;
    const requestId = ++this.projectRequestId;
    const isCurrent = () => this.activeAccountId === accountId &&
      this.accountSessionVersion === sessionVersion && this.projectRequestId === requestId;
    if (refresh) refresh.disabled = true;
    if (select) select.disabled = true;
    this.status("Confirme sua identidade para consultar os projetos...");
    try {
      const token = await this.getToken();
      if (!isCurrent()) return;
      this.status("Carregando projetos da sua conta Supabase...");
      const url = "https://api.supabase.com/v1/projects";
      const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
      let projects;
      let httpStatus;
      const capacitor = window.AUTO.nativePlugins?.Capacitor;
      const nativeHttp = window.AUTO.nativePlugins?.CapacitorHttp;
      if (capacitor?.isNativePlatform?.() && nativeHttp?.get) {
        const response = await nativeHttp.get({ url, headers, connectTimeout: 15000, readTimeout: 20000 });
        httpStatus = response.status;
        projects = response.data;
      } else {
        const response = await fetch(url, { method: "GET", headers, cache: "no-store" });
        httpStatus = response.status;
        if (!response.ok && response.status !== 401 && response.status !== 403) {
          throw new Error("Supabase respondeu com HTTP " + response.status + ".");
        }
        projects = await response.json();
      }
      if (!isCurrent()) return;
      if (httpStatus === 401 || httpStatus === 403) throw new Error("Token inválido ou sem permissão para listar projetos.");
      if (httpStatus < 200 || httpStatus >= 300) throw new Error("Supabase respondeu com HTTP " + httpStatus + ".");
      if (!Array.isArray(projects)) throw new Error("Resposta inesperada da API do Supabase.");
      this.projects = projects.filter(p => p && p.id && p.name);
      this.renderProjects();
      this.status(this.projects.length + " projeto(s) encontrado(s). Escolha um projeto.");
    } catch (error) {
      if (isCurrent()) this.status(error?.message || "Falha ao carregar projetos. Verifique a conexão e o token.");
    } finally {
      if (isCurrent()) {
        if (refresh) refresh.disabled = false;
        if (select) select.disabled = false;
      }
    }
  },
  renderProjects() {
    const select = this.el("supabaseProjectSelect");
    if (!select) return;
    const saved = localStorage.getItem(this.projectStorageKey()) || "";
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = this.projects.length ? "Selecione um projeto..." : "Nenhum projeto carregado";
    select.appendChild(placeholder);
    this.projects.forEach(project => {
      const option = document.createElement("option");
      option.value = project.id;
      option.textContent = project.name + (project.status ? " • " + project.status : "");
      select.appendChild(option);
    });
    if (this.projects.some(p => p.id === saved)) select.value = saved;
    this.updateSelected();
  },
  updateDashboard(project) {
    const set = (id, value, fallback = "—") => {
      const node = this.el(id);
      if (node) node.textContent = value === undefined || value === null || value === ""
        ? fallback
        : String(value);
    };
    set("supabaseDashboardProjectCount", this.projects.length, "0");
    set("supabaseDashboardProjectName", project?.name, "Nenhum projeto selecionado");
    set("supabaseDashboardProjectRef", project?.id ? "Referência: " + project.id : "", "Selecione um projeto para visualizar os detalhes.");
    set("supabaseDashboardRegion", project?.region);
    set("supabaseDashboardStatus", project?.status);
    set("supabaseDashboardOrganization", project?.organization_id
      ? "Organização: " + project.organization_id
      : "Organização: não informada");
  },
  showDetails(title, data) {
    const modal = this.el("supabaseDetailsModal");
    const heading = this.el("supabaseDetailsTitle");
    const body = this.el("supabaseDetailsBody");
    if (!modal || !heading || !body) return;
    heading.textContent = String(title || "Detalhes");
    body.replaceChildren();
    const pre = document.createElement("pre");
    try {
      pre.textContent = JSON.stringify(data ?? {}, null, 2);
    } catch (_) {
      pre.textContent = String(data ?? "");
    }
    body.appendChild(pre);
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    this.el("supabaseDetailsClose")?.focus();
  },
  openProjectDetails() {
    const select = this.el("supabaseProjectSelect");
    const project = this.projects.find(item => item.id === select?.value);
    if (!project) {
      this.status("Selecione um projeto antes de abrir os detalhes.");
      return;
    }
    const details = {
      nome: project.name,
      referencia: project.id,
      status: project.status ?? null,
      regiao: project.region ?? null,
      organizacao: project.organization_id ?? null,
      criado_em: project.created_at ?? null,
      atualizado_em: project.updated_at ?? null
    };
    this.showDetails("Detalhes do projeto", details);
  },
  closeDetails() {
    const modal = this.el("supabaseDetailsModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    this.el("supabaseProjectDetails")?.focus();
  },
  projectStorageKey() {
    return this.activeAccountId ? "auto.supabase.selectedProject.v2." + this.activeAccountId : this.selectedKey;
  },
  updateSelected() {
    const select = this.el("supabaseProjectSelect");
    const chosen = this.projects.find(p => p.id === select?.value);
    const details = this.el("supabaseSelectedProject");
    if (chosen) {
      localStorage.setItem(this.projectStorageKey(), chosen.id);
      if (details) details.textContent = "Selecionado: " + chosen.name + " • " + (chosen.region || "região não informada");
    } else if (details) {
      details.textContent = "Nenhum projeto selecionado.";
    }
    this.updateDashboard(chosen);
    const detailsButton = this.el("supabaseProjectDetails");
    if (detailsButton) detailsButton.disabled = !chosen;
    const monitorButton = this.el("supabaseMonitorRefresh");
    if (monitorButton) monitorButton.disabled = !chosen;
  },
  async checkSavedToken() {
    const node = this.el("supabaseCredentialStatus");
    if (!node) return;
    try {
      const secure = this.plugin();
      if (!secure?.hasToken) throw new Error("Armazenamento nativo do Supabase indisponível. Atualize o APK Android.");
      const legacy = await secure.hasToken();
      this.legacyTokenExists = Boolean(legacy?.exists);
      const migrate = this.el("supabaseMigrateLegacy");
      if (migrate) migrate.hidden = !this.legacyTokenExists;
      const active = this.accounts.find(item => item.id === this.activeAccountId);
      node.textContent = active
        ? "Credencial da conta ativa protegida pelo Android Keystore. " + this.accounts.length + " conta(s) cadastrada(s)."
        : (this.legacyTokenExists ? "Existe uma credencial antiga. Importe-a para o novo gerenciador." : "Nenhuma conta Supabase cadastrada.");
      this.renderAccounts();
    } catch (error) {
      node.textContent = error?.message || "Não foi possível verificar o armazenamento protegido.";
    }
  },
  async removeToken() {
    const active = this.accounts.find(item => item.id === this.activeAccountId);
    if (active) {
      if (!window.confirm("Remover somente a conta " + active.name + " deste aparelho?")) return;
      try {
        const secure = this.plugin();
        if (!secure?.deleteAccount) throw new Error("Remoção segura de contas indisponível. Atualize o APK.");
        await secure.deleteAccount({ accountId: active.id });
        localStorage.removeItem("auto.supabase.selectedProject.v2." + active.id);
        this.activeAccountId = "";
        this.projects = [];
        this.resetWorkspaceForAccountSwitch();
        await this.loadAccounts();
        this.renderProjects();
        if (this.activeAccountId) await this.refreshProjects();
        this.status("A conta selecionada foi removida. As demais contas foram preservadas.");
      } catch (error) {
        this.status(error?.message || "Não foi possível remover a conta selecionada.");
      }
      return;
    }
    if (!this.legacyTokenExists || !window.confirm("Remover a credencial antiga do Supabase deste aparelho?")) return;
    try {
      await this.authenticate("Confirme sua identidade para remover a credencial antiga do Supabase.");
      const secure = this.plugin();
      if (!secure?.deleteToken) throw new Error("Armazenamento nativo do Supabase indisponível.");
      await secure.deleteToken();
      this.legacyTokenExists = false;
      this.status("Credencial antiga removida do armazenamento seguro.");
      await this.checkSavedToken();
    } catch (error) {
      this.status(error?.message || "Não foi possível remover a credencial antiga.");
    }
  },
  async loadProjectLogs() {
    const projectSelect = this.el("supabaseProjectSelect");
    const project = this.projects.find(item => item.id === projectSelect?.value);
    if (!project) {
      this.renderProjectLogsError("Selecione um projeto antes de consultar os logs.");
      return;
    }
    const accountId = this.activeAccountId;
    const sessionVersion = this.accountSessionVersion;
    const projectId = project.id;
    const requestId = ++this.logsRequestId;
    const isCurrent = () => this.activeAccountId === accountId &&
      this.accountSessionVersion === sessionVersion && this.logsRequestId === requestId &&
      this.el("supabaseProjectSelect")?.value === projectId;
    const sourceSelect = this.el("supabaseMonitorSource");
    const rangeSelect = this.el("supabaseMonitorRange");
    const allowedSources = ["all", "edge_logs", "postgres_logs", "postgrest_logs", "auth_logs", "auth_audit_logs", "storage_logs", "realtime_logs", "function_edge_logs", "function_logs", "supavisor_logs", "pgbouncer_logs"];
    const source = allowedSources.includes(sourceSelect?.value) ? sourceSelect.value : "all";
    const ranges = { "15m": 15, "1h": 60, "6h": 360, "24h": 1440 };
    const minutes = ranges[rangeSelect?.value] || 60;
    const button = this.el("supabaseMonitorRefresh");
    const status = this.el("supabaseMonitorStatus");
    const host = this.el("supabaseMonitorResults");
    if (button) button.disabled = true;
    if (status) status.textContent = "Consultando logs do projeto...";
    if (host) host.textContent = "Carregando eventos...";
    try {
      const token = await this.getToken();
      if (!isCurrent()) return;
      const end = new Date();
      const start = new Date(end.getTime() - minutes * 60000);
      const iso = date => date.toISOString().replace(/\.\d{3}Z$/, "Z");
      const sourceClause = source === "all" ? "" : " WHERE source = '" + source + "'";
      const sql = "SELECT timestamp, source, event_message, log_attributes FROM logs" + sourceClause + " ORDER BY timestamp DESC LIMIT 100";
      const query = new URLSearchParams({
        sql,
        iso_timestamp_start: iso(start),
        iso_timestamp_end: iso(end)
      });
      const url = "https://api.supabase.com/v1/projects/" + encodeURIComponent(project.id) + "/analytics/endpoints/logs?" + query.toString();
      const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
      const capacitor = window.AUTO.nativePlugins?.Capacitor;
      const nativeHttp = window.AUTO.nativePlugins?.CapacitorHttp;
      let httpStatus;
      let data;
      if (capacitor?.isNativePlatform?.() && nativeHttp?.get) {
        const response = await nativeHttp.get({ url, headers, connectTimeout: 15000, readTimeout: 30000 });
        httpStatus = Number(response?.status || 0);
        data = response?.data;
      } else {
        const response = await fetch(url, { method: "GET", headers, cache: "no-store" });
        httpStatus = response.status;
        const body = await response.text();
        try { data = body ? JSON.parse(body) : null; } catch (_) { data = body; }
      }
      if (!isCurrent()) return;
      if (typeof data === "string") { try { data = JSON.parse(data); } catch (_) {} }
      if (httpStatus === 401) throw new Error("Token recusado. Confira a credencial salva.");
      if (httpStatus === 402) throw new Error("O Supabase informou que este recurso exige plano ou faturamento compatível.");
      if (httpStatus === 403) throw new Error("Acesso negado. O token precisa da permissão analytics_logs_read (Analytics → Logs Read).");
      if (httpStatus === 404) throw new Error("Endpoint de logs ou projeto não encontrado.");
      if (httpStatus === 429) throw new Error("Limite de consultas de logs atingido. Aguarde antes de tentar novamente.");
      if (httpStatus < 200 || httpStatus >= 300) throw new Error("Supabase respondeu com HTTP " + httpStatus + ".");
      if (data?.error) throw new Error(typeof data.error === "string" ? data.error : (data.error.message || "A API retornou um erro ao consultar os logs."));
      const rows = Array.isArray(data?.result) ? data.result : (Array.isArray(data) ? data : []);
      this.renderProjectLogs(rows);
      if (status) status.textContent = rows.length + " evento(s) retornado(s) • janela de " + minutes + " minuto(s) • " + (source === "all" ? "todas as fontes" : source) + ".";
    } catch (error) {
      if (isCurrent()) this.renderProjectLogsError(error?.message || "Não foi possível consultar os logs.");
    } finally {
      if (isCurrent() && button) button.disabled = false;
    }
  },
  renderProjectLogs(rows) {
    const host = this.el("supabaseMonitorResults");
    if (!host) return;
    host.replaceChildren();
    if (!rows.length) {
      host.textContent = "Nenhum evento encontrado no período selecionado. Isso não confirma ausência de falhas: verifique fontes, retenção e atividade do projeto.";
      return;
    }
    const table = document.createElement("table");
    const head = document.createElement("thead");
    const header = document.createElement("tr");
    ["Horário", "Fonte", "Evento"].forEach(label => {
      const th = document.createElement("th");
      th.textContent = label;
      header.appendChild(th);
    });
    head.appendChild(header);
    table.appendChild(head);
    const body = document.createElement("tbody");
    rows.slice(0, 100).forEach(row => {
      const tr = document.createElement("tr");
      const timestamp = document.createElement("td");
      const date = row?.timestamp ? new Date(row.timestamp) : null;
      timestamp.textContent = date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : String(row?.timestamp ?? "—");
      const source = document.createElement("td");
      source.textContent = String(row?.source ?? "—");
      const message = document.createElement("td");
      const attrs = row?.log_attributes && typeof row.log_attributes === "object" ? JSON.stringify(row.log_attributes) : "";
      message.textContent = String(row?.event_message ?? attrs ?? "—").slice(0, 2000);
      tr.append(timestamp, source, message);
      body.appendChild(tr);
    });
    table.appendChild(body);
    host.appendChild(table);
    const note = document.createElement("p");
    note.className = "result";
    note.textContent = "Exibindo até 100 eventos. Os logs podem conter dados operacionais ou pessoais; evite compartilhar capturas sem revisar o conteúdo.";
    host.appendChild(note);
  },
  renderProjectLogsError(message) {
    const status = this.el("supabaseMonitorStatus");
    const host = this.el("supabaseMonitorResults");
    if (status) status.textContent = message;
    if (host) host.textContent = message;
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("supabaseRefresh")?.addEventListener("click", () => this.refreshProjects());
    this.el("supabaseSaveToken")?.addEventListener("click", () => this.saveToken());
    this.el("supabaseUpdateAccount")?.addEventListener("click", () => this.updateActiveAccount());
    this.el("supabaseRemoveToken")?.addEventListener("click", () => this.removeToken());
    this.el("supabaseActivateAccount")?.addEventListener("click", () => this.activateAccount());
    this.el("supabaseAccountSelect")?.addEventListener("change", () => {
      const select = this.el("supabaseAccountSelect");
      const activate = this.el("supabaseActivateAccount");
      if (activate) activate.disabled = !this.accounts.some(item => item.id === select?.value) || select?.value === this.activeAccountId;
    });
    this.el("supabaseMigrateLegacy")?.addEventListener("click", () => this.migrateLegacyToken());
    this.el("supabaseProjectSelect")?.addEventListener("change", () => { this.updateSelected(); this.renderProjectLogsError("Projeto alterado. Atualize os logs para consultar o projeto selecionado."); });
    this.el("supabaseMonitorRefresh")?.addEventListener("click", () => this.loadProjectLogs());
    this.el("supabaseProjectDetails")?.addEventListener("click", () => this.openProjectDetails());
    this.el("supabaseDetailsClose")?.addEventListener("click", () => this.closeDetails());
    this.el("supabaseDetailsModal")?.addEventListener("click", event => {
      if (event.target?.id === "supabaseDetailsModal") this.closeDetails();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !this.el("supabaseDetailsModal")?.hidden) this.closeDetails();
    });
    const settings = this.el("supabaseSettings");
    settings?.addEventListener("click", async (event) => {
      if (!event.target.closest("summary")) return;
      event.preventDefault();
      if (this.settingsUnlocked) {
        settings.open = false;
        this.settingsUnlocked = false;
        return;
      }
      try {
        await this.authenticate("Confirme sua identidade para abrir as configurações protegidas do Supabase.");
        this.settingsUnlocked = true;
        settings.open = true;
        await this.checkSavedToken();
      } catch (_) {
        settings.open = false;
        this.settingsUnlocked = false;
        this.status("Acesso não autorizado. As configurações protegidas permaneceram fechadas.");
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (settings) settings.open = false;
        this.settingsUnlocked = false;
      }
    });
    this.loadAccounts().catch(error => this.status(error?.message || "Não foi possível carregar as contas Supabase."));
  }
};
