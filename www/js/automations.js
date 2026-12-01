window.AUTO = window.AUTO || {};

window.AUTO.automations = {
  tasks: [],

  create(name, action, interval = 0) {
    const taskName = typeof name === "string" ? name.trim() : "";
    const delay = Number(interval);

    if (!taskName || typeof action !== "function") {
      window.AUTO.logs?.add(
        "Não foi possível criar a automação: nome ou ação inválidos.",
        "error"
      );
      return null;
    }

    if (!Number.isFinite(delay) || delay < 0) {
      window.AUTO.logs?.add(
        "Intervalo inválido. Use zero para executar uma vez ou um valor positivo em milissegundos.",
        "error"
      );
      return null;
    }

    const task = {
      id: window.crypto?.randomUUID
        ? window.crypto.randomUUID()
        : String(Date.now()) + "-" + Math.random().toString(36).slice(2),
      name: taskName,
      action,
      interval: delay,
      active: false,
      running: false,
      timer: null,
      createdAt: new Date().toISOString()
    };

    this.tasks.push(task);
    window.AUTO.logs?.add("Automação criada: " + taskName);
    return task;
  },

  start(id) {
    const task = this.tasks.find(item => item.id === id);

    if (!task || task.active || typeof task.action !== "function") {
      return false;
    }

    task.active = true;

    const execute = async () => {
      if (!task.active || task.running) return;

      task.running = true;

      try {
        await task.action();
        window.AUTO.logs?.add("Automação executada: " + task.name);
      } catch (error) {
        window.AUTO.logs?.add(
          "Erro na automação: " + task.name,
          "error"
        );
      } finally {
        task.running = false;

        if (task.interval === 0) {
          task.active = false;
          task.timer = null;
        }
      }
    };

    window.AUTO.logs?.add("Automação iniciada: " + task.name);
    execute();

    if (task.interval > 0) {
      task.timer = setInterval(execute, task.interval);
    }

    return true;
  },

  stop(id) {
    const task = this.tasks.find(item => item.id === id);

    if (!task) return false;

    task.active = false;

    if (task.timer !== null) {
      clearInterval(task.timer);
      task.timer = null;
    }

    window.AUTO.logs?.add("Automação interrompida: " + task.name);
    return true;
  },

  stopAll() {
    this.tasks.forEach(task => {
      if (task.active || task.timer !== null) {
        this.stop(task.id);
      }
    });

    window.AUTO.logs?.add("Todas as automações foram interrompidas.");
  },

  getTasks() {
    return this.tasks.map(({ timer, action, running, ...task }) => ({
      ...task,
      action: undefined,
      running: Boolean(running)
    }));
  },

  init() {
    window.AUTO.logs?.add("Gerenciador de automações carregado.");
  }
};
