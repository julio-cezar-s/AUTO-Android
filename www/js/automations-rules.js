Object.assign(window.AUTO.automations, {
loadRules() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      this.rules = Array.isArray(parsed)
        ? parsed.filter(rule =>
            rule &&
            typeof rule.id === "string" &&
            typeof rule.name === "string" &&
            ["daily_time", "battery_below", "battery_charging", "macro_command"].includes(rule.trigger) &&
            ["notification", "vibrate", "macro_event"].includes(rule.action)
          )
        : [];
    } catch (error) {
      this.rules = [];
      window.AUTO.logs?.add("Não foi possível carregar as automações salvas.", "warning");
    }
    return this.rules;
  },

saveRules() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.rules));
      return true;
    } catch (error) {
      window.AUTO.logs?.add("Não foi possível salvar as automações. Verifique o espaço disponível no aparelho.", "error");
      return false;
    }
  },

createRule(data) {
    const name = String(data?.name || "").trim().slice(0, 60);
    const trigger = String(data?.trigger || "");
    const action = String(data?.action || "");
    const value = String(data?.value || "").trim().slice(0, 120);

    if (!name || !["daily_time", "battery_below", "battery_charging", "macro_command"].includes(trigger) ||
        !["notification", "vibrate", "macro_event"].includes(action)) {
      return { success: false, message: "Confira o nome, o gatilho e a ação." };
    }

    if ((trigger === "daily_time" && !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(value)) ||
        (trigger === "battery_below" && (!/^\\d{1,3}$/.test(value) || Number(value) < 1 || Number(value) > 100)) ||
        (trigger === "macro_command" && !/^[a-zA-Z0-9_.-]{1,64}$/.test(value))) {
      return { success: false, message: "O valor informado para o gatilho é inválido." };
    }

    const rule = {
      id: window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2),
      name,
      trigger,
      value,
      action,
      enabled: false,
      createdAt: new Date().toISOString()
    };

    this.rules.push(rule);
    if (!this.saveRules()) {
      this.rules = this.rules.filter(item => item.id !== rule.id);
      return { success: false, message: "Não foi possível salvar a automação." };
    }

    window.AUTO.logs?.add("Regra de automação salva: " + name);
    this.renderRules();
    return { success: true, rule };
  },

deleteRule(id) {
    const previous = this.rules;
    this.rules = previous.filter(rule => rule.id !== id);
    if (this.rules.length === previous.length) return false;
    if (!this.saveRules()) {
      this.rules = previous;
      return false;
    }
    window.AUTO.logs?.add("Automação removida.");
    this.renderRules();
    return true;
  },

triggerLabel(rule) {
    const labels = {
      daily_time: "Todos os dias às " + rule.value,
      battery_below: "Bateria abaixo de " + rule.value + "%",
      battery_charging: "Quando conectar ao carregador",
      macro_command: "Comando MacroDroid: " + rule.value
    };
    return labels[rule.trigger] || "Gatilho não identificado";
  },

actionLabel(rule) {
    const labels = {
      notification: "Enviar notificação no AUTO",
      vibrate: "Vibrar o dispositivo",
      macro_event: "Enviar evento ao MacroDroid"
    };
    return labels[rule.action] || "Ação não identificada";
  }
});
