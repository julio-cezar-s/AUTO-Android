Object.assign(window.AUTO.automations, {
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
  }
});
