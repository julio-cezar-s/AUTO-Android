window.AUTO = window.AUTO || {};

window.AUTO.assistant = {
  initialized: false,
  busy: false,
  history: [],
  storageKey: "auto.assistantHistory.v1",

  normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  },

  addMessage(text, role = "assistant") {
    const list = document.getElementById("autoAiMessages");
    const item = { text: String(text), role, at: Date.now() };
    this.history.push(item);
    this.history = this.history.slice(-40);

    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.history));
    } catch (_) {}

    if (!list) return;
    const bubble = document.createElement("div");
    bubble.className = "auto-ai-message " + (role === "user" ? "user" : "assistant");
    bubble.textContent = item.text;
    list.appendChild(bubble);
    list.scrollTop = list.scrollHeight;
  },

  restoreHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) || "[]");
      if (Array.isArray(saved)) {
        this.history = saved.filter(item =>
          item && typeof item.text === "string" &&
          ["assistant", "user"].includes(item.role)
        ).slice(-40);
      }
    } catch (_) {
      this.history = [];
    }
    const list = document.getElementById("autoAiMessages");
    if (!list) return;
    list.replaceChildren();
    this.history.forEach(item => {
      const bubble = document.createElement("div");
      bubble.className = "auto-ai-message " + (item.role === "user" ? "user" : "assistant");
      bubble.textContent = item.text;
      list.appendChild(bubble);
    });
    list.scrollTop = list.scrollHeight;
  },

  setBusy(value) {
    this.busy = Boolean(value);
    const button = document.getElementById("autoAiSend");
    const input = document.getElementById("autoAiInput");
    if (button) button.disabled = this.busy;
    if (input) input.disabled = this.busy;
  },



  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.restoreHistory();

    const form = document.getElementById("autoAiForm");
    const input = document.getElementById("autoAiInput");
    if (form && input) {
      form.addEventListener("submit", event => {
        event.preventDefault();
        const value = input.value;
        input.value = "";
        this.handleMessage(value);
      });
    }

    document.querySelectorAll("[data-auto-ai-prompt]").forEach(button => {
      button.addEventListener("click", () => {
        const prompt = button.getAttribute("data-auto-ai-prompt") || "";
        this.handleMessage(prompt);
      });
    });

    if (!this.history.length) {
      this.addMessage("Olá! Sou o assistente local do AUTO. Não uso API, não cobro mensalidade e posso funcionar sem internet para os comandos disponíveis. Digite “ajuda” para ver exemplos.");
    }
    window.AUTO.logs?.add("Assistente local inicializado.");
  }
};
