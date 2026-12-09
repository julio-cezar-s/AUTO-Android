window.AUTO = window.AUTO || {};

window.AUTO.version = "1.4.0";
window.AUTO.modules = window.AUTO.modules || {};

window.AUTO.register = function(name, module) {
  if (typeof name !== "string" || !name.trim() || !module ||
      (typeof module !== "object" && typeof module !== "function")) {
    window.AUTO.log("Registro de módulo inválido.", "error");
    return false;
  }

  const moduleName = name.trim();
  const existing = window.AUTO.modules[moduleName];

  if (existing && existing !== module) {
    window.AUTO.log("O módulo já está registrado: " + moduleName, "error");
    return false;
  }

  window.AUTO.modules[moduleName] = module;
  console.log("Módulo carregado:", moduleName);
  return true;
};

window.AUTO.getModule = function(name) {
  if (typeof name !== "string" || !name.trim()) return null;
  return window.AUTO.modules[name.trim()] || null;
};

window.AUTO.log = function(message, type = "info") {
  const text = String(message ?? "");

  if (window.AUTO.logs && typeof window.AUTO.logs.add === "function") {
    window.AUTO.logs.add(text, type);
    return;
  }

  if (type === "error") {
    console.error("[AUTO]", text);
  } else {
    console.log("[AUTO]", text);
  }
};

console.log("Núcleo AUTO preparado.");
