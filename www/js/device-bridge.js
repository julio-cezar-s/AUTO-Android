window.AUTO = window.AUTO || {};

window.AUTO.deviceBridge = {
  // Client ID is public; the GitHub OAuth Client Secret never ships in the APK.
  clientId: "Ov23liMw96nbAOS2hnGs",
  issuer: "https://auto-ai-bridge.juliocezar-s.workers.dev",
  polling: false,

  element(id) {
    return document.getElementById(id);
  },

  status(message) {
    const node = this.element("deviceBridgeStatus");
    if (node) node.textContent = message;
  },

  parseResponse(response) {
    let data = response?.data;
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch (_) { data = null; }
    }
    if (!data || typeof data !== "object") throw new Error("Resposta inválida do serviço.");
    return data;
  },

  async githubPost(path, form) {
    const http = window.AUTO.nativePlugins?.CapacitorHttp;
    if (!http?.post) throw new Error("Conexão HTTPS nativa indisponível. Atualize o APK.");
    const response = await http.post({
      url: "https://github.com" + path,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      data: new URLSearchParams(form).toString(),
      connectTimeout: 12000,
      readTimeout: 18000
    });
    const data = this.parseResponse(response);
    if (Number(response.status) < 200 || Number(response.status) >= 300) {
      throw new Error("O GitHub não concluiu a solicitação de pareamento.");
    }
    return data;
  },

  async beginGithubDeviceFlow() {
    const data = await this.githubPost("/login/device/code", {
      client_id: this.clientId,
      scope: "read:user"
    });
    if (typeof data.device_code !== "string" || typeof data.user_code !== "string" ||
        typeof data.verification_uri !== "string") {
      throw new Error("O GitHub não retornou um código de pareamento válido.");
    }
    const verify = new URL(data.verification_uri);
    if (verify.origin !== "https://github.com" || verify.pathname !== "/login/device") {
      throw new Error("Endereço de verificação do GitHub não autorizado.");
    }
    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: verify.toString(),
      interval: Math.max(5, Number(data.interval) || 5),
      expiresIn: Math.min(1800, Math.max(60, Number(data.expires_in) || 900))
    };
  },

  async waitForGithubApproval(flow) {
    const deadline = Date.now() + flow.expiresIn * 1000;
    let interval = flow.interval;
    this.polling = true;
    try {
      while (this.polling && Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, interval * 1000));
        if (!this.polling) throw new Error("Pareamento cancelado.");
        const response = await window.AUTO.nativePlugins.CapacitorHttp.post({
          url: "https://github.com/login/oauth/access_token",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/x-www-form-urlencoded"
          },
          data: new URLSearchParams({
            client_id: this.clientId,
            device_code: flow.deviceCode,
            grant_type: "urn:ietf:params:oauth:grant-type:device_code"
          }).toString(),
          connectTimeout: 12000,
          readTimeout: 18000
        });
        const data = this.parseResponse(response);
        if (typeof data.access_token === "string" && data.access_token.length >= 20) {
          return data.access_token;
        }
        if (data.error === "authorization_pending") continue;
        if (data.error === "slow_down") {
          interval += 5;
          continue;
        }
        if (data.error === "access_denied") throw new Error("A autorização foi negada no GitHub.");
        if (data.error === "expired_token") throw new Error("O código expirou. Inicie o pareamento novamente.");
        throw new Error("O GitHub não autorizou o pareamento. Tente novamente.");
      }
    } finally {
      this.polling = false;
    }
    throw new Error("O código de pareamento expirou. Inicie novamente.");
  },

  snapshotFrom(data) {
    const validInt = (value, min, max) =>
      value !== null && value !== undefined && value !== "" &&
      Number.isSafeInteger(Number(value)) && Number(value) >= min && Number(value) <= max
        ? Number(value) : null;
    const totalRamBytes = Number(data.totalRamBytes);
    const availableRamBytes = Number(data.availableRamBytes);
    const totalStorageBytes = Number(data.totalStorageBytes);
    const freeStorageBytes = Number(data.freeStorageBytes);
    if (![totalRamBytes, availableRamBytes, totalStorageBytes, freeStorageBytes].every(Number.isSafeInteger)) {
      throw new Error("O diagnóstico não contém métricas de memória válidas.");
    }
    return {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      deviceModel: String(data.deviceModel || "Android").slice(0, 80),
      androidVersion: String(data.androidVersion || "Desconhecido").slice(0, 80),
      batteryLevelPercent: validInt(data.batteryLevelPercent, 0, 100),
      batteryTemperatureC: data.batteryTemperatureC !== null &&
        data.batteryTemperatureC !== undefined && Number.isFinite(Number(data.batteryTemperatureC))
        ? Number(data.batteryTemperatureC) : null,
      batteryHealth: validInt(data.batteryHealth, 1, 7),
      batteryStatus: validInt(data.batteryStatus, 1, 5),
      batteryPlugged: [0, 1, 2, 4, 8].includes(Number(data.batteryPlugged))
        ? Number(data.batteryPlugged) : 0,
      thermalStatus: validInt(data.thermalStatus, 0, 6),
      totalRamBytes,
      availableRamBytes,
      totalStorageBytes,
      freeStorageBytes
    };
  },

  async sync(data) {
    const operation = (async () => {
      const plugin = window.AUTO.nativePlugins?.AutoBridge;
      if (!plugin?.hasCredential || !plugin?.syncSnapshot || !data) return false;
      const exists = await plugin.hasCredential();
      if (!exists?.exists) return false;
      const snapshot = this.snapshotFrom(data);
      await plugin.syncSnapshot({ snapshot });
      this.status("Diagnóstico sincronizado com segurança • " + new Date().toLocaleTimeString("pt-BR"));
      return true;
    })();
    this.lastSyncPromise = operation;
    return operation;
  },

  async unlink() {
    const plugin = window.AUTO.nativePlugins?.AutoBridge;
    const button = this.element("deviceBridgeUnpair");
    if (button) button.disabled = true;
    try {
      if (!plugin?.clearCredential) throw new Error("Recurso nativo de revogação indisponível.");
      const result = await plugin.clearCredential();
      const unpairButton = this.element("deviceBridgeUnpair");
      if (unpairButton) unpairButton.hidden = true;
      this.status(result?.serverRevoked
        ? "Vínculo removido e credencial revogada no servidor."
        : "Vínculo removido deste aparelho. O servidor não confirmou a revogação; a credencial remota expira em até 90 dias.");
    } catch (error) {
      this.status(error?.message || "Não foi possível remover o vínculo.");
    } finally {
      if (button) button.disabled = false;
    }
  },

  async pair() {
    const button = this.element("deviceBridgePair");
    const codePanel = this.element("deviceBridgeCodePanel");
    const code = this.element("deviceBridgeUserCode");
    const link = this.element("deviceBridgeVerifyLink");
    const plugin = window.AUTO.nativePlugins?.AutoBridge;
    if (!plugin?.getDeviceId || !plugin?.registerDevice) {
      this.status("Plugin nativo indisponível. Gere o APK atualizado.");
      return;
    }
    if (button) {
      button.disabled = true;
      button.textContent = "AGUARDE...";
    }
    try {
      this.status("Solicitando código seguro ao GitHub...");
      const flow = await this.beginGithubDeviceFlow();
      if (code) code.textContent = flow.userCode;
      if (link) link.href = flow.verificationUri;
      if (codePanel) codePanel.hidden = false;
      this.status("Abra o GitHub, informe o código e autorize somente a conta esperada.");
      const githubAccessToken = await this.waitForGithubApproval(flow);
      await plugin.registerDevice({ githubAccessToken });
      // O token temporário do GitHub permanece somente em memória e é descartado após o registro.
      this.status("Aparelho pareado. Atualizando diagnóstico para a primeira sincronização...");
      const data = await window.AUTO.diagnostics?.refresh?.();
      if (!data) throw new Error("Pareamento concluído, mas não foi possível obter o diagnóstico inicial.");
      const synced = this.lastSyncPromise ? await this.lastSyncPromise : await this.sync(data);
      if (!synced) throw new Error("O aparelho foi pareado, mas a sincronização inicial não foi confirmada.");
      if (codePanel) codePanel.hidden = true;
      const unpairButton = this.element("deviceBridgeUnpair");
      if (unpairButton) unpairButton.hidden = false;
      this.status("AUTO vinculado e diagnóstico sincronizado com segurança.");
    } catch (error) {
      this.status(error?.message || "Não foi possível parear este aparelho.");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "VINCULAR ESTE APARELHO";
      }
    }
  },

  init() {
    const button = this.element("deviceBridgePair");
    if (button && !button.dataset.bound) {
      button.dataset.bound = "true";
      button.addEventListener("click", () => this.pair());
    }
    const unpairButton = this.element("deviceBridgeUnpair");
    if (unpairButton && !unpairButton.dataset.bound) {
      unpairButton.dataset.bound = "true";
      unpairButton.addEventListener("click", () => this.unlink());
      unpairButton.hidden = true;
    }
    const verifyLink = this.element("deviceBridgeVerifyLink");
    if (verifyLink && !verifyLink.dataset.bound) {
      verifyLink.dataset.bound = "true";
      verifyLink.addEventListener("click", event => {
        const nativePlugin = window.AUTO.nativePlugins?.AutoBridge;
        if (!nativePlugin?.openVerification) return;
        event.preventDefault();
        nativePlugin.openVerification({ url: verifyLink.href }).catch(() => {
          this.status("Não foi possível abrir o navegador. Use o endereço oficial exibido no link.");
        });
      });
    }
    const plugin = window.AUTO.nativePlugins?.AutoBridge;
    if (!plugin?.hasCredential) {
      this.status("Disponível no APK atualizado.");
      return;
    }
    plugin.hasCredential().then(result => {
      this.status(result?.exists
        ? "Aparelho vinculado • pronto para sincronizar."
        : "Aparelho ainda não vinculado.");
      if (unpairButton) unpairButton.hidden = !result?.exists;
    }).catch(() => this.status("Não foi possível verificar o pareamento."));
  }
};
