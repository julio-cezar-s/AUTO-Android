window.AUTO = window.AUTO || {};

window.AUTO.supabaseProjects = {
  initialized: false,
  settingsUnlocked: false,
  storageKey: "supabase-management-token",
  selectedKey: "auto.supabase.selectedProject.v1",
  cacheKey: "auto.supabase.projects.cache.v1",
  projects: [],
  plugin() { return window.AUTO.nativePlugins?.SecureStorage; },
  biometric() { return window.AUTO.nativePlugins?.BiometricAuth; },
  el(id) { return document.getElementById(id); },
  status(message) {
    const node = this.el("supabaseStatus");
    if (node) node.textContent = message;
  },
  async secureStorage() {
    const plugin = this.plugin();
    if (!plugin) throw new Error("Armazenamento protegido disponível somente no APK Android atualizado.");
    await plugin.setKeyPrefix("auto-supabase-management-v1");
    return plugin;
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
    if (!token) return this.status("Informe o token de acesso antes de salvar. Campo vazio não apaga o token existente.");
    if (token.length < 20 || !/^sbp_[A-Za-z0-9_-]+$/.test(token)) {
      return this.status("O token parece inválido. Confira o token de acesso pessoal do Supabase.");
    }
    const button = this.el("supabaseSaveToken");
    if (button) button.disabled = true;
    try {
      if (!this.settingsUnlocked) {
        await this.authenticate("Confirme sua identidade para proteger o token de acesso do Supabase.");
        this.settingsUnlocked = true;
      }
      const secure = await this.secureStorage();
      const previous = await secure.getItem(this.storageKey);
      await secure.setItem(this.storageKey, token);
      const verified = await secure.getItem(this.storageKey);
      if (verified !== token) {
        if (previous) await secure.setItem(this.storageKey, previous);
        throw new Error("A gravação não pôde ser confirmada. A credencial anterior foi preservada.");
      }
      input.value = "";
      const credentialStatus = this.el("supabaseCredentialStatus");
      if (credentialStatus) credentialStatus.textContent = "Token de acesso protegido salvo neste aparelho.";
      this.status("Token protegido no armazenamento seguro do Android.");
      await this.refreshProjects();
    } catch (error) {
      const credentialStatus = this.el("supabaseCredentialStatus");
      if (credentialStatus) credentialStatus.textContent = "Não foi possível confirmar o armazenamento: " + (error?.message || "erro desconhecido") + ".";
      this.status(error?.message || "Não foi possível salvar o token protegido.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async getToken() {
    const secure = await this.secureStorage();
    return (await secure.getItem(this.storageKey)) || "";
  },
  async refreshProjects() {
    const select = this.el("supabaseProjectSelect");
    const refresh = this.el("supabaseRefresh");
    if (refresh) refresh.disabled = true;
    if (select) select.disabled = true;
    this.status("Confirme sua identidade para consultar os projetos...");
    try {
      await this.authenticate("Confirme sua identidade para acessar sua lista de projetos Supabase.");
      const token = await this.getToken();
      if (!token) throw new Error("Nenhum token protegido foi salvo. Abra Configurar acesso para adicionar.");
      this.status("Carregando projetos da sua conta Supabase...");
      const response = await fetch("https://api.supabase.com/v1/projects", {
        method: "GET",
        headers: { "Authorization": "Bearer " + token, "Accept": "application/json" },
        cache: "no-store"
      });
      if (response.status === 401 || response.status === 403) throw new Error("Token inválido ou sem permissão para listar projetos.");
      if (!response.ok) throw new Error("Supabase respondeu com HTTP " + response.status + ".");
      const projects = await response.json();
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
  updateSelected() {
    const select = this.el("supabaseProjectSelect");
    const chosen = this.projects.find(p => p.id === select?.value);
    const details = this.el("supabaseSelectedProject");
    if (chosen) {
      localStorage.setItem(this.selectedKey, chosen.id);
      if (details) details.textContent = "Selecionado: " + chosen.name + " • " + chosen.region;
    } else if (details) {
      details.textContent = "Nenhum projeto selecionado.";
    }
  },
  async checkSavedToken() {
    const node = this.el("supabaseCredentialStatus");
    if (!node) return;
    node.textContent = "Verificando armazenamento protegido...";
    try {
      const check = async () => {
        const secure = await this.secureStorage();
        return await secure.getItem(this.storageKey);
      };
      const token = await Promise.race([
        check(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("A leitura do armazenamento seguro excedeu 8 segundos.")), 8000))
      ]);
      node.textContent = token ? "Token de acesso protegido salvo neste aparelho." : "Nenhum token de acesso salvo.";
    } catch (error) {
      node.textContent = error?.message || "Não foi possível verificar o armazenamento seguro. Confirme se está usando o APK Android atualizado.";
    }
  },
  async removeToken() {
    if (!window.confirm("Remover o token de acesso Supabase protegido deste aparelho?")) return;
    try {
      await this.authenticate("Confirme sua identidade para remover o token Supabase.");
      const secure = await this.secureStorage();
      await secure.remove(this.storageKey);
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

