window.AUTO = window.AUTO || {};

window.AUTO.logs = {
  history: [],
  maxEntries: 300,

  add(message, type = "info") {
    const safeMessage = String(message ?? "");
    const allowedTypes = ["info", "success", "warning", "error"];
    const safeType = allowedTypes.includes(type) ? type : "info";
    const time = new Date().toLocaleTimeString("pt-BR");

    const entry = {
      message: safeMessage,
      type: safeType,
      time,
      timestamp: Date.now()
    };

    this.history.push(entry);

    const limit = Number.isInteger(this.maxEntries) && this.maxEntries > 0
      ? this.maxEntries
      : 300;

    if (this.history.length > limit) {
      this.history.splice(0, this.history.length - limit);
    }

    const area = document.getElementById("activity");

    if (area) {
      const line = document.createElement("div");
      line.className = "log-entry log-" + safeType;
      line.textContent = "[" + time + "] " + safeMessage;
      area.appendChild(line);

      while (area.childElementCount > limit) {
        area.removeChild(area.firstElementChild);
      }

      area.scrollTop = area.scrollHeight;
    }

    const logger = safeType === "error" ? console.error
      : safeType === "warning" ? console.warn
      : console.log;

    logger.call(console, "[AUTO][" + safeType + "] " + safeMessage);

    return { ...entry };
  },

  clear() {
    this.history = [];

    const area = document.getElementById("activity");

    if (area) {
      area.textContent = "Histórico limpo.";
    }
  },

  getHistory() {
    return this.history.map(entry => ({ ...entry }));
  }
};
