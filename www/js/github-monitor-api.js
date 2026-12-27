window.AUTO = window.AUTO || {};

Object.assign(window.AUTO.githubMonitor, {
  async request(path, { forceRefresh = false } = {}) {
    const cached = forceRefresh ? null : this.getCached(path);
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
  async createRepository({ name, description = "", isPrivate = true, initializeReadme = false } = {}) {
    const repositoryName = String(name || "").trim();
    const repositoryDescription = String(description || "").trim();

    if (!/^[A-Za-z0-9._-]{1,100}$/.test(repositoryName) ||
        repositoryName === "." || repositoryName === ".." ||
        repositoryName.toLowerCase().endsWith(".git")) {
      throw new Error("Nome inválido. Use até 100 caracteres: letras, números, ponto, hífen ou sublinhado.");
    }
    if (repositoryDescription.length > 350) {
      throw new Error("A descrição deve ter no máximo 350 caracteres.");
    }
    if (typeof isPrivate !== "boolean" || typeof initializeReadme !== "boolean") {
      throw new Error("As opções de visibilidade e README são inválidas.");
    }

    if (!this.isNative() || !window.AUTO.githubSecure?.unlocked) {
      throw new Error("Desbloqueie a área GitHub no aplicativo Android antes de criar um repositório.");
    }

    const token = this.sessionToken || await this.getToken();
    if (!token) {
      throw new Error("Uma credencial GitHub protegida e autorizada é necessária para criar repositórios.");
    }

    let response;
    try {
      response = await fetch("https://api.github.com/user/repos", {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": "Bearer " + token,
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        body: JSON.stringify({
          name: repositoryName,
          description: repositoryDescription,
          private: isPrivate,
          auto_init: initializeReadme
        }),
        cache: "no-store"
      });
    } catch (_) {
      throw new Error("Não foi possível conectar ao GitHub. Verifique a conexão e tente novamente.");
    }

    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("O GitHub recusou a credencial. Verifique se o token ainda é válido.");
      }
      if (response.status === 403) {
        throw new Error("O GitHub negou a criação. Verifique se o token possui Repository creation: write e acesso à conta.");
      }
      if (response.status === 422) {
        const message = String(data?.errors?.[0]?.message || data?.message || "");
        if (/already exists|name already exists|repository.*exist/i.test(message)) {
          throw new Error("Já existe um repositório com esse nome nesta conta.");
        }
        throw new Error("O GitHub não aceitou os dados informados. Confira o nome e as configurações do repositório.");
      }
      throw new Error("Não foi possível criar o repositório (HTTP " + response.status + ").");
    }

    if (!data || typeof data.full_name !== "string" || typeof data.html_url !== "string") {
      throw new Error("O GitHub respondeu sem os dados esperados do novo repositório.");
    }
    return {
      id: Number(data.id) || null,
      name: String(data.name || repositoryName),
      full_name: data.full_name,
      private: Boolean(data.private),
      html_url: data.html_url,
      default_branch: String(data.default_branch || "")
    };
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
