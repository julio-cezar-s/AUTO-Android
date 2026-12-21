window.AUTO = window.AUTO || {};

window.AUTO.automations = {
  tasks: [],
  rules: [],
  storageKey: "auto.automationRules.v1",
  initialized: false,

  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.loadRules();
    this.renderManager();
    window.AUTO.logs?.add("Central de automações carregada. " + this.rules.length + " regra(s) salva(s).");
  }
};
