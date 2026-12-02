Object.assign(window.AUTO.device, {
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

async restoreStates() {
    // Reconsulta o estado real das permissões no Android; não confia apenas na memória da tela.
    if (this.isNative()) {
      const geolocation = this.plugin("Geolocation");
      if (geolocation) {
        try {
          const permission = await geolocation.checkPermissions();
          const granted = permission.coarseLocation === "granted" ||
            permission.location === "granted";
          window.AUTO.permissions?.updateLocation(granted);
          window.AUTO.status?.setButton("gpsButton", granted, "ATIVO", "INATIVO");
          const result = document.getElementById("locationResult");
          if (result) {
            result.textContent = granted
              ? "Permissão de localização concedida pelo Android. Toque para consultar a posição atual."
              : "Permissão de localização ainda não concedida.";
          }
        } catch (_) {
          window.AUTO.status?.setButton("gpsButton", false, "ATIVO", "INATIVO");
        }
      }

      const notifications = this.plugin("LocalNotifications") ||
        window.Capacitor?.Plugins?.LocalNotifications;
      if (notifications) {
        try {
          const permission = await notifications.checkPermissions();
          window.AUTO.permissions && (window.AUTO.permissions.states.notifications =
            permission.display === "granted");
        } catch (_) {}
      }

      // Apenas reflete o estado atual da lanterna; nunca a liga automaticamente.
      const flashlight = this.plugin("AutoFlashlight");
      if (flashlight) {
        try {
          const state = await flashlight.getState();
          const enabled = Boolean(state.enabled);
          const button = document.getElementById("flashlightButton");
          const result = document.getElementById("flashlightResult");
          if (button) {
            button.textContent = enabled ? "DESLIGAR" : "LIGAR";
            button.classList.toggle("btn-green", enabled);
            button.classList.toggle("btn-red", !enabled);
          }
          if (result) result.textContent = enabled
            ? "Lanterna está ligada."
            : "Lanterna está desligada.";
        } catch (_) {}
      }
    }

    window.AUTO.notifications?.updateDisplay();
  },

  init() {
    this.restoreStates();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.stopSensorMonitor();
    });
    window.AUTO.logs?.add("Módulo de dispositivo carregado.");
  }
});
