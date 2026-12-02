Object.assign(window.AUTO.automations, {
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
  }
});
