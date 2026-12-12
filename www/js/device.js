window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

  isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  },


  async openAndroidSettings(method, buttonId, resultId, loadingText) {
    const button = document.getElementById(buttonId);
    const result = document.getElementById(resultId);
    const plugin = this.plugin("AutoDeviceSettings");
    if (!this.isNative() || !plugin || typeof plugin[method] !== "function") {
      if (result) result.textContent = "Recurso disponível no APK Android atualizado.";
      window.AUTO.logs?.add("Atalho de configurações Android indisponível neste ambiente.", "error");
      return false;
    }
    const originalLabel = button?.textContent || "";
    if (button) { button.disabled = true; button.textContent = loadingText; }
    try {
      const response = await plugin[method]();
      if (result) result.textContent = response?.message || "Tela de configurações solicitada ao Android.";
      window.AUTO.logs?.add("Tela de configurações Android aberta: " + method);
      return true;
    } catch (error) {
      const detail = String(error?.message || error || "").trim().slice(0, 120);
      if (result) result.textContent = detail
        ? "O Android não conseguiu abrir esta tela: " + detail
        : "Esta tela de configurações não está disponível neste aparelho.";
      window.AUTO.logs?.add("Falha ao abrir configurações Android: " + method, "error");
      return false;
    } finally {
      if (button) { button.disabled = false; button.textContent = originalLabel; }
    }
  },

  openSystemUpdateSettings() {
    return this.openAndroidSettings("openSystemUpdateSettings", "deviceSystemUpdateButton", "deviceSystemUpdateResult", "VERIFICANDO...");
  },
  openAllApps() {
    return this.openAndroidSettings("openAllApps", "deviceAppsButton", "deviceAppsResult", "ABRINDO...");
  },
  openPermissionManager() {
    return this.openAndroidSettings("openPermissionManager", "devicePermissionsButton", "devicePermissionsResult", "ABRINDO...");
  },
  openNotificationManager() {
    return this.openAndroidSettings("openNotificationManager", "deviceNotificationsButton", "deviceNotificationsResult", "ABRINDO...");
  },
  openAppInfo() {
    return this.openAndroidSettings("openAppInfo", "deviceAppInfoButton", "deviceAppInfoResult", "ABRINDO...");
  },

  plugin(name) {
    return window.AUTO?.nativePlugins?.[name] || null;
  }
};
