window.AUTO = window.AUTO || {};

window.AUTO.permissions = {
  states: {
    location: null,
    notifications: null
  },

  isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  },

  async requestNotifications() {
    if (window.AUTO.notifications?.requestPermission) {
      return window.AUTO.notifications.requestPermission();
    }

    this.updateDisplay();
    window.AUTO.logs?.add("Módulo de notificações indisponível.", "error");
    return false;
  },

  updateLocation(active) {
    this.states.location = Boolean(active);
    this.updateDisplay();
  },

  updateDisplay() {
    const area = document.getElementById("permissions");
    const native = this.isNative();

    if (!native && "Notification" in window) {
      this.states.notifications = Notification.permission === "granted";
    } else if (!native) {
      this.states.notifications = false;
    }

    if (!area) return;

    const locationStatus = this.states.location === null
      ? "⚪ Ainda não verificado"
      : this.states.location
        ? "🟢 Acesso concedido"
        : "🔴 Acesso negado ou indisponível";

    let notificationStatus;

    if (native) {
      const plugin = window.AUTO?.nativePlugins?.LocalNotifications ||
        window.Capacitor?.Plugins?.LocalNotifications;
      notificationStatus = !plugin
        ? "⚪ Plugin nativo ainda não instalado"
        : this.states.notifications === true
          ? "🟢 Permissão concedida"
          : this.states.notifications === false
            ? "🔴 Permissão não concedida"
            : "🟡 Gerenciada pelo Android; ainda não verificada";
    } else if (!("Notification" in window)) {
      notificationStatus = "⚪ Não suportadas neste ambiente";
    } else {
      notificationStatus = this.states.notifications
        ? "🟢 Ativadas"
        : Notification.permission === "denied"
          ? "🔴 Permissão bloqueada"
          : "🟡 Ainda não autorizadas";
    }

    area.textContent =
      `GPS: ${locationStatus}\nNotificações: ${notificationStatus}`;
  }
};
