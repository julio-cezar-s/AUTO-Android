window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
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
    const anotherOpen = ["githubCommitsModal", "githubRunsModal", "githubDetailsModal"].some(modalId => {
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
