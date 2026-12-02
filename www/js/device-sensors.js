Object.assign(window.AUTO.device, {
async checkSensors() {
    const button = document.getElementById("sensorsButton");
    const result = document.getElementById("sensorsResult");
    const sensorsPlugin = this.plugin("AutoSensors");

    if (!this.isNative() || !sensorsPlugin) {
      if (result) result.textContent = "Verificação de sensores disponível no APK atualizado.";
      window.AUTO.logs?.add("Plugin nativo de sensores indisponível.", "error");
      return false;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "CONSULTANDO...";
    }

    try {
      const response = await sensorsPlugin.getSensors();
      const labels = [
        ["accelerometer", "Acelerômetro"],
        ["gyroscope", "Giroscópio"],
        ["proximity", "Proximidade"],
        ["light", "Luminosidade"],
        ["magneticField", "Campo magnético"]
      ];
      const lines = labels.map(([key, label]) => {
        const sensor = response[key];
        if (!sensor || !sensor.available) return label + ": não disponível";
        return label + ": disponível" + (sensor.name ? " (" + sensor.name + ")" : "");
      });
      const count = labels.filter(([key]) => response[key]?.available).length;
      if (result) result.textContent = lines.join("\n") + "\n\n" + count + " de " + labels.length + " sensores encontrados.";
      window.AUTO.analytics?.capture("auto_sensors_checked", { available_count: count, total_count: labels.length });
      window.AUTO.logs?.add("Verificação de sensores concluída: " + count + " disponíveis.");
      return true;
    } catch (error) {
      if (result) result.textContent = "Não foi possível consultar os sensores. Tente novamente.";
      window.AUTO.logs?.add("Falha ao consultar sensores: " + String(error?.message || error).slice(0, 120), "error");
      return false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "VERIFICAR SENSORES";
      }
    }
  },

  _sensorMonitorActive: false,
  _sensorMonitorListener: null,,

async toggleSensorMonitor() {
    const plugin = this.plugin("AutoSensors");
    const button = document.getElementById("sensorMonitorButton");
    const result = document.getElementById("sensorMonitorResult");

    if (!this.isNative() || !plugin) {
      if (result) result.textContent = "Monitor em tempo real disponível no APK atualizado.";
      return false;
    }

    if (button) button.disabled = true;
    try {
      if (this._sensorMonitorActive) {
        await plugin.stopMonitoring();
        this._sensorMonitorActive = false;
        if (this._sensorMonitorListener) {
          this._sensorMonitorListener.remove();
          this._sensorMonitorListener = null;
        }
        if (button) button.textContent = "INICIAR MONITOR";
        if (result) result.textContent += "\\n\\nMonitor interrompido.";
        window.AUTO.analytics?.capture("auto_sensor_monitor_stopped");
        window.AUTO.logs?.add("Monitor de sensores interrompido.");
        return true;
      }

      this._sensorMonitorListener = await plugin.addListener("sensorData", data => {
        const values = Array.isArray(data.values) ? data.values.map(v => Number(v).toFixed(2)).join(" | ") : "—";
        const unit = data.unit || "";
        const label = data.label || data.type || "Sensor";
        const line = label + ": " + values + (unit ? " " + unit : "");
        const current = result?.dataset?.sensorLines ? JSON.parse(result.dataset.sensorLines) : {};
        current[data.type] = line;
        if (result) {
          result.dataset.sensorLines = JSON.stringify(current);
          result.textContent = Object.values(current).join("\\n") + "\\n\\nAtualizando em tempo real. ";
        }
      });

      const response = await plugin.startMonitoring();
      this._sensorMonitorActive = true;
      if (button) button.textContent = "PARAR MONITOR";
      if (result) {
        result.dataset.sensorLines = "{}";
        result.textContent = "Monitor ativo: " + (response.count || "sensores") + " sensores. Movimente o aparelho ou aproxime a mão do sensor de proximidade.";
      }
      window.AUTO.analytics?.capture("auto_sensor_monitor_started", { sensor_count: Number(response.count) || 0 });
      window.AUTO.logs?.add("Monitor de sensores iniciado.");
      return true;
    } catch (error) {
      if (this._sensorMonitorListener) {
        try { await this._sensorMonitorListener.remove(); } catch (_) {}
        this._sensorMonitorListener = null;
      }
      this._sensorMonitorActive = false;
      if (button) button.textContent = "INICIAR MONITOR";
      if (result) result.textContent = "Não foi possível iniciar o monitor de sensores. " + String(error?.message || "").slice(0, 100);
      window.AUTO.logs?.add("Falha no monitor de sensores.", "error");
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  },

  async stopSensorMonitor() {
    if (!this._sensorMonitorActive) return;
    try { await this.plugin("AutoSensors")?.stopMonitoring(); } catch (_) {}
    if (this._sensorMonitorListener) {
      try { await this._sensorMonitorListener.remove(); } catch (_) {}
      this._sensorMonitorListener = null;
    }
    this._sensorMonitorActive = false;
    const button = document.getElementById("sensorMonitorButton");
    if (button) button.textContent = "INICIAR MONITOR";
    const result = document.getElementById("sensorMonitorResult");
    if (result) result.textContent += "\\n\\nMonitor pausado ao sair do aplicativo.";
  }
});
