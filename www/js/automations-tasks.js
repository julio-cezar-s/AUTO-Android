Object.assign(window.AUTO.automations, {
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
  }
});
