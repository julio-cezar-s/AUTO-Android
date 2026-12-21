Object.assign(window.AUTO.notifications, {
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
  }
});
