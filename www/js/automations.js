
window.AUTO = window.AUTO || {};

window.AUTO.automations = {
  tasks: [],

  create(name, action, interval = 0) {
    const task = {
      id: Date.now() + Math.random(),
      name,
      action,
      interval,
      active: false,
      timer: null,
      createdAt: new Date().toISOString()
    };

    this.tasks.push(task);

    window.AUTO.logs?.add("Automação criada: " + name);

    return task;
  },

  start(id) {
    const task = this.tasks.find(item => item.id === id);

    if (!task || task.active) return false;

    task.active = true;

    const execute = () => {
      if (!task.active) return;

      try {
        task.action();

        window.AUTO.logs?.add(
          "Automação executada: " + task.name
        );
      } catch (error) {
        window.AUTO.logs?.add(
          "Erro na automação: " + task.name,
          "error"
        );
      }
    };

    execute();

    if (task.interval > 0) {
      task.timer = setInterval(execute, task.interval);
    }

    window.AUTO.logs?.add("Automação iniciada: " + task.name);

    return true;
  },

  stop(id) {
    const task = this.tasks.find(item => item.id === id);

    if (!task) return false;

    task.active = false;

    if (task.timer) {
      clearInterval(task.timer);
      task.timer = null;
    }

    window.AUTO.logs?.add("Automação interrompida: " + task.name);

    return true;
  },

  stopAll() {
    this.tasks.forEach(task => this.stop(task.id));

    window.AUTO.logs?.add("Todas as automações foram interrompidas.");
  },

  getTasks() {
    return this.tasks.map(({timer, action, ...task}) => ({
      ...task,
      action: undefined
    }));
  },

  init() {
    window.AUTO.logs?.add("Gerenciador de automações carregado.");
  }
};
