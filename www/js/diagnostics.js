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
  cpuProcessorLabel(data) {
    const count = Number(data?.cpuCores);
    const abi = data?.cpuArchitecture || "arquitetura não informada";
    return Number.isFinite(count) && count > 0
      ? count + " processadores lógicos disponíveis ao app • " + abi
      : abi;
  },

  cpuSocValue(value) {
    const normalized = typeof value === "string" ? value.trim() : "";
    return normalized && normalized.toLowerCase() !== "unknown" ? normalized : "Não informado pelo Android";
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
    if (bar) bar.style.backgroundSize = (10000 / Math.max(percent, 1)) + "% 100%";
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

    this.setText("diagnosticsCpu", this.cpuProcessorLabel(data));
    this.setText("diagnosticsCpuSoc", this.cpuSocValue(data.cpuSocModel));
    this.setText("diagnosticsCpuManufacturer", this.cpuSocValue(data.cpuSocManufacturer));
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

  buildPerformanceReport(data) {
    const items = [];
    const metric = (value) => value === null || value === undefined || value === "" ? null : Number(value);
    const totalRam = metric(data?.totalRamBytes);
    const availableRam = metric(data?.availableRamBytes);
    const totalStorage = metric(data?.totalStorageBytes);
    const freeStorage = metric(data?.freeStorageBytes);
    const thermal = metric(data?.thermalStatus);
    const batteryTemperature = metric(data?.batteryTemperatureC);
    const batteryHealth = metric(data?.batteryHealth);

    if (totalStorage > 0 && freeStorage !== null && Number.isFinite(freeStorage)) {
      const freePercent = Math.max(0, Math.min(100, freeStorage / totalStorage * 100));
      if (freePercent <= 10) {
        items.push({ level: "critical", title: "Armazenamento quase cheio", detail: "Restam " + freePercent.toFixed(0) + "% livres. Revise arquivos grandes e downloads nas ferramentas do Android; não apague itens sem conferir." });
      } else if (freePercent <= 20) {
        items.push({ level: "warning", title: "Pouco espaço disponível", detail: "Restam " + freePercent.toFixed(0) + "% livres. Considere revisar downloads e arquivos que você reconhece." });
      }
    }

    if (totalRam > 0 && availableRam !== null && Number.isFinite(availableRam)) {
      const availablePercent = Math.max(0, Math.min(100, availableRam / totalRam * 100));
      if (data.lowMemory || availablePercent <= 8) {
        items.push({ level: "warning", title: "Pouca memória RAM disponível", detail: "O Android sinalizou pressão de memória. Feche manualmente apenas atividades que você não estiver usando; não é recomendado forçar o encerramento de todos os aplicativos." });
      } else if (availablePercent <= 15) {
        items.push({ level: "info", title: "Memória RAM com pouca folga", detail: "A memória disponível está reduzida nesta leitura. O Android gerencia automaticamente os processos em segundo plano." });
      }
    } else if (data?.lowMemory) {
      items.push({ level: "warning", title: "Android sinalizou pouca memória", detail: "O sistema informou baixa memória disponível, mas não forneceu valores suficientes para calcular o percentual." });
    }

    if (thermal !== null && Number.isFinite(thermal)) {
      if (thermal >= 3) {
        items.push({ level: "critical", title: "Temperatura do sistema elevada", detail: "O Android sinalizou condição térmica " + this.thermalState(thermal).toLowerCase() + ". Reduza tarefas pesadas, desconecte o carregador se estiver aquecendo e deixe o aparelho esfriar." });
      } else if (thermal === 2) {
        items.push({ level: "warning", title: "Temperatura do sistema moderada", detail: "Evite jogos ou tarefas pesadas por enquanto e mantenha o aparelho em local ventilado." });
      }
    }

    if (batteryTemperature !== null && Number.isFinite(batteryTemperature)) {
      if (batteryTemperature >= 45) {
        items.push({ level: "critical", title: "Bateria muito quente", detail: "A leitura foi de " + batteryTemperature.toFixed(1).replace(".", ",") + " °C. Interrompa tarefas pesadas e deixe o aparelho esfriar naturalmente." });
      } else if (batteryTemperature >= 40) {
        items.push({ level: "warning", title: "Bateria aquecida", detail: "A leitura foi de " + batteryTemperature.toFixed(1).replace(".", ",") + " °C. Evite uso intenso até a temperatura baixar." });
      }
    }

    if (batteryHealth !== null && [3, 4, 5, 6, 7].includes(batteryHealth)) {
      items.push({ level: "warning", title: "Condição da bateria merece atenção", detail: "O Android informou: " + this.batteryHealth(batteryHealth) + ". Consulte a assistência ou as ferramentas oficiais do fabricante se o aviso persistir." });
    }

    if (!items.length) {
      items.push({ level: "good", title: "Nenhum problema relevante identificado", detail: "As métricas disponíveis não indicaram uma ação necessária. O Android já gerencia memória e processos automaticamente." });
    }

    const critical = items.filter(item => item.level === "critical").length;
    const warning = items.filter(item => item.level === "warning").length;
    const summary = critical ? "Foram encontrados pontos importantes que merecem atenção."
      : warning ? "Há recomendações para ajudar a manter o aparelho em boas condições."
      : "O aparelho não apresentou alertas relevantes nas métricas disponíveis.";
    return { summary, items };
  },

  renderPerformanceReport(report) {
    const container = document.getElementById("performanceResults");
    if (!container || !report) return;
    container.replaceChildren();
    const summary = document.createElement("p");
    summary.className = "performance-summary";
    summary.textContent = report.summary;
    container.appendChild(summary);

    report.items.forEach((item) => {
      const card = document.createElement("article");
      card.className = "performance-result performance-" + item.level;
      const title = document.createElement("strong");
      title.textContent = item.title;
      const detail = document.createElement("p");
      detail.textContent = item.detail;
      card.append(title, detail);
      container.appendChild(card);
    });
  },

  async analyzePerformance() {
    const button = document.getElementById("performanceAnalyze");
    if (button) {
      button.disabled = true;
      button.textContent = "ANALISANDO...";
    }
    try {
      let data = this.latest;
      if (!data) data = await this.refresh();
      if (!data) {
        this.renderPerformanceReport({
          summary: "Não foi possível obter métricas atuais.",
          items: [{ level: "warning", title: "Atualize o diagnóstico", detail: "Verifique se o AUTO está instalado como APK atualizado e tente novamente." }]
        });
        return null;
      }
      const report = this.buildPerformanceReport(data);
      this.renderPerformanceReport(report);
      window.AUTO.logs?.add("Análise segura de desempenho concluída.");
      return report;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "ANALISAR DESEMPENHO";
      }
    }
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

  async openDeviceCare() {
    const button = document.getElementById("openDeviceCare");
    const status = document.getElementById("deviceCareStatus");
    const plugin = window.AUTO.nativePlugins?.AutoDiagnostics;
    if (button) {
      button.disabled = true;
      button.textContent = "ABRINDO...";
    }
    try {
      if (!window.Capacitor?.isNativePlatform?.() || !plugin?.openDeviceCare) {
        throw new Error("Este recurso está disponível somente no APK Android atualizado.");
      }
      await plugin.openDeviceCare();
      if (status) status.textContent = "Assistência do aparelho aberta. Toque em Otimizar agora no aplicativo Samsung, se desejar.";
      window.AUTO.logs?.add("Assistência do aparelho Samsung aberta.");
      return true;
    } catch (error) {
      const message = String(error?.message || "Não foi possível abrir a Assistência do aparelho.");
      if (status) status.textContent = message;
      window.AUTO.logs?.add("Falha ao abrir a Assistência do aparelho Samsung.", "warning");
      return false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "ABRIR ASSISTÊNCIA DO APARELHO";
      }
    }
  },

  init() {
    const deviceCareButton = document.getElementById("openDeviceCare");
    if (deviceCareButton && !deviceCareButton.dataset.bound) {
      deviceCareButton.dataset.bound = "true";
      deviceCareButton.addEventListener("click", () => this.openDeviceCare());
    }
    const performanceButton = document.getElementById("performanceAnalyze");
    if (performanceButton && !performanceButton.dataset.bound) {
      performanceButton.dataset.bound = "true";
      performanceButton.addEventListener("click", () => this.analyzePerformance());
    }
    const button = document.getElementById("diagnosticsRefresh");
    if (button && !button.dataset.bound) {
      button.dataset.bound = "true";
      button.addEventListener("click", () => this.refresh());
    }
    if (!this.restoreLatest()) this.setText("diagnosticsStatus", "Pronto para consultar o aparelho.");
    this.startBatteryTemperatureMonitor();
  }
};
