(function () {
  "use strict";

  window.AUTO = window.AUTO || {};

  const config = window.AUTO_POSTHOG_CONFIG || {};
  let initialized = false;
  let initialization = null;

  async function init() {
    if (initialized) return true;
    if (initialization) return initialization;

    const apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
    const host = typeof config.apiHost === "string" ? config.apiHost : "";

    if (!apiKey || !host) {
      if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.protocol === "file:") {
        console.error("[AUTO] POSTHOG_API_KEY ausente ou não configurada; eventos de analytics não serão enviados.");
      }
      return false;
    }

    const posthog = window.AUTO?.nativePlugins?.Posthog;
    if (!posthog || typeof posthog.setup !== "function") {
      console.warn("[AUTO] Plugin PostHog indisponível nesta versão.");
      return false;
    }

    initialization = (async () => {
      try {
        await posthog.setup({ apiKey, host });
        initialized = true;
        return true;
      } catch (_) {
        console.warn("[AUTO] Não foi possível inicializar o monitoramento.");
        return false;
      } finally {
        initialization = null;
      }
    })();

    return initialization;
  }

  async function capture(event, properties) {
    if (typeof event !== "string" || !/^[a-z][a-z0-9_]{2,80}$/.test(event)) return false;
    try {
      if (!initialized && !(await init())) return false;
      const posthog = window.AUTO?.nativePlugins?.Posthog;
      if (!posthog || typeof posthog.capture !== "function") return false;
      await posthog.capture({
        event,
        ...(properties && typeof properties === "object" ? { properties } : {})
      });
      return true;
    } catch (_) {
      // Analytics nunca deve interromper uma função do AUTO.
      return false;
    }
  }

  window.AUTO.analytics = { init, capture };
})();
