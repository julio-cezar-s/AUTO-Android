window.AUTO = window.AUTO || {};

window.AUTO.githubEditor = {
  initialized: false,
  busy: false,
  maxBytes: 512 * 1024,
  current: null,
  element(id) { return document.getElementById(id); },
  setStatus(message) {
    const node = this.element("githubEditorStatus");
    if (node) node.textContent = message;
  },
  repositoryPath(repository) {
    return String(repository || "").split("/").map(encodeURIComponent).join("/");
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
      if (response.status === 401) throw new Error("Token recusado. Confira se continua válido.");
      if (response.status === 403) throw new Error("Acesso negado. O token precisa de Contents: Read and write.");
      if (response.status === 404) throw new Error("Arquivo, branch ou repositório não encontrado.");
      if (response.status === 409 || response.status === 422) throw new Error("O arquivo mudou no GitHub desde a leitura. Recarregue antes de salvar.");
      throw new Error(data.message || ("GitHub respondeu com HTTP " + response.status + "."));
    }
    return data;
  },
  decodeBase64(value) {
    const binary = atob(String(value || "").replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  },
  encodeBase64(value) {
    const bytes = new TextEncoder().encode(String(value));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  },
  openModal() {
    const modal = this.element("githubEditorModal");
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("github-modal-open");
  },
  close() {
    const modal = this.element("githubEditorModal");
    if (modal) {
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("github-modal-open");
  },
  async openFile(path, size) {
    if (this.busy) return;
    const files = window.AUTO.githubFiles;
    const monitor = window.AUTO.githubMonitor;
    if (!files?.currentRepository || !files?.currentBranch || !monitor) {
      this.setStatus("Abra primeiro o Explorador de arquivos.");
      return;
    }
    let safePath;
    try { safePath = files.normalizePath(path); }
    catch (error) { this.setStatus(error.message); return; }
    if (!safePath) return;
    if (Number(size || 0) > this.maxBytes) {
      this.setStatus("Este arquivo ultrapassa o limite de 512 KB do editor.");
      return;
    }
    const button = this.element("githubEditorSave");
    if (button) button.disabled = true;
    this.current = null;
    this.openModal();
    this.setStatus("Carregando arquivo do GitHub...");
    const area = this.element("githubEditorContent");
    if (area) { area.value = ""; area.disabled = true; }
    try {
      const token = await monitor.getToken();
      const repo = this.repositoryPath(files.currentRepository);
      const endpoint = "/repos/" + repo + "/contents/" + safePath.split("/").map(encodeURIComponent).join("/")
        + "?ref=" + encodeURIComponent(files.currentBranch);
      const file = await this.api(endpoint, "GET", null, token);
      if (file.type !== "file" || !file.sha || !file.content) throw new Error("O GitHub não retornou um arquivo de texto válido.");
      const decoded = this.decodeBase64(file.content);
      if (new TextEncoder().encode(decoded).length > this.maxBytes) throw new Error("Este arquivo ultrapassa o limite de 512 KB do editor.");
      if (decoded.includes("\u0000")) throw new Error("Este arquivo parece binário e não pode ser editado como texto.");
      this.current = {
        repository: files.currentRepository,
        branch: files.currentBranch,
        path: safePath,
        sha: file.sha,
        original: decoded
      };
      if (area) { area.value = decoded; area.disabled = false; }
      const title = this.element("githubEditorTitle");
      if (title) title.textContent = "Editor • " + safePath;
      const message = this.element("githubEditorCommitMessage");
      if (message) message.value = "Editar " + safePath.split("/").pop();
      this.setStatus("Arquivo carregado • " + files.currentRepository + " • " + files.currentBranch + ". As alterações ainda não foram enviadas.");
    } catch (error) {
      this.setStatus("Não foi possível abrir o arquivo: " + (error.message || error));
    } finally {
      if (button) button.disabled = false;
    }
  },
  async save() {
    if (this.busy) return;
    const current = this.current;
    const monitor = window.AUTO.githubMonitor;
    const auth = window.AUTO.nativePlugins?.BiometricAuth;
    const area = this.element("githubEditorContent");
    const message = String(this.element("githubEditorCommitMessage")?.value || "").trim();
    if (!current || !area || area.disabled) { this.setStatus("Abra um arquivo antes de salvar."); return; }
    if (!auth?.authenticate) { this.setStatus("A gravação protegida exige o APK Android atualizado."); return; }
    if (message.length < 5 || message.length > 120) { this.setStatus("A mensagem do commit deve ter entre 5 e 120 caracteres."); return; }
    const content = area.value;
    if (content === current.original) { this.setStatus("Nenhuma alteração foi feita."); return; }
    if (new TextEncoder().encode(content).length > this.maxBytes) { this.setStatus("O conteúdo editado ultrapassa o limite de 512 KB."); return; }
    if (!window.confirm("Salvar alterações em " + current.path + " na branch " + current.branch + " de " + current.repository + "? Isso criará um commit no GitHub.")) return;
    this.busy = true;
    const button = this.element("githubEditorSave");
    if (button) button.disabled = true;
    try {
      this.setStatus("Confirme sua identidade para autorizar a gravação...");
      await auth.authenticate({
        reason: "Confirme sua identidade antes de editar um arquivo no GitHub.",
        allowDeviceCredential: true,
        androidTitle: "Autorizar edição no GitHub",
        androidSubtitle: "Use digital, reconhecimento facial ou senha do aparelho",
        androidConfirmationRequired: false
      });
      const token = await monitor.getToken();
      if (!token) throw new Error("Nenhum token GitHub salvo.");
      const endpoint = "/repos/" + this.repositoryPath(current.repository) + "/contents/"
        + current.path.split("/").map(encodeURIComponent).join("/");
      const result = await this.api(endpoint, "PUT", {
        message,
        content: this.encodeBase64(content),
        sha: current.sha,
        branch: current.branch
      }, token);
      if (!result.content?.sha || !result.commit?.sha) throw new Error("O GitHub não confirmou o commit. Confira o histórico antes de repetir.");
      current.sha = result.content.sha;
      current.original = content;
      monitor.clearCache?.();
      this.setStatus("Arquivo salvo com sucesso. Commit " + result.commit.sha.slice(0, 7) + ".");
      const files = window.AUTO.githubFiles;
      if (files?.currentRepository === current.repository && files?.currentBranch === current.branch) await files.browse(files.currentPath);
      window.AUTO.analytics?.capture("auto_github_file_edit_succeeded", { path: current.path });
    } catch (error) {
      this.setStatus("Não foi possível salvar: " + (error.message || error) + " Recarregue o arquivo antes de tentar novamente.");
      window.AUTO.analytics?.capture("auto_github_file_edit_failed", { path: current.path });
    } finally {
      this.busy = false;
      if (button) button.disabled = false;
    }
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.element("githubEditorSave")?.addEventListener("click", () => this.save());
    this.element("githubEditorClose")?.addEventListener("click", () => this.close());
    this.element("githubEditorModal")?.querySelector("[data-close-github-editor]")?.addEventListener("click", () => this.close());
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !this.element("githubEditorModal")?.hidden) this.close();
    });
  }
};
