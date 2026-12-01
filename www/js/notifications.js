window.AUTO = window.AUTO || {};

window.AUTO.notifications = {
  requesting: false,

  isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  },

  nativePlugin() {
    return window.AUTO?.nativePlugins?.LocalNotifications ||
      window.Capacitor?.Plugins?.LocalNotifications || null;
  },

  supported() {
    if (this.isNative()) return Boolean(this.nativePlugin());
    return "Notification" in window &&
      typeof Notification.requestPermission === "function";
  },

  updateDisplay() {
    const native = this.isNative();
    const plugin = this.nativePlugin();
    const supported = this.supported();
    const permission = native
      ? (plugin ? "native" : "unsupported")
      : supported ? Notification.permission : "unsupported";
    const granted = native
      ? window.AUTO.permissions?.states?.notifications === true
      : permission === "granted";

    const button = document.getElementById("notificationButton");
    const result = document.getElementById("notificationResult");

    if (button) {
      button.disabled = this.requesting || (native && !plugin);
      const denied = native
        ? window.AUTO.permissions?.states?.notifications === false
        : permission === "denied";
      button.textContent = this.requesting
        ? "AGUARDE..."
        : granted
          ? "ATIVADO"
          : denied
            ? "BLOQUEADO"
            : "ATIVAR";
      button.className = granted ? "btn-green" : "btn-red";
    }

    if (result) {
      result.textContent = native
        ? plugin
          ? window.AUTO.permissions?.states?.notifications === true
            ? "Permissão nativa concedida."
            : window.AUTO.permissions?.states?.notifications === false
              ? "Permissão nativa não concedida."
              : "Plugin disponível. Permissão ainda não verificada."
          : "Plugin de notificações locais ainda não instalado no APK."
        : !supported
          ? "Notificações não são suportadas neste navegador."
          : permission === "granted"
            ? "Permissão concedida no navegador."
            : permission === "denied"
              ? "Permissão bloqueada nas configurações do navegador."
              : "Permissão ainda não concedida.";
    }

    if (window.AUTO.permissions?.states) {
      if (!native) {
        window.AUTO.permissions.states.notifications =
          permission === "granted";
      }
      window.AUTO.permissions.updateDisplay();
    }
  },

  async requestPermission() {
    if (this.requesting) return false;

    const native = this.isNative();
    const plugin = this.nativePlugin();

    if (native && !plugin) {
      this.updateDisplay();
      window.AUTO.logs?.add(
        "Instale o plugin Local Notifications do Capacitor para habilitar notificações no APK.",
        "error"
      );
      return false;
    }

    if (!native && !this.supported()) {
      this.updateDisplay();
      window.AUTO.logs?.add("Notificações não suportadas neste navegador.", "error");
      return false;
    }

    if (!native && Notification.permission === "granted") {
      this.updateDisplay();
      return true;
    }

    if (!native && Notification.permission === "denied") {
      this.updateDisplay();
      window.AUTO.logs?.add(
        "Permissão de notificações bloqueada nas configurações.",
        "error"
      );
      return false;
    }

    this.requesting = true;
    this.updateDisplay();

    try {
      if (native) {
        let status = await plugin.checkPermissions();

        if (status.display !== "granted") {
          status = await plugin.requestPermissions();
        }

        const granted = status.display === "granted";
        if (window.AUTO.permissions?.states) {
          window.AUTO.permissions.states.notifications = granted;
        }
        window.AUTO.logs?.add(
          granted
            ? "Permissão nativa de notificações concedida."
            : "Permissão nativa de notificações não concedida.",
          granted ? "info" : "warning"
        );

        if (granted) {
          try {
            await plugin.createChannel({
              id: "auto_notifications",
              name: "Notificações do AUTO",
              description: "Alertas e automações do aplicativo AUTO",
              importance: 4
            });
            await plugin.schedule({
              notifications: [{
                id: Math.floor(Date.now() % 2147483647),
                title: "AUTO ativado",
                body: "As notificações estão funcionando.",
                channelId: "auto_notifications"
              }]
            });
            const result = document.getElementById("notificationResult");
            if (result) result.textContent = "Permissão concedida. Notificação de teste enviada.";
            window.AUTO.logs?.add("Notificação de teste enviada após ativar permissões.");
          } catch (error) {
            const result = document.getElementById("notificationResult");
            if (result) result.textContent = "Permissão concedida, mas falhou ao enviar teste: " + String(error?.message || error).slice(0, 120);
            window.AUTO.logs?.add("Falha na notificação de teste: " + String(error?.message || error), "error");
          }
        }
        return granted;
      }

      const permission = await Notification.requestPermission();
      window.AUTO.logs?.add(
        permission === "granted"
          ? "Permissão de notificações concedida."
          : permission === "denied"
            ? "Permissão de notificações negada."
            : "Solicitação de notificações não concluída.",
        permission === "denied" ? "warning" : "info"
      );
      return permission === "granted";
    } catch (error) {
      window.AUTO.logs?.add(
        "Não foi possível solicitar permissão de notificações.",
        "error"
      );
      return false;
    } finally {
      this.requesting = false;
      this.updateDisplay();
    }
  },

  async send(title, message) {
    const safeTitle = String(title ?? "").trim();
    const safeMessage = String(message ?? "").trim();

    if (!safeTitle || !safeMessage) {
      window.AUTO.logs?.add("Título e mensagem são obrigatórios.", "error");
      return false;
    }

    try {
      if (this.isNative()) {
        const plugin = this.nativePlugin();

        if (!plugin) {
          window.AUTO.logs?.add(
            "Plugin Local Notifications não instalado no APK.",
            "error"
          );
          return false;
        }

        let status = await plugin.checkPermissions();
        if (status.display !== "granted") {
          status = await plugin.requestPermissions();
        }
        const granted = status.display === "granted";
        if (window.AUTO.permissions?.states) {
          window.AUTO.permissions.states.notifications = granted;
        }
        this.updateDisplay();
        if (!granted) return false;

        await plugin.createChannel({
          id: "auto_notifications",
          name: "Notificações do AUTO",
          description: "Alertas e automações do aplicativo AUTO",
          importance: 4
        });
        await plugin.schedule({
          notifications: [{
            id: Math.floor(Date.now() % 2147483647),
            title: safeTitle,
            body: safeMessage,
            channelId: "auto_notifications"
          }]
        });

        const result = document.getElementById("notificationResult");
        if (result) result.textContent = "Notificação enviada: " + safeTitle;
        window.AUTO.logs?.add("Notificação nativa agendada: " + safeTitle);
        return true;
      }

      if (!this.supported() || Notification.permission !== "granted") {
        const authorized = await this.requestPermission();
        if (!authorized) return false;
      }

      new Notification(safeTitle, { body: safeMessage });
      window.AUTO.logs?.add("Notificação enviada: " + safeTitle);
      return true;
    } catch (error) {
      const diagnostic = String(error?.message || error || "erro desconhecido").slice(0, 180);
      const result = document.getElementById("notificationResult");
      if (result) result.textContent = "Falha ao enviar notificação: " + diagnostic;
      window.AUTO.logs?.add("Falha ao enviar notificação: " + diagnostic, "error");
      return false;
    }
  },

  init() {
    this.updateDisplay();
    window.AUTO.logs?.add("Módulo de notificações carregado.");
  }
};
