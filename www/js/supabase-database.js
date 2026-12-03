window.AUTO = window.AUTO || {};

window.AUTO.supabaseDatabase = {
  initialized: false,
  el(id) { return document.getElementById(id); },
  status(message) {
    const node = this.el("supabaseSqlStatus");
    if (node) node.textContent = message;
  },
  selectedProjectRef() {
    const select = this.el("supabaseProjectSelect");
    const ref = String(select?.value || "").trim();
    if (!/^[a-z]{20}$/.test(ref)) throw new Error("Selecione um projeto Supabase válido antes de consultar o banco.");
    return ref;
  },
  validateReadOnlyQuery(raw) {
    const query = String(raw || "").trim();
    if (!query) throw new Error("Digite uma consulta SQL.");
    if (query.length > 20000) throw new Error("A consulta ultrapassa o limite de 20.000 caracteres.");
    const withoutComments = query
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|\s)--[^\r\n]*/g, "$1 ")
      .trim();
    const normalized = withoutComments.replace(/;\s*$/, "").trim();
    if (!normalized || normalized.includes(";")) throw new Error("Execute apenas uma instrução SQL por vez.");
    if (!/^(SELECT|WITH|VALUES|EXPLAIN)\b/i.test(normalized)) {
      throw new Error("Por segurança, esta versão aceita somente consultas SELECT, WITH, VALUES ou EXPLAIN.");
    }
    const blocked = /\b(pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|dblink|lo_import|lo_export|set_config|nextval|setval|pg_advisory_lock|pg_advisory_xact_lock|pg_sleep|pg_notify|http_get|http_post|http_put|http_patch|http_delete|dblink_exec|pgmq)\s*\(/i;
    if (blocked.test(normalized)) throw new Error("A consulta contém uma função bloqueada pela proteção do AUTO.");
    return normalized;
  },
  async requestReadOnly(ref, query) {
    const token = await window.AUTO.supabaseProjects.getToken();
    const url = "https://api.supabase.com/v1/projects/" + encodeURIComponent(ref) + "/database/query/read-only";
    const headers = {
      "Authorization": "Bearer " + token,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };
    const nativeHttp = window.AUTO.nativePlugins?.CapacitorHttp;
    const capacitor = window.AUTO.nativePlugins?.Capacitor;
    let status;
    let data;
    if (capacitor?.isNativePlatform?.() && nativeHttp?.post) {
      const response = await nativeHttp.post({
        url,
        headers,
        data: { query, parameters: [] },
        connectTimeout: 15000,
        readTimeout: 30000
      });
      status = Number(response?.status || 0);
      data = response?.data;
    } else {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ query, parameters: [] }),
        cache: "no-store"
      });
      status = response.status;
      const text = await response.text();
      try { data = text ? JSON.parse(text) : null; }
      catch (_) { data = text; }
    }
    if (status === 401) throw new Error("Supabase recusou a autenticação. Verifique o token salvo.");
    if (status === 403) throw new Error("Acesso negado. O token precisa incluir Database → Read (database_read) para este projeto.");
    if (status === 404) throw new Error("Projeto ou endpoint não encontrado. Confirme o projeto selecionado e tente novamente.");
    if (status === 429) throw new Error("Limite de consultas do Supabase atingido. Aguarde antes de tentar novamente.");
    if (status < 200 || status >= 300) {
      const detail = typeof data === "string" ? data : (data?.message || data?.error || "");
      throw new Error("Supabase respondeu com HTTP " + status + (detail ? ": " + detail : "."));
    }
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch (_) {}
    }
    return data;
  },
  renderResults(data) {
    const host = this.el("supabaseSqlResults");
    if (!host) return;
    host.replaceChildren();
    const rows = Array.isArray(data) ? data : (Array.isArray(data?.rows) ? data.rows : null);
    if (!rows) {
      const pre = document.createElement("pre");
      pre.textContent = JSON.stringify(data, null, 2);
      host.appendChild(pre);
      return;
    }
    if (!rows.length) {
      host.textContent = "Consulta concluída. Nenhuma linha retornada.";
      return;
    }
    const keys = Array.from(new Set(rows.flatMap(row => row && typeof row === "object" ? Object.keys(row) : ["resultado"]))).slice(0, 20);
    const wrapper = document.createElement("div");
    wrapper.className = "supabase-sql-results";
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const header = document.createElement("tr");
    keys.forEach(key => {
      const th = document.createElement("th");
      th.textContent = key;
      header.appendChild(th);
    });
    thead.appendChild(header);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    rows.slice(0, 100).forEach(row => {
      const tr = document.createElement("tr");
      keys.forEach(key => {
        const td = document.createElement("td");
        const value = row && typeof row === "object" ? row[key] : row;
        td.textContent = value === null ? "NULL" : (typeof value === "object" ? JSON.stringify(value) : String(value ?? ""));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrapper.appendChild(table);
    host.appendChild(wrapper);
    const note = document.createElement("p");
    note.className = "result";
    note.textContent = "Exibindo " + Math.min(rows.length, 100) + " de " + rows.length + " linha(s)" + (keys.length >= 20 ? " • máximo de 20 colunas exibidas" : "") + ".";
    host.appendChild(note);
  },
  async run(queryOverride) {
    const runButton = this.el("supabaseRunSql");
    const listButton = this.el("supabaseListTables");
    const host = this.el("supabaseSqlResults");
    if (runButton) runButton.disabled = true;
    if (listButton) listButton.disabled = true;
    try {
      const query = this.validateReadOnlyQuery(queryOverride ?? this.el("supabaseSqlQuery")?.value);
      const ref = this.selectedProjectRef();
      this.status("Confirme sua identidade para executar a consulta somente leitura...");
      if (host) host.textContent = "Consultando o banco de dados...";
      const data = await this.requestReadOnly(ref, query);
      this.renderResults(data);
      const count = Array.isArray(data) ? data.length : (Array.isArray(data?.rows) ? data.rows.length : null);
      this.status("Consulta concluída com sucesso" + (count === null ? "." : " • " + count + " linha(s) retornada(s)."));
    } catch (error) {
      this.status(error?.message || "Não foi possível executar a consulta.");
      if (host) host.textContent = error?.message || "Falha na consulta.";
    } finally {
      if (runButton) runButton.disabled = false;
      if (listButton) listButton.disabled = false;
    }
  },
  listTables() {
    const query = "SELECT table_schema, table_name, table_type FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_type = 'BASE TABLE' ORDER BY table_schema, table_name LIMIT 200;";
    const input = this.el("supabaseSqlQuery");
    if (input) input.value = query;
    return this.run(query);
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("supabaseRunSql")?.addEventListener("click", () => this.run());
    this.el("supabaseListTables")?.addEventListener("click", () => this.listTables());
    this.el("supabaseClearSql")?.addEventListener("click", () => {
      const input = this.el("supabaseSqlQuery");
      const output = this.el("supabaseSqlResults");
      if (input) input.value = "";
      if (output) output.textContent = "Os resultados aparecerão aqui.";
      this.status("Consulta e resultados limpos.");
    });
  }
};
