window.AUTO = window.AUTO || {};

window.AUTO.macroDroid = {
  plugin: null,
  listener: null,
  ready: false,
  commandAction: "com.juliocezar.auto.COMMAND",
  eventAction: "com.juliocezar.auto.EVENT",

  async init() {
    this.plugin = window.AUTO.nativePlugins?.AutoMacroBridge || null;
    if (!window.Capacitor?.isNativePlatform?.() || !this.plugin) {
      window.AUTO.logs?.add("Ponte MacroDroid disponível somente no APK atualizado.", "warning");
      this.updateDisplay(false);
      return false;
    }

    try {
      this.listener = await this.plugin.addListener("commandReceived", data => {
        this.handleCommand(data).catch(() => {});
      });
      this.ready = true;
      this.updateDisplay(true);
      window.AUTO.logs?.add("Ponte MacroDroid ativada.");
      return true;
    } catch (error) {
      this.updateDisplay(false);
      window.AUTO.logs?.add("Não foi possível iniciar a ponte MacroDroid.", "error");
      return false;
    }
  },

  updateDisplay(active) {
    const status = document.getElementById("macroDroidStatus");
    if (status) status.textContent = active ? "Conectado ao Android • aguardando comandos" : "Disponível após atualizar o APK";
  },

  async handleCommand(data) {
    const command = String(data?.command || "");
    let success = false;
    let result = "Comando não reconhecido.";

    try {
      switch (command) {
        case "get_battery":
          success = await window.AUTO.device.getBattery();
          result = success ? (document.getElementById("batteryResult")?.textContent || "Bateria consultada.") : "Falha ao consultar bateria.";
          break;
        case "get_location":
          success = await window.AUTO.device.getLocation();
          result = success ? (document.getElementById("locationResult")?.textContent || "Localização obtida.") : "Falha ao obter localização.";
          break;
        case "vibrate":
          success = await window.AUTO.device.vibrate();
          result = success ? "Vibração executada." : "Falha ao vibrar.";
          break;
        case "send_notification":
          if (!data.title || !data.message) {
            result = "Informe os extras title e message.";
            break;
          }
          success = await window.AUTO.notifications.send(data.title, data.message);
          result = success ? "Notificação enviada." : "Falha ao enviar notificação.";
          break;
        case "get_status":
          success = true;
          result = navigator.onLine ? "online" : "offline";
          break;
      }
    } catch (error) {
      result = "Erro ao executar o comando.";
    }

    window.AUTO.logs?.add("MacroDroid → AUTO: " + command + (success ? " (OK)" : " (falhou)"), success ? "info" : "warning");
    await this.sendEvent("command_result", {
      command,
      result,
      success,
      requestId: String(data?.requestId || "")
    });
  },

  async sendEvent(event, extras = {}) {
    if (!this.ready || !this.plugin) return false;
    try {
      await this.plugin.sendEvent({ event, extras });
      window.AUTO.logs?.add("AUTO → MacroDroid: " + event);
      return true;
    } catch (error) {
      window.AUTO.logs?.add("Falha ao enviar evento ao MacroDroid.", "error");
      return false;
    }
  },

  async testConnection() {
    return this.sendEvent("auto_ready", { message: "AUTO está ativo e conectado ao MacroDroid." });
  }
};
