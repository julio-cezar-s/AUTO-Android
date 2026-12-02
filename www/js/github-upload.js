window.AUTO = window.AUTO || {};

window.AUTO.githubUpload = {
  initialized: false,
  selectedFiles: [],
  maxFiles: 20,
  maxTotalBytes: 20 * 1024 * 1024,
  element(id) { return document.getElementById(id); },
  setStatus(message) {
    const node = this.element("githubUploadStatus");
    if (node) node.textContent = message;
  },
  formatSize(bytes) {
    const size = Number(bytes || 0);
    if (size < 1024) return size + " B";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  },
  normalizeDestination(value) {
    const helper = window.AUTO.githubFiles;
    if (!helper) throw new Error("Validador de caminhos indisponível.");
    return helper.normalizePath(value);
  },
  getTarget() {
    const monitor = window.AUTO.githubMonitor;
    const repository = this.element("githubRepository")?.value || monitor?.defaultRepository || "";
    if (!repository || !repository.includes("/")) throw new Error("Selecione um repositório válido.");
    const branchSelect = this.element("githubBranch");
    const branch = branchSelect?.value || localStorage.getItem(monitor.branchStorageKey) || "";
    if (!branch) throw new Error("Abra a lista de branches e selecione uma branch antes de preparar o envio.");
    return { repository, branch };
  },
  validateSelection() {
    const files = this.selectedFiles;
    if (!files.length) throw new Error("Selecione pelo menos um arquivo do celular.");
    if (files.length > this.maxFiles) throw new Error("Limite de " + this.maxFiles + " arquivos por envio.");
    const destination = this.normalizeDestination(this.element("githubUploadPath")?.value || "");
    const message = (this.element("githubUploadMessage")?.value || "").trim();
    if (message.length < 5) throw new Error("A mensagem do commit deve ter pelo menos 5 caracteres.");
    if (message.length > 120) throw new Error("A mensagem do commit deve ter no máximo 120 caracteres.");
    let total = 0;
    const paths = new Set();
    const normalized = files.map(file => {
      const name = String(file.name || "").trim();
      if (!name || name === "." || name === ".." || /[\\/]/.test(name) || /[?#]/.test(name)) {
        throw new Error("Um dos arquivos possui nome inválido: " + name);
      }
      const path = [destination, name].filter(Boolean).join("/");
      if (paths.has(path.toLowerCase())) throw new Error("Há nomes de arquivo duplicados no destino: " + path);
      paths.add(path.toLowerCase());
      total += Number(file.size || 0);
      return { file, path };
    });
    if (total > this.maxTotalBytes) throw new Error("O tamanho total ultrapassa o limite inicial de 20 MB.");
    const target = this.getTarget();
    return { files: normalized, total, destination, message, target };
  },
  renderReview(review) {
    const preview = this.element("githubUploadPreview");
    if (!preview) return;
    preview.replaceChildren();
    const summary = document.createElement("div");
    summary.className = "github-monitor-item";
    const title = document.createElement("strong");
    title.textContent = review.target.repository + " • " + review.target.branch;
    const details = document.createElement("span");
    details.textContent = "Destino: " + (review.destination || "/") + " • " + review.files.length + " arquivo(s) • " + this.formatSize(review.total);
    const message = document.createElement("span");
    message.textContent = "Commit: " + review.message;
    summary.append(title, details, message);
    preview.appendChild(summary);
    review.files.forEach(entry => {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      const name = document.createElement("strong");
      name.textContent = entry.file.name;
      const path = document.createElement("span");
      path.textContent = entry.path + " • " + this.formatSize(entry.file.size);
      item.append(name, path);
      preview.appendChild(item);
    });
  },
  review() {
    try {
      const review = this.validateSelection();
      this.renderReview(review);
      this.setStatus("Seleção válida. Nenhum arquivo foi enviado. A próxima etapa adicionará autenticação biométrica e envio seguro.");
    } catch (error) {
      this.setStatus("Não foi possível validar: " + (error.message || error));
    }
  },
  clear() {
    this.selectedFiles = [];
    const input = this.element("githubUploadFiles");
    if (input) input.value = "";
    const preview = this.element("githubUploadPreview");
    if (preview) preview.textContent = "A revisão dos arquivos aparecerá aqui.";
    this.setStatus("Seleção limpa. Nenhum arquivo foi enviado.");
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.element("githubUploadFiles")?.addEventListener("change", event => {
      this.selectedFiles = Array.from(event.target.files || []);
      const total = this.selectedFiles.reduce((sum, file) => sum + Number(file.size || 0), 0);
      this.setStatus(this.selectedFiles.length + " arquivo(s) selecionado(s) • " + this.formatSize(total) + ". Toque em VALIDAR E REVISAR.");
      const preview = this.element("githubUploadPreview");
      if (preview) preview.textContent = "Arquivos selecionados. Valide para conferir os destinos e a mensagem do commit.";
    });
    this.element("githubUploadReview")?.addEventListener("click", () => this.review());
    this.element("githubUploadClear")?.addEventListener("click", () => this.clear());
  }
};
