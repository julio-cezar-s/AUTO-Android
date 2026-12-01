
window.AUTO = window.AUTO || {};

window.AUTO.notifications = {
  supported() {
    return "Notification" in window;
  },

  updateDisplay() {
    const supported = this.supported();
    const granted = supported && Notification.permission === "granted";

    const button = document.getElementById("notificationButton");
    const result = document.getElementById("notificationResult");

    if (button) {
      button.textContent = granted ? "ATIVADO" : "DESATIVADO";
      button.className = granted ? "btn-green" : "btn-red";
    }

    if (result) {
      result.textContent = !supported
        ? "Recurso não suportado neste ambiente."
        : granted
          ? "Permissão já concedida."
          : Notification.permission === "denied"
            ? "Permissão bloqueada nas configurações."
            : "Aguardando autorização.";
    }

    if (window.AUTO.permissions) {
      window.AUTO.permissions.states.notifications = granted;
      window.AUTO.permissions.updateDisplay();
    }
  },

  async requestPermission() {
    if (!this.supported()) {
      this.updateDisplay();
      window.AUTO.logs?.add("Notificações não suportadas.", "error");
      return false;
    }

    try {
      const permission = await Notification.requestPermission();

      this.updateDisplay();

      window.AUTO.logs?.add(
        "Permissão de notificações: " + permission
      );

      return permission === "granted";
    } catch (error) {
      this.updateDisplay();
      window.AUTO.logs?.add("Erro ao verificar notificações.", "error");
      return false;
    }
  },

  async send(title, message) {
    if (!this.supported()) return false;

    if (Notification.permission !== "granted") {
      const authorized = await this.requestPermission();
      if (!authorized) return false;
    }

    try {
      new Notification(title, { body: message });
      window.AUTO.logs?.add("Notificação enviada: " + title);
      return true;
    } catch (error) {
      window.AUTO.logs?.add("Falha ao enviar notificação.", "error");
      return false;
    }
  },

  init() {
    this.updateDisplay();
    window.AUTO.logs?.add("Módulo de notificações carregado.");
  }
};

