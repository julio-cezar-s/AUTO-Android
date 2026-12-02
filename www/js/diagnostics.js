window.AUTO = window.AUTO || {};

window.AUTO.diagnostics = {
  latest: null,

  formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value < 0) return "Indisponível";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit++;
    }
    return size.toFixed(unit >= 3 ? 2 : 0) + " " + units[unit];
  },

  setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  },

  async refresh() {
    const button = document.getElementById("diagnosticsRefresh");
    const status = document.getElementById("diagnosticsStatus");
    const plugin = window.AUTO.nativePlugins?.AutoDiagnostics;

    if (button) {
      button.disabled = true;
      button.textContent = "ANALISANDO...";
    }
    if (status) status.textContent = "Consultando informações fornecidas pelo Android...";

    try {
      if (!window.Capacitor?.isNativePlatform?.() || !plugin) {
        throw new Error("O diagnóstico completo está disponível no APK atualizado.");
      }

      const data = await plugin.getSystemInfo();
      this.latest = data;

      const totalRam = Number(data.totalRamBytes);
      const availableRam = Number(data.availableRamBytes);
      const usedRam = Number(data.usedRamBytes);
      const totalStorage = Number(data.totalStorageBytes);
      const freeStorage = Number(data.freeStorageBytes);
      const appPss = Number(data.appPssKb) * 1024;

      this.setText("diagnosticsRam", this.formatBytes(usedRam) + " usados de " + this.formatBytes(totalRam));
      this.setText("diagnosticsRamFree", this.formatBytes(availableRam) + " disponíveis");
      this.setText("diagnosticsStorage", this.formatBytes(totalStorage - freeStorage) + " usados de " + this.formatBytes(totalStorage));
      this.setText("diagnosticsStorageFree", this.formatBytes(freeStorage) + " livres");
      this.setText("diagnosticsAppMemory", this.formatBytes(appPss) + " usados pelo AUTO");

      const temperature = Number(data.batteryTemperatureC);
      this.setText("diagnosticsTemperature",
        data.batteryTemperatureC !== null && Number.isFinite(temperature)
          ? temperature.toFixed(1).replace(".", ",") + " °C (bateria)"
          : "Não informado pelo Android"
      );

      const ramPercent = totalRam > 0 ? Math.min(100, Math.round(usedRam / totalRam * 100)) : 0;
      const storagePercent = totalStorage > 0 ? Math.min(100, Math.round((totalStorage - freeStorage) / totalStorage * 100)) : 0;
      const ramBar = document.getElementById("diagnosticsRamBar");
      const storageBar = document.getElementById("diagnosticsStorageBar");
      if (ramBar) ramBar.style.width = ramPercent + "%";
      if (storageBar) storageBar.style.width = storagePercent + "%";

      const notes = [];
      if (data.lowMemory) notes.push("Android sinalizou pouca memória RAM disponível.");
      if (ramPercent >= 90) notes.push("Uso de RAM elevado no momento da consulta.");
      if (storagePercent >= 90) notes.push("Armazenamento quase cheio.");
      if (!notes.length) notes.push("Nenhum alerta crítico identificado nas métricas disponíveis.");

      this.setText("diagnosticsAnalysis", notes.join(" "));
      if (status) status.textContent = "Atualizado agora • dados do Android";
      window.AUTO.logs?.add("Diagnóstico do dispositivo atualizado.");
      return data;
    } catch (error) {
      const message = String(error?.message || "Falha ao consultar diagnóstico.");
      if (status) status.textContent = message;
      this.setText("diagnosticsAnalysis", "Não foi possível concluir a análise. " + message);
      window.AUTO.logs?.add("Falha no diagnóstico do dispositivo.", "error");
      return null;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "ATUALIZAR DIAGNÓSTICO";
      }
    }
  },

  init() {
    const button = document.getElementById("diagnosticsRefresh");
    if (button && !button.dataset.bound) {
      button.dataset.bound = "true";
      button.addEventListener("click", () => this.refresh());
    }
    this.setText("diagnosticsStatus", "Pronto para consultar o aparelho.");
  }
};
