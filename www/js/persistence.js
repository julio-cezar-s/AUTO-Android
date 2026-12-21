(() => {
  "use strict";

  const STORAGE_KEY = "auto.persistentSettings.v1";
  const EXCLUDED = /token|password|passwd|secret|credential|api.?key|private.?key/i;
  let timer = null;

  function getKey(element) {
    if (!element || element.disabled || element.hasAttribute("data-no-persist")) return "";
    const id = element.id || element.name || "";
    if (!id || EXCLUDED.test(id) || EXCLUDED.test(element.name || "")) return "";
    const type = String(element.type || "").toLowerCase();
    if (["password", "hidden", "file", "button", "submit", "reset"].includes(type)) return "";
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(element.tagName)) return "";
    return id;
  }

  function readStore() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (_) {
      return {};
    }
  }

  function saveNow() {
    timer = null;
    try {
      const data = readStore();
      document.querySelectorAll("input,select,textarea").forEach(element => {
        const key = getKey(element);
        if (!key) return;
        const type = String(element.type || "").toLowerCase();
        if (type === "radio") {
          if (element.checked) data[key] = { type, value: element.value };
          else if (!data[key]) return;
        } else if (type === "checkbox") {
          data[key] = { type, value: Boolean(element.checked) };
        } else {
          data[key] = { type, value: element.value };
        }
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.warn("[AUTO] Não foi possível salvar as preferências locais.", error);
    }
  }

  function scheduleSave() {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(saveNow, 250);
  }

  function restore() {
    const data = readStore();
    document.querySelectorAll("input,select,textarea").forEach(element => {
      const key = getKey(element);
      if (!key || !Object.prototype.hasOwnProperty.call(data, key)) return;
      const saved = data[key];
      if (!saved || typeof saved !== "object") return;
      const type = String(element.type || "").toLowerCase();
      if (type === "radio") {
        element.checked = saved.type === "radio" && saved.value === element.value;
      } else if (type === "checkbox") {
        if (saved.type === "checkbox") element.checked = Boolean(saved.value);
      } else if (typeof saved.value === "string") {
        if (element.tagName === "SELECT") {
          if (Array.from(element.options).some(option => option.value === saved.value)) {
            element.value = saved.value;
          }
        } else {
          element.value = saved.value;
        }
      }
    });
  }

  function init() {
    if (window.AUTO.persistence?.initialized) return;
    document.addEventListener("input", event => {
      if (getKey(event.target)) scheduleSave();
    }, true);
    document.addEventListener("change", event => {
      if (getKey(event.target)) saveNow();
    }, true);
    window.addEventListener("pagehide", saveNow);
    window.addEventListener("beforeunload", saveNow);
    window.AUTO = window.AUTO || {};
    window.AUTO.persistence = { initialized: true, restore, save: saveNow };
    restore();
  }

  window.AUTO = window.AUTO || {};
  window.AUTO.persistence = { initialized: false, init, restore, save: saveNow };
})();