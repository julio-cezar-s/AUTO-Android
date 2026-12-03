window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async request(path) {
    const cached = this.getCached(path);
    if (cached && Date.now() - Number(cached.savedAt || 0) < this.cacheTtl) return cached.data;

    const headers = { "Accept": "application/vnd.github+json" };
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    const token = this.sessionToken || await this.getToken();
    if (token) headers.Authorization = "Bearer " + token;

    const response = await fetch("https://api.github.com" + path, { headers, cache: "no-store" });
    if (response.status === 304 && cached) {
      this.saveCache(path, cached.data, cached.etag, Date.now());
      return cached.data;
    }

    if (response.status === 429 || (response.status === 403 && response.headers.get("X-RateLimit-Remaining") === "0")) {
      if (cached) {
        const reset = Number(response.headers.get("X-RateLimit-Reset") || 0);
        const retryAt = reset > Date.now() / 1000 ? reset * 1000 : Date.now() + 60 * 60 * 1000;
        const when = new Date(retryAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        this.cacheWarnings.push("Dados salvos (limite do GitHub atingido, volta às " + when + ")");
        return cached.data;
      }
      throw new Error("Limite de consultas do GitHub atingido. Tente novamente após o horário informado.");
    }

    if (response.status === 401) {
      throw new Error("O GitHub recusou o token. Confira se ele está válido e não expirou.");
    }
    if (response.status === 403) {
      throw new Error("Acesso negado pelo GitHub (403). Verifique se o token tem Metadata: Read e acesso aos repositórios.");
    }
    if (response.status === 404) {
      throw new Error("Repositório ou branch não encontrado, ou o token não tem acesso a este recurso.");
    }
    if (!response.ok) throw new Error("GitHub respondeu com HTTP " + response.status + ".");
    const data = await response.json();
    this.saveCache(path, data, response.headers.get("ETag"));
    return data;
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
  repositoryName(fullName) { return String(fullName || "").split("/").pop(); }
});
