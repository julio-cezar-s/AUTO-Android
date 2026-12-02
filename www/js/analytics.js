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

  // Captura automática mínima: registra somente categorias fixas, nunca mensagens,
  // URLs, pilhas de execução, dados do usuário ou conteúdo de arquivos.
  let automaticErrorCount = 0;
  const MAX_AUTOMATIC_ERRORS = 10;
  let automaticListenersInstalled = false;

  function captureAutomaticError(category) {
    if (automaticErrorCount >= MAX_AUTOMATIC_ERRORS) return;
    automaticErrorCount += 1;
    capture("auto_js_error", {
      category,
      source: "javascript_runtime"
    });
  }

  function installAutomaticErrorCapture() {
    if (automaticListenersInstalled || typeof window.addEventListener !== "function") return;
    automaticListenersInstalled = true;

    window.addEventListener("error", (event) => {
      // Erros de carregamento de recursos também chegam aqui. Não ler target.src/href.
      captureAutomaticError(event && event.target && event.target !== window
        ? "resource_load_error"
        : "script_runtime_error");
    }, true);

    window.addEventListener("unhandledrejection", () => {
      // Não inspecionar reason: pode conter tokens, URLs ou dados privados.
      captureAutomaticError("unhandled_promise_rejection");
    });
  }

  installAutomaticErrorCapture();

  window.AUTO.analytics = { init, capture, installAutomaticErrorCapture };
})();
