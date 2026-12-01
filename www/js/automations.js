window.AUTO = window.AUTO || {};

window.AUTO.automations = {
  tasks: [],
  rules: [],
  storageKey: "auto.automationRules.v1",
  initialized: false,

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
  },

  renderRules() {
    const list = document.getElementById("autoRulesList");
    const count = document.getElementById("autoRulesCount");
    if (!list) return;

    if (count) count.textContent = String(this.rules.length);
    list.replaceChildren();

    if (!this.rules.length) {
      const empty = document.createElement("div");
      empty.className = "auto-empty";
      empty.textContent = "Nenhuma automação cadastrada. Toque em NOVA AUTOMAÇÃO para criar a primeira.";
      list.appendChild(empty);
      return;
    }

    this.rules.forEach(rule => {
      const card = document.createElement("article");
      card.className = "auto-rule-card";

      const heading = document.createElement("div");
      heading.className = "auto-rule-heading";
      const name = document.createElement("strong");
      name.textContent = rule.name;
      const status = document.createElement("span");
      status.className = "auto-rule-status";
      status.textContent = "SALVA";
      heading.append(name, status);

      const trigger = document.createElement("p");
      trigger.textContent = "QUANDO: " + this.triggerLabel(rule);
      const action = document.createElement("p");
      action.textContent = "FAZER: " + this.actionLabel(rule);

      const note = document.createElement("small");
      note.textContent = "Execução será habilitada na próxima etapa.";

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "auto-rule-delete";
      remove.textContent = "EXCLUIR";
      remove.addEventListener("click", () => {
        if (window.confirm("Excluir a automação '" + rule.name + "'?")) {
          this.deleteRule(rule.id);
        }
      });

      card.append(heading, trigger, action, note, remove);
      list.appendChild(card);
    });
  },

  showForm(show = true) {
    const form = document.getElementById("autoRuleForm");
    const button = document.getElementById("autoNewRule");
    if (!form || !button) return;
    form.hidden = !show;
    button.hidden = show;
    if (show) document.getElementById("autoRuleName")?.focus();
  },

  updateTriggerField() {
    const trigger = document.getElementById("autoRuleTrigger");
    const label = document.getElementById("autoRuleValueLabel");
    const input = document.getElementById("autoRuleValue");
    if (!trigger || !label || !input) return;

    const config = {
      daily_time: { label: "Horário", type: "time", placeholder: "" },
      battery_below: { label: "Percentual da bateria (1 a 100)", type: "number", placeholder: "20" },
      battery_charging: { label: "Este gatilho não precisa de valor", type: "text", placeholder: "Automático" },
      macro_command: { label: "Nome do comando recebido", type: "text", placeholder: "Ex.: iniciar_rotina" }
    }[trigger.value];

    label.textContent = config.label;
    input.type = config.type;
    input.placeholder = config.placeholder;
    input.disabled = trigger.value === "battery_charging";
    input.required = trigger.value !== "battery_charging";
    input.min = trigger.value === "battery_below" ? "1" : "";
    input.max = trigger.value === "battery_below" ? "100" : "";
    if (trigger.value === "battery_charging") input.value = "";
  },

  renderManager() {
    const section = Array.from(document.querySelectorAll(".section"))
      .find(item => item.querySelector("h2")?.textContent.trim().toLowerCase() === "central de automações");
    const panel = section?.querySelector(".panel");
    if (!panel || document.getElementById("autoRulesList")) return;

    panel.innerHTML = `
      <div class="auto-manager-top">
        <div>
          <h3>⚙️ Suas automações</h3>
          <p>Cadastre regras e escolha o que o AUTO deverá fazer.</p>
        </div>
        <div class="auto-rule-count" id="autoRulesCount">0</div>
      </div>
      <button type="button" class="btn-blue" id="autoNewRule">+ NOVA AUTOMAÇÃO</button>
      <form id="autoRuleForm" class="auto-rule-form" hidden>
        <label for="autoRuleName">Nome da automação</label>
        <input id="autoRuleName" maxlength="60" required placeholder="Ex.: Aviso de bateria baixa">
        <label for="autoRuleTrigger">Quando acontecer</label>
        <select id="autoRuleTrigger">
          <option value="daily_time">Em um horário todos os dias</option>
          <option value="battery_below">Quando a bateria ficar abaixo de...</option>
          <option value="battery_charging">Quando conectar ao carregador</option>
          <option value="macro_command">Quando receber comando do MacroDroid</option>
        </select>
        <label id="autoRuleValueLabel" for="autoRuleValue">Horário</label>
        <input id="autoRuleValue" type="time" required>
        <label for="autoRuleAction">Então executar</label>
        <select id="autoRuleAction">
          <option value="notification">Enviar notificação no AUTO</option>
          <option value="vibrate">Vibrar o dispositivo</option>
          <option value="macro_event">Enviar evento ao MacroDroid</option>
        </select>
        <div class="auto-form-actions">
          <button type="submit" class="btn-green">SALVAR AUTOMAÇÃO</button>
          <button type="button" class="auto-cancel" id="autoCancelRule">CANCELAR</button>
        </div>
        <p class="auto-form-note">Nesta primeira etapa, a configuração será salva. A execução automática será ativada depois que instalarmos e testarmos os gatilhos.</p>
      </form>
      <div class="auto-rules-title">AUTOMAÇÕES CADASTRADAS</div>
      <div id="autoRulesList" class="auto-rules-list"></div>
    `;

    if (!document.getElementById("autoAutomationStyles")) {
      const style = document.createElement("style");
      style.id = "autoAutomationStyles";
      style.textContent = `
        .auto-manager-top{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .auto-manager-top p{margin-top:6px}
        .auto-rule-count{min-width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:#164e82;border:1px solid #237bd1;font-weight:700}
        .auto-rule-form{display:grid;gap:9px;margin-top:16px;padding:14px;background:#071426;border:1px solid var(--border);border-radius:10px}
        .auto-rule-form[hidden]{display:none}
        .auto-rule-form label{font-size:12px;color:#d4e2f2;font-weight:700}
        .auto-rule-form input,.auto-rule-form select{width:100%;min-height:44px;padding:10px;border-radius:8px;border:1px solid var(--border);background:#10243d;color:#fff;font-size:14px}
        .auto-form-actions{display:grid;gap:2px}
        .auto-form-actions button{margin-top:5px}
        .auto-cancel,.auto-rule-delete{background:#26384c;border:1px solid #53677e}
        .auto-form-note{font-size:11px!important;color:#e2b86b!important}
        .auto-rules-title{font-size:11px;letter-spacing:1px;color:var(--muted);font-weight:700;margin:20px 0 9px}
        .auto-rules-list{display:grid;gap:9px}
        .auto-empty{padding:15px;border:1px dashed var(--border);border-radius:9px;color:var(--muted);font-size:12px;line-height:1.5}
        .auto-rule-card{padding:13px;border:1px solid var(--border);border-radius:10px;background:#09182a}
        .auto-rule-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}
        .auto-rule-heading strong{font-size:14px;overflow-wrap:anywhere}
        .auto-rule-status{font-size:9px;color:#e2b86b;border:1px solid #8c6a2b;border-radius:20px;padding:4px 7px;white-space:nowrap}
        .auto-rule-card p{font-size:11px;margin-top:8px;overflow-wrap:anywhere}
        .auto-rule-card small{display:block;color:#e2b86b;font-size:10px;margin-top:9px;line-height:1.4}
        .auto-rule-delete{width:auto;min-height:34px;padding:7px 12px;font-size:10px;margin-top:10px}
      `;
      document.head.appendChild(style);
    }

    document.getElementById("autoNewRule").addEventListener("click", () => this.showForm(true));
    document.getElementById("autoCancelRule").addEventListener("click", () => this.showForm(false));
    document.getElementById("autoRuleTrigger").addEventListener("change", () => this.updateTriggerField());
    document.getElementById("autoRuleForm").addEventListener("submit", event => {
      event.preventDefault();
      const result = this.createRule({
        name: document.getElementById("autoRuleName").value,
        trigger: document.getElementById("autoRuleTrigger").value,
        value: document.getElementById("autoRuleValue").value,
        action: document.getElementById("autoRuleAction").value
      });
      if (!result.success) {
        window.alert(result.message);
        return;
      }
      event.currentTarget.reset();
      this.updateTriggerField();
      this.showForm(false);
    });

    this.updateTriggerField();
    this.renderRules();
  },

  create(name, action, interval = 0) {
    const taskName = typeof name === "string" ? name.trim() : "";
    const delay = Number(interval);
    if (!taskName || typeof action !== "function" || !Number.isFinite(delay) || delay < 0) {
      window.AUTO.logs?.add("Não foi possível criar a tarefa: dados inválidos.", "error");
      return null;
    }
    const task = {
      id: window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2),
      name: taskName, action, interval: delay, active: false, running: false, timer: null,
      createdAt: new Date().toISOString()
    };
    this.tasks.push(task);
    window.AUTO.logs?.add("Tarefa temporária criada: " + taskName);
    return task;
  },

  start(id) {
    const task = this.tasks.find(item => item.id === id);
    if (!task || task.active || typeof task.action !== "function") return false;
    task.active = true;
    const execute = async () => {
      if (!task.active || task.running) return;
      task.running = true;
      try {
        await task.action();
        window.AUTO.logs?.add("Tarefa executada: " + task.name);
      } catch (error) {
        window.AUTO.logs?.add("Erro na tarefa: " + task.name, "error");
      } finally {
        task.running = false;
        if (task.interval === 0) { task.active = false; task.timer = null; }
      }
    };
    window.AUTO.logs?.add("Tarefa iniciada: " + task.name);
    execute();
    if (task.interval > 0) task.timer = setInterval(execute, task.interval);
    return true;
  },

  stop(id) {
    const task = this.tasks.find(item => item.id === id);
    if (!task) return false;
    task.active = false;
    if (task.timer !== null) { clearInterval(task.timer); task.timer = null; }
    window.AUTO.logs?.add("Tarefa interrompida: " + task.name);
    return true;
  },

  stopAll() {
    this.tasks.forEach(task => {
      if (task.active || task.timer !== null) this.stop(task.id);
    });
    window.AUTO.logs?.add("Todas as tarefas temporárias foram interrompidas.");
  },

  getTasks() {
    return this.tasks.map(({ timer, action, running, ...task }) => ({ ...task, action: undefined, running: Boolean(running) }));
  },

  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.loadRules();
    this.renderManager();
    window.AUTO.logs?.add("Central de automações carregada. " + this.rules.length + " regra(s) salva(s).");
  }
};
