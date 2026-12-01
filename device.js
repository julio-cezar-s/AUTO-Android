
window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

  async getLocation() {
    if (!navigator.geolocation) {
      window.AUTO.logs?.add("GPS não suportado.", "error");
      return false;
    }

    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        position => {
          const coords = position.coords;

          const result = document.getElementById("locationResult");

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

          resolve(true);
        },

        error => {
          window.AUTO.permissions?.updateLocation(false);

          window.AUTO.status?.setButton(
            "gpsButton", false, "ATIVO", "NEGADO"
          );

          const result = document.getElementById("locationResult");

          if (result) {
            result.textContent = "Acesso negado ou indisponível.";
          }

          window.AUTO.logs?.add("Falha ao obter localização.", "error");

          resolve(false);
        },

        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0
        }
      );
    });
  },

  async getBattery() {
    const result = document.getElementById("batteryResult");

    if (!navigator.getBattery) {
      if (result) result.textContent = "Recurso não suportado.";

      window.AUTO.status?.setButton(
        "batteryButton", false, "CONSULTADA", "INDISPONÍVEL"
      );

      return false;
    }

    try {
      this.battery = await navigator.getBattery();

      this.updateBattery();

      this.battery.addEventListener("levelchange", () => {
        this.updateBattery();
      });

      this.battery.addEventListener("chargingchange", () => {
        this.updateBattery();
      });

      window.AUTO.logs?.add("Informações da bateria consultadas.");

      return true;
    } catch (error) {
      if (result) result.textContent = "Falha na consulta.";

      window.AUTO.logs?.add("Erro ao consultar bateria.", "error");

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
