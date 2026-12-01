
window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

async getLocation() {
    const result = document.getElementById("locationResult");
    const button = document.getElementById("gpsButton");

    if (!navigator.geolocation || !window.isSecureContext) {
      const message = !window.isSecureContext
        ? "GPS exige conexão segura (HTTPS) ou aplicativo nativo."
        : "GPS não suportado neste ambiente.";

      if (result) result.textContent = message;
      window.AUTO.logs?.add(message, "error");
      return false;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "AGUARDANDO GPS...";
    }
    if (result) result.textContent = "Solicitando localização...";

    return new Promise(resolve => {
      let completed = false;
      const timeoutId = setTimeout(() => {
        finish(false, "Tempo limite para localização excedido.");
      }, 25000);

      const finish = (success, message) => {
        if (completed) return;
        completed = true;
        clearTimeout(timeoutId);

        if (button) button.disabled = false;
        if (message && result) result.textContent = message;
        resolve(success);
      };

      try {
        navigator.geolocation.getCurrentPosition(
          position => {
            const coords = position.coords;
            const message =
              `Latitude: ${coords.latitude.toFixed(5)} | ` +
              `Longitude: ${coords.longitude.toFixed(5)}`;

            if (result) result.textContent = message;
            window.AUTO.permissions?.updateLocation(true);
            window.AUTO.status?.setButton(
              "gpsButton", true, "ATIVO", "INATIVO"
            );
            window.AUTO.logs?.add("Localização obtida com sucesso.");
            finish(true);
          },
          error => {
            const messages = {
              1: "Permissão de localização negada.",
              2: "Localização indisponível.",
              3: "Tempo limite para localização excedido."
            };
            const message = messages[error?.code] ||
              "Não foi possível obter a localização.";

            window.AUTO.permissions?.updateLocation(false);
            window.AUTO.status?.setButton(
              "gpsButton", false, "ATIVO", "INATIVO"
            );
            window.AUTO.logs?.add(message, "error");
            finish(false, message);
          },
          {
            enableHighAccuracy: true,
            timeout: 20000,
            maximumAge: 0
          }
        );
      } catch (error) {
        const message = "Falha ao iniciar a solicitação de GPS.";
        window.AUTO.logs?.add(message, "error");
        finish(false, message);
      }
    });
  },

  async getBattery() {
    const result = document.getElementById("batteryResult");

    if (!navigator.getBattery) {
      if (result) {
        result.textContent = "Informações da bateria não suportadas.";
      }

      window.AUTO.logs?.add(
        "Leitura da bateria não suportada.",
        "error"
      );

      return false;
    }

    if (result) {
      result.textContent = "Consultando bateria...";
    }

    try {
      const battery = await navigator.getBattery();
      this.battery = battery;

      this.updateBattery();

      if (this._battery !== battery) {
        this._battery = battery;

        battery.addEventListener("levelchange", () => {
          this.updateBattery();
        });

        battery.addEventListener("chargingchange", () => {
          this.updateBattery();
        });
      }

      window.AUTO.logs?.add("Informações da bateria atualizadas.");
      return true;

    } catch (error) {
      if (result) {
        result.textContent = "Não foi possível consultar a bateria.";
      }

      window.AUTO.logs?.add(
        "Erro ao consultar bateria.",
        "error"
      );

      return false;
    }
  },

  updateBattery() {
    if (!this.battery) return false;

    const percentage = Math.round(this.battery.level * 100);
    const charging = this.battery.charging
      ? "Carregando"
      : "Descarregando";

    const result = document.getElementById("batteryResult");

    if (result) {
      result.textContent = `${percentage}% de bateria | ${charging}`;
    }

    window.AUTO.status?.setButton(
      "batteryButton",
      true,
      "CONSULTADA",
      "CONSULTAR"
    );

    return true;
  },

  vibrate() {
  if (!navigator.vibrate) {
    window.AUTO.logs?.add(
      "Vibração não suportada neste dispositivo.",
      "error"
    );

    return false;
  }

  try {
    const success = navigator.vibrate([200, 100, 200]);

    if (!success) {
      window.AUTO.logs?.add(
        "Não foi possível iniciar a vibração.",
        "error"
      );

      return false;
    }

    window.AUTO.logs?.add("Vibração executada.");
    return true;

  } catch (error) {
    window.AUTO.logs?.add(
      "Erro ao executar vibração.",
      "error"
    );

    return false;
  }
},

  async share() {
    const data = {
      title: "AUTO - Automação Android",
      text: "Estou utilizando o aplicativo AUTO para automação Android.",
      url: window.location.href
    };

    try {
      if (navigator.share) {
        await navigator.share(data);
        window.AUTO.logs?.add("Compartilhamento realizado.");
        return true;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(
          `${data.text} ${data.url}`
        );
        window.AUTO.logs?.add(
          "Informações copiadas para compartilhar."
        );
        return true;
      }

      window.AUTO.logs?.add(
        "Compartilhamento não suportado neste ambiente.",
        "error"
      );
      return false;

    } catch (error) {
      if (error.name === "AbortError") {
        window.AUTO.logs?.add("Compartilhamento cancelado.");
        return false;
      }

      window.AUTO.logs?.add(
        "Erro ao compartilhar informações.",
        "error"
      );
      return false;
    }
  },

  init() {
    window.AUTO.logs?.add("Módulo de dispositivo carregado.");
  }
};
