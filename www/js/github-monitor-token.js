window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async initTokenStorage() {
    const legacyToken = (() => {
      try { return localStorage.getItem(this.tokenStorageKey) || ""; }
      catch (_) { return ""; }
    })();

    try {
      if (this.isNative()) {
        // O armazenamento oficial do Android é AutoGitHub (Android Keystore).
        // Não bloquear consultas públicas por ausência do plugin legado SecureStorage.
        const nativeGitHub = window.AUTO.nativePlugins?.AutoGitHub;
        if (nativeGitHub?.hasToken) {
          const result = await nativeGitHub.hasToken();
          this.hasSavedToken = Boolean(result?.exists);
          this.savedTokenSuffix = "";
        } else {
          const secure = window.AUTO.nativePlugins?.SecureStorage;
          if (secure?.setKeyPrefix && secure?.getItem) {
            await secure.setKeyPrefix("auto-github-monitor-v1");
            let saved = await secure.getItem(this.secureTokenKey);
            if (!saved && legacyToken && secure.setItem) {
              await secure.setItem(this.secureTokenKey, legacyToken);
              saved = await secure.getItem(this.secureTokenKey);
              if (saved !== legacyToken) throw new Error("Não foi possível confirmar a migração do token.");
            }
            if (saved && legacyToken) localStorage.removeItem(this.tokenStorageKey);
            this.hasSavedToken = Boolean(saved);
            this.savedTokenSuffix = saved ? String(saved).slice(-4) : "";
          } else {
            // Sem credencial nativa legada: liberar somente consultas públicas.
            this.hasSavedToken = false;
            this.savedTokenSuffix = "";
          }
        }
      } else {
        const saved = localStorage.getItem(this.tokenStorageKey) || "";
        this.hasSavedToken = Boolean(saved);
        this.savedTokenSuffix = saved ? saved.slice(-4) : "";
      }

      this.tokenStorageError = false;
      this.tokenStorageReady = true;
      this.updateTokenControls();
    } catch (error) {
      const safeCode = typeof error?.code === "string" &&
        /^[A-Za-z0-9_.-]{1,60}$/.test(error.code) ? error.code : "not_provided";
      window.AUTO.analytics?.capture("auto_github_token_storage_init_failed", {
        storage: this.isNative() ? "android_secure_storage" : "web_storage",
        plugin_available: Boolean(window.AUTO.nativePlugins?.SecureStorage),
        error_code: safeCode
      });
      // Não marca como ausente quando o armazenamento está apenas indisponível.
      this.tokenStorageError = true;
      this.tokenStorageReady = false;
      this.setText("githubTokenStatus", "Não foi possível confirmar o token no armazenamento seguro. Nenhuma credencial foi apagada.");
      this.updateTokenControls();
    }
  },

  async getToken() {
    if (!this.tokenStorageReady) {
      throw new Error("Armazenamento do token ainda não foi confirmado. Reabra a área GitHub e tente novamente.");
    }

    if (this.isNative()) {
      // No Android, tokens só entram na memória após autenticação em AutoGitHub.unlockToken().
      // Sem sessão autenticada, a API continua funcionando para recursos públicos.
      return String(this.sessionToken || "");
    }

    return localStorage.getItem(this.tokenStorageKey) || "";
  },

  async saveToken(token) {
    if (!token) return false;

    const native = this.isNative();
    const secure = native ? window.AUTO.nativePlugins?.SecureStorage : null;
    let stage = "validate";

    try {
      if (native) {
        stage = "check_plugin";
        if (!secure) throw new Error("Armazenamento seguro indisponível.");
        if (typeof secure.setKeyPrefix !== "function" ||
            typeof secure.getItem !== "function" ||
            typeof secure.setItem !== "function") {
          throw new Error("Plugin de armazenamento seguro incompleto ou incompatível.");
        }

        stage = "set_prefix";
        await secure.setKeyPrefix("auto-github-monitor-v1");

        stage = "read_previous";
        const previous = await secure.getItem(this.secureTokenKey);

        stage = "write_secure";
        await secure.setItem(this.secureTokenKey, token);

        stage = "verify_secure";
        const verified = await secure.getItem(this.secureTokenKey);
        if (verified !== token) {
          stage = "restore_previous";
          if (previous) await secure.setItem(this.secureTokenKey, previous);
          throw new Error("A gravação do token não pôde ser confirmada. A credencial anterior foi preservada.");
        }
      } else {
        stage = "write_web";
        localStorage.setItem(this.tokenStorageKey, token);

        stage = "verify_web";
        if (localStorage.getItem(this.tokenStorageKey) !== token) {
          throw new Error("A gravação do token não pôde ser confirmada.");
        }
      }

      this.tokenStorageReady = true;
      this.tokenStorageError = false;
      this.hasSavedToken = true;
      this.savedTokenSuffix = token.slice(-4);
      this.updateTokenControls();
      window.AUTO.analytics?.capture("auto_github_token_save_succeeded", {
        storage: native ? "android_secure_storage" : "web_storage"
      });
      return true;
    } catch (error) {
      const safeCode = typeof error?.code === "string" &&
        /^[A-Za-z0-9_.-]{1,60}$/.test(error.code) ? error.code : "not_provided";
      const safeName = typeof error?.name === "string" &&
        /^[A-Za-z0-9_.-]{1,60}$/.test(error.name) ? error.name : "Error";
      window.AUTO.analytics?.capture("auto_github_token_save_failed", {
        stage,
        storage: native ? "android_secure_storage" : "web_storage",
        plugin_available: Boolean(secure),
        methods_available: Boolean(secure &&
          typeof secure.setKeyPrefix === "function" &&
          typeof secure.getItem === "function" &&
          typeof secure.setItem === "function"),
        error_name: safeName,
        error_code: safeCode
      });
      throw error;
    }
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
