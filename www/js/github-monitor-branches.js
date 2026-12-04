window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async loadBranchCatalog(force = false) {
    const repository = this.element("githubRepository")?.value;
    const list = this.element("githubBranchesList");
    const status = this.element("githubBranchesStatus");
    const search = this.element("githubBranchSearch");
    if (!repository || !list) return;
    if (this.loadingBranchCatalog) return;
    if (!force && this.branchCatalogRepository === repository && Array.isArray(this.branchCatalog)) {
      this.renderBranchCatalog();
      return;
    }
    this.loadingBranchCatalog = true;
    list.textContent = "Carregando branches...";
    if (status) status.textContent = "Consultando branches do repositório...";
    try {
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const [branches, details] = await Promise.all([
        this.request("/repos/" + encoded + "/branches?per_page=100"),
        this.request("/repos/" + encoded).catch(() => this.currentRepositoryDetails || null)
      ]);
      if (!Array.isArray(branches)) throw new Error("Resposta inválida ao consultar branches.");
      this.branchCatalog = branches.map(branch => ({
        name: String(branch.name || ""),
        protected: Boolean(branch.protected),
        sha: String(branch.commit?.sha || "")
      })).filter(branch => branch.name);
      this.branchCatalogRepository = repository;
      this.branchDefaultName = details?.default_branch || "";
      this.renderBranchCatalog();
      if (status) status.textContent = this.branchCatalog.length + " branches encontradas • " + repository
        + (this.branchCatalog.length === 100 ? " • limite de 100 nesta consulta" : "");
    } catch (error) {
      list.textContent = "Não foi possível carregar as branches. " + String(error?.message || error);
      if (status) status.textContent = "Falha na consulta. Verifique a conexão e tente novamente.";
    } finally {
      this.loadingBranchCatalog = false;
    }
  },
  renderBranchCatalog() {
    const list = this.element("githubBranchesList");
    const search = (this.element("githubBranchSearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    if (!list) return;
    const branches = (this.branchCatalog || []).filter(branch => branch.name.toLocaleLowerCase("pt-BR").includes(search));
    list.replaceChildren();
    if (!branches.length) {
      list.textContent = search ? "Nenhuma branch corresponde à pesquisa." : "Nenhuma branch encontrada.";
      return;
    }
    const fragment = document.createDocumentFragment();
    branches.forEach(branch => {
      const card = document.createElement("article");
      card.className = "github-monitor-item github-branch-item";
      const heading = document.createElement("strong");
      heading.textContent = branch.name;
      card.appendChild(heading);
      const meta = document.createElement("span");
      const labels = [];
      if (branch.name === this.branchDefaultName) labels.push("Branch padrão");
      if (branch.protected) labels.push("Protegida");
      if (!labels.length) labels.push("Branch comum");
      meta.textContent = labels.join(" • ") + (branch.sha ? " • " + branch.sha.slice(0, 7) : "");
      card.appendChild(meta);
      const actions = document.createElement("div");
      actions.className = "github-branch-actions";
      const history = document.createElement("button");
      history.type = "button";
      history.className = "btn-blue";
      history.textContent = "VER COMMITS";
      history.addEventListener("click", () => this.openBranchHistory(branch.name));
      actions.appendChild(history);
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "btn-blue";
      copy.textContent = "COPIAR NOME";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(branch.name);
          if (this.element("githubBranchesStatus")) this.element("githubBranchesStatus").textContent = "Nome da branch copiado: " + branch.name;
        } catch (_) {
          if (this.element("githubBranchesStatus")) this.element("githubBranchesStatus").textContent = "Não foi possível copiar neste dispositivo.";
        }
      });
      actions.appendChild(copy);
      card.appendChild(actions);
      fragment.appendChild(card);
    });
    list.appendChild(fragment);
  },
  async openBranches() {
    const repository = this.element("githubRepository")?.value;
    if (!repository) return;
    this.openModal("githubBranchesModal");
    await this.loadBranchCatalog(false);
  },
  async openBranchHistory(branchName) {
    const branchSelect = this.element("githubBranch");
    if (!branchSelect || !branchName) return;
    const repository = this.element("githubRepository")?.value;
    if (this.branchesRepository !== repository) {
      await this.loadBranches(repository, branchName);
    } else {
      branchSelect.value = branchName;
    }
    if (branchSelect.value !== branchName) {
      const option = document.createElement("option");
      option.value = branchName;
      option.textContent = branchName;
      branchSelect.appendChild(option);
      branchSelect.value = branchName;
    }
    localStorage.setItem(this.branchStorageKey, branchName);
    this.closeModal("githubBranchesModal");
    this.openModal("githubCommitsModal");
    await this.loadCommits(1);
  }
});
