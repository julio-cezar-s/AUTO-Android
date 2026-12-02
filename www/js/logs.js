window.AUTO = window.AUTO || {};

window.AUTO.logs = {
  history: [],
  maxEntries: 300,
  pendingErrorNotifications: [],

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

      const messageLine = document.createElement("div");
      messageLine.className = "log-message";
      messageLine.textContent = "[" + time + "] " + safeMessage;
      line.appendChild(messageLine);

      if (safeType === "error") {
        const causeLine = document.createElement("div");
        causeLine.className = "log-cause";
        causeLine.textContent = "Possível causa: " + this.getPossibleCause(safeMessage);
        line.appendChild(causeLine);
      }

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

    if (safeType === "error") {
      const notifications = window.AUTO.notifications;
      if (typeof notifications?.notifyError === "function") {
        notifications.notifyError(safeMessage);
      } else {
        this.pendingErrorNotifications.push(safeMessage);
        if (this.pendingErrorNotifications.length > 20) {
          this.pendingErrorNotifications.shift();
        }
      }
    }

    return { ...entry };
  },

  getPossibleCause(message) {
    const text = String(message || "").toLowerCase();

    if (/biometr|autentica|desbloque|credencial|senha/.test(text)) {
      return "a autenticação pode ter sido cancelada, não reconhecida ou o bloqueio do aparelho pode não estar configurado.";
    }
    if (/token|credencial|github|api key|chave de acesso/.test(text)) {
      return "o token pode estar ausente, inválido, expirado ou sem as permissões necessárias.";
    }
    if (/internet|conexão|conexao|rede|offline|fetch|timeout|servidor/.test(text)) {
      return "a conexão pode estar instável, o servidor pode estar indisponível ou a solicitação pode ter expirado.";
    }
    if (/permiss|gps|localiza|câmera|camera|lanterna|sensor|notifica/.test(text)) {
      return "a permissão necessária pode estar negada ou o recurso pode estar indisponível neste aparelho.";
    }
    if (/arquivo|upload|download|leitura|grava|salvar|armazen/.test(text)) {
      return "o arquivo ou armazenamento pode estar inacessível, sem espaço ou sem permissão.";
    }
    if (/inicializ|carregar|módulo|modulo|plugin/.test(text)) {
      return "o módulo ou plugin pode não ter carregado corretamente, ou pode haver uma dependência ausente.";
    }
    if (/supabase|banco|database|consulta|sql/.test(text)) {
      return "o serviço pode estar inacessível, a configuração pode estar incorreta ou a operação pode não ter permissão.";
    }
    if (/cloudflare|zone|dns|worker|pages/.test(text)) {
      return "o token pode não ter acesso de leitura ao recurso ou a API pode estar temporariamente indisponível.";
    }

    return "verifique a conexão, as permissões e as configurações relacionadas à operação; consulte os detalhes da função que apresentou a falha.";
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
