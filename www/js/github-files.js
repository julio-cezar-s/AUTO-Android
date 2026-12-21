window.AUTO = window.AUTO || {};

window.AUTO.githubFiles = {
  initialized: false,
  currentPath: "",
  currentRepository: "",
  currentBranch: "",
  currentEntries: [],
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
    const encoded = this.encodedRepository(repository);
    const [details, branches] = await Promise.all([
      monitor.request("/repos/" + encoded),
      monitor.request("/repos/" + encoded + "/branches?per_page=100")
    ]);
    if (!Array.isArray(branches) || !branches.length) throw new Error("Nenhuma branch foi encontrada neste repositório.");
    const savedBranch = localStorage.getItem(monitor.branchStorageKey) || "";
    const branch = branches.some(item => item.name === savedBranch) ? savedBranch
      : (branches.some(item => item.name === details.default_branch) ? details.default_branch : branches[0].name);
    return { repository, branch, branches, defaultBranch: details.default_branch };
  },
  async open() {
    const button = this.element("githubFilesOpen");
    if (button) button.disabled = true;
    this.setStatus("Identificando repositório e carregando branches...");
    try {
      const selection = await this.getSelection();
      this.currentRepository = selection.repository;
      this.currentBranch = selection.branch;
      const select = this.element("githubFilesBranch");
      if (select) {
        select.replaceChildren();
        selection.branches.forEach(item => {
          const option = document.createElement("option");
          option.value = item.name;
          option.textContent = item.name + (item.name === selection.defaultBranch ? " (principal)" : "");
          select.appendChild(option);
        });
        select.value = selection.branch;
        select.disabled = false;
      }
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
    const refreshButton = this.element("githubFilesRefresh");
    if (list) list.textContent = "Carregando arquivos...";
    if (refreshButton) refreshButton.disabled = true;
    if (pathInput) pathInput.value = safePath;
    if (upButton) upButton.disabled = !safePath;
    this.setStatus(this.currentRepository + " • " + this.currentBranch + " • consultando...");
    try {
      const suffix = safePath ? "/" + safePath.split("/").map(encodeURIComponent).join("/") : "";
      const endpoint = "/repos/" + this.encodedRepository(this.currentRepository) + "/contents" + suffix + "?ref=" + encodeURIComponent(this.currentBranch);
      const data = await monitor.request(endpoint);
      this.currentEntries = Array.isArray(data) ? data : (data && data.type ? [data] : []);
      this.currentPath = safePath;
      this.filterEntries();
      this.setStatus(this.currentEntries.length + " item(ns) • " + (safePath || "/") + " • branch " + this.currentBranch);
    } catch (error) {
      this.currentEntries = [];
      if (list) list.textContent = "Não foi possível carregar esta pasta.";
      this.setStatus("Erro ao consultar arquivos: " + (error.message || error));
    } finally {
      if (refreshButton) refreshButton.disabled = false;
    }
  },
  filterEntries() {
    const query = String(this.element("githubFilesSearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const filtered = this.currentEntries.filter(entry => {
      const name = String(entry.name || entry.path || "").toLocaleLowerCase("pt-BR");
      return !query || name.includes(query);
    });
    this.renderEntries(filtered);
    const count = this.element("githubFilesCount");
    if (count) count.textContent = query
      ? filtered.length + " de " + this.currentEntries.length + " item(ns)"
      : this.currentEntries.length + " item(ns) nesta pasta";
  },
  renderEntries(entries) {
    const list = this.element("githubFilesList");
    if (!list) return;
    list.replaceChildren();
    if (!entries.length) {
      list.textContent = this.currentEntries.length ? "Nenhum arquivo corresponde à pesquisa." : "Esta pasta está vazia.";
      return;
    }
    const ordered = [...entries].sort((a, b) => {
      if (a.type === "dir" && b.type !== "dir") return -1;
      if (a.type !== "dir" && b.type === "dir") return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
    });
    ordered.forEach(entry => {
      const item = document.createElement("div");
      item.className = "github-monitor-item github-file-entry";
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
      } else {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn-blue";
        edit.textContent = "EDITAR ARQUIVO";
        edit.disabled = Number(entry.size || 0) > 512 * 1024;
        edit.title = edit.disabled ? "O editor aceita arquivos de até 512 KB." : "Abrir no editor de texto";
        edit.addEventListener("click", () => window.AUTO.githubEditor?.openFile(entry.path, entry.size));
        item.appendChild(edit);
      }
      if (entry.type !== "dir" && entry.html_url) {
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
      this.browse(this.element("githubFilesPath")?.value || "");
    });
    this.element("githubFilesPath")?.addEventListener("keydown", event => {
      if (event.key === "Enter") this.browse(this.element("githubFilesPath")?.value || "");
    });
    this.element("githubFilesUp")?.addEventListener("click", () => {
      const parent = this.currentPath.split("/").slice(0, -1).join("/");
      this.browse(parent);
    });
    this.element("githubFilesRefresh")?.addEventListener("click", () => this.browse(this.currentPath));
    this.element("githubFilesSearch")?.addEventListener("input", () => this.filterEntries());
    this.element("githubFilesBranch")?.addEventListener("change", event => {
      if (!event.target.value || event.target.value === this.currentBranch) return;
      this.currentBranch = event.target.value;
      this.currentPath = "";
      const search = this.element("githubFilesSearch");
      if (search) search.value = "";
      this.browse("");
    });
    this.element("githubRepository")?.addEventListener("change", () => {
      this.currentRepository = "";
      this.currentBranch = "";
      this.currentEntries = [];
      const select = this.element("githubFilesBranch");
      if (select) { select.replaceChildren(); select.disabled = true; }
      const list = this.element("githubFilesList");
      if (list) list.textContent = "Toque em ABRIR EXPLORADOR para carregar o novo repositório.";
      this.setStatus("Repositório alterado. Abra o explorador para atualizar.");
    });
  }
};
