window.AUTO = window.AUTO || {};

window.AUTO.githubSecure = {
  initialized: false,
  unlocked: false,
  plugin() { return window.AUTO.nativePlugins?.AutoGitHub; },
  status(message) {
    const node = document.getElementById("githubSecureStatus");
    if (node) node.textContent = message;
  },
  async refresh() {
    const plugin = this.plugin();
    if (!plugin) {
      this.status("Disponível somente no APK Android atualizado.");
      return;
    }
    try {
      const result = await plugin.hasToken();
      this.status(result?.exists ? "Credencial protegida encontrada neste aparelho." : "Nenhuma credencial protegida salva.");
    } catch (error) {
      this.status("Não foi possível consultar o armazenamento seguro.");
    }
  },
  async unlock() {
    const biometric = window.AUTO.nativePlugins?.BiometricAuth;
    if (!biometric?.authenticate) {
      this.status("Autenticação Android indisponível. Atualize o AUTO.");
      return false;
    }
    const summary = document.querySelector("#githubSecureManager > summary");
    if (summary) summary.textContent = "🔐 Autenticando...";
    try {
      await biometric.authenticate({
        reason: "Confirme sua identidade para acessar a área GitHub.",
        allowDeviceCredential: true,
        androidTitle: "Desbloquear área GitHub",
        androidSubtitle: "Use digital, reconhecimento facial ou senha do aparelho",
        androidConfirmationRequired: false
      });
      this.unlocked = true;
      const content = document.getElementById("githubSecureContent");
      if (content) content.hidden = false;
      const manager = document.getElementById("githubSecureManager");
      if (manager) manager.open = true;
      if (summary) summary.textContent = "🔓 Área GitHub desbloqueada — toque para bloquear";
      this.status("Acesso autorizado pelo Android.");
      await this.refresh();
      return true;
    } catch (error) {
      this.lock();
      this.status(error?.message || "Autenticação cancelada. A área continua bloqueada.");
      return false;
    }
  },
  lock() {
    this.unlocked = false;
    const manager = document.getElementById("githubSecureManager");
    const content = document.getElementById("githubSecureContent");
    if (manager) manager.open = false;
    if (content) content.hidden = true;
    const summary = document.querySelector("#githubSecureManager > summary");
    if (summary) summary.textContent = "🔐 Credencial GitHub protegida por biometria";
  },
  async save() {
    const input = document.getElementById("githubSecureToken");
    const token = input?.value?.trim() || "";
    if (!token) {
      this.status("Cole o token no campo antes de salvar. Campo vazio não altera a credencial.");
      return;
    }
    const plugin = this.plugin();
    if (!plugin) {
      this.status("Este recurso exige o APK Android atualizado.");
      return;
    }
    const button = document.getElementById("githubSecureSave");
    if (button) button.disabled = true;
    try {
      await plugin.saveToken({ token });
      if (input) input.value = "";
      this.status("Token criptografado e protegido pela biometria do Android.");
      await this.refresh();
    } catch (error) {
      this.status(error?.message || "Não foi possível proteger o token. Tente novamente.");
    } finally {
      if (button) button.disabled = false;
    }
  },
  async remove() {
    const plugin = this.plugin();
    if (!plugin) return this.status("Recurso disponível somente no APK Android.");
    try {
      await plugin.deleteToken();
      this.status("Credencial protegida removida deste aparelho.");
    } catch (error) {
      this.status("Não foi possível remover a credencial.");
    }
  },
  initialize() {
    if (this.initialized) return;
    this.initialized = true;
    const manager = document.getElementById("githubSecureManager");
    manager?.addEventListener("click", async (event) => {
      if (event.target.closest("summary")) {
        event.preventDefault();
        if (this.unlocked) this.lock();
        else await this.unlock();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.lock();
    });
    document.getElementById("githubSecureSave")?.addEventListener("click", () => this.save());
    document.getElementById("githubSecureRemove")?.addEventListener("click", () => this.remove());
    this.lock();
  }
};
