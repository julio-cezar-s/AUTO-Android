window.AUTO = window.AUTO || {};

window.AUTO.githubFiles = {
  initialized: false,
  currentPath: "",
  currentRepository: "",
  currentBranch: "",
  element(id) { return document.getElementById(id); },
  setStatus(message) {
    const node = this.element("githubFilesStatus");
    if (node) node.textContent = message;
  },
  encodedRepository(repository) {
    return String(repository || "").split("/").map(encodeURIComponent).join("/");
  },
  normalizePath(value) {
    const parts = String(value || "").replace(/\\/g, "/").split("/").filter(Boolean);
    if (parts.some(part => part === "." || part === ".." || part.includes("?") || part.includes("#"))) {
      throw new Error("Caminho inválido. Não use . ou .. nos nomes das pastas.");
    }
    return parts.join("/");
  },
  formatSize(bytes) {
    const size = Number(bytes || 0);
    if (size < 1024) return size + " B";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  },
  async getSelection() {
    const monitor = window.AUTO.githubMonitor;
    const repository = this.element("githubRepository")?.value || monitor?.defaultRepository;
    if (!repository || !monitor) throw new Error("Monitor GitHub indisponível.");
    const details = await monitor.request("/repos/" + this.encodedRepository(repository));
    const savedBranch = localStorage.getItem(monitor.branchStorageKey) || "";
    const branch = savedBranch || details.default_branch;
    if (!branch) throw new Error("Não foi possível identificar a branch padrão.");
    return { repository, branch };
  },
  async open() {
    const button = this.element("githubFilesOpen");
    if (button) button.disabled = true;
    this.setStatus("Identificando repositório e branch...");
    try {
      const selection = await this.getSelection();
      this.currentRepository = selection.repository;
      this.currentBranch = selection.branch;
      await this.browse("");
    } catch (error) {
      this.setStatus("Não foi possível abrir o explorador: " + (error.message || error));
    } finally {
      if (button) button.disabled = false;
    }
  },
  async browse(path) {
    const monitor = window.AUTO.githubMonitor;
    if (!monitor || !this.currentRepository || !this.currentBranch) {
      await this.open();
      return;
    }
    let safePath;
    try { safePath = this.normalizePath(path); }
    catch (error) { this.setStatus(error.message); return; }
    const list = this.element("githubFilesList");
    const pathInput = this.element("githubFilesPath");
    const upButton = this.element("githubFilesUp");
    if (list) list.textContent = "Carregando arquivos...";
    if (pathInput) pathInput.value = safePath;
    if (upButton) upButton.disabled = !safePath;
    this.setStatus(this.currentRepository + " • " + this.currentBranch + " • consultando...");
    try {
      const suffix = safePath ? "/" + safePath.split("/").map(encodeURIComponent).join("/") : "";
      const endpoint = "/repos/" + this.encodedRepository(this.currentRepository) + "/contents" + suffix + "?ref=" + encodeURIComponent(this.currentBranch);
      const data = await monitor.request(endpoint);
      const entries = Array.isArray(data) ? data : (data && data.type ? [data] : []);
      this.renderEntries(entries);
      this.currentPath = safePath;
      this.setStatus(entries.length + " item(ns) • " + (safePath || "/") + " • branch " + this.currentBranch);
    } catch (error) {
      if (list) list.textContent = "Não foi possível carregar esta pasta.";
      this.setStatus("Erro ao consultar arquivos: " + (error.message || error));
    }
  },
  renderEntries(entries) {
    const list = this.element("githubFilesList");
    if (!list) return;
    list.replaceChildren();
    if (!entries.length) {
      list.textContent = "Esta pasta está vazia.";
      return;
    }
    entries.sort((a, b) => {
      if (a.type === "dir" && b.type !== "dir") return -1;
      if (a.type !== "dir" && b.type === "dir") return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
    });
    entries.forEach(entry => {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      const title = document.createElement("strong");
      title.textContent = (entry.type === "dir" ? "📁 " : "📄 ") + (entry.name || entry.path || "Item");
      const details = document.createElement("span");
      details.textContent = entry.type === "dir" ? "Pasta" : this.formatSize(entry.size);
      item.append(title, details);
      if (entry.type === "dir") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-blue";
        button.textContent = "ABRIR PASTA";
        button.addEventListener("click", () => this.browse(entry.path));
        item.appendChild(button);
      } else if (entry.html_url) {
        const link = document.createElement("a");
        link.href = entry.html_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "ABRIR NO GITHUB";
        item.appendChild(link);
      }
      list.appendChild(item);
    });
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.element("githubFilesOpen")?.addEventListener("click", () => this.open());
    this.element("githubFilesGo")?.addEventListener("click", () => {
      const path = this.element("githubFilesPath")?.value || "";
      this.browse(path);
    });
    this.element("githubFilesPath")?.addEventListener("keydown", event => {
      if (event.key === "Enter") this.browse(this.element("githubFilesPath")?.value || "");
    });
    this.element("githubFilesUp")?.addEventListener("click", () => {
      const parent = this.currentPath.split("/").slice(0, -1).join("/");
      this.browse(parent);
    });
  }
};
