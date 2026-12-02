window.AUTO = window.AUTO || {};

window.AUTO.assistant = {
  initialized: false,
  busy: false,
  history: [],
  storageKey: "auto.assistantHistory.v1",

  normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  },

  addMessage(text, role = "assistant") {
    const list = document.getElementById("autoAiMessages");
    const item = { text: String(text), role, at: Date.now() };
    this.history.push(item);
    this.history = this.history.slice(-40);

    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.history));
    } catch (_) {}

    if (!list) return;
    const bubble = document.createElement("div");
    bubble.className = "auto-ai-message " + (role === "user" ? "user" : "assistant");
    bubble.textContent = item.text;
    list.appendChild(bubble);
    list.scrollTop = list.scrollHeight;
  },

  restoreHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) || "[]");
      if (Array.isArray(saved)) {
        this.history = saved.filter(item =>
          item && typeof item.text === "string" &&
          ["assistant", "user"].includes(item.role)
        ).slice(-40);
      }
    } catch (_) {
      this.history = [];
    }
    const list = document.getElementById("autoAiMessages");
    if (!list) return;
    list.replaceChildren();
    this.history.forEach(item => {
      const bubble = document.createElement("div");
      bubble.className = "auto-ai-message " + (item.role === "user" ? "user" : "assistant");
      bubble.textContent = item.text;
      list.appendChild(bubble);
    });
    list.scrollTop = list.scrollHeight;
  },

  setBusy(value) {
    this.busy = Boolean(value);
    const button = document.getElementById("autoAiSend");
    const input = document.getElementById("autoAiInput");
    if (button) button.disabled = this.busy;
    if (input) input.disabled = this.busy;
  },

  async handleMessage(raw) {
    const original = String(raw || "").trim();
    if (!original) return;
    this.addMessage(original, "user");
    this.setBusy(true);

    try {
      const text = this.normalize(original);

      if (/\b(oi|ola|bom dia|boa tarde|boa noite|tudo bem)\b/.test(text)) {
        this.addMessage("Olá! Sou o assistente local do AUTO. Posso consultar a bateria, verificar a conexão, testar a integração com MacroDroid, vibrar o aparelho e ajudar a montar automações. Não preciso de internet nem de chave de API.");
        return;
      }

      if (/(ajuda|o que voce faz|comandos|como usar)/.test(text)) {
        this.addMessage("Você pode pedir, por exemplo:\n• Consulte a bateria\n• Verifique a conexão\n• Teste o MacroDroid\n• Faça o celular vibrar\n• Crie uma automação para avisar quando a bateria ficar abaixo de 20%\n\nAções como localização e notificações exigem confirmação. As regras criadas nesta etapa ficam salvas, mas ainda não são executadas automaticamente.");
        return;
      }

      if (/(bateria|carga|carregando)/.test(text) && /(consult|verific|quanto|nivel|porcent|status|esta)/.test(text)) {
        const ok = await window.AUTO.device?.getBattery?.();
        const value = document.getElementById("batteryResult")?.textContent;
        this.addMessage(ok && value ? "Bateria: " + value : "Não consegui consultar a bateria. Verifique se o plugin do dispositivo está disponível.");
        return;
      }

      if (/(ram|memoria|armazenamento|espaco livre|diagnostico|diagnosticar|travando|lentidao)/.test(text)) {
        const data = await window.AUTO.diagnostics?.refresh?.();
        if (!data) {
          this.addMessage("Não consegui consultar o diagnóstico. Verifique se está usando a versão atualizada do APK.");
          return;
        }
        this.addMessage(
          "Diagnóstico atualizado:\n" +
          "RAM: " + window.AUTO.diagnostics.formatBytes(data.usedRamBytes) + " usados de " + window.AUTO.diagnostics.formatBytes(data.totalRamBytes) + "\n" +
          "RAM disponível: " + window.AUTO.diagnostics.formatBytes(data.availableRamBytes) + "\n" +
          "Armazenamento livre: " + window.AUTO.diagnostics.formatBytes(data.freeStorageBytes) + "\n" +
          "Memória usada pelo AUTO: " + window.AUTO.diagnostics.formatBytes(Number(data.appPssKb) * 1024) + "\n" +
          "Temperatura da bateria: " + (data.batteryTemperatureC == null ? "não informada" : data.batteryTemperatureC + " °C") + "\n" +
          "Análise: " + (document.getElementById("diagnosticsAnalysis")?.textContent || "sem alertas")
        );
        return;
      }

      if (/(github|git hub|compilacao|compilacoes|build|workflow|publicacao|release|repositorio)/.test(text)) {
        const result = await window.AUTO.githubMonitor?.refresh?.();
        if (!result) {
          this.addMessage("Não consegui consultar o GitHub. Confira a conexão, o nome usuario/repositorio e se o repositório é público.");
          return;
        }
        const latest = result.runs[0];
        this.addMessage(
          "GitHub: " + result.repository + "\\n" +
          "Branch principal: " + (result.details.default_branch || "não informada") + "\\n" +
          "Última compilação: " + (latest ? window.AUTO.githubMonitor.statusLabel(latest) + " (#" + latest.run_number + ")" : "nenhuma encontrada") + "\\n" +
          "Publicações recentes: " + result.releases.length + "\\n" +
          "O painel mostra detalhes e links para abrir cada execução."
        );
        return;
      }

      if (/(conexao|internet|rede|online|offline)/.test(text)) {
        const online = navigator.onLine;
        this.addMessage(online ? "O aparelho informa que está conectado à internet. Isso não garante que todos os serviços estejam acessíveis." : "O aparelho informa que está sem conexão com a internet.");
        return;
      }

      if (/(macrodroid)/.test(text) && /(test|conect|conexao)/.test(text)) {
        const ok = await window.AUTO.macroDroid?.testConnection?.();
        this.addMessage(ok ? "Enviei o evento de teste ao MacroDroid. Confira se a macro receptora foi disparada." : "Não consegui enviar o teste. Confira se o AUTO está no APK atualizado e se a ponte MacroDroid está ativa.");
        return;
      }

      if (/(vibr|tremer)/.test(text)) {
        if (!window.confirm("Permitir que o AUTO faça o aparelho vibrar agora?")) {
          this.addMessage("Tudo bem. Não executei a vibração.");
          return;
        }
        const ok = await window.AUTO.device?.vibrate?.();
        this.addMessage(ok ? "Pronto! A vibração foi executada." : "Não foi possível executar a vibração neste aparelho.");
        return;
      }

      if (/(localizacao|gps|onde estou)/.test(text)) {
        if (!window.confirm("A localização é um dado sensível. Autoriza o AUTO a consultar o GPS agora?")) {
          this.addMessage("Consulta cancelada. Não acessei sua localização.");
          return;
        }
        const ok = await window.AUTO.device?.getLocation?.();
        const value = document.getElementById("locationResult")?.textContent;
        this.addMessage(ok && value ? "Resultado do GPS: " + value : "Não consegui obter a localização. Confira a permissão e o sinal GPS.");
        return;
      }

      const batteryRule = text.match(/(?:bateria|carga).{0,35}?(?:abaixo|menor|menos que|inferior a).{0,10}?(\d{1,3})\s*%?/);
      if (batteryRule && /(automacao|avise|avisar|notific|vibr|quando)/.test(text)) {
        const percent = Number(batteryRule[1]);
        if (percent < 1 || percent > 100) {
          this.addMessage("Informe um limite de bateria entre 1% e 100%.");
          return;
        }
        const action = /(vibr)/.test(text) ? "vibrate" : "notification";
        const actionLabel = action === "vibrate" ? "vibrar o aparelho" : "enviar uma notificação";
        const accepted = window.confirm("Criar a automação: quando a bateria ficar abaixo de " + percent + "%, " + actionLabel + "?\n\nEla será salva desativada; a execução automática será implementada e testada em outra etapa.");
        if (!accepted) {
          this.addMessage("Não criei a automação.");
          return;
        }
        const result = window.AUTO.automations?.createRule?.({
          name: "Aviso de bateria abaixo de " + percent + "%",
          trigger: "battery_below",
          value: String(percent),
          action
        });
        this.addMessage(result?.success
          ? "Automação salva! Ela aparece na Central de Automações como SALVA. Ainda não está ativa e não executará ações automaticamente nesta versão."
          : "Não consegui salvar a automação: " + (result?.message || "módulo indisponível."));
        return;
      }

      if (/(listar|mostrar|minhas).{0,20}(automacoes|regras)/.test(text)) {
        const rules = window.AUTO.automations?.rules || [];
        this.addMessage(rules.length
          ? "Você tem " + rules.length + " automação(ões) salva(s): " + rules.map(rule => rule.name).join("; ") + ". Todas permanecem desativadas nesta etapa."
          : "Você ainda não tem automações salvas.");
        return;
      }

      this.addMessage("Ainda não reconheci esse pedido. Experimente escrever “consulte a bateria”, “verifique a conexão”, “teste o MacroDroid” ou “crie uma automação para avisar quando a bateria ficar abaixo de 20%”.");
    } catch (error) {
      this.addMessage("Ocorreu um erro ao processar o pedido. Nenhuma ação adicional foi iniciada.");
      window.AUTO.logs?.add("Falha no assistente local.", "error");
    } finally {
      this.setBusy(false);
    }
  },

  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.restoreHistory();

    const form = document.getElementById("autoAiForm");
    const input = document.getElementById("autoAiInput");
    if (form && input) {
      form.addEventListener("submit", event => {
        event.preventDefault();
        const value = input.value;
        input.value = "";
        this.handleMessage(value);
      });
    }

    document.querySelectorAll("[data-auto-ai-prompt]").forEach(button => {
      button.addEventListener("click", () => {
        const prompt = button.getAttribute("data-auto-ai-prompt") || "";
        this.handleMessage(prompt);
      });
    });

    if (!this.history.length) {
      this.addMessage("Olá! Sou o assistente local do AUTO. Não uso API, não cobro mensalidade e posso funcionar sem internet para os comandos disponíveis. Digite “ajuda” para ver exemplos.");
    }
    window.AUTO.logs?.add("Assistente local inicializado.");
  }
};
