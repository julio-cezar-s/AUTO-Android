window.AUTO = window.AUTO || {};

window.AUTO.diagnostics = {
  latest: null,
  batteryTemperatureAlertActive: false,
  batteryTemperatureMonitorStarted: false,
  batteryTemperatureThreshold: 35,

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

  formatDuration(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(Number(milliseconds) / 1000));
    if (!Number.isFinite(totalSeconds)) return "Indisponível";
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return (days ? days + "d " : "") + hours + "h " + minutes + "min";
  },

  batteryHealth(value) {
    const labels = {
      1: "Desconhecida",
      2: "Boa",
      3: "Superaquecida",
      4: "Descarregada",
      5: "Sobretensão",
      6: "Falha não especificada",
      7: "Muito fria"
    };
    return labels[Number(value)] || "Não informado";
  },

  chargingState(status, plugged) {
    const states = {1: "Desconhecido", 2: "Carregando", 3: "Descarregando", 4: "Não está carregando", 5: "Carga completa"};
    const sources = {1: "tomada", 2: "USB", 4: "carregador sem fio", 8: "dock"};
    const state = states[Number(status)] || "Não informado";
    const source = sources[Number(plugged)];
    return source && (Number(status) === 2 || Number(status) === 5)
      ? state + " • " + source
      : state;
  },

  thermalState(value) {
    const labels = {
      0: "Normal",
      1: "Leve",
      2: "Moderado",
      3: "Severo",
      4: "Crítico",
      5: "Emergência",
      6: "Desligamento"
    };
    return Number(value) >= 0 ? (labels[Number(value)] || "Não informado") : "Não disponível nesta versão";
  },

  async checkBatteryTemperature() {
    const plugin = window.AUTO.nativePlugins?.AutoDiagnostics;
    if (!window.Capacitor?.isNativePlatform?.() || !plugin) return null;
    try {
      const data = await plugin.getSystemInfo();
      const temperature = Number(data.batteryTemperatureC);
      this.checkBatteryTemperatureFromReading(temperature);
      if (!Number.isFinite(temperature)) return null;
      this.checkBatteryTemperatureFromReading(temperature);
      return temperature;
    } catch (error) {
      console.warn("[AUTO] Não foi possível verificar a temperatura da bateria.", error);
      return null;
    }
  },

  startBatteryTemperatureMonitor() {
    if (this.batteryTemperatureMonitorStarted) return;
    this.batteryTemperatureMonitorStarted = true;
    this.checkBatteryTemperature();
    window.setInterval(() => {
      if (document.visibilityState !== "hidden") this.checkBatteryTemperature();
    }, 120000);
  },

  checkBatteryTemperatureFromReading(value) {
    const temperature = Number(value);
    if (!Number.isFinite(temperature)) return;
    if (temperature > this.batteryTemperatureThreshold && !this.batteryTemperatureAlertActive) {
      this.batteryTemperatureAlertActive = true;
      window.AUTO.notifications?.send(
        "AUTO • Temperatura alta",
        "A bateria está a " + temperature.toFixed(1).replace(".", ",") +
        " °C, acima do limite de 35 °C. Evite uso intenso e deixe o aparelho esfriar."
      );
      window.AUTO.logs?.add(
        "Alerta: temperatura da bateria acima de 35 °C (" +
        temperature.toFixed(1).replace(".", ",") + " °C).",
        "warning"
      );
    } else if (temperature <= this.batteryTemperatureThreshold) {
      this.batteryTemperatureAlertActive = false;
    }
  },

  setMetricLevel(bar, percent, labelId) {
    const track = bar?.closest(".diagnostic-track");
    const label = document.getElementById(labelId);
    if (!track) return;
    const level = percent >= 90 ? "critical" : percent >= 75 ? "high" : percent >= 50 ? "moderate" : "low";
    track.classList.remove("level-low", "level-moderate", "level-high", "level-critical");
    track.classList.add("level-" + level);
    if (label) {
      label.textContent = percent + "%";
      label.dataset.level = level;
      label.style.color = level === "critical" ? "#ff384a" : level === "high" ? "#ff7a29" : level === "moderate" ? "#ffd13d" : "#14e087";
    }
  },

  renderSnapshot(data, updatedAt, saved = false) {
    if (!data || typeof data !== "object") return false;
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
    this.setText("diagnosticsTemperature", data.batteryTemperatureC !== null && Number.isFinite(temperature)
      ? temperature.toFixed(1).replace(".", ",") + " °C (bateria)" : "Não informado pelo Android");
    const batteryLevel = Number(data.batteryLevelPercent);
    this.setText("diagnosticsBatteryLevel", Number.isFinite(batteryLevel) && batteryLevel >= 0
      ? Math.round(batteryLevel) + "%" : "Não informado");
    this.setText("diagnosticsBatteryHealth", this.batteryHealth(data.batteryHealth));
    this.setText("diagnosticsCharging", this.chargingState(data.batteryStatus, data.batteryPlugged));
    this.setText("diagnosticsThermal", this.thermalState(data.thermalStatus));
    this.setText("diagnosticsUptime", this.formatDuration(data.uptimeMs));

    const cores = Number(data.cpuCores);
    const abi = data.cpuArchitecture || "arquitetura não informada";
    this.setText("diagnosticsCpu", Number.isFinite(cores) && cores > 0 ? cores + " núcleos • " + abi : abi);
    this.setText("diagnosticsAppCpu", this.formatDuration(data.appCpuTimeMs));
    this.setText("diagnosticsDevice",
      [data.deviceModel, data.androidVersion ? "Android " + data.androidVersion : ""].filter(Boolean).join(" • ") || "Não informado");

    const ramPercent = totalRam > 0 ? Math.min(100, Math.round(usedRam / totalRam * 100)) : 0;
    const storagePercent = totalStorage > 0 ? Math.min(100, Math.round((totalStorage - freeStorage) / totalStorage * 100)) : 0;
    const ramBar = document.getElementById("diagnosticsRamBar");
    const storageBar = document.getElementById("diagnosticsStorageBar");
    if (ramBar) {
      ramBar.style.width = ramPercent + "%";
      this.setMetricLevel(ramBar, ramPercent, "diagnosticsRamPercent");
    }
    if (storageBar) {
      storageBar.style.width = storagePercent + "%";
      this.setMetricLevel(storageBar, storagePercent, "diagnosticsStoragePercent");
    }
    const ramTrack = ramBar?.closest(".diagnostic-track");
    const storageTrack = storageBar?.closest(".diagnostic-track");
    if (ramTrack) ramTrack.setAttribute("aria-valuenow", String(ramPercent));
    if (storageTrack) storageTrack.setAttribute("aria-valuenow", String(storagePercent));

    const notes = [];
    const thermal = Number(data.thermalStatus);
    const batteryTemp = Number(data.batteryTemperatureC);
    if (data.lowMemory) notes.push("O Android sinalizou pouca memória RAM disponível.");
    if (ramPercent >= 90) notes.push("O uso de RAM está elevado no momento da consulta.");
    if (storagePercent >= 90) notes.push("O armazenamento interno está quase cheio.");
    if ([3, 4, 5, 6].includes(thermal)) notes.push("O Android sinalizou aquecimento " + this.thermalState(thermal).toLowerCase() + "; reduza tarefas pesadas e deixe o aparelho esfriar.");
    else if (thermal === 2) notes.push("A temperatura do sistema está moderada.");
    if (Number.isFinite(batteryTemp) && batteryTemp >= 45) notes.push("A bateria está muito quente (" + batteryTemp.toFixed(1).replace(".", ",") + " °C).");
    if ([3, 4, 5, 6, 7].includes(Number(data.batteryHealth))) notes.push("O Android informou uma condição de bateria que merece atenção: " + this.batteryHealth(data.batteryHealth) + ".");
    if (!notes.length) notes.push("Nenhum alerta relevante identificado nas métricas disponíveis nesta consulta.");
    this.setText("diagnosticsAnalysis", notes.join(" "));
    const date = updatedAt ? new Date(updatedAt) : null;
    const dateText = date && !Number.isNaN(date.getTime()) ? date.toLocaleString("pt-BR") : "data desconhecida";
    this.setText("diagnosticsStatus", saved
      ? "Última leitura salva • " + dateText + " • pode estar desatualizada"
      : "Atualizado agora • métricas locais do Android");
    return true;
  },

  restoreLatest() {
    try {
      const saved = JSON.parse(localStorage.getItem("auto.diagnostics.latest.v1") || "null");
      if (!saved || !saved.data || !this.renderSnapshot(saved.data, saved.updatedAt, true)) return false;
      return true;
    } catch (_) {
      return false;
    }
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

      const updatedAt = new Date().toISOString();
      localStorage.setItem("auto.diagnostics.latest.v1", JSON.stringify({ data, updatedAt }));
      this.renderSnapshot(data, updatedAt, false);
      if (window.AUTO.deviceBridge?.sync) {
        try {
          await window.AUTO.deviceBridge.sync(data);
        } catch (_) {
          window.AUTO.deviceBridge.status("Falha ao sincronizar. O diagnóstico local foi preservado.");
        }
      }
      window.AUTO.analytics?.capture("auto_diagnostics_refreshed", { success: true });
      window.AUTO.logs?.add("Diagnóstico avançado do dispositivo atualizado.");
      return data;
    } catch (error) {
      const message = String(error?.message || "Falha ao consultar diagnóstico.");
      if (status) status.textContent = message;
      this.setText("diagnosticsAnalysis", "Não foi possível concluir a análise. " + message);
      window.AUTO.analytics?.capture("auto_diagnostics_refreshed", { success: false });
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
    if (!this.restoreLatest()) this.setText("diagnosticsStatus", "Pronto para consultar o aparelho.");
    this.startBatteryTemperatureMonitor();
  }
};
