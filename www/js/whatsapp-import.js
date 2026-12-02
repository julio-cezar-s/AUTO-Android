(() => {
  const STORAGE_KEY = "auto_whatsapp_imported_history_v1";
  const whatsapp = window.AUTO?.whatsapp;
  if (!whatsapp) return;

  whatsapp.importedHistory = [];

  whatsapp.loadImportedHistory = function () {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      this.importedHistory = Array.isArray(saved) ? saved : [];
    } catch {
      this.importedHistory = [];
    }
  };

  whatsapp.parseExportedText = function (source) {
    const lines = String(source || "").replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n");
    const messages = [];
    const patterns = [
      /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?)\]\s?(.*)$/,
      /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?)\s-\s(.*)$/
    ];
    let current = null;

    const toTimestamp = (date, time) => {
      const parts = date.split("/").map(Number);
      let year = parts[2];
      if (year < 100) year += year < 70 ? 2000 : 1900;
      const match = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i);
      if (!match) return 0;
      let hour = Number(match[1]);
      if (match[3]) {
        const suffix = match[3].toLowerCase();
        if (suffix === "pm" && hour < 12) hour += 12;
        if (suffix === "am" && hour === 12) hour = 0;
      }
      const value = new Date(year, parts[1] - 1, parts[0], hour, Number(match[2]));
      return Number.isNaN(value.getTime()) ? 0 : value.getTime();
    };

    const saveCurrent = () => {
      if (current && current.text.trim()) messages.push(current);
    };

    for (const line of lines) {
      let match = null;
      for (const pattern of patterns) {
        match = line.match(pattern);
        if (match) break;
      }
      if (match) {
        saveCurrent();
        const body = match[3] || "";
        const separator = body.indexOf(": ");
        const systemMessage = separator < 0;
        current = {
          id: "import-" + messages.length + "-" + Date.now(),
          title: systemMessage ? "Aviso do WhatsApp" : body.slice(0, separator).trim(),
          text: systemMessage ? body : body.slice(separator + 2),
          timestamp: toTimestamp(match[1], match[2]),
          viewed: false,
          imported: true
        };
      } else if (current) {
        current.text += (current.text ? "\n" : "") + line;
      }
    }
    saveCurrent();
    return messages;
  };

  whatsapp.importConversationFile = async function (file) {
    if (!file) return false;
    if (!/\.txt$/i.test(file.name) && file.type !== "text/plain") {
      this.setStatus("whatsappImportStatus", "Por enquanto, selecione o arquivo .txt exportado pelo WhatsApp (sem mídia).", "error");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.setStatus("whatsappImportStatus", "O arquivo ultrapassa o limite de 10 MB.", "error");
      return false;
    }
    try {
      const text = await file.text();
      const parsed = this.parseExportedText(text);
      if (!parsed.length) {
        this.setStatus("whatsappImportStatus", "Não encontrei mensagens em um formato reconhecido. Exporte novamente a conversa como arquivo .txt.", "error");
        return false;
      }
      this.loadImportedHistory();
      const fingerprint = item => [item.timestamp, item.title, item.text].join("|");
      const existing = new Set(this.importedHistory.map(fingerprint));
      const unique = parsed.filter(item => {
        const key = fingerprint(item);
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      this.importedHistory = [...this.importedHistory, ...unique].slice(-5000);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.importedHistory));
      this.renderHistory();
      this.setStatus("whatsappImportStatus", unique.length + " mensagem(ns) importada(s). Os dados ficaram somente neste aparelho.", "success");
      return true;
    } catch {
      this.setStatus("whatsappImportStatus", "Não foi possível ler o arquivo. Tente exportar novamente pelo WhatsApp.", "error");
      return false;
    }
  };

  const originalRender = whatsapp.renderHistory;
  whatsapp.renderHistory = function () {
    originalRender.call(this);
    const container = document.getElementById("whatsappHistoryList");
    if (!container) return;
    const visibleImported = this.historyFilter === "unviewed"
      ? (this.importedHistory || []).filter(item => item.viewed !== true)
      : (this.importedHistory || []);
    const count = document.getElementById("whatsappHistoryCount");
    if (count) {
      const total = (this.history || []).length + visibleImported.length;
      count.textContent = total + (total === 1 ? " registro" : " registros");
    }
    if (!this.importedHistory?.length) {
      if (!(this.history || []).length && container.firstElementChild) {
        container.firstElementChild.textContent = "Nenhuma conversa importada ainda.";
      }
      return;
    }
    const heading = document.createElement("div");
    heading.className = "whatsapp-empty";
    heading.textContent = "Conversas importadas (" + this.importedHistory.length + ")";
    container.appendChild(heading);
    const imported = visibleImported;
    imported.slice().sort((a, b) => b.timestamp - a.timestamp).forEach(item => {
      const card = document.createElement("article");
      card.className = "whatsapp-message-card";
      const header = document.createElement("div");
      header.className = "whatsapp-message-heading";
      const sender = document.createElement("strong");
      sender.textContent = item.title || "Contato";
      const time = document.createElement("time");
      time.textContent = item.timestamp ? new Date(item.timestamp).toLocaleString("pt-BR") : "Data não identificada";
      header.append(sender, time);
      const message = document.createElement("p");
      message.textContent = item.text || "";
      const source = document.createElement("div");
      source.className = "whatsapp-message-footer";
      const label = document.createElement("span");
      label.className = "whatsapp-viewed";
      label.textContent = "Importada • armazenada neste aparelho";
      source.appendChild(label);
      card.append(header, message, source);
      container.appendChild(card);
    });
  };

  const originalClear = whatsapp.clearHistory;
  whatsapp.clearHistory = async function () {
    const hasImported = this.importedHistory?.length > 0;
    if (!hasImported) return originalClear.call(this);
    if (!window.confirm("Deseja apagar permanentemente as conversas importadas e, se disponível, o histórico local de notificações?")) return false;
    this.importedHistory = [];
    localStorage.removeItem(STORAGE_KEY);
    const plugin = this.nativeHistory();
    if (plugin) {
      try { await plugin.clearMessages(); } catch {}
    }
    this.history = [];
    this.renderHistory();
    this.setStatus("whatsappHistoryStatus", "Histórico local e conversas importadas apagados.", "success");
    this.setStatus("whatsappImportStatus", "Nenhuma conversa importada.");
    return true;
  };

  whatsapp.loadImportedHistory();
  document.addEventListener("change", event => {
    if (event.target?.id !== "whatsappImportFile") return;
    const file = event.target.files?.[0];
    whatsapp.importConversationFile(file).finally(() => { event.target.value = ""; });
  });
})();