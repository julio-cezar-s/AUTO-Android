window.AUTO = window.AUTO || {};

window.AUTO.githubUpload = {
  initialized: false,
  selectedFiles: [],
  maxFiles: 20,
  maxTotalBytes: 20 * 1024 * 1024,
  busy: false,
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
    const branch = this.element("githubUploadBranch")?.value || "";
    if (!branch) throw new Error("Selecione a branch de destino para os arquivos.");
    return { repository, branch };
  },
  async loadUploadBranches() {
    const monitor = window.AUTO.githubMonitor;
    const select = this.element("githubUploadBranch");
    const repository = this.element("githubRepository")?.value || "";
    if (!monitor || !select || !repository) return;
    select.disabled = true;
    select.replaceChildren();
    const loading = document.createElement("option");
    loading.value = "";
    loading.textContent = "Carregando branches...";
    select.appendChild(loading);
    try {
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const [branches, details] = await Promise.all([
        monitor.request("/repos/" + encoded + "/branches?per_page=100"),
        monitor.request("/repos/" + encoded)
      ]);
      if (!Array.isArray(branches) || !branches.length) throw new Error("Nenhuma branch encontrada neste repositório.");
      select.replaceChildren();
      branches.forEach(item => {
        const option = document.createElement("option");
        option.value = item.name;
        option.textContent = item.name + (item.name === details.default_branch ? " (principal)" : "");
        select.appendChild(option);
      });
      const saved = localStorage.getItem(monitor.branchStorageKey) || "";
      select.value = branches.some(item => item.name === saved) ? saved
        : (branches.some(item => item.name === details.default_branch) ? details.default_branch : branches[0].name);
      localStorage.setItem(monitor.branchStorageKey, select.value);
      this.setStatus("Branches carregadas. Escolha onde os arquivos serão enviados.");
    } catch (error) {
      select.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Falha ao carregar branches";
      select.appendChild(option);
      this.setStatus("Não foi possível carregar as branches: " + (error.message || error));
    } finally {
      select.disabled = false;
    }
  },
  validateSelection() {
    const files = this.selectedFiles;
    if (!files.length) throw new Error("Selecione pelo menos um arquivo do celular.");
    if (files.length > this.maxFiles) throw new Error("Limite de " + this.maxFiles + " arquivos por envio.");
    const destination = this.normalizeDestination(this.element("githubUploadPath")?.value || "");
    const message = (this.element("githubUploadMessage")?.value || "").trim();
    if (message.length < 5 || message.length > 120) throw new Error("A mensagem do commit deve ter entre 5 e 120 caracteres.");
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
    if (total > this.maxTotalBytes) throw new Error("O tamanho total ultrapassa o limite de 20 MB.");
    return { files: normalized, total, destination, message, target: this.getTarget() };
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
      this.setStatus("Seleção válida. Revise os arquivos e toque em ENVIAR AO GITHUB para continuar.");
    } catch (error) {
      this.setStatus("Não foi possível validar: " + (error.message || error));
    }
  },
  async api(path, method, body, token) {
    const response = await fetch("https://api.github.com" + path, {
      method,
      cache: "no-store",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
    if (!response.ok) {
      const detail = data?.message || ("HTTP " + response.status);
      if (response.status === 401) throw new Error("Token recusado pelo GitHub. Confira validade e permissões.");
      if (response.status === 403) throw new Error("Acesso negado. O token precisa de Contents: Read and write.");
      if (response.status === 409) throw new Error("A branch mudou durante o envio. Atualize e tente novamente.");
      if (response.status === 422) throw new Error("O GitHub rejeitou a alteração: " + detail);
      throw new Error("Falha no GitHub: " + detail);
    }
    return data;
  },
  async fileBase64(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunk = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunk) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
    }
    return btoa(binary);
  },
  async send() {
    if (this.busy) return;
    let review;
    try { review = this.validateSelection(); }
    catch (error) { this.setStatus("Não foi possível enviar: " + (error.message || error)); return; }

    const monitor = window.AUTO.githubMonitor;
    const auth = window.AUTO.nativePlugins?.BiometricAuth;
    if (!monitor || !auth?.authenticate) {
      this.setStatus("A proteção biométrica exige o APK Android atualizado.");
      return;
    }
    if (!window.confirm("Enviar " + review.files.length + " arquivo(s) para " + review.target.repository + " na branch " + review.target.branch + "? Arquivos existentes serão substituídos.")) return;

    const button = this.element("githubUploadSend");
    this.busy = true;
    if (button) button.disabled = true;
    try {
      this.setStatus("Confirme sua identidade para autorizar a gravação no GitHub...");
      await auth.authenticate({
        reason: "Confirme sua identidade antes de enviar arquivos ao GitHub.",
        allowDeviceCredential: true,
        androidTitle: "Autorizar envio ao GitHub",
        androidSubtitle: "Use digital, reconhecimento facial ou senha do aparelho",
        androidConfirmationRequired: false
      });

      const token = await monitor.getToken();
      if (!token) throw new Error("Nenhum token GitHub salvo. Salve o token na seção Monitoramento.");
      const repo = review.target.repository.split("/").map(encodeURIComponent).join("/");
      const branch = review.target.branch.split("/").map(encodeURIComponent).join("/");
      this.setStatus("Verificando a branch e preparando o commit...");
      const ref = await this.api("/repos/" + repo + "/git/ref/heads/" + branch, "GET", null, token);
      const parentSha = ref.object?.sha;
      if (!parentSha) throw new Error("Não foi possível identificar o commit atual da branch.");
      const parent = await this.api("/repos/" + repo + "/git/commits/" + parentSha, "GET", null, token);
      const tree = [];

      for (let i = 0; i < review.files.length; i++) {
        const entry = review.files[i];
        this.setStatus("Preparando arquivo " + (i + 1) + " de " + review.files.length + ": " + entry.file.name);
        const encoded = await this.fileBase64(entry.file);
        const blob = await this.api("/repos/" + repo + "/git/blobs", "POST", {
          content: encoded,
          encoding: "base64"
        }, token);
        tree.push({
          path: entry.path,
          mode: "100644",
          type: "blob",
          sha: blob.sha
        });
      }

      this.setStatus("Montando árvore e criando um único commit...");
      const newTree = await this.api("/repos/" + repo + "/git/trees", "POST", {
        base_tree: parent.tree?.sha,
        tree
      }, token);
      const commit = await this.api("/repos/" + repo + "/git/commits", "POST", {
        message: review.message,
        tree: newTree.sha,
        parents: [parentSha]
      }, token);

      this.setStatus("Publicando commit na branch...");
      await this.api("/repos/" + repo + "/git/refs/heads/" + branch, "PATCH", {
        sha: commit.sha,
        force: false
      }, token);

      this.setStatus("Envio concluído! " + review.files.length + " arquivo(s) enviados em um único commit.");
      window.AUTO.analytics?.capture("auto_github_files_upload_succeeded", {
        file_count: review.files.length,
        total_bytes: review.total
      });
      this.selectedFiles = [];
      const input = this.element("githubUploadFiles");
      if (input) input.value = "";
      const preview = this.element("githubUploadPreview");
      if (preview) preview.textContent = "Envio concluído. Selecione novos arquivos para outro commit.";
      monitor.clearCache?.();
    } catch (error) {
      const message = error?.message || "Falha inesperada durante o envio.";
      this.setStatus("Envio não concluído: " + message + " Verifique a branch antes de tentar novamente.");
      window.AUTO.analytics?.capture("auto_github_files_upload_failed", {
        file_count: review.files.length,
        total_bytes: review.total
      });
    } finally {
      this.busy = false;
      if (button) button.disabled = false;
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
    this.element("githubRepository")?.addEventListener("change", () => this.loadUploadBranches());
    this.element("githubUploadBranch")?.addEventListener("change", event => {
      const monitor = window.AUTO.githubMonitor;
      if (event.target.value && monitor?.branchStorageKey) {
        localStorage.setItem(monitor.branchStorageKey, event.target.value);
      }
      this.setStatus(event.target.value ? "Branch de destino: " + event.target.value : "Selecione uma branch de destino.");
    });
    this.loadUploadBranches();
    this.element("githubUploadFiles")?.addEventListener("change", event => {
      this.selectedFiles = Array.from(event.target.files || []);
      const total = this.selectedFiles.reduce((sum, file) => sum + Number(file.size || 0), 0);
      this.setStatus(this.selectedFiles.length + " arquivo(s) selecionado(s) • " + this.formatSize(total) + ". Toque em VALIDAR E REVISAR.");
      const preview = this.element("githubUploadPreview");
      if (preview) preview.textContent = "Arquivos selecionados. Valide para conferir os destinos e a mensagem do commit.";
    });
    this.element("githubUploadReview")?.addEventListener("click", () => this.review());
    this.element("githubUploadSend")?.addEventListener("click", () => this.send());
    this.element("githubUploadClear")?.addEventListener("click", () => this.clear());
  }
};
