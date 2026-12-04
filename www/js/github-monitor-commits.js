window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async loadCommits(page = 1) {
    const repository = this.element("githubRepository")?.value;
    const branch = this.element("githubBranch")?.value;
    const list = this.element("githubCommits");
    const status = this.element("githubCommitsStatus");
    const moreButton = this.element("githubCommitsLoadMore");
    if (!repository || !branch || !list || this.loadingCommits) return;
    const context = repository + "@" + branch;
    if (page === 1) {
      this.commitHistory = [];
      this.commitPage = 0;
      this.hasMoreCommits = false;
      this.commitContext = context;
      list.textContent = "Carregando commits...";
    } else if (this.commitContext !== context) {
      return;
    }
    this.loadingCommits = true;
    if (moreButton) moreButton.disabled = true;
    if (status) status.textContent = page === 1 ? "Consultando os commits mais recentes..." : "Carregando mais commits...";
    try {
      this.cacheWarnings = [];
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const result = await this.request("/repos/" + encoded + "/commits?sha=" + encodeURIComponent(branch) + "&per_page=20&page=" + page);
      const batch = Array.isArray(result) ? result : [];
      this.commitHistory = page === 1 ? batch : this.commitHistory.concat(batch);
      this.commitPage = page;
      this.hasMoreCommits = batch.length === 20;
      this.renderCommits(this.commitHistory);
      if (status) status.textContent = this.cacheWarnings[0] || (this.commitHistory.length + " commits carregados • " + branch);
      if (moreButton) moreButton.hidden = !this.hasMoreCommits;
    } catch (error) {
      if (page === 1) list.textContent = "Não foi possível carregar os commits: " + (error.message || error);
      if (status) status.textContent = "Falha na consulta. Você pode tentar novamente.";
      if (moreButton) moreButton.hidden = page === 1 || !this.commitHistory?.length;
    } finally {
      this.loadingCommits = false;
      if (moreButton) moreButton.disabled = false;
    }
  },
  async loadMoreCommits() {
    if (!this.hasMoreCommits || this.loadingCommits) return;
    await this.loadCommits((this.commitPage || 1) + 1);
  },
  filterCommits() {
    this.renderCommits(this.commitHistory || []);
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
    const anotherOpen = ["githubBranchesModal", "githubCommitsModal", "githubRunsModal", "githubDetailsModal"].some(modalId => {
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
  }
});
