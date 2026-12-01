
window.AUTO = window.AUTO || {};

window.AUTO.version = "1.2.0";
window.AUTO.modules = window.AUTO.modules || {};

window.AUTO.register = function(name, module) {
  window.AUTO.modules[name] = module;
  console.log("Módulo carregado:", name);
};

window.AUTO.getModule = function(name) {
  return window.AUTO.modules[name] || null;
};

window.AUTO.log = function(message, type = "info") {
  if (window.AUTO.logs) {
    window.AUTO.logs.add(message, type);
  } else {
    console.log("[AUTO]", message);
  }
};

console.log("Núcleo AUTO preparado.");

