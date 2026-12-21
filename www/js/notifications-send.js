Object.assign(window.AUTO.notifications, {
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
  }
});


Object.assign(window.AUTO.notifications, {
  errorNotificationTimes: new Map(),

  async notifyError(message) {
    const text = String(message ?? "").trim().slice(0, 220);
    if (!text) return false;

    const now = Date.now();
    const previous = this.errorNotificationTimes.get(text) || 0;
    if (now - previous < 60000) return false;
    this.errorNotificationTimes.set(text, now);

    // Do not request permission automatically and do not log failures here:
    // that would create recursive error notifications.
    try {
      if (this.isNative()) {
        const plugin = this.nativePlugin();
        if (!plugin) return false;
        const permission = await plugin.checkPermissions();
        if (permission.display !== "granted") return false;

        await plugin.createChannel({
          id: "auto_error_alerts",
          name: "Erros do AUTO",
          description: "Alertas quando o AUTO detectar uma falha",
          importance: 4
        });
        await plugin.schedule({
          notifications: [{
            id: Math.floor(now % 2147483647),
            title: "AUTO • Erro detectado",
            body: text,
            channelId: "auto_error_alerts"
          }]
        });
        return true;
      }

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("AUTO • Erro detectado", { body: text });
        return true;
      }
    } catch (error) {
      console.warn("[AUTO] Não foi possível notificar o erro:", error);
    }
    return false;
  },

  flushPendingErrors() {
    const logs = window.AUTO.logs;
    if (!logs?.pendingErrorNotifications?.length) return;
    const pending = logs.pendingErrorNotifications.splice(0);
    pending.forEach(message => this.notifyError(message));
  }
});
