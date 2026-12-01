
window.AUTO = window.AUTO || {};

window.AUTO.status = {
  online: navigator.onLine,

  setButton(id, active, activeText, inactiveText) {
    const button = document.getElementById(id);
    if (!button) return;

    button.classList.toggle("btn-green", active);
    button.classList.toggle("btn-red", !active);

    button.textContent = active ? activeText : inactiveText;
  },

  updateConnection() {
    this.online = navigator.onLine;

    const text = document.getElementById("connection");
    const dot = document.getElementById("statusDot");

    if (text) {
      text.textContent = this.online
        ? "Sistema conectado"
        : "Sem conexão";
    }

    if (dot) {
      dot.style.background = this.online
        ? "var(--green)"
        : "var(--red)";
    }

    this.setButton(
      "networkButton",
      this.online,
      "ONLINE",
      "OFFLINE"
    );
  },

  init() {
    this.updateConnection();

    window.addEventListener("online", () => {
      this.updateConnection();
      window.AUTO.logs?.add("Conexão restaurada.");
    });

    window.addEventListener("offline", () => {
      this.updateConnection();
      window.AUTO.logs?.add("Conexão perdida.");
    });
  }
};
