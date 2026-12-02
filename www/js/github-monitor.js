window.AUTO = window.AUTO || {};

window.AUTO.githubMonitor = {
  initialized: false,
  storageKey: "auto.githubMonitor.repository.v1",
  defaultRepository: "julio-cezar-s/AUTO-Android",

  normalizeRepository(value) {
    const text = String(value || "").trim().replace(/^https?:\\/\\/github\\.com\\//i, "").replace(/\\.git$/i, "").replace(/^\\/+|\\/+$/g, "");
    if (!/^[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+$/.test(text)) return null;
    return text;
  },

  element(id) {
    return document.getElementById(id);
  },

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
    if (response.status === 404) {
      throw new Error("Repositório não encontrado ou privado. Esta versão consulta repositórios públicos, sem token.");
    }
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
      list.textContent = "Nenhuma compilação encontrada neste repositório.";
      return;
    }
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
    if (!releases.length) {
      list.textContent = "Nenhuma publicação encontrada.";
      return;
    }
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

  async refresh() {
    const input = this.element("githubRepository");
    const button = this.element("githubRefresh");
    const status = this.element("githubMonitorStatus");
    const repository = this.normalizeRepository(input?.value || this.defaultRepository);
    if (!repository) {
      if (status) status.textContent = "Informe no formato usuario/repositorio.";
      return null;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "CONSULTANDO...";
    }
    if (status) status.textContent = "Consultando informações públicas do GitHub...";
    try {
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const [details, runs, releases, commits] = await Promise.all([
        this.request("/repos/" + encoded),
        this.request("/repos/" + encoded + "/actions/runs?per_page=5"),
        this.request("/repos/" + encoded + "/releases?per_page=3"),
        this.request("/repos/" + encoded + "/commits?per_page=1")
      ]);

      if (input) input.value = repository;
      try { localStorage.setItem(this.storageKey, repository); } catch (_) {}

      this.setText("githubRepoName", details.full_name || repository);
      this.setText("githubRepoDescription", details.description || "Sem descrição cadastrada.");
      this.setText("githubRepoBranch", "Branch principal: " + (details.default_branch || "não informada"));
      this.setText("githubRepoVisibility", details.private ? "Privado" : "Público");
      this.setText("githubRepoStars", String(details.stargazers_count ?? "—"));
      this.setText("githubRepoUpdated", "Atualizado: " + this.formatDate(details.updated_at));
      const latestCommit = commits[0];
      this.setText("githubRepoCommit", latestCommit
        ? "Último commit: " + String(latestCommit.commit?.message || "").split("\\n")[0] + " • " + this.formatDate(latestCommit.commit?.author?.date)
        : "Último commit indisponível");

      this.renderRuns(Array.isArray(runs.workflow_runs) ? runs.workflow_runs : []);
      this.renderReleases(Array.isArray(releases) ? releases : []);
      if (status) status.textContent = "Consulta concluída • dados públicos do GitHub • atualização manual";
      window.AUTO.logs?.add("Monitoramento GitHub atualizado: " + repository);
      return { repository, details, runs: runs.workflow_runs || [], releases };
    } catch (error) {
      const message = String(error?.message || "Não foi possível consultar o GitHub.");
      if (status) status.textContent = message;
      window.AUTO.logs?.add("Falha no monitoramento GitHub: " + message, "error");
      return null;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "ATUALIZAR GITHUB";
      }
    }
  },

  init() {
    if (this.initialized) return;
    this.initialized = true;
    const input = this.element("githubRepository");
    const button = this.element("githubRefresh");
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (input) input.value = this.normalizeRepository(saved) || this.defaultRepository;
    } catch (_) {
      if (input) input.value = this.defaultRepository;
    }
    if (button) button.addEventListener("click", () => this.refresh());
    this.setText("githubMonitorStatus", "Pronto para consultar um repositório público.");
  }
};
