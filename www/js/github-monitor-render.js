window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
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
      item.append(title, details, link);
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
      item.append(title, details, link);
      list.appendChild(item);
    });
  },
  renderCommits(commits) {
    const list = this.element("githubCommits");
    if (!list) return;
    list.replaceChildren();
    if (!commits.length) { list.textContent = "Nenhum commit encontrado nesta branch."; return; }
    commits.slice(0, 10).forEach(commit => {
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
      item.append(title, details, link);
      list.appendChild(item);
    });
  }
});
