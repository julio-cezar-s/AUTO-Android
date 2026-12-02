Object.assign(window.AUTO.device, {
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
  }
});
