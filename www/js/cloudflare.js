window.AUTO = window.AUTO || {};

window.AUTO.cloudflare = {
  initialized: false,
  unlocked: false,
  storageKey: "cloudflare-api-token",
  plugin() { return window.AUTO.nativePlugins?.SecureStorage; },
  biometric() { return window.AUTO.nativePlugins?.BiometricAuth; },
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
  async secureStorage() {
    const plugin = this.plugin();
    if (!plugin) throw new Error("Armazenamento protegido disponível somente no APK Android atualizado.");
    await plugin.setKeyPrefix("auto-cloudflare-v1");
    return plugin;
  },
  async saveToken() {
    const input = this.el("cloudflareToken");
    const token = input?.value?.trim() || "";
    if (!token) return this.status("Informe o API Token antes de salvar. Campo vazio nunca apaga a credencial.");
    if (token.length < 20 || token.length > 500) return this.status("O token informado parece inválido. Confira e tente novamente.");
    const button = this.el("cloudflareSaveToken");
    if (button) button.disabled = true;
    try {
      await this.authenticate("Confirme sua identidade para proteger o API Token da Cloudflare.");
      const secure = await this.secureStorage();
      const previous = await secure.getItem(this.storageKey);
      await secure.setItem(this.storageKey, token);
      const verified = await secure.getItem(this.storageKey);
      if (verified !== token) {
        if (previous) await secure.setItem(this.storageKey, previous);
        throw new Error("A gravação não pôde ser confirmada. A credencial anterior foi preservada.");
      }
      input.value = "";
      this.status("API Token protegido no armazenamento seguro do Android.");
      await this.checkSavedToken();
    } catch (error) {
      this.status(error?.message || "Não foi possível salvar o token protegido.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async getToken() {
    const secure = await this.secureStorage();
    return (await secure.getItem(this.storageKey)) || "";
  },
  async refresh() {
    const button = this.el("cloudflareRefresh");
    if (button) button.disabled = true;
    this.status("Aguardando autenticação...");
    try {
      await this.authenticate("Confirme sua identidade para consultar sua conta Cloudflare.");
      const token = await this.getToken();
      if (!token) throw new Error("Nenhum API Token salvo. Abra Configurar acesso para adicionar.");
      this.status("Validando token e consultando contas...");
      const response = await fetch("https://api.cloudflare.com/client/v4/accounts", {
        method: "GET",
        headers: { "Authorization": "Bearer " + token, "Accept": "application/json" },
        cache: "no-store"
      });
      if (response.status === 401 || response.status === 403) throw new Error("Token inválido ou sem permissão para consultar contas.");
      if (!response.ok) throw new Error("Cloudflare respondeu com HTTP " + response.status + ".");
      const data = await response.json();
      if (!data.success || !Array.isArray(data.result)) throw new Error("A Cloudflare retornou uma resposta inesperada.");
      this.renderAccounts(data.result);
      const connection = this.el("cloudflareConnection");
      if (connection) connection.textContent = "Conectada";
      this.status("Conexão validada. " + data.result.length + " conta(s) encontrada(s).");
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
    try {
      const secure = await this.secureStorage();
      const token = await secure.getItem(this.storageKey);
      const node = this.el("cloudflareCredentialStatus");
      if (node) node.textContent = token ? "API Token protegido salvo neste aparelho." : "Nenhum API Token salvo.";
    } catch (_) {
      const node = this.el("cloudflareCredentialStatus");
      if (node) node.textContent = "Credencial protegida disponível no APK Android.";
    }
  },
  async removeToken() {
    if (!window.confirm("Remover o API Token Cloudflare protegido deste aparelho?")) return;
    try {
      await this.authenticate("Confirme sua identidade para remover o API Token da Cloudflare.");
      const secure = await this.secureStorage();
      await secure.remove(this.storageKey);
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
