window.AUTO = window.AUTO || {};

window.AUTO.githubMonitor = {
  initialized: false,
  storageKey: "auto.githubMonitor.repository.v1",
  branchStorageKey: "auto.githubMonitor.branch.v1",
  owner: "julio-cezar-s",
  defaultRepository: "julio-cezar-s/AUTO-Android",
  branchesRepository: null,

  element(id) { return document.getElementById(id); },
  setText(id, value) {
    const node = this.element(id);
    if (node) node.textContent = value;
  },
  async request(path) {
    const response = await fetch("https://api.github.com" + path, {
      headers: { "Accept": "application/vnd.github+json" },
      cache: "no-store"
    });
    if (response.status === 403) {
      const reset = response.headers.get("X-RateLimit-Reset");
      const when = reset ? new Date(Number(reset) * 1000).toLocaleTimeString("pt-BR") : "";
      throw new Error("Limite temporário de consultas públicas do GitHub atingido." + (when ? " Tente novamente após " + when + "." : ""));
    }
    if (response.status === 404) throw new Error("Repositório ou branch não encontrado. Repositórios privados exigem autenticação.");
    if (!response.ok) throw new Error("GitHub respondeu com HTTP " + response.status + ".");
    return response.json();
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
      select.value = repos.some(repo => repo.full_name.toLowerCase() === saved.toLowerCase()) ? saved : (repos[0].full_name);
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
    if (!runs.length) { list.textContent = "Nenhuma compilação encontrada nesta branch."; return; }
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
    commits.forEach(commit => {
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
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const commits = await this.request("/repos/" + encoded + "/commits?sha=" + encodeURIComponent(branch) + "&per_page=10");
      this.renderCommits(Array.isArray(commits) ? commits : []);
      if (status) status.textContent = commits.length + " commits recentes • " + branch;
    } catch (error) {
      list.textContent = "Não foi possível carregar os commits: " + (error.message || error);
      if (status) status.textContent = "Falha na consulta.";
    }
  },
  async openCommits() {
    const modal = this.element("githubCommitsModal");
    const repository = this.element("githubRepository")?.value;
    if (!modal || !repository) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("github-modal-open");
    const list = this.element("githubCommits");
    if (list) list.textContent = "Carregando branches...";
    try {
      if (this.branchesRepository !== repository) await this.loadBranches(repository, null);
      await this.loadCommits();
    } catch (_) {
      if (list) list.textContent = "Não foi possível carregar as branches. Verifique a conexão e tente novamente.";
    }
  },
  closeCommits() {
    const modal = this.element("githubCommitsModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("github-modal-open");
  },
  async refresh() {
    const select = this.element("githubRepository");
    const branch = localStorage.getItem(this.branchStorageKey) || "";
    const button = this.element("githubRefresh");
    const status = this.element("githubMonitorStatus");
    const repository = select?.value;
    if (!repository) { if (status) status.textContent = "Escolha um repositório."; return null; }
    if (button) { button.disabled = true; button.textContent = "CONSULTANDO..."; }
    if (status) status.textContent = "Consultando resumo, compilações e publicações...";
    try {
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const branchQuery = "";
      const [details, runs, releases] = await Promise.all([
        this.request("/repos/" + encoded),
        this.request("/repos/" + encoded + "/actions/runs?per_page=5" + branchQuery),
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
      if (status) status.textContent = "Consulta concluída • " + repository;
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
    await this.refresh();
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
    const modal = this.element("githubCommitsModal");
    if (select) select.addEventListener("change", () => this.selectRepository());
    if (branch) branch.addEventListener("change", () => this.selectBranch());
    if (button) button.addEventListener("click", () => this.refresh());
    if (openButton) openButton.addEventListener("click", () => this.openCommits());
    if (closeButton) closeButton.addEventListener("click", () => this.closeCommits());
    if (modal) {
      modal.querySelectorAll("[data-close-github-commits]").forEach(node => node.addEventListener("click", () => this.closeCommits()));
      document.addEventListener("keydown", event => { if (event.key === "Escape" && !modal.hidden) this.closeCommits(); });
    }
    try {
      await this.loadRepositories();
      const repository = select?.value || this.defaultRepository;
      await this.refresh();
    } catch (_) {}
  }
};
