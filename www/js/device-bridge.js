window.AUTO = window.AUTO || {};

window.AUTO.deviceBridge = {
  issuer: "https://auto-ai-bridge.juliocezar.workers.dev",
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
    const plugin = window.AUTO.nativePlugins?.AutoBridge;
    if (!plugin?.registerDevice) {
      this.status("Plugin nativo indisponível. Gere o APK atualizado.");
      return;
    }
    if (button) {
      button.disabled = true;
      button.textContent = "AGUARDE...";
    }
    try {
      if (codePanel) codePanel.hidden = true;
      this.status("Abrindo autorização segura do GitHub. Entre na conta autorizada e aprove o acesso.");
      await plugin.registerDevice();
      this.status("Aparelho pareado. Atualizando diagnóstico para a primeira sincronização...");
      const data = await window.AUTO.diagnostics?.refresh?.();
      if (!data) throw new Error("Pareamento concluído, mas não foi possível obter o diagnóstico inicial.");
      const synced = this.lastSyncPromise ? await this.lastSyncPromise : await this.sync(data);
      if (!synced) throw new Error("O aparelho foi pareado, mas a sincronização inicial não foi confirmada.");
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
