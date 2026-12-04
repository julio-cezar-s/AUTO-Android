window.AUTO = window.AUTO || {};

window.AUTO.supabaseProjects = {
  initialized: false,
  settingsUnlocked: false,
  selectedKey: "auto.supabase.selectedProject.v1",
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
  async saveToken() {
    const input = this.el("supabaseToken");
    const token = input?.value?.trim() || "";
    if (!token) return this.status("Informe o token antes de salvar. Campo vazio nunca apaga a credencial existente.");
    if (token.length < 20 || !/^sbp_[A-Za-z0-9_-]+$/.test(token)) {
      return this.status("O token parece inválido. Confira o token pessoal do Supabase.");
    }
    const button = this.el("supabaseSaveToken");
    if (button) button.disabled = true;
    try {
      const secure = this.plugin();
      if (!secure?.saveToken || !secure?.hasToken) {
        throw new Error("Armazenamento nativo do Supabase indisponível. Instale o APK atualizado.");
      }
      await secure.saveToken({ token });
      const check = await secure.hasToken();
      if (!check?.exists) throw new Error("O Android não confirmou a gravação. A credencial anterior não foi substituída.");
      if (input) input.value = "";
      const credentialStatus = this.el("supabaseCredentialStatus");
      if (credentialStatus) credentialStatus.textContent = "Token protegido salvo no Android Keystore.";
      this.status("Token criptografado e salvo no armazenamento nativo do Android.");
      await this.refreshProjects();
    } catch (error) {
      const credentialStatus = this.el("supabaseCredentialStatus");
      if (credentialStatus) credentialStatus.textContent = "Não foi possível confirmar o armazenamento: " + (error?.message || "erro desconhecido");
      this.status(error?.message || "Não foi possível salvar o token protegido.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async getToken() {
    const secure = this.plugin();
    if (!secure?.getToken) throw new Error("Armazenamento nativo do Supabase indisponível. Atualize o APK.");
    const result = await secure.getToken();
    const token = result?.token || "";
    if (!token) throw new Error("Nenhum token protegido foi encontrado. Abra Configurar acesso para adicionar.");
    return token;
  },
  async refreshProjects() {
    const select = this.el("supabaseProjectSelect");
    const refresh = this.el("supabaseRefresh");
    if (refresh) refresh.disabled = true;
    if (select) select.disabled = true;
    this.status("Confirme sua identidade para consultar os projetos...");
    try {
      const token = await this.getToken();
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

      if (httpStatus === 401 || httpStatus === 403) throw new Error("Token inválido ou sem permissão para listar projetos.");
      if (httpStatus < 200 || httpStatus >= 300) throw new Error("Supabase respondeu com HTTP " + httpStatus + ".");
      if (!Array.isArray(projects)) throw new Error("Resposta inesperada da API do Supabase.");
      this.projects = projects.filter(p => p && p.id && p.name);
      this.renderProjects();
      this.status(this.projects.length + " projeto(s) encontrado(s). Escolha um projeto.");
    } catch (error) {
      this.status(error?.message || "Falha ao carregar projetos. Verifique a conexão e o token.");
    } finally {
      if (refresh) refresh.disabled = false;
      if (select) select.disabled = false;
    }
  },
  renderProjects() {
    const select = this.el("supabaseProjectSelect");
    if (!select) return;
    const saved = localStorage.getItem(this.selectedKey) || "";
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
  updateSelected() {
    const select = this.el("supabaseProjectSelect");
    const chosen = this.projects.find(p => p.id === select?.value);
    const details = this.el("supabaseSelectedProject");
    if (chosen) {
      localStorage.setItem(this.selectedKey, chosen.id);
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
    node.textContent = "Verificando armazenamento protegido...";
    try {
      const secure = this.plugin();
      if (!secure?.hasToken) throw new Error("Armazenamento nativo do Supabase indisponível. Atualize o APK Android.");
      const result = await secure.hasToken();
      node.textContent = result?.exists
        ? "Token de acesso protegido salvo neste aparelho."
        : "Nenhum token de acesso salvo.";
    } catch (error) {
      node.textContent = error?.message || "Não foi possível verificar o armazenamento protegido.";
    }
  },
  async removeToken() {
    if (!window.confirm("Remover o token de acesso Supabase protegido deste aparelho?")) return;
    try {
      await this.authenticate("Confirme sua identidade para remover o token Supabase.");
      const secure = this.plugin();
      if (!secure?.deleteToken) throw new Error("Armazenamento nativo do Supabase indisponível.");
      await secure.deleteToken();
      this.status("Token removido do armazenamento seguro.");
      await this.checkSavedToken();
      this.projects = [];
      this.renderProjects();
    } catch (error) {
      this.status(error?.message || "Não foi possível remover o token.");
    }
  },
  async loadProjectLogs() {
    const projectSelect = this.el("supabaseProjectSelect");
    const project = this.projects.find(item => item.id === projectSelect?.value);
    if (!project) {
      this.renderProjectLogsError("Selecione um projeto antes de consultar os logs.");
      return;
    }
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
      this.renderProjectLogsError(error?.message || "Não foi possível consultar os logs.");
    } finally {
      if (button) button.disabled = false;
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
    this.el("supabaseRemoveToken")?.addEventListener("click", () => this.removeToken());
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
    this.checkSavedToken();
  }
};
