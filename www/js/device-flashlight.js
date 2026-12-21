Object.assign(window.AUTO.device, {
async toggleFlashlight() {
    const button = document.getElementById("flashlightButton");
    const result = document.getElementById("flashlightResult");
    const flashlight = this.plugin("AutoFlashlight");

    if (!this.isNative() || !flashlight) {
      if (result) result.textContent = "Lanterna disponível somente no APK atualizado.";
      window.AUTO.logs?.add("Plugin nativo da lanterna indisponível.", "error");
      return false;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "AGUARDE...";
    }

    try {
      const current = await flashlight.getState();
      const enabled = !Boolean(current.enabled);
      const response = await flashlight.setEnabled({ enabled });

      if (button) {
        button.disabled = false;
        button.textContent = response.enabled ? "DESLIGAR" : "LIGAR";
        button.classList.toggle("btn-green", response.enabled);
        button.classList.toggle("btn-red", !response.enabled);
      }
      if (result) result.textContent = response.enabled
        ? "Lanterna ligada."
        : "Lanterna desligada.";

      window.AUTO.analytics?.capture("auto_flashlight_toggled", { enabled: Boolean(response.enabled) });
      window.AUTO.logs?.add(response.enabled ? "Lanterna ligada." : "Lanterna desligada.");
      return true;
    } catch (error) {
      const message = String(error?.message || "");
      const unavailable = message.toLowerCase().includes("flash") ||
        message.toLowerCase().includes("lanterna") ||
        message.toLowerCase().includes("not available");

      if (button) {
        button.disabled = false;
        button.textContent = "LIGAR";
        button.classList.remove("btn-green");
        button.classList.add("btn-red");
      }
      if (result) result.textContent = unavailable
        ? "Este aparelho não possui flash traseiro disponível."
        : "Não foi possível controlar a lanterna. Tente novamente.";
      window.AUTO.logs?.add("Falha ao controlar a lanterna: " + message.slice(0, 120), "error");
      return false;
    }
  }
});
