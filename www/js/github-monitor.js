window.AUTO = window.AUTO || {};

window.AUTO.githubMonitor = {
  initialized: false,
  storageKey: "auto.githubMonitor.repository.v1",
  branchStorageKey: "auto.githubMonitor.branch.v1",
  cachePrefix: "auto.githubMonitor.cache.v1:",
  tokenStorageKey: "auto.githubMonitor.token.v1",
  secureTokenKey: "github-token",
  tokenStorageReady: false,
  hasSavedToken: false,
  savedTokenSuffix: "",
  tokenStorageError: false,
  cacheTtl: 5 * 60 * 1000,
  cacheWarnings: [],
  owner: "julio-cezar-s",
  defaultRepository: "julio-cezar-s/AUTO-Android",
  branchesRepository: null,

  element(id) { return document.getElementById(id); },
  setText(id, value) {
    const node = this.element(id);
    if (node) node.textContent = value;
  },
  getCacheKey(path) { return this.cachePrefix + path; },
  getCached(path) {
    try {
      const raw = localStorage.getItem(this.getCacheKey(path));
      if (!raw) return null;
      const entry = JSON.parse(raw);
      return entry && Object.prototype.hasOwnProperty.call(entry, "data") ? entry : null;
    } catch (_) { return null; }
  },
  saveCache(path, data, etag, savedAt = Date.now()) {
    try {
      localStorage.setItem(this.getCacheKey(path), JSON.stringify({ data, etag: etag || null, savedAt }));
    } catch (_) {}
  },
  isNative() {
    return Boolean(window.AUTO.nativePlugins?.Capacitor?.isNativePlatform?.() || window.Capacitor?.isNativePlatform?.());
  },
  async initTokenStorage() {
    const legacyToken = (() => {
      try { return localStorage.getItem(this.tokenStorageKey) || ""; }
      catch (_) { return ""; }
    })();
    try {
      if (this.isNative()) {
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        if (!secure) throw new Error("Armazenamento seguro indisponível.");
        await secure.setKeyPrefix("auto-github-monitor-v1");
        let saved = await secure.getItem(this.secureTokenKey);
        if (!saved && legacyToken) {
          await secure.setItem(this.secureTokenKey, legacyToken);
          saved = legacyToken;
        }
        if (legacyToken) localStorage.removeItem(this.tokenStorageKey);
        this.hasSavedToken = Boolean(saved);
        this.savedTokenSuffix = saved ? String(saved).slice(-4) : "";
      } else {
        this.hasSavedToken = Boolean(legacyToken);
        this.savedTokenSuffix = legacyToken ? legacyToken.slice(-4) : "";
      }
      this.tokenStorageReady = true;
      this.updateTokenControls();
    } catch (_) {
      this.tokenStorageError = true;
      this.setText("githubTokenStatus", "Não foi possível acessar o armazenamento seguro. O token foi preservado.");
      this.updateTokenControls();
    }
  },
  async getToken() {
    if (!this.tokenStorageReady) return "";
    try {
      if (this.isNative()) {
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        return secure ? (await secure.getItem(this.secureTokenKey)) || "" : "";
      }
      return localStorage.getItem(this.tokenStorageKey) || "";
    } catch (_) { return ""; }
  },
  async saveToken(token) {
    if (!token) return false;
    if (this.isNative()) {
      const secure = window.AUTO.nativePlugins?.SecureStorage;
      if (!secure) throw new Error("Armazenamento seguro indisponível.");
      await secure.setKeyPrefix("auto-github-monitor-v1");
      await secure.setItem(this.secureTokenKey, token);
    } else {
      localStorage.setItem(this.tokenStorageKey, token);
    }
    this.hasSavedToken = true;
    this.savedTokenSuffix = token.slice(-4);
    this.updateTokenControls();
    return true;
  },
  updateTokenControls() {
    const saveButton = this.element("githubSaveToken");
    const removeButton = this.element("githubRemoveToken");
    if (saveButton) saveButton.textContent = this.hasSavedToken ? "TROCAR TOKEN" : "SALVAR TOKEN";
    if (removeButton) removeButton.hidden = !this.hasSavedToken;
    if (this.hasSavedToken) {
      this.setText("githubTokenStatus", "Token salvo ••••" + this.savedTokenSuffix);
    } else if (!this.tokenStorageError) {
      this.setText("githubTokenStatus", "Nenhum token salvo. Campo vazio não altera o token.");
    }
  },
  async removeToken() {
    if (!this.hasSavedToken) return;
    if (!window.confirm("Remover o token salvo?")) return;
    try {
      if (this.isNative()) {
        const auth = window.AUTO.nativePlugins?.BiometricAuth;
        if (!auth) throw new Error("Autenticação do aparelho indisponível.");
        await auth.authenticate({
          reason: "Confirme sua identidade para remover o token do GitHub.",
          allowDeviceCredential: true,
          androidTitle: "Confirmar remoção",
          androidSubtitle: "Use biometria ou a credencial do aparelho"
        });
        const secure = window.AUTO.nativePlugins?.SecureStorage;
        if (!secure) throw new Error("Armazenamento seguro indisponível.");
        await secure.setKeyPrefix("auto-github-monitor-v1");
        await secure.remove(this.secureTokenKey);
      } else {
        localStorage.removeItem(this.tokenStorageKey);
      }
      this.hasSavedToken = false;
      this.savedTokenSuffix = "";
      this.updateTokenControls();
      this.setText("githubTokenStatus", "Token removido com confirmação.");
    } catch (_) {
      this.setText("githubTokenStatus", "Remoção cancelada ou autenticação não concluída. O token continua salvo.");
    }
  },
  async request(path) {
    const cached = this.getCached(path);
    if (cached && Date.now() - Number(cached.savedAt || 0) < this.cacheTtl) return cached.data;

    const headers = { "Accept": "application/vnd.github+json" };
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    const token = await this.getToken();
    if (token) headers.Authorization = "Bearer " + token;

    const response = await fetch("https://api.github.com" + path, { headers, cache: "no-store" });
    if (response.status === 304 && cached) {
      this.saveCache(path, cached.data, cached.etag, Date.now());
      return cached.data;
    }
    if (response.status === 403 || response.status === 429) {
      if (cached) {
        const reset = Number(response.headers.get("X-RateLimit-Reset") || 0);
        const retryAt = reset > Date.now() / 1000 ? reset * 1000 : Date.now() + 60 * 60 * 1000;
        const when = new Date(retryAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        this.cacheWarnings.push("Dados salvos (limite do GitHub atingido, volta às " + when + ")");
        return cached.data;
      }
      throw new Error("Limite do GitHub atingido. Tente novamente mais tarde ou configure um token somente leitura.");
    }
    if (response.status === 404) throw new Error("Repositório ou branch não encontrado. Repositórios privados exigem autenticação.");
    if (!response.ok) throw new Error("GitHub respondeu com HTTP " + response.status + ".");
    const data = await response.json();
    this.saveCache(path, data, response.headers.get("ETag"));
    return data;
  },
  formatDate(value) {
    if (!value) return "Data indisponível";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Data indisponível" : date.toLocaleString("pt-BR");
  },
  statusLabel(run) {
    if (run.status !== "completed") return "EM EXECUÇÃO";
    if (run.conclusion === "success") return "SUCESSO";
    if (run.conclusion === "failure") return "FALHOU";
    if (run.conclusion === "cancelled") return "CANCELADO";
    return String(run.conclusion || "CONCLUÍDO").toUpperCase();
  },
  repositoryName(fullName) { return String(fullName || "").split("/").pop(); },
  async loadRepositories() {
    const select = this.element("githubRepository");
    const status = this.element("githubMonitorStatus");
    if (!select) return;
    select.disabled = true;
    if (status) status.textContent = "Carregando seus repositórios públicos...";
    try {
      const repos = await this.request("/users/" + encodeURIComponent(this.owner) + "/repos?type=owner&sort=updated&per_page=100");
      const saved = localStorage.getItem(this.storageKey) || this.defaultRepository;
      select.replaceChildren();
      repos.forEach(repo => {
        const option = document.createElement("option");
        option.value = repo.full_name;
        option.textContent = repo.name + (repo.archived ? " (arquivado)" : "");
        select.appendChild(option);
      });
      if (!repos.length) throw new Error("Nenhum repositório público encontrado nesta conta.");
      select.value = repos.some(repo => repo.full_name.toLowerCase() === saved.toLowerCase()) ? saved : repos[0].full_name;
      localStorage.setItem(this.storageKey, select.value);
      if (status) status.textContent = repos.length + " repositórios públicos encontrados. Escolha um projeto.";
      return repos;
    } catch (error) {
      if (status) status.textContent = "Não foi possível carregar a lista: " + (error.message || error);
      throw error;
    } finally {
      select.disabled = false;
    }
  },
  restoreCachedRepositories() {
    const select = this.element("githubRepository");
    if (!select) return;
    const path = "/users/" + encodeURIComponent(this.owner) + "/repos?type=owner&sort=updated&per_page=100";
    const cached = this.getCached(path);
    const saved = localStorage.getItem(this.storageKey) || this.defaultRepository;
    select.replaceChildren();
    if (Array.isArray(cached?.data)) {
      cached.data.forEach(repo => {
        const option = document.createElement("option");
        option.value = repo.full_name;
        option.textContent = repo.name + (repo.archived ? " (arquivado)" : "");
        select.appendChild(option);
      });
    }
    if (!Array.from(select.options).some(option => option.value.toLowerCase() === saved.toLowerCase())) {
      const option = document.createElement("option");
      option.value = saved;
      option.textContent = this.repositoryName(saved);
      select.appendChild(option);
    }
    select.value = saved;
    select.disabled = false;
  },
  renderCachedData(repository) {
    if (!repository) return;
    const encoded = repository.split("/").map(encodeURIComponent).join("/");
    const details = this.getCached("/repos/" + encoded)?.data;
    const runs = this.getCached("/repos/" + encoded + "/actions/runs?per_page=5")?.data;
    const releases = this.getCached("/repos/" + encoded + "/releases?per_page=3")?.data;
    if (details) {
      this.setText("githubRepoName", details.full_name || repository);
      this.setText("githubRepoDescription", details.description || "Sem descrição cadastrada.");
      this.setText("githubRepoBranch", "Branch principal: " + (details.default_branch || "não informada"));
      this.setText("githubRepoVisibility", details.private ? "Privado" : "Público");
      this.setText("githubRepoStars", String(details.stargazers_count ?? "—") + " estrelas");
      this.setText("githubRepoUpdated", "Atualizado: " + this.formatDate(details.updated_at));
    }
    if (runs) this.renderRuns(Array.isArray(runs.workflow_runs) ? runs.workflow_runs : []);
    if (releases) this.renderReleases(Array.isArray(releases) ? releases : []);
    if (details || runs || releases) this.setText("githubMonitorStatus", "Exibindo dados salvos neste dispositivo. Toque em ATUALIZAR GITHUB para consultar novamente.");
  },
  async loadBranches(repository, preferredBranch) {
    const select = this.element("githubBranch");
    if (!select) return;
    select.disabled = true;
    select.replaceChildren();
    const loading = document.createElement("option");
    loading.textContent = "Carregando branches...";
    loading.value = "";
    select.appendChild(loading);
    try {
      const branches = await this.request("/repos/" + repository.split("/").map(encodeURIComponent).join("/") + "/branches?per_page=100");
      if (this.cacheWarnings.length) this.setText("githubMonitorStatus", this.cacheWarnings[0]);
      this.branchesRepository = repository;
      select.replaceChildren();
      branches.forEach(branch => {
        const option = document.createElement("option");
        option.value = branch.name;
        option.textContent = branch.name;
        select.appendChild(option);
      });
      if (!branches.length) throw new Error("Nenhuma branch encontrada.");
      const saved = preferredBranch || localStorage.getItem(this.branchStorageKey);
      select.value = branches.some(branch => branch.name === saved) ? saved : branches[0].name;
      select.disabled = false;
      return select.value;
    } catch (error) {
      select.replaceChildren();
      const option = document.createElement("option");
      option.textContent = "Não foi possível carregar";
      option.value = "";
      select.appendChild(option);
      this.setText("githubMonitorStatus", "Erro ao carregar branches: " + (error.message || error));
      throw error;
    } finally {
      if (select.options.length && select.options[0].value !== "") select.disabled = false;
    }
  },
  addLink(container, label, url) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    container.appendChild(link);
  },
  renderRuns(runs) {
    const list = this.element("githubRuns");
    if (!list) return;
    list.replaceChildren();
    if (!runs.length) {
      list.textContent = "Nenhuma compilação encontrada.";
      this.setText("githubLastBuild", "Última compilação: —");
      return;
    }
    const latest = runs[0];
    this.setText("githubLastBuild", "Última compilação: #" + latest.run_number + " • " + this.statusLabel(latest) + " • " + this.formatDate(latest.updated_at));
    runs.forEach(run => {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      const title = document.createElement("strong");
      title.textContent = run.name || run.display_title || "GitHub Actions";
      const details = document.createElement("span");
      details.textContent = "#" + run.run_number + " • " + this.statusLabel(run) + " • " + this.formatDate(run.updated_at);
      const link = document.createElement("a");
      link.href = run.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "ABRIR COMPILAÇÃO";
      item.append(title, details, link);
      list.appendChild(item);
    });
  },
  renderReleases(releases) {
    const list = this.element("githubReleases");
    if (!list) return;
    list.replaceChildren();
    if (!releases.length) { list.textContent = "Nenhuma publicação encontrada."; return; }
    releases.slice(0, 3).forEach(release => {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      const title = document.createElement("strong");
      title.textContent = release.name || release.tag_name || "Release";
      const details = document.createElement("span");
      details.textContent = (release.tag_name || "") + " • " + this.formatDate(release.published_at);
      const link = document.createElement("a");
      link.href = release.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "VER PUBLICAÇÃO";
      item.append(title, details, link);
      list.appendChild(item);
    });
  },
  renderCommits(commits) {
    const list = this.element("githubCommits");
    if (!list) return;
    list.replaceChildren();
    if (!commits.length) { list.textContent = "Nenhum commit encontrado nesta branch."; return; }
    commits.slice(0, 10).forEach(commit => {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      const title = document.createElement("strong");
      title.textContent = String(commit.commit?.message || "Commit sem mensagem").split("\n")[0];
      const details = document.createElement("span");
      details.textContent = (commit.commit?.author?.name || "Autor desconhecido") + " • " + this.formatDate(commit.commit?.author?.date) + " • " + String(commit.sha || "").slice(0, 7);
      const link = document.createElement("a");
      link.href = commit.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "ABRIR COMMIT";
      item.append(title, details, link);
      list.appendChild(item);
    });
  },
  async loadCommits() {
    const repository = this.element("githubRepository")?.value;
    const branch = this.element("githubBranch")?.value;
    const list = this.element("githubCommits");
    const status = this.element("githubCommitsStatus");
    if (!repository || !branch || !list) return;
    list.textContent = "Carregando commits...";
    if (status) status.textContent = "Consultando somente a branch selecionada.";
    try {
      this.cacheWarnings = [];
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const commits = await this.request("/repos/" + encoded + "/commits?sha=" + encodeURIComponent(branch) + "&per_page=10");
      this.renderCommits(Array.isArray(commits) ? commits : []);
      if (status) status.textContent = this.cacheWarnings[0] || (commits.length + " commits recentes • " + branch);
    } catch (error) {
      list.textContent = "Não foi possível carregar os commits: " + (error.message || error);
      if (status) status.textContent = "Falha na consulta.";
    }
  },
  openModal(id) {
    const modal = this.element(id);
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("github-modal-open");
  },
  closeModal(id) {
    const modal = this.element(id);
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    const anotherOpen = ["githubCommitsModal", "githubRunsModal"].some(modalId => {
      const node = this.element(modalId);
      return node && !node.hidden;
    });
    if (!anotherOpen) document.body.classList.remove("github-modal-open");
  },
  async openCommits() {
    const repository = this.element("githubRepository")?.value;
    if (!repository) return;
    this.openModal("githubCommitsModal");
    const list = this.element("githubCommits");
    if (list) list.textContent = "Carregando branches...";
    try {
      this.cacheWarnings = [];
      if (this.branchesRepository !== repository) await this.loadBranches(repository, null);
      await this.loadCommits();
    } catch (_) {
      if (list) list.textContent = "Não foi possível carregar as branches. Verifique a conexão e tente novamente.";
    }
  },
  openRuns() {
    this.openModal("githubRunsModal");
  },
  async refresh() {
    const select = this.element("githubRepository");
    const branch = localStorage.getItem(this.branchStorageKey) || "";
    const button = this.element("githubRefresh");
    const status = this.element("githubMonitorStatus");
    if (!select?.value) { if (status) status.textContent = "Escolha um repositório."; return null; }
    if (button) { button.disabled = true; button.textContent = "CONSULTANDO..."; }
    this.cacheWarnings = [];
    if (status) status.textContent = "Consultando resumo, compilações e publicações...";
    try {
      try { await this.loadRepositories(); } catch (_) {}
      const repository = select.value || this.defaultRepository;
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const [details, runs, releases] = await Promise.all([
        this.request("/repos/" + encoded),
        this.request("/repos/" + encoded + "/actions/runs?per_page=5"),
        this.request("/repos/" + encoded + "/releases?per_page=3")
      ]);
      localStorage.setItem(this.storageKey, repository);
      if (branch) localStorage.setItem(this.branchStorageKey, branch);
      this.setText("githubRepoName", details.full_name || repository);
      this.setText("githubRepoDescription", details.description || "Sem descrição cadastrada.");
      this.setText("githubRepoBranch", "Branch principal: " + (details.default_branch || "não informada"));
      this.setText("githubRepoVisibility", details.private ? "Privado" : "Público");
      this.setText("githubRepoStars", String(details.stargazers_count ?? "—") + " estrelas");
      this.setText("githubRepoUpdated", "Atualizado: " + this.formatDate(details.updated_at));
      this.renderRuns(Array.isArray(runs.workflow_runs) ? runs.workflow_runs : []);
      this.renderReleases(Array.isArray(releases) ? releases : []);
      if (status) status.textContent = this.cacheWarnings.length
        ? this.cacheWarnings[0]
        : "Consulta concluída • " + repository;
      window.AUTO.logs?.add("Monitoramento GitHub atualizado: " + repository);
      return { repository, details, runs: runs.workflow_runs || [], releases };
    } catch (error) {
      const message = String(error?.message || "Não foi possível consultar o GitHub.");
      if (status) status.textContent = message;
      window.AUTO.logs?.add("Falha no monitoramento GitHub: " + message, "error");
      return null;
    } finally {
      if (button) { button.disabled = false; button.textContent = "ATUALIZAR GITHUB"; }
    }
  },
  async selectRepository() {
    const repository = this.element("githubRepository")?.value;
    if (!repository) return;
    localStorage.setItem(this.storageKey, repository);
    this.branchesRepository = null;
    localStorage.removeItem(this.branchStorageKey);
    const branchSelect = this.element("githubBranch");
    if (branchSelect) {
      branchSelect.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Abra a janela para carregar";
      branchSelect.appendChild(option);
    }
    this.renderCachedData(repository);
    this.setText("githubMonitorStatus", "Repositório selecionado. Toque em ATUALIZAR GITHUB para consultar.");
  },
  async selectBranch() {
    const branch = this.element("githubBranch")?.value;
    if (branch) localStorage.setItem(this.branchStorageKey, branch);
    await this.loadCommits();
  },
  async init() {
    if (this.initialized) return;
    this.initialized = true;
    const select = this.element("githubRepository");
    const branch = this.element("githubBranch");
    const button = this.element("githubRefresh");
    const openButton = this.element("githubOpenCommits");
    const closeButton = this.element("githubCloseCommits");
    const commitsModal = this.element("githubCommitsModal");
    const openRunsButton = this.element("githubOpenRuns");
    const closeRunsButton = this.element("githubCloseRuns");
    const runsModal = this.element("githubRunsModal");
    const tokenInput = this.element("githubToken");
    const tokenButton = this.element("githubSaveToken");
    const tokenRemoveButton = this.element("githubRemoveToken");
    if (select) select.addEventListener("change", () => this.selectRepository());
    if (tokenButton) tokenButton.addEventListener("click", async () => {
      const token = tokenInput?.value.trim() || "";
      if (!token) {
        this.setText("githubTokenStatus", "Campo vazio: nenhum token foi alterado.");
        return;
      }
      tokenButton.disabled = true;
      try {
        await this.saveToken(token);
        if (tokenInput) tokenInput.value = "";
      } catch (_) {
        this.setText("githubTokenStatus", "Não foi possível salvar o token. O token anterior foi preservado.");
      } finally {
        tokenButton.disabled = false;
      }
    });
    if (tokenRemoveButton) tokenRemoveButton.addEventListener("click", () => this.removeToken());
    if (branch) branch.addEventListener("change", () => this.selectBranch());
    if (button) button.addEventListener("click", () => this.refresh());
    if (openButton) openButton.addEventListener("click", () => this.openCommits());
    if (closeButton) closeButton.addEventListener("click", () => this.closeModal("githubCommitsModal"));
    if (openRunsButton) openRunsButton.addEventListener("click", () => this.openRuns());
    if (closeRunsButton) closeRunsButton.addEventListener("click", () => this.closeModal("githubRunsModal"));
    if (commitsModal) {
      commitsModal.querySelectorAll("[data-close-github-commits]").forEach(node => node.addEventListener("click", () => this.closeModal("githubCommitsModal")));
    }
    if (runsModal) {
      runsModal.querySelectorAll("[data-close-github-modal]").forEach(node => node.addEventListener("click", () => this.closeModal("githubRunsModal")));
    }
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      ["githubCommitsModal", "githubRunsModal"].forEach(id => {
        const modal = this.element(id);
        if (modal && !modal.hidden) this.closeModal(id);
      });
    });
    await this.initTokenStorage();
    this.restoreCachedRepositories();
    const repository = select?.value || localStorage.getItem(this.storageKey) || this.defaultRepository;
    this.renderCachedData(repository);
  }
};
