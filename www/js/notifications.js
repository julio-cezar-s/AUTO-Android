window.AUTO = window.AUTO || {};

window.AUTO.notifications = {
  requesting: false,

  supported() {
    return (
      "Notification" in window &&
      typeof Notification.requestPermission === "function"
    );
  },

  updateDisplay() {
    const supported = this.supported();
    const permission = supported ? Notification.permission : "unsupported";
    const granted = permission === "granted";

    const button = document.getElementById("notificationButton");
    const result = document.getElementById("notificationResult");

    if (button) {
      button.disabled = this.requesting;
      button.textContent = this.requesting
        ? "AGUARDE..."
        : granted
          ? "ATIVADO"
          : permission === "denied"
            ? "BLOQUEADO"
            : "ATIVAR";

      button.className = granted ? "btn-green" : "btn-red";
    }

    if (result) {
      result.textContent = !supported
        ? "Notificações não são suportadas neste ambiente."
        : granted
          ? "Permissão concedida."
          : permission === "denied"
            ? "Permissão bloqueada. Altere nas configurações do aplicativo ou navegador."
            : "Permissão ainda não concedida.";
    }

    if (window.AUTO.permissions) {
      window.AUTO.permissions.states.notifications = granted;
      window.AUTO.permissions.updateDisplay();
    }
  },

  async requestPermission() {
    if (this.requesting) return false;

    if (!this.supported()) {
      this.updateDisplay();
      window.AUTO.logs?.add("Notificações não suportadas neste ambiente.", "error");
      return false;
    }

    if (Notification.permission === "granted") {
      this.updateDisplay();
      return true;
    }

    if (Notification.permission === "denied") {
      this.updateDisplay();
      window.AUTO.logs?.add(
        "Permissão de notificações bloqueada nas configurações.",
        "error"
      );
      return false;
    }

    this.requesting = true;
    const button = document.getElementById("notificationButton");

    if (button) {
      button.disabled = true;
      button.textContent = "SOLICITANDO...";
    }

    try {
      const permission = await Notification.requestPermission();

      window.AUTO.logs?.add(
        permission === "granted"
          ? "Permissão de notificações concedida."
          : permission === "denied"
            ? "Permissão de notificações negada."
            : "Solicitação de notificações não concluída."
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
    if (!this.supported()) {
      window.AUTO.logs?.add("Notificações não suportadas neste ambiente.", "error");
      return false;
    }

    if (Notification.permission !== "granted") {
      const authorized = await this.requestPermission();
      if (!authorized) return false;
    }

    try {
      new Notification(title, { body: message });
      window.AUTO.logs?.add("Notificação enviada: " + title);
      return true;
    } catch (error) {
      window.AUTO.logs?.add(
        "Falha ao enviar notificação neste ambiente.",
        "error"
      );
      return false;
    }
  },

  init() {
    this.updateDisplay();
    window.AUTO.logs?.add("Módulo de notificações carregado.");
  }
};
