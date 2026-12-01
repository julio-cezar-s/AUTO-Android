
window.AUTO = window.AUTO || {};

window.AUTO.permissions = {
  states: {
    location: false,
    notifications: false
  },

  async requestNotifications() {
    if (!("Notification" in window)) {
      this.states.notifications = false;
      window.AUTO.logs?.add("Notificações não suportadas.", "error");
      return false;
    }

    try {
      const permission = await Notification.requestPermission();

      this.states.notifications = permission === "granted";

      this.updateDisplay();

      window.AUTO.logs?.add(
        "Permissão de notificações: " + permission
      );

      return this.states.notifications;
    } catch (error) {
      window.AUTO.logs?.add("Erro ao solicitar notificações.", "error");
      return false;
    }
  },

  updateLocation(active) {
    this.states.location = active;
    this.updateDisplay();
  },

  updateDisplay() {
    const area = document.getElementById("permissions");
    if (!area) return;

    area.textContent =
      `GPS: ${this.states.location ? "🟢 Autorizado" : "🔴 Não autorizado"}\n` +
      `Notificações: ${this.states.notifications ? "🟢 Ativadas" : "🔴 Desativadas"}`;
  }
};
