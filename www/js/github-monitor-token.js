window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async initTokenStorage() {
    const legacyToken = (() => {
      try { return localStorage.getItem(this.tokenStorageKey) || ""; }
      catch (_) { return ""; }
    })();
    try {
      if (this.isNative()) {
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        if (!secure) throw new Error("Armazenamento seguro indisponível.");
        await secure.setKeyPrefix("auto-github-monitor-v1");
        let saved = await secure.getItem(this.secureTokenKey);
        if (!saved && legacyToken) {
          await secure.setItem(this.secureTokenKey, legacyToken);
          saved = legacyToken;
        }
        if (legacyToken) localStorage.removeItem(this.tokenStorageKey);
        this.hasSavedToken = Boolean(saved);
        this.savedTokenSuffix = saved ? String(saved).slice(-4) : "";
      } else {
        this.hasSavedToken = Boolean(legacyToken);
        this.savedTokenSuffix = legacyToken ? legacyToken.slice(-4) : "";
      }
      this.tokenStorageReady = true;
      this.updateTokenControls();
    } catch (_) {
      this.tokenStorageError = true;
      this.setText("githubTokenStatus", "Não foi possível acessar o armazenamento seguro. O token foi preservado.");
      this.updateTokenControls();
    }
  },
  async getToken() {
    if (!this.tokenStorageReady) return "";
    try {
      if (this.isNative()) {
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        return secure ? (await secure.getItem(this.secureTokenKey)) || "" : "";
      }
      return localStorage.getItem(this.tokenStorageKey) || "";
    } catch (_) { return ""; }
  },
  async saveToken(token) {
    if (!token) return false;
    if (this.isNative()) {
      const secure = window.AUTO.nativePlugins?.SecureStorage;
      if (!secure) throw new Error("Armazenamento seguro indisponível.");
      await secure.setKeyPrefix("auto-github-monitor-v1");
      await secure.setItem(this.secureTokenKey, token);
    } else {
      localStorage.setItem(this.tokenStorageKey, token);
    }
    this.hasSavedToken = true;
    this.savedTokenSuffix = token.slice(-4);
    this.updateTokenControls();
    return true;
  },
  updateTokenControls() {
    const saveButton = this.element("githubSaveToken");
    const removeButton = this.element("githubRemoveToken");
    if (saveButton) saveButton.textContent = this.hasSavedToken ? "TROCAR TOKEN" : "SALVAR TOKEN";
    if (removeButton) removeButton.hidden = !this.hasSavedToken;
    if (this.hasSavedToken) {
      this.setText("githubTokenStatus", "Token salvo ••••" + this.savedTokenSuffix);
    } else if (!this.tokenStorageError) {
      this.setText("githubTokenStatus", "Nenhum token salvo. Campo vazio não altera o token.");
    }
  },
  async removeToken() {
    if (!this.hasSavedToken) return;
    if (!window.confirm("Remover o token salvo?")) return;
    try {
      if (this.isNative()) {
        const auth = window.AUTO.nativePlugins?.BiometricAuth;
        if (!auth) throw new Error("Autenticação do aparelho indisponível.");
        await auth.authenticate({
          reason: "Confirme sua identidade para remover o token do GitHub.",
          allowDeviceCredential: true,
          androidTitle: "Confirmar remoção",
          androidSubtitle: "Use biometria ou a credencial do aparelho"
        });
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        if (!secure) throw new Error("Armazenamento seguro indisponível.");
        await secure.setKeyPrefix("auto-github-monitor-v1");
        await secure.remove(this.secureTokenKey);
      } else {
        localStorage.removeItem(this.tokenStorageKey);
      }
      this.hasSavedToken = false;
      this.savedTokenSuffix = "";
      this.updateTokenControls();
      this.setText("githubTokenStatus", "Token removido com confirmação.");
    } catch (_) {
      this.setText("githubTokenStatus", "Remoção cancelada ou autenticação não concluída. O token continua salvo.");
    }
  }
});
