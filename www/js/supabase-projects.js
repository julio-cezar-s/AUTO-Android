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
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("supabaseRefresh")?.addEventListener("click", () => this.refreshProjects());
    this.el("supabaseSaveToken")?.addEventListener("click", () => this.saveToken());
    this.el("supabaseRemoveToken")?.addEventListener("click", () => this.removeToken());
    this.el("supabaseProjectSelect")?.addEventListener("change", () => this.updateSelected());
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
