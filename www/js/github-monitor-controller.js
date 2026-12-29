window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async refresh() {
    const select = this.element("githubRepository");
    const branch = localStorage.getItem(this.branchStorageKey) || "";
    const button = this.element("githubRefresh");
    const repositoryRefreshButton = this.element("githubRepositoryRefresh");
    const status = this.element("githubMonitorStatus");
    if (!select?.value) { if (status) status.textContent = "Escolha um repositório."; return null; }
    if (button) { button.disabled = true; button.textContent = "CONSULTANDO..."; }
    this.cacheWarnings = [];
    if (status) status.textContent = "Consultando resumo, compilações e publicações...";
    try {
      let repositories = [];
      try { repositories = await this.loadRepositories(); } catch (_) {}
      const repository = select.value || this.defaultRepository;
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const [details, runs, releases, profile] = await Promise.all([
        this.request("/repos/" + encoded),
        this.request("/repos/" + encoded + "/actions/runs?per_page=10&page=1"),
        this.request("/repos/" + encoded + "/releases?per_page=3"),
        this.request("/users/" + encodeURIComponent(this.owner)).catch(() => null)
      ]);
      this.renderAccountStats(repositories, profile);
      this.currentRepositoryDetails = details;
      localStorage.setItem(this.storageKey, repository);
      if (branch) localStorage.setItem(this.branchStorageKey, branch);
      this.setText("githubRepoName", details.full_name || repository);
      this.setText("githubRepoDescription", details.description || "Sem descrição cadastrada.");
      this.setText("githubRepoBranch", "Branch principal: " + (details.default_branch || "não informada"));
      this.setText("githubRepoVisibility", details.private ? "Privado" : "Público");
      this.setText("githubRepoStars", String(details.stargazers_count ?? "—") + " estrelas");
      this.setText("githubRepoUpdated", "Atualizado: " + this.formatDate(details.updated_at));
      this.renderRuns(Array.isArray(runs.workflow_runs) ? runs.workflow_runs : [], runs.total_count);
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
    const repositoryRefreshButton = this.element("githubRepositoryRefresh");
    const openButton = this.element("githubOpenCommits");
    const openBranchesButton = this.element("githubOpenBranches");
    const closeBranchesButton = this.element("githubCloseBranches");
    const branchesRefreshButton = this.element("githubBranchesRefresh");
    const branchSearchInput = this.element("githubBranchSearch");
    const branchesModal = this.element("githubBranchesModal");
    const closeButton = this.element("githubCloseCommits");
    const commitsModal = this.element("githubCommitsModal");
    const openRunsButton = this.element("githubOpenRuns");
    const closeRunsButton = this.element("githubCloseRuns");
    const runsModal = this.element("githubRunsModal");
    const runsSearch = this.element("githubRunsSearch");
    const runsStatusFilter = this.element("githubRunsStatusFilter");
    const runsLoadMore = this.element("githubRunsLoadMore");
    const openRepoDetailsButton = this.element("githubOpenRepoDetails");
    const closeDetailsButton = this.element("githubCloseDetails");
    const detailsModal = this.element("githubDetailsModal");
    const tokenInput = this.element("githubToken");
    const tokenButton = this.element("githubSaveToken");
    const tokenRemoveButton = this.element("githubRemoveToken");
    if (select) select.addEventListener("change", () => this.selectRepository());
    const createRepositoryForm = this.element("githubCreateRepositoryForm");
    if (createRepositoryForm) createRepositoryForm.addEventListener("submit", async event => {
      event.preventDefault();
      const nameInput = this.element("githubNewRepositoryName");
      const descriptionInput = this.element("githubNewRepositoryDescription");
      const visibilityInput = this.element("githubNewRepositoryVisibility");
      const readmeInput = this.element("githubNewRepositoryReadme");
      const submitButton = this.element("githubCreateRepositorySubmit");
      const status = this.element("githubCreateRepositoryStatus");
      const name = nameInput?.value.trim() || "";
      const description = descriptionInput?.value.trim() || "";
      const isPrivate = visibilityInput?.value !== "public";
      const initializeReadme = Boolean(readmeInput?.checked);
      if (!name) {
        if (status) status.textContent = "Informe o nome do repositório.";
        nameInput?.focus();
        return;
      }
      const visibilityLabel = isPrivate ? "privado" : "público";
      const confirmation = "Criar o repositório \"" + name + "\" como " + visibilityLabel +
        (initializeReadme ? ", inicializado com README" : "") + "?";
      if (!window.confirm(confirmation)) return;
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "CRIANDO...";
      }
      if (status) status.textContent = "Enviando solicitação ao GitHub...";
      try {
        const created = await this.createRepository({ name, description, isPrivate, initializeReadme });
        if (status) {
          status.replaceChildren(document.createTextNode("Repositório criado: " + created.full_name + " "));
          const link = document.createElement("a");
          link.href = created.html_url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "ABRIR NO GITHUB";
          status.appendChild(link);
        }
        createRepositoryForm.reset();
        localStorage.setItem(this.storageKey, created.full_name);
        await this.loadRepositories(true);
        window.AUTO.logs?.add("Repositório GitHub criado e lista atualizada: " + created.full_name);
      } catch (error) {
        if (status) status.textContent = String(error?.message || "Não foi possível criar o repositório.");
      } finally {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = "CRIAR REPOSITÓRIO";
        }
      }
    });
    const repositorySearch = this.element("githubRepositorySearch");
    const repositoryLanguage = this.element("githubRepositoryLanguage");
    const repositoryVisibility = this.element("githubRepositoryVisibility");
    const repositoryState = this.element("githubRepositoryState");
    const clearRepositoryFilters = this.element("githubRepositoryFiltersClear");
    if (repositorySearch) repositorySearch.addEventListener("input", () => this.applyRepositoryFilters());
    [repositoryLanguage, repositoryVisibility, repositoryState].forEach(control => {
      if (control) control.addEventListener("change", () => this.applyRepositoryFilters());
    });
    if (clearRepositoryFilters) clearRepositoryFilters.addEventListener("click", () => {
      if (repositorySearch) repositorySearch.value = "";
      if (repositoryLanguage) repositoryLanguage.value = "";
      if (repositoryVisibility) repositoryVisibility.value = "all";
      if (repositoryState) repositoryState.value = "all";
      this.applyRepositoryFilters();
    });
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
      } catch (error) {
        const rawMessage = String(error?.message || "Erro desconhecido ao salvar.");
        const safeMessage = rawMessage
          .replace(/github_pat_[A-Za-z0-9_]+/g, "[token ocultado]")
          .replace(/gh[pousr]_[A-Za-z0-9]+/g, "[token ocultado]")
          .slice(0, 180);
        this.setText("githubTokenStatus", "Falha ao salvar: " + safeMessage + " O token anterior foi preservado.");
        window.AUTO.logs?.add("Falha ao salvar token GitHub: " + safeMessage, "error");
      } finally {
        tokenButton.disabled = false;
      }
    });
    if (tokenRemoveButton) tokenRemoveButton.addEventListener("click", () => this.removeToken());
    if (branch) branch.addEventListener("change", () => this.selectBranch());
    const commitSearch = this.element("githubCommitSearch");
    const loadMoreCommits = this.element("githubCommitsLoadMore");
    if (commitSearch) commitSearch.addEventListener("input", () => this.filterCommits());
    if (loadMoreCommits) loadMoreCommits.addEventListener("click", () => this.loadMoreCommits());
    if (button) button.addEventListener("click", () => this.refresh());
    if (repositoryRefreshButton) repositoryRefreshButton.addEventListener("click", () => this.refreshRepositoryList());
    if (openButton) openButton.addEventListener("click", () => this.openCommits());
    if (openBranchesButton) openBranchesButton.addEventListener("click", () => this.openBranches());
    if (closeBranchesButton) closeBranchesButton.addEventListener("click", () => this.closeModal("githubBranchesModal"));
    if (branchesRefreshButton) branchesRefreshButton.addEventListener("click", () => this.loadBranchCatalog(true));
    if (branchSearchInput) branchSearchInput.addEventListener("input", () => this.renderBranchCatalog());
    if (closeButton) closeButton.addEventListener("click", () => this.closeModal("githubCommitsModal"));
    if (openRunsButton) openRunsButton.addEventListener("click", () => this.openRuns());
    if (runsSearch) runsSearch.addEventListener("input", () => this.filterRuns());
    if (runsStatusFilter) runsStatusFilter.addEventListener("change", () => this.filterRuns());
    if (runsLoadMore) runsLoadMore.addEventListener("click", () => this.loadMoreRuns());
    if (closeRunsButton) closeRunsButton.addEventListener("click", () => this.closeModal("githubRunsModal"));
    if (openRepoDetailsButton) openRepoDetailsButton.addEventListener("click", () => {
      const repo = this.currentRepositoryDetails;
      if (!repo) {
        this.showDetails("Detalhes do repositório", [["Informação", "Atualize o GitHub para carregar os detalhes completos."]]);
        return;
      }
      this.showDetails("Detalhes • " + (repo.full_name || "Repositório"), [
        ["Nome completo", repo.full_name],
        ["Descrição", repo.description],
        ["Visibilidade", repo.private ? "Privado" : "Público"],
        ["Branch principal", repo.default_branch],
        ["Linguagem principal", repo.language],
        ["Estrelas", repo.stargazers_count],
        ["Forks", repo.forks_count],
        ["Observadores", repo.subscribers_count],
        ["Issues abertas", repo.open_issues_count],
        ["Tamanho", Number.isFinite(Number(repo.size)) ? Number(repo.size) + " KB" : null],
        ["Criado em", this.formatDate(repo.created_at)],
        ["Atualizado em", this.formatDate(repo.updated_at)],
        ["Último push", this.formatDate(repo.pushed_at)],
        ["Licença", repo.license?.name],
        ["URL GitHub", repo.html_url]
      ], repo.html_url);
    });
    if (closeDetailsButton) closeDetailsButton.addEventListener("click", () => this.closeModal("githubDetailsModal"));
    if (branchesModal) {
      branchesModal.querySelectorAll("[data-close-github-branches]").forEach(node => node.addEventListener("click", () => this.closeModal("githubBranchesModal")));
    }
    if (commitsModal) {
      commitsModal.querySelectorAll("[data-close-github-commits]").forEach(node => node.addEventListener("click", () => this.closeModal("githubCommitsModal")));
    }
    if (runsModal) {
      runsModal.querySelectorAll("[data-close-github-modal]").forEach(node => node.addEventListener("click", () => this.closeModal("githubRunsModal")));
    }
    if (detailsModal) {
      detailsModal.querySelectorAll("[data-close-github-details]").forEach(node => node.addEventListener("click", () => this.closeModal("githubDetailsModal")));
    }
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      ["githubBranchesModal", "githubCommitsModal", "githubRunsModal", "githubDetailsModal"].forEach(id => {
        const modal = this.element(id);
        if (modal && !modal.hidden) this.closeModal(id);
      });
    });
    await this.initTokenStorage();
    this.restoreCachedRepositories();
    const repository = select?.value || localStorage.getItem(this.storageKey) || this.defaultRepository;
    this.renderCachedData(repository);
  }
});
