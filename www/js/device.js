window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

  isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  },

  plugin(name) {
    return window.AUTO?.nativePlugins?.[name] || null;
  },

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
  },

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
  _sensorMonitorListener: null,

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
  },

  async getLocation() {
    const result = document.getElementById("locationResult");
    const button = document.getElementById("gpsButton");
    const native = this.isNative();
    const nativeGeolocation = this.plugin("Geolocation");

    if (button) {
      button.disabled = true;
      button.textContent = "AGUARDANDO GPS...";
    }
    if (result) result.textContent = "Verificando permissão de localização...";

    const finish = (success, message) => {
      if (button) {
        button.disabled = false;
        button.textContent = success ? "ATIVO" : "INATIVO";
      }
      if (message && result) result.textContent = message;
      return success;
    };

    try {
      let position;

      if (native) {
        if (!nativeGeolocation) {
          return finish(false, "Plugin GPS não incluído nesta versão. Gere e instale o APK atualizado.");
        }

        let permission = await nativeGeolocation.checkPermissions();

        // Android 12+ permite conceder somente localização aproximada.
        let hasApproximate = permission.coarseLocation === "granted" ||
          permission.location === "granted";

        if (!hasApproximate) {
          if (result) result.textContent = "Solicitando permissão de localização...";
          permission = await nativeGeolocation.requestPermissions({
            permissions: ["coarseLocation"]
          });
          hasApproximate = permission.coarseLocation === "granted" ||
            permission.location === "granted";
        }

        if (!hasApproximate) {
          window.AUTO.permissions?.updateLocation(false);
          window.AUTO.logs?.add("Permissão de localização não concedida pelo Android.", "error");
          return finish(false, "Permissão não concedida. Verifique Configurações → Aplicativos → AUTO → Permissões → Localização.");
        }

        const hasPrecise = permission.location === "granted";
        if (result) {
          result.textContent = hasPrecise
            ? "Obtendo localização precisa pelo Android..."
            : "Obtendo localização aproximada pelo Android...";
        }
        position = await nativeGeolocation.getCurrentPosition({
          enableHighAccuracy: hasPrecise,
          timeout: 30000,
          maximumAge: 0
        });
      } else {
        if (!navigator.geolocation || !window.isSecureContext) {
          const message = !window.isSecureContext
            ? "GPS exige conexão segura (HTTPS) ou aplicativo nativo."
            : "GPS não suportado neste ambiente.";
          window.AUTO.logs?.add(message, "error");
          return finish(false, message);
        }

        position = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 0
          });
        });
      }

      const coords = position.coords;
      const message =
        `Latitude: ${coords.latitude.toFixed(5)} | ` +
        `Longitude: ${coords.longitude.toFixed(5)}`;

      window.AUTO.permissions?.updateLocation(true);
      window.AUTO.status?.setButton("gpsButton", true, "ATIVO", "INATIVO");
      window.AUTO.logs?.add("Localização obtida com sucesso.");
      return finish(true, message);
    } catch (error) {
      const code = error?.code || error?.message || "";
      let message = "Não foi possível obter a localização.";

      if (code === 1 || String(code).includes("GLOC-0003")) {
        message = "Permissão de localização negada. Confira as permissões do AUTO nas configurações do Android.";
      } else if (String(code).includes("GLOC-0007") || String(code).includes("GLOC-0017")) {
        message = "A localização do celular está desligada. Ative o serviço Localização nas configurações rápidas.";
      } else if (String(code).includes("GLOC-0018")) {
        message = "Permissões GPS ausentes no APK. Gere novamente o APK com a integração GPS atualizada.";
      } else if (code === 2 || String(code).includes("GLOC-0002")) {
        message = "Localização indisponível. Verifique o sinal GPS e tente em local aberto.";
      } else if (code === 3 || String(code).includes("GLOC-0010")) {
        message = "Tempo esgotado ao obter localização. Tente novamente em local aberto.";
      } else if (String(error?.message || "").toLowerCase().includes("location")) {
        message = "Não foi possível acessar o serviço de localização. Verifique se o GPS do celular está ativado.";
      }

      const diagnosticCode = error?.code || error?.errorCode || "sem código";
      const diagnosticMessage = String(error?.message || error || "sem detalhes").slice(0, 180);
      const diagnostic = `Código: ${diagnosticCode} | ${diagnosticMessage}`;

      window.AUTO.permissions?.updateLocation(false);
      window.AUTO.status?.setButton("gpsButton", false, "ATIVO", "INATIVO");
      window.AUTO.logs?.add(`Falha GPS — ${diagnostic}`, "error");
      return finish(false, `${message} ${diagnostic}`);
    }
  },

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
  },

  async vibrate() {
    const result = document.getElementById("vibrationResult");
    const haptics = this.plugin("Haptics");

    try {
      if (this.isNative() && haptics) {
        await haptics.vibrate({ duration: 200 });
        await new Promise(resolve => setTimeout(resolve, 100));
        await haptics.vibrate({ duration: 200 });
        if (result) result.textContent = "Vibração executada.";
        window.AUTO.logs?.add("Vibração executada.");
        return true;
      }

      if (!navigator.vibrate) {
        if (result) result.textContent = "Vibração não suportada.";
        window.AUTO.logs?.add("Vibração não suportada neste dispositivo.", "error");
        return false;
      }

      const success = navigator.vibrate([200, 100, 200]);
      if (!success) {
        if (result) result.textContent = "Não foi possível vibrar.";
        window.AUTO.logs?.add("Não foi possível iniciar a vibração.", "error");
        return false;
      }

      if (result) result.textContent = "Vibração executada.";
      window.AUTO.logs?.add("Vibração executada.");
      return true;
    } catch (error) {
      if (result) result.textContent = "Erro ao vibrar.";
      window.AUTO.logs?.add("Erro ao executar vibração.", "error");
      return false;
    }
  },

  async share() {
    const nativeShare = this.plugin("Share");
    const text = "Estou utilizando o aplicativo AUTO para automação Android.";

    try {
      if (this.isNative() && nativeShare) {
        await nativeShare.share({
          title: "AUTO - Automação Android",
          text,
          dialogTitle: "Compartilhar"
        });
        window.AUTO.logs?.add("Compartilhamento realizado.");
        return true;
      }

      const data = {
        title: "AUTO - Automação Android",
        text,
        url: window.location.href
      };

      if (navigator.share) {
        await navigator.share(data);
        window.AUTO.logs?.add("Compartilhamento realizado.");
        return true;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${data.text} ${data.url}`);
        window.AUTO.logs?.add("Informações copiadas para compartilhar.");
        return true;
      }

      window.AUTO.logs?.add("Compartilhamento não suportado neste ambiente.", "error");
      return false;
    } catch (error) {
      const message = String(error?.message || "").toLowerCase();
      if (error?.name === "AbortError" || message.includes("cancel")) {
        window.AUTO.logs?.add("Compartilhamento cancelado.");
        return false;
      }

      window.AUTO.logs?.add("Erro ao compartilhar informações.", "error");
      return false;
    }
  },

  init() {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.stopSensorMonitor();
    });
    window.AUTO.logs?.add("Módulo de dispositivo carregado.");
  }
};
