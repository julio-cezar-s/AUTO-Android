(function () {
  "use strict";

  window.AUTO = window.AUTO || {};

  const config = window.AUTO_POSTHOG_CONFIG || {};
  const ALLOWED_EVENTS = Object.freeze({
    auto_app_opened: Object.freeze({}),
    auto_js_error: Object.freeze({
      category: ["resource_load_error", "script_runtime_error", "unhandled_promise_rejection"],
      source: ["javascript_runtime"]
    }),
    auto_github_file_edit_succeeded: Object.freeze({}),
    auto_github_file_edit_failed: Object.freeze({})
  });
  let initialized = false;
  let initialization = null;

  function isEnabled() {
    const control = document.getElementById("analyticsOptIn");
    return Boolean(control && control.checked === true);
  }

  async function init() {
    if (!isEnabled()) return false;
    if (initialized) return true;
    if (initialization) return initialization;

    const apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
    const host = typeof config.apiHost === "string" ? config.apiHost : "";

    if (!apiKey || host !== "https://eu.i.posthog.com") return false;

    const posthog = window.AUTO?.nativePlugins?.Posthog;
    if (!posthog || typeof posthog.setup !== "function") return false;

    initialization = (async () => {
      try {
        await posthog.setup({ apiKey, host });
        initialized = true;
        return true;
      } catch (_) {
        return false;
      } finally {
        initialization = null;
      }
    })();

    return initialization;
  }

  function sanitizeProperties(event, properties) {
    const schema = ALLOWED_EVENTS[event];
    if (!schema) return null;
    if (properties === undefined || properties === null) return {};
    if (typeof properties !== "object" || Array.isArray(properties)) return null;

    const clean = {};
    for (const [key, value] of Object.entries(properties)) {
      const allowedValues = schema[key];
      if (!allowedValues || typeof value !== "string" || !allowedValues.includes(value)) continue;
      clean[key] = value;
    }
    return clean;
  }

  async function capture(event, properties) {
    if (!isEnabled() || typeof event !== "string" || !Object.prototype.hasOwnProperty.call(ALLOWED_EVENTS, event)) return false;
    const clean = sanitizeProperties(event, properties);
    if (clean === null) return false;
    try {
      if (!initialized && !(await init())) return false;
      if (!isEnabled()) return false;
      const posthog = window.AUTO?.nativePlugins?.Posthog;
      if (!posthog || typeof posthog.capture !== "function") return false;
      await posthog.capture({ event, ...(Object.keys(clean).length ? { properties: clean } : {}) });
      return true;
    } catch (_) {
      return false;
    }
  }

  function installAutomaticErrorCapture() {
    if (window.__AUTO_ANALYTICS_ERRORS_INSTALLED || typeof window.addEventListener !== "function") return;
    window.__AUTO_ANALYTICS_ERRORS_INSTALLED = true;
    let count = 0;
    const max = 10;
    const captureCategory = category => {
      if (count >= max || !isEnabled()) return;
      count += 1;
      capture("auto_js_error", { category, source: "javascript_runtime" });
    };

    window.addEventListener("error", event => {
      captureCategory(event && event.target && event.target !== window
        ? "resource_load_error"
        : "script_runtime_error");
    }, true);
    window.addEventListener("unhandledrejection", () => {
      captureCategory("unhandled_promise_rejection");
    });
  }

  function bindConsent() {
    const control = document.getElementById("analyticsOptIn");
    if (!control || control.dataset.analyticsBound === "true") return;
    control.dataset.analyticsBound = "true";
    control.addEventListener("change", () => {
      if (control.checked) init();
    });
  }

  bindConsent();
  installAutomaticErrorCapture();
  document.addEventListener("change", event => {
    if (event.target?.id === "analyticsOptIn" && event.target.checked) init();
  });

  window.AUTO.analytics = { init, capture, installAutomaticErrorCapture, isEnabled };
})();