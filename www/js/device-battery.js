Object.assign(window.AUTO.device, {
async getBattery() {
    const result = document.getElementById("batteryResult");
    const nativeDevice = this.plugin("Device");

    if (result) result.textContent = "Consultando bateria...";

    try {
      // APK: plugin nativo (a WebView do Android não tem navigator.getBattery)
      if (this.isNative() && nativeDevice) {
        const info = await nativeDevice.getBatteryInfo();

        if (typeof info.batteryLevel !== "number") {
          if (result) result.textContent = "O Android não informou o nível da bateria.";
          window.AUTO.logs?.add("Bateria sem informação de nível.", "error");
          return false;
        }

        this.battery = {
          level: info.batteryLevel,
          charging: Boolean(info.isCharging)
        };
        this.updateBattery();
        window.AUTO.logs?.add("Informações da bateria atualizadas.");
        return true;
      }

      // Navegador: API web
      if (!navigator.getBattery) {
        if (result) result.textContent = "Informações da bateria não suportadas.";
        window.AUTO.logs?.add("Leitura da bateria não suportada.", "error");
        return false;
      }

      const battery = await navigator.getBattery();
      this.battery = battery;
      this.updateBattery();

      if (this._battery !== battery) {
        this._battery = battery;
        battery.addEventListener("levelchange", () => this.updateBattery());
        battery.addEventListener("chargingchange", () => this.updateBattery());
      }

      window.AUTO.logs?.add("Informações da bateria atualizadas.");
      return true;
    } catch (error) {
      if (result) result.textContent = "Não foi possível consultar a bateria.";
      window.AUTO.logs?.add("Erro ao consultar bateria.", "error");
      return false;
    }
  },

updateBattery() {
    if (!this.battery) return false;

    const percentage = Math.round(this.battery.level * 100);
    const charging = this.battery.charging ? "Carregando" : "Descarregando";
    const result = document.getElementById("batteryResult");

    if (result) {
      result.textContent = `${percentage}% de bateria | ${charging}`;
    }

    window.AUTO.status?.setButton("batteryButton", true, "CONSULTADA", "CONSULTAR");
    return true;
  }
});
