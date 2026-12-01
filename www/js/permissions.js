window.AUTO = window.AUTO || {};

window.AUTO.permissions = {
  states: {
    location: null,
    notifications: false
  },

  async requestNotifications() {
    if (window.AUTO.notifications?.requestPermission) {
      return window.AUTO.notifications.requestPermission();
    }

    this.updateDisplay();
    window.AUTO.logs?.add(
      "Módulo de notificações indisponível.",
      "error"
    );
    return false;
  },

  updateLocation(active) {
    this.states.location = Boolean(active);
    this.updateDisplay();
  },

  updateDisplay() {
    const area = document.getElementById("permissions");

    if ("Notification" in window) {
      this.states.notifications = Notification.permission === "granted";
    } else {
      this.states.notifications = false;
    }

    if (!area) return;

    const locationStatus = this.states.location === null
      ? "⚪ Ainda não verificado"
      : this.states.location
        ? "🟢 Acesso concedido"
        : "🔴 Acesso negado ou indisponível";

    const notificationStatus = !("Notification" in window)
      ? "⚪ Não suportadas neste ambiente"
      : this.states.notifications
        ? "🟢 Ativadas"
        : Notification.permission === "denied"
          ? "🔴 Permissão bloqueada"
          : "🟡 Ainda não autorizadas";

    area.textContent =
      `GPS: ${locationStatus}\nNotificações: ${notificationStatus}`;
  }
};
