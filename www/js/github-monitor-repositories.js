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
      ? "Soma calculada sobre todos os repositórios carregados. Seguidores conforme perfil público."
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
    this.renderRepositoryCards(filtered);
    const count = this.element("githubRepositoryFilterCount");
    if (count) {
      const pinned = selectedRepo && !filtered.some(repo => repo.full_name === current);
      count.textContent = filtered.length + " de " + all.length + " repositórios correspondem aos filtros."
        + (pinned ? " O repositório atual foi mantido selecionado fora dos resultados." : "");
    }
  },
  renderRepositoryCards(repositories) {
    const container = this.element("githubRepositoryCards");
    if (!container) return;
    const current = this.element("githubRepository")?.value || "";
    container.replaceChildren();
    const fragment = document.createDocumentFragment();
    (Array.isArray(repositories) ? repositories : []).forEach(repo => {
      const selected = repo.full_name === current;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "github-repository-card" + (selected ? " is-selected" : "");
      card.dataset.repository = repo.full_name;
      card.setAttribute("aria-pressed", String(selected));
      card.setAttribute("aria-label", "Selecionar repositório " + repo.full_name);

      const top = document.createElement("span");
      top.className = "github-repository-card-top";
      const icon = document.createElement("span");
      icon.className = "github-repository-card-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = repo.archived ? "◷" : "⌘";
      const status = document.createElement("span");
      status.className = "github-repository-card-status" + (repo.private ? " is-private" : "");
      status.textContent = repo.archived ? "ARQUIVADO" : (repo.private ? "🔒 PRIVADO" : "● PÚBLICO");
      top.append(icon, status);

      const heading = document.createElement("span");
      heading.className = "github-repository-card-title";
      heading.textContent = repo.name || repo.full_name;
      const owner = document.createElement("span");
      owner.className = "github-repository-card-owner";
      owner.textContent = repo.full_name;
      const description = document.createElement("span");
      description.className = "github-repository-card-description";
      description.textContent = repo.description || "Este repositório ainda não possui descrição.";

      const footer = document.createElement("span");
      footer.className = "github-repository-card-footer";
      const chip = (label, extraClass) => {
        const item = document.createElement("span");
        item.className = "github-repository-card-chip" + (extraClass ? " " + extraClass : "");
        item.textContent = label;
        return item;
      };
      if (repo.language) footer.appendChild(chip("● " + repo.language, "is-language"));
      footer.appendChild(chip("★ " + (Number(repo.stargazers_count) || 0)));
      footer.appendChild(chip("⑂ " + (Number(repo.forks_count) || 0)));
      const meta = document.createElement("span");
      meta.className = "github-repository-card-meta";
      meta.textContent = "Atualizado em " + (repo.updated_at ? this.formatDate(repo.updated_at) : "data indisponível")
        + "  ·  Criado em " + (repo.created_at ? this.formatDate(repo.created_at) : "data indisponível");

      card.append(top, heading, owner, description, footer, meta);
      card.addEventListener("click", () => {
        const select = this.element("githubRepository");
        if (!select) return;
        select.value = repo.full_name;
        this.applyRepositoryFilters();
        this.selectRepository();
      });
      fragment.appendChild(card);
    });
    if (!fragment.childNodes.length) {
      const empty = document.createElement("p");
      empty.className = "github-monitor-note";
      empty.textContent = "Nenhum repositório corresponde aos filtros selecionados.";
      fragment.appendChild(empty);
    }
    container.appendChild(fragment);
  },
  async loadRepositories(forceRefresh = false) {
    const select = this.element("githubRepository");
    const status = this.element("githubMonitorStatus");
    if (!select) return [];
    const previousSelection = select.value || localStorage.getItem(this.storageKey) || this.defaultRepository;
    select.disabled = true;
    const refreshButton = this.element("githubRepositoryRefresh");
    if (refreshButton) {
      refreshButton.disabled = true;
      refreshButton.setAttribute("aria-busy", "true");
      refreshButton.textContent = "ATUALIZANDO...";
    }
    if (status) status.textContent = forceRefresh
      ? "Buscando todos os repositórios diretamente no GitHub..."
      : "Carregando seus repositórios...";
    try {
      const token = this.sessionToken || await this.getToken();
      const base = token
        ? "/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&sort=created&direction=desc&per_page=100"
        : "/users/" + encodeURIComponent(this.owner) + "/repos?type=owner&sort=created&direction=desc&per_page=100";
      const all = [];
      const seen = new Set();
      let page = 1;
      while (page <= 100) {
        const pageRepos = await this.request(base + "&page=" + page, { forceRefresh });
        if (!Array.isArray(pageRepos)) {
          throw new Error("O GitHub retornou uma lista de repositórios inválida.");
        }
        for (const repo of pageRepos) {
          const fullName = String(repo?.full_name || "").trim();
          const key = fullName.toLowerCase() || String(repo?.id || "");
          if (key && !seen.has(key)) {
            seen.add(key);
            all.push(repo);
          }
        }
        if (pageRepos.length < 100) break;
        page += 1;
      }
      if (page > 100) {
        throw new Error("A lista ultrapassou o limite seguro de 10.000 repositórios por atualização.");
      }

      all.sort((left, right) => {
        const leftDate = Date.parse(left.created_at || "") || 0;
        const rightDate = Date.parse(right.created_at || "") || 0;
        return rightDate - leftDate || String(left.full_name || "").localeCompare(String(right.full_name || ""), "pt-BR");
      });

      if (!all.length) {
        this.repositoryCatalog = [];
        const cards = this.element("githubRepositoryCards");
        if (cards) {
          const empty = document.createElement("p");
          empty.className = "github-monitor-note";
          empty.textContent = "Nenhum repositório foi encontrado para esta conta ou credencial.";
          cards.replaceChildren(empty);
        }
        if (status) status.textContent = "Consulta concluída: nenhum repositório encontrado.";
        return [];
      }

      const selectedRepository = all.some(repo =>
        String(repo.full_name || "").toLowerCase() === String(previousSelection).toLowerCase()
      ) ? previousSelection : all[0].full_name;
      this.setRepositoryCatalog(all, selectedRepository);
      localStorage.setItem(this.storageKey, selectedRepository);
      if (status) {
        status.textContent = all.length.toLocaleString("pt-BR")
          + " repositórios encontrados. Lista completa atualizada; os mais novos aparecem primeiro.";
      }
      return all;
    } catch (error) {
      if (status) status.textContent = "Não foi possível atualizar a lista: " + (error.message || error);
      throw error;
    } finally {
      select.disabled = false;
      if (refreshButton) {
        refreshButton.disabled = false;
        refreshButton.removeAttribute("aria-busy");
        refreshButton.textContent = "ATUALIZAR LISTA DE REPOSITÓRIOS";
      }
    }
  },
  async refreshRepositoryList() {
    try {
      return await this.loadRepositories(true);
    } catch (_) {
      return [];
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
