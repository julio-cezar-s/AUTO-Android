window.AUTO = window.AUTO || {};

window.AUTO.cloudflare = {
  initialized: false,
  unlocked: false,
  storageKey: "cloudflare-api-token",
  plugin() { return window.AUTO.nativePlugins?.AutoCloudflare; },
  biometric() { return window.AUTO.nativePlugins?.BiometricAuth; },
  capacitor() { return window.AUTO.nativePlugins?.Capacitor; },
  nativeHttp() { return window.AUTO.nativePlugins?.CapacitorHttp; },
  el(id) { return document.getElementById(id); },
  status(message) {
    const node = this.el("cloudflareStatus");
    if (node) node.textContent = message;
  },
  async authenticate(reason) {
    const biometric = this.biometric();
    if (!biometric?.authenticate) throw new Error("Autenticação do Android indisponível. Atualize o APK.");
    await biometric.authenticate({
      reason,
      allowDeviceCredential: true,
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
    if (!plugin?.saveToken || !plugin?.hasToken) {
      return this.status("Armazenamento nativo da Cloudflare indisponível. Instale o APK atualizado.");
    }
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
  async requestAccounts(token) {
    const url = "https://api.cloudflare.com/client/v4/accounts";
    const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
    const capacitor = this.capacitor();
    const nativeHttp = this.nativeHttp();
    let status;
    let data;
    if (capacitor?.isNativePlatform?.() && nativeHttp?.get) {
      const response = await nativeHttp.get({
        url, headers, connectTimeout: 15000, readTimeout: 20000
      });
      status = Number(response?.status || 0);
      data = this.parseResponseData(response?.data);
    } else {
      const response = await fetch(url, { method: "GET", headers, cache: "no-store" });
      status = response.status;
      const body = await response.text();
      data = this.parseResponseData(body);
    }
    if (status === 401) throw new Error("Cloudflare recusou a autenticação. Confira se o API Token está válido.");
    if (status === 403) throw new Error("Acesso negado pela Cloudflare. Verifique se o token tem Account → Read.");
    if (status < 200 || status >= 300) {
      const detail = Array.isArray(data?.errors) ? data.errors.map(item => item?.message).filter(Boolean).join("; ") : "";
      throw new Error("Cloudflare respondeu com HTTP " + status + (detail ? ": " + detail : "."));
    }
    if (!data || data.success !== true || !Array.isArray(data.result)) {
      const detail = Array.isArray(data?.errors) ? data.errors.map(item => item?.message).filter(Boolean).join("; ") : "";
      throw new Error(detail || "A Cloudflare retornou uma resposta inesperada.");
    }
    return data.result;
  },
  async refresh() {
    const button = this.el("cloudflareRefresh");
    if (button) button.disabled = true;
    this.status("Aguardando autenticação...");
    try {
      const token = await this.getToken();
      this.status("Validando token e consultando contas...");
      const accounts = await this.requestAccounts(token);
      this.renderAccounts(accounts);
      const connection = this.el("cloudflareConnection");
      if (connection) connection.textContent = "Conectada";
      this.status("Conexão validada. " + accounts.length + " conta(s) encontrada(s).");
    } catch (error) {
      const connection = this.el("cloudflareConnection");
      if (connection) connection.textContent = "Não conectada";
      this.status(error?.message || "Falha ao consultar a Cloudflare. Verifique a conexão e as permissões do token.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  renderAccounts(accounts) {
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
      list.appendChild(item);
    });
    list.hidden = accounts.length === 0;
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
      if (list) { list.replaceChildren(); list.hidden = true; }
      this.status("API Token removido do armazenamento seguro.");
      await this.checkSavedToken();
    } catch (error) {
      this.status(error?.message || "Não foi possível remover o token.");
    }
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("cloudflareRefresh")?.addEventListener("click", () => this.refresh());
    this.el("cloudflareSaveToken")?.addEventListener("click", () => this.saveToken());
    this.el("cloudflareRemoveToken")?.addEventListener("click", () => this.removeToken());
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
  }
};
