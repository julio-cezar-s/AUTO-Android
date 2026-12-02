window.AUTO = window.AUTO || {};

window.AUTO.whatsapp = {
  setStatus(id, message, type = "info") {
    const element = document.getElementById(id);
    if (element) element.textContent = message;
    if (type === "error") window.AUTO.logs?.add(message, "warning");
    else if (type === "success") window.AUTO.logs?.add(message);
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
      if (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.Share?.share) {
        await window.Capacitor.Plugins.Share.share({title:"Compartilhar pelo AUTO",text,dialogTitle:"Compartilhar conteúdo"});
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

  init() {
    const phone = document.getElementById("whatsappPhone");
    phone?.addEventListener("input", () => { phone.value = phone.value.replace(/\D/g, "").slice(0, 15); });
    window.AUTO.logs?.add("Seção WhatsApp inicializada.");
  }
};