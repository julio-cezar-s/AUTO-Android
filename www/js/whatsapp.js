window.AUTO = window.AUTO || {};

window.AUTO.whatsapp = {
  history: [],
  historyFilter: "all",
  initialized: false,

  setStatus(id, message, type = "info") {
    const element = document.getElementById(id);
    if (element) element.textContent = message;
    if (type === "error") window.AUTO.logs?.add(message, "warning");
    else if (type === "success") window.AUTO.logs?.add(message);
  },

  nativeHistory() {
    return window.AUTO?.nativePlugins?.AutoWhatsAppHistory || null;
  },

  openApp() {
    try {
      window.location.href = "https://wa.me/";
      this.setStatus("whatsappStatus", "Abrindo o WhatsApp. Confirme a abertura no Android.", "success");
      return true;
    } catch (error) {
      this.setStatus("whatsappStatus", "Não foi possível abrir o WhatsApp. Verifique se ele está instalado.", "error");
      return false;
    }
  },

  startChat() {
    const phoneField = document.getElementById("whatsappPhone");
    const messageField = document.getElementById("whatsappMessage");
    const phone = String(phoneField?.value || "").replace(/\D/g, "");
    const message = String(messageField?.value || "").trim();
    if (phone.length < 10 || phone.length > 15) {
      this.setStatus("whatsappChatStatus", "Informe um número válido com código do país, DDD e número.", "error");
      phoneField?.focus();
      return false;
    }
    const url = "https://wa.me/" + phone + (message ? "?text=" + encodeURIComponent(message) : "");
    try {
      window.location.href = url;
      this.setStatus("whatsappChatStatus", "Abrindo a conversa. Revise a mensagem e toque em enviar no WhatsApp.", "success");
      return true;
    } catch (error) {
      this.setStatus("whatsappChatStatus", "Não foi possível abrir a conversa. Confira o número e tente novamente.", "error");
      return false;
    }
  },

  async shareText() {
    const field = document.getElementById("whatsappShareText");
    const text = String(field?.value || "").trim();
    if (!text) {
      this.setStatus("whatsappShareStatus", "Digite um conteúdo antes de compartilhar.", "error");
      field?.focus();
      return false;
    }
    try {
      const capacitor = window.AUTO?.nativePlugins?.Capacitor;
      const sharePlugin = window.AUTO?.nativePlugins?.Share;
      if (capacitor?.isNativePlatform?.() && typeof sharePlugin?.share === "function") {
        await sharePlugin.share({title:"Compartilhar pelo AUTO",text,dialogTitle:"Compartilhar conteúdo"});
      } else if (navigator.share) {
        await navigator.share({title:"Compartilhar pelo AUTO",text});
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.setStatus("whatsappShareStatus", "Seletor indisponível. O texto foi copiado.", "success");
        return true;
      } else {
        this.setStatus("whatsappShareStatus", "Compartilhamento indisponível neste ambiente.", "error");
        return false;
      }
      this.setStatus("whatsappShareStatus", "Seletor aberto. Escolha o WhatsApp para continuar.", "success");
      return true;
    } catch (error) {
      this.setStatus("whatsappShareStatus", error?.name === "AbortError" ? "Compartilhamento cancelado." : "Não foi possível abrir o compartilhamento.", error?.name === "AbortError" ? "info" : "error");
      return false;
    }
  },

  async openNotificationSettings() {
    const plugin = this.nativeHistory();
    if (!plugin) {
      this.setStatus("whatsappHistoryStatus", "O histórico automático de notificações está temporariamente indisponível nesta versão do AUTO, para evitar a permissão sensível bloqueada pelo Play Protect.", "error");
      return false;
    }
    const accepted = window.confirm(
      "AUTORIZAÇÃO DE PRIVACIDADE\n\n" +
      "Para usar o histórico, o AUTO precisa de acesso às notificações do Android. " +
      "Quando autorizado, o serviço do AUTO examina as notificações recebidas somente dos aplicativos WhatsApp e WhatsApp Business, " +
      "e pode guardar localmente no aparelho o nome exibido e o texto disponível da mensagem (até 300 registros).\n\n" +
      "O conteúdo capturado por este serviço é salvo no armazenamento local do AUTO. " +
      "Não conceda esse acesso se não concordar. Você pode cancelar agora ou revogar a autorização depois nas configurações do Android.\n\n" +
      "Deseja abrir as configurações para decidir se concede o acesso?"
    );
    if (!accepted) {
      this.setStatus("whatsappHistoryStatus", "Acesso não solicitado. Você pode ativá-lo quando quiser.");
      return false;
    }
    try {
      await plugin.openSettings();
      this.setStatus("whatsappHistoryStatus", "Escolha se deseja permitir o acesso às notificações para o AUTO. Depois, volte ao aplicativo.");
      return true;
    } catch (error) {
      this.setStatus("whatsappHistoryStatus", "Não foi possível abrir as configurações de notificações.", "error");
      return false;
    }
  },

  async permissionEnabled() {
    const plugin = this.nativeHistory();
    if (!plugin) return false;
    try {
      const result = await plugin.permissionState();
      return result?.enabled === true;
    } catch (error) {
      return false;
    }
  },

  async refreshHistory() {
    const plugin = this.nativeHistory();
    const permission = await this.permissionEnabled();
    const permissionLabel = document.getElementById("whatsappPermissionState");
    if (permissionLabel) {
      permissionLabel.textContent = permission ? "Acesso às notificações: ativado" : "Acesso às notificações: não ativado";
      permissionLabel.classList.toggle("is-enabled", permission);
    }
    if (!plugin) {
      this.setStatus("whatsappHistoryStatus", "O histórico automático de notificações está desativado nesta versão do AUTO. As demais funções do WhatsApp continuam disponíveis.", "info");
      this.history = [];
      this.renderHistory();
      return false;
    }
    if (!permission) {
      this.history = [];
      this.renderHistory();
      this.setStatus("whatsappHistoryStatus", "Ative o acesso às notificações para começar a registrar novas mensagens.");
      return false;
    }
    try {
      const result = await plugin.getMessages();
      this.history = Array.isArray(result?.messages) ? result.messages : [];
      this.history.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
      this.renderHistory();
      this.setStatus("whatsappHistoryStatus", this.history.length
        ? this.history.length + " notificação(ões) armazenada(s) neste aparelho."
        : "Nenhuma mensagem capturada ainda. As próximas notificações compatíveis aparecerão aqui.");
      return true;
    } catch (error) {
      this.setStatus("whatsappHistoryStatus", "Não foi possível carregar o histórico de notificações.", "error");
      return false;
    }
  },

  setHistoryFilter(filter) {
    this.historyFilter = filter === "unviewed" ? "unviewed" : "all";
    document.querySelectorAll("[data-whatsapp-filter]").forEach(button => {
      const active = button.dataset.whatsappFilter === this.historyFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    this.renderHistory();
  },

  renderHistory() {
    const container = document.getElementById("whatsappHistoryList");
    const count = document.getElementById("whatsappHistoryCount");
    if (!container) return;
    const items = this.historyFilter === "unviewed"
      ? this.history.filter(item => item && item.viewed !== true)
      : this.history;
    if (count) count.textContent = items.length + (items.length === 1 ? " registro" : " registros");
    container.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "whatsapp-empty";
      empty.textContent = this.history.length
        ? "Nenhuma mensagem nesta categoria."
        : "O histórico está vazio. Depois de ativar a permissão, as próximas notificações aparecerão aqui.";
      container.appendChild(empty);
      return;
    }
    items.forEach(item => {
      const card = document.createElement("article");
      card.className = "whatsapp-message-card";
      const heading = document.createElement("div");
      heading.className = "whatsapp-message-heading";
      const sender = document.createElement("strong");
      sender.textContent = String(item.title || "Contato do WhatsApp");
      const time = document.createElement("time");
      const date = new Date(Number(item.timestamp || 0));
      time.textContent = Number.isNaN(date.getTime()) ? "" : date.toLocaleString("pt-BR");
      heading.append(sender, time);
      const message = document.createElement("p");
      message.textContent = String(item.text || "");
      const footer = document.createElement("div");
      footer.className = "whatsapp-message-footer";
      const state = document.createElement("span");
      state.className = item.viewed === true ? "whatsapp-viewed" : "whatsapp-unviewed";
      state.textContent = item.viewed === true ? "Visualizada no AUTO" : "Não visualizada no AUTO";
      footer.appendChild(state);
      if (item.viewed !== true && item.id) {
        const mark = document.createElement("button");
        mark.type = "button";
        mark.className = "whatsapp-small-button";
        mark.textContent = "Marcar como visualizada";
        mark.addEventListener("click", async () => {
          try {
            await this.nativeHistory()?.markViewed({id: String(item.id)});
            await this.refreshHistory();
          } catch (error) {
            this.setStatus("whatsappHistoryStatus", "Não foi possível atualizar o registro.", "error");
          }
        });
        footer.appendChild(mark);
      }
      card.append(heading, message, footer);
      container.appendChild(card);
    });
  },

  async clearHistory() {
    const plugin = this.nativeHistory();
    if (!plugin) return false;
    if (!this.history.length) {
      this.setStatus("whatsappHistoryStatus", "O histórico já está vazio.");
      return true;
    }
    if (!window.confirm("Deseja apagar permanentemente todas as mensagens armazenadas pelo AUTO neste aparelho?")) return false;
    try {
      await plugin.clearMessages();
      this.history = [];
      this.renderHistory();
      this.setStatus("whatsappHistoryStatus", "Histórico local apagado.", "success");
      return true;
    } catch (error) {
      this.setStatus("whatsappHistoryStatus", "Não foi possível apagar o histórico.", "error");
      return false;
    }
  },

  init() {
    if (this.initialized) return;
    this.initialized = true;
    const phone = document.getElementById("whatsappPhone");
    phone?.addEventListener("input", () => { phone.value = phone.value.replace(/\D/g, "").slice(0, 15); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.refreshHistory();
    });
    this.refreshHistory();
    window.AUTO.logs?.add("Seção WhatsApp inicializada.");
  }
};
