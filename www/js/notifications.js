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

  init() {
    this.updateDisplay();
    this.flushPendingErrors?.();
    window.AUTO.logs?.add("Módulo de notificações carregado.");
  }
};
