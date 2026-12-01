
window.AUTO = window.AUTO || {};

window.AUTO.logs = {
  history: [],

  add(message, type = "info") {
    const time = new Date().toLocaleTimeString("pt-BR");

    const entry = {
      message,
      type,
      time,
      timestamp: Date.now()
    };

    this.history.push(entry);

    const area = document.getElementById("activity");

    if (area) {
      const line = document.createElement("div");
      line.textContent = `[${time}] ${message}`;
      area.appendChild(line);
      area.scrollTop = area.scrollHeight;
    }

    console.log(`[AUTO][${type}] ${message}`);

    return entry;
  },

  clear() {
    this.history = [];

    const area = document.getElementById("activity");

    if (area) {
      area.textContent = "Histórico limpo.";
    }
  },

  getHistory() {
    return [...this.history];
  }
};
