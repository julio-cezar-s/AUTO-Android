window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  renderRuns(runs, totalCount = null) {
    this.actionRuns = Array.isArray(runs) ? runs.slice() : [];
    this.actionRunsTotal = Number.isFinite(Number(totalCount)) ? Number(totalCount) : this.actionRuns.length;
    this.actionRunsPage = 1;
    this.actionRunsHasMore = this.actionRuns.length < this.actionRunsTotal && this.actionRuns.length === 10;
    this.filterRuns();
  },
  filterRuns() {
    const list = this.element("githubRuns");
    const search = (this.element("githubRunsSearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const status = this.element("githubRunsStatusFilter")?.value || "all";
    const count = this.element("githubRunsCount");
    const button = this.element("githubRunsLoadMore");
    if (!list) return;
    const filtered = (this.actionRuns || []).filter(run => {
      const text = [run.name, run.display_title, run.head_branch, run.actor?.login, run.run_number, run.event]
        .filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
      return (!search || text.includes(search)) && (status === "all" || run.status === status);
    });
    list.replaceChildren();
    if (!filtered.length) list.textContent = "Nenhuma execução corresponde aos filtros.";
    filtered.forEach(run => {
      const item = document.createElement("article");
      item.className = "github-monitor-item github-action-run";
      const title = document.createElement("strong");
      title.textContent = run.name || run.display_title || "GitHub Actions";
      const meta = document.createElement("span");
      meta.textContent = "#" + run.run_number + " • " + this.statusLabel(run) + " • " + (run.head_branch || "branch não informada") + " • " + this.formatDate(run.updated_at);
      const detail = document.createElement("button");
      detail.type = "button";
      detail.className = "btn-blue";
      detail.textContent = "VER ETAPAS";
      detail.addEventListener("click", () => this.loadRunJobs(run));
      const more = this.createDetailsButton("DETALHES", title.textContent, [
        ["Workflow", run.name || run.display_title],
        ["Número", run.run_number],
        ["Situação", this.statusLabel(run)],
        ["Status técnico", run.status],
        ["Conclusão", run.conclusion],
        ["Evento", run.event],
        ["Branch", run.head_branch],
        ["Commit", run.head_sha],
        ["Autor", run.actor?.login],
        ["Tentativa", run.run_attempt],
        ["Criado em", this.formatDate(run.created_at)],
        ["Iniciado em", this.formatDate(run.run_started_at)],
        ["Atualizado em", this.formatDate(run.updated_at)]
      ], run.html_url);
      const link = document.createElement("a");
      link.href = run.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "ABRIR NO GITHUB";
      item.append(title, meta, detail, more, link);
      list.appendChild(item);
    });
    if (count) count.textContent = "Exibindo " + (this.actionRuns || []).length + " de " + this.actionRunsTotal + " execuções • " + filtered.length + " após filtros";
    if (button) {
      button.hidden = !this.actionRunsHasMore || Boolean(search) || status !== "all";
      button.disabled = Boolean(this.loadingMoreRuns);
      button.textContent = this.loadingMoreRuns ? "CARREGANDO..." : "CARREGAR MAIS EXECUÇÕES";
    }
  },
  async loadMoreRuns() {
    if (this.loadingMoreRuns || !this.actionRunsHasMore) return;
    const repository = this.element("githubRepository")?.value;
    if (!repository) return;
    this.loadingMoreRuns = true;
    this.filterRuns();
    try {
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const nextPage = this.actionRunsPage + 1;
      const data = await this.request("/repos/" + encoded + "/actions/runs?per_page=10&page=" + nextPage);
      const next = Array.isArray(data.workflow_runs) ? data.workflow_runs : [];
      const known = new Set((this.actionRuns || []).map(run => run.id));
      this.actionRuns.push(...next.filter(run => !known.has(run.id)));
      this.actionRunsPage = nextPage;
      this.actionRunsTotal = Number(data.total_count || this.actionRunsTotal);
      this.actionRunsHasMore = this.actionRuns.length < this.actionRunsTotal && next.length === 10;
    } catch (error) {
      const count = this.element("githubRunsCount");
      if (count) count.textContent = "Falha ao carregar mais execuções: " + String(error?.message || error);
    } finally {
      this.loadingMoreRuns = false;
      this.filterRuns();
    }
  },
  async loadRunJobs(run) {
    const panel = this.element("githubRunJobs");
    if (!panel) return;
    panel.hidden = false;
    panel.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = "Etapas • " + (run.name || "GitHub Actions") + " #" + run.run_number;
    panel.appendChild(heading);
    const loading = document.createElement("p");
    loading.textContent = "Consultando etapas da execução...";
    panel.appendChild(loading);
    try {
      const repository = this.element("githubRepository")?.value;
      const encoded = repository.split("/").map(encodeURIComponent).join("/");
      const data = await this.request("/repos/" + encoded + "/actions/runs/" + encodeURIComponent(run.id) + "/jobs?per_page=100");
      panel.replaceChildren(heading);
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      if (!jobs.length) {
        const empty = document.createElement("p");
        empty.textContent = "Nenhuma etapa encontrada para esta execução.";
        panel.appendChild(empty);
      }
      jobs.forEach(job => {
        const card = document.createElement("article");
        card.className = "github-monitor-item github-action-job";
        const name = document.createElement("strong");
        name.textContent = job.name || "Job";
        const meta = document.createElement("span");
        meta.textContent = String(job.status || "status desconhecido").toUpperCase()
          + (job.conclusion ? " • " + String(job.conclusion).toUpperCase() : "")
          + " • " + (job.steps?.length || 0) + " etapas";
        card.append(name, meta);
        (job.steps || []).forEach(step => {
          const line = document.createElement("span");
          line.className = "github-action-step";
          line.textContent = (step.conclusion || step.status || "pendente").toUpperCase() + " • " + step.name;
          card.appendChild(line);
        });
        panel.appendChild(card);
      });
    } catch (error) {
      panel.replaceChildren(heading);
      const message = document.createElement("p");
      message.textContent = "Não foi possível consultar as etapas: " + String(error?.message || error);
      panel.appendChild(message);
    }
    panel.scrollIntoView?.({behavior:"smooth",block:"nearest"});
  }
});
