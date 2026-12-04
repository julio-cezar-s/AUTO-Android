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
  setRepositoryCatalog(repositories, preferredRepository) {
    this.repositoryCatalog = Array.isArray(repositories) ? repositories.slice() : [];
    const languageSelect = this.element("githubRepositoryLanguage");
    if (languageSelect) {
      const selectedLanguage = languageSelect.value;
      const languages = [...new Set(this.repositoryCatalog.map(repo => repo.language || "").filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
      languageSelect.replaceChildren();
      const all = document.createElement("option");
      all.value = "";
      all.textContent = "Todas as linguagens";
      languageSelect.appendChild(all);
      languages.forEach(language => {
        const option = document.createElement("option");
        option.value = language;
        option.textContent = language;
        languageSelect.appendChild(option);
      });
      languageSelect.value = languages.includes(selectedLanguage) ? selectedLanguage : "";
    }
    const select = this.element("githubRepository");
    const saved = preferredRepository || localStorage.getItem(this.storageKey) || this.defaultRepository;
    if (select) {
      select.replaceChildren();
      this.repositoryCatalog.forEach(repo => {
        const option = document.createElement("option");
        option.value = repo.full_name;
        option.textContent = repo.name + (repo.private ? " 🔒" : "") + (repo.archived ? " (arquivado)" : "");
        select.appendChild(option);
      });
      if (!this.repositoryCatalog.some(repo => repo.full_name.toLowerCase() === saved.toLowerCase())) {
        const option = document.createElement("option");
        option.value = saved;
        option.textContent = this.repositoryName(saved) + " (selecionado)";
        select.appendChild(option);
      }
      select.value = saved;
    }
    this.applyRepositoryFilters();
  },
  applyRepositoryFilters() {
    const select = this.element("githubRepository");
    if (!select) return;
    const search = (this.element("githubRepositorySearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const language = this.element("githubRepositoryLanguage")?.value || "";
    const visibility = this.element("githubRepositoryVisibility")?.value || "all";
    const state = this.element("githubRepositoryState")?.value || "all";
    const current = select.value;
    const currentOption = Array.from(select.options).find(option => option.value === current);
    const all = this.repositoryCatalog || [];
    const filtered = all.filter(repo => {
      const searchable = [repo.name, repo.full_name, repo.description].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
      if (search && !searchable.includes(search)) return false;
      if (language && (repo.language || "") !== language) return false;
      if (visibility === "public" && repo.private) return false;
      if (visibility === "private" && !repo.private) return false;
      if (state === "active" && repo.archived) return false;
      if (state === "archived" && !repo.archived) return false;
      return true;
    });
    select.replaceChildren();
    const selectedRepo = all.find(repo => repo.full_name === current);
    if ((selectedRepo || currentOption) && !filtered.some(repo => repo.full_name === current)) {
      const pinned = document.createElement("option");
      pinned.value = current;
      pinned.textContent = selectedRepo
        ? selectedRepo.name + " (selecionado • fora dos filtros)"
        : currentOption.textContent + " (selecionado)";
      select.appendChild(pinned);
    }
    filtered.forEach(repo => {
      const option = document.createElement("option");
      option.value = repo.full_name;
      option.textContent = repo.name + (repo.private ? " 🔒" : "") + (repo.archived ? " (arquivado)" : "");
      select.appendChild(option);
    });
    if (!select.options.length) {
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "Nenhum repositório corresponde aos filtros";
      select.appendChild(empty);
      select.disabled = true;
    } else {
      select.disabled = false;
      select.value = current && Array.from(select.options).some(option => option.value === current)
        ? current : select.options[0].value;
    }
    const count = this.element("githubRepositoryFilterCount");
    if (count) {
      const pinned = selectedRepo && !filtered.some(repo => repo.full_name === current);
      count.textContent = filtered.length + " de " + all.length + " repositórios correspondem aos filtros."
        + (pinned ? " O repositório atual foi mantido selecionado fora dos resultados." : "");
    }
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
      if (!repos.length) {
        throw new Error(token
          ? "Nenhum repositório acessível por este token. Verifique o acesso aos repositórios e Metadata: Read."
          : "Nenhum repositório público encontrado nesta conta.");
      }
      const selectedRepository = repos.some(repo => repo.full_name.toLowerCase() === saved.toLowerCase()) ? saved : repos[0].full_name;
      this.setRepositoryCatalog(repos, selectedRepository);
      localStorage.setItem(this.storageKey, selectedRepository);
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
    this.setRepositoryCatalog(Array.isArray(cached?.data) ? cached.data : [], saved);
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
