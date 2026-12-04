window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  showDetails(title, entries, url) {
    const modal = this.element("githubDetailsModal");
    const heading = this.element("githubDetailsTitle");
    const content = this.element("githubDetailsContent");
    if (!modal || !content) return;
    if (heading) heading.textContent = String(title || "Detalhes");
    content.replaceChildren();
    const rows = Array.isArray(entries) ? entries : [];
    rows.forEach(([label, value]) => {
      if (value === null || value === undefined || value === "") return;
      const row = document.createElement("div");
      row.className = "github-details-row";
      const term = document.createElement("strong");
      term.textContent = String(label);
      const description = document.createElement("span");
      description.textContent = String(value);
      row.append(term, description);
      content.appendChild(row);
    });
    if (!content.childElementCount) content.textContent = "Não há informações adicionais disponíveis.";
    if (typeof url === "string" && /^https:\/\/github\.com\//i.test(url)) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "ABRIR NO GITHUB";
      link.className = "github-details-external";
      content.appendChild(link);
    }
    this.openModal("githubDetailsModal");
  },
  createDetailsButton(label, title, entries, url) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-blue github-item-details";
    button.textContent = label || "VER DETALHES";
    button.addEventListener("click", () => this.showDetails(title, entries, url));
    return button;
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
      list.textContent = "Nenhuma compilação encontrada.";
      this.setText("githubLastBuild", "Última compilação: —");
      return;
    }
    const latest = runs[0];
    this.setText("githubLastBuild", "Última compilação: #" + latest.run_number + " • " + this.statusLabel(latest) + " • " + this.formatDate(latest.updated_at));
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
      const detailButton = this.createDetailsButton("VER DETALHES", title.textContent, [
        ["Workflow", run.name || run.display_title],
        ["Número", run.run_number],
        ["Status", this.statusLabel(run)],
        ["Evento", run.event],
        ["Branch", run.head_branch],
        ["Commit", run.head_sha],
        ["Autor", run.actor?.login],
        ["Criado em", this.formatDate(run.created_at)],
        ["Atualizado em", this.formatDate(run.updated_at)],
        ["Conclusão", run.conclusion]
      ], run.html_url);
      item.append(title, details, link, detailButton);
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
      const detailButton = this.createDetailsButton("VER DETALHES", title.textContent, [
        ["Tag", release.tag_name],
        ["Autor", release.author?.login],
        ["Rascunho", release.draft ? "Sim" : "Não"],
        ["Pré-lançamento", release.prerelease ? "Sim" : "Não"],
        ["Criada em", this.formatDate(release.created_at)],
        ["Publicada em", this.formatDate(release.published_at)],
        ["Descrição", String(release.body || "Sem descrição.").slice(0, 1800)]
      ], release.html_url);
      item.append(title, details, link, detailButton);
      list.appendChild(item);
    });
  },
  renderCommits(commits) {
    const list = this.element("githubCommits");
    if (!list) return;
    list.replaceChildren();
    const query = (this.element("githubCommitSearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const filtered = (Array.isArray(commits) ? commits : []).filter(commit => {
      if (!query) return true;
      const searchable = [
        commit.commit?.message,
        commit.commit?.author?.name,
        commit.commit?.author?.email,
        commit.commit?.committer?.name,
        commit.sha
      ].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
      return searchable.includes(query);
    });
    if (!filtered.length) {
      list.textContent = query ? "Nenhum commit carregado corresponde à pesquisa." : "Nenhum commit encontrado nesta branch.";
    } else {
      filtered.forEach(commit => {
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
        const detailButton = this.createDetailsButton("VER DETALHES", title.textContent, [
          ["Mensagem completa", String(commit.commit?.message || "Commit sem mensagem").slice(0, 1800)],
          ["SHA", commit.sha],
          ["Autor", commit.commit?.author?.name],
          ["E-mail do autor", commit.commit?.author?.email],
          ["Data do autor", this.formatDate(commit.commit?.author?.date)],
          ["Committer", commit.commit?.committer?.name],
          ["Data do commit", this.formatDate(commit.commit?.committer?.date)],
          ["Arquivos/árvore", commit.commit?.tree?.sha],
          ["Pais do commit", Array.isArray(commit.parents) ? commit.parents.length : null]
        ], commit.html_url);
        item.append(title, details, link, detailButton);
        list.appendChild(item);
      });
    }
    const moreButton = this.element("githubCommitsLoadMore");
    if (moreButton) moreButton.hidden = !this.hasMoreCommits;
    const status = this.element("githubCommitsStatus");
    if (status && query) status.textContent = filtered.length + " resultado(s) na pesquisa • " + (commits?.length || 0) + " commits carregados";
  }
  }
});
