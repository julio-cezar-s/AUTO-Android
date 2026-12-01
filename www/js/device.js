
window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

async getLocation() {
  const result = document.getElementById("locationResult");

  if (!navigator.geolocation) {
    if (result) {
      result.textContent = "GPS não suportado neste ambiente.";
    }

    window.AUTO.logs?.add("GPS não suportado.", "error");
    return false;
  }

  if (result) {
    result.textContent = "Solicitando localização...";
  }

  const button = document.getElementById("gpsButton");

  if (button) {
    button.disabled = true;
    button.textContent = "AGUARDANDO GPS...";
  }

  return new Promise(resolve => {
    let completed = false;

    const finish = value => {
      if (completed) return;
      completed = true;

      if (button) button.disabled = false;

      resolve(value);
    };

    navigator.geolocation.getCurrentPosition(
      position => {
        const coords = position.coords;

        if (result) {
          result.textContent =
            `Latitude: ${coords.latitude.toFixed(5)} | ` +
            `Longitude: ${coords.longitude.toFixed(5)}`;
        }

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

        const message = messages[error.code] ||
          "Não foi possível obter a localização.";

        if (result) result.textContent = message;

        window.AUTO.permissions?.updateLocation(false);

        window.AUTO.status?.setButton(
          "gpsButton", false, "ATIVO", "INATIVO"
        );

        window.AUTO.logs?.add(message, "error");

        finish(false);
      },

      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0
      }
    );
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

    const updateBattery = () => {
      const percentage = Math.round(battery.level * 100);
      const charging = battery.charging
        ? "Carregando"
        : "Descarregando";

      if (result) {
        result.textContent =
          `${percentage}% de bateria | ${charging}`;
      }
    };

    updateBattery();

    if (this._battery !== battery) {
      this._battery = battery;

      battery.addEventListener("levelchange", updateBattery);
      battery.addEventListener("chargingchange", updateBattery);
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
    if (!this.battery) return;

    const percentage = Math.round(this.battery.level * 100);

    const result = document.getElementById("batteryResult");

    if (result) {
      result.textContent =
        `${percentage}% de bateria` +
        (this.battery.charging ? " • Carregando" : " • Descarregando");
    }

    window.AUTO.status?.setButton(
      "batteryButton", true, "CONSULTADA", "NÃO CONSULTADA"
    );
  },

  vibrate() {
    if (!navigator.vibrate) {
      const result = document.getElementById("vibrationResult");

      if (result) result.textContent = "Recurso não suportado.";

      window.AUTO.status?.setButton(
        "vibrationButton", false, "ATIVO", "INDISPONÍVEL"
      );

      return false;
    }

    navigator.vibrate([150, 80, 150]);

    const result = document.getElementById("vibrationResult");

    if (result) result.textContent = "Teste de vibração solicitado.";

    window.AUTO.status?.setButton(
      "vibrationButton", true, "TESTE EXECUTADO", "INATIVO"
    );

    window.AUTO.logs?.add("Teste de vibração executado.");

    return true;
  },

  async share() {
    if (!navigator.share) {
      window.AUTO.logs?.add("Compartilhamento não suportado.", "error");
      return false;
    }

    try {
      await navigator.share({
        title: "AUTO Android",
        text: "Minha central de automações Android."
      });

      window.AUTO.logs?.add("Compartilhamento concluído.");

      return true;
    } catch (error) {
      if (error.name !== "AbortError") {
        window.AUTO.logs?.add("Falha no compartilhamento.", "error");
      }

      return false;
    }
  },

  init() {
    window.AUTO.logs?.add("Módulo de dispositivo carregado.");
  }
};
