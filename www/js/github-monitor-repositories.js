window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  renderAccountStats(repositories, profile) {
    const list = Array.isArray(repositories) ? repositories : [];
    const totalStars = list.reduce((sum, repo) => sum + (Number(repo.stargazers_count) || 0), 0);
    const totalForks = list.reduce((sum, repo) => sum + (Number(repo.forks_count) || 0), 0);
    this.setText("githubStatRepos", list.length.toLocaleString("pt-BR"));
    this.setText("githubStatStars", totalStars.toLocaleString("pt-BR"));
    this.setText("githubStatForks", totalForks.toLocaleString("pt-BR"));
    this.setText("githubStatFollowers", profile && Number.isFinite(Number(profile.followers))
      ? Number(profile.followers).toLocaleString("pt-BR") : "—");
    this.setText("githubStatsNote", list.length
      ? "Soma calculada sobre os repositórios retornados nesta consulta (até 100). Seguidores conforme perfil público."
      : "Não foi possível listar repositórios. Toque em ATUALIZAR GITHUB para tentar novamente.");
  },
  async loadRepositories() {
    const select = this.element("githubRepository");
    const status = this.element("githubMonitorStatus");
    if (!select) return;
    select.disabled = true;
    if (status) status.textContent = "Carregando seus repositórios...";
    try {
      const token = this.sessionToken || await this.getToken();
      const endpoint = token
        ? "/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&sort=updated&per_page=100"
        : "/users/" + encodeURIComponent(this.owner) + "/repos?type=owner&sort=updated&per_page=100";
      const repos = await this.request(endpoint);
      const saved = localStorage.getItem(this.storageKey) || this.defaultRepository;
      select.replaceChildren();
      repos.forEach(repo => {
        const option = document.createElement("option");
        option.value = repo.full_name;
        option.textContent = repo.name + (repo.private ? " 🔒" : "") + (repo.archived ? " (arquivado)" : "");
        select.appendChild(option);
      });
      if (!repos.length) {
        throw new Error(token
          ? "Nenhum repositório acessível por este token. Verifique o acesso aos repositórios e Metadata: Read."
          : "Nenhum repositório público encontrado nesta conta.");
      }
      select.value = repos.some(repo => repo.full_name.toLowerCase() === saved.toLowerCase()) ? saved : repos[0].full_name;
      localStorage.setItem(this.storageKey, select.value);
      if (status) status.textContent = repos.length + " repositórios encontrados. Escolha um projeto.";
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
        option.textContent = repo.name + (repo.private ? " 🔒" : "") + (repo.archived ? " (arquivado)" : "");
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
      this.currentRepositoryDetails = details;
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
  }
});
