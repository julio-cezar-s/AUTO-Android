window.AUTO = window.AUTO || {};

window.AUTO.supabaseDatabase = {
  initialized: false,
  sqlHistory: [],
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
  async requestReadOnly(ref, query, parameters = []) {
    const projects = window.AUTO.supabaseProjects;
    const accountId = projects.activeAccountId || "";
    const sessionVersion = projects.accountSessionVersion || 0;
    const isCurrent = () => projects.activeAccountId === accountId &&
      (projects.accountSessionVersion || 0) === sessionVersion &&
      this.selectedProjectRef() === ref;
    const token = await projects.getToken();
    if (!isCurrent()) throw new Error("Consulta descartada porque a conta ou o projeto foi alterado.");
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
        data: { query, parameters },
        connectTimeout: 15000,
        readTimeout: 30000
      });
      status = Number(response?.status || 0);
      data = response?.data;
    } else {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ query, parameters }),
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
    if (!isCurrent()) throw new Error("Consulta descartada porque a conta ou o projeto foi alterado.");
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
  renderSqlHistory() {
    const host = this.el("supabaseSqlHistoryList");
    const clearButton = this.el("supabaseClearSqlHistory");
    if (!host) return;
    const accountId = window.AUTO.supabaseProjects?.activeAccountId || "";
    let ref = "";
    try { ref = this.selectedProjectRef(); } catch (_) {}
    const entries = this.sqlHistory.filter(item => item.accountId === accountId && item.projectRef === ref).slice(0, 20);
    host.replaceChildren();
    if (!entries.length) {
      host.textContent = ref ? "Ainda não há consultas nesta sessão para esta conta e projeto." : "Selecione um projeto para visualizar o histórico desta sessão.";
      if (clearButton) clearButton.disabled = true;
      return;
    }
    entries.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "supabase-sql-history-item";
      const details = document.createElement("small");
      const date = item.executedAt ? new Date(item.executedAt) : null;
      const validDate = date && !Number.isNaN(date.getTime());
      const when = validDate ? date.toLocaleString() : "Horário indisponível";
      const rows = Number.isFinite(item.rowCount) ? item.rowCount + " linha(s)" : "Resultado não registrado";
      const duration = Number.isFinite(item.durationMs) ? item.durationMs + " ms" : "Duração não registrada";
      details.textContent = when + " • " + rows + " • " + duration;
      const preview = document.createElement("code");
      preview.textContent = item.query.replace(/\s+/g, " ").slice(0, 180);
      const load = document.createElement("button");
      load.type = "button";
      load.className = "btn-blue";
      load.textContent = "CARREGAR";
      load.setAttribute("aria-label", "Carregar consulta do histórico " + (index + 1));
      load.addEventListener("click", () => {
        const input = this.el("supabaseSqlQuery");
        if (input) input.value = item.query;
        this.status("Consulta carregada no editor. Revise antes de executar.");
        input?.focus();
      });
      row.append(details, preview, load);
      host.appendChild(row);
    });
    if (clearButton) clearButton.disabled = false;
  },
  addSqlHistory(accountId, projectRef, query, metadata = {}) {
    const normalized = String(query || "").trim();
    if (!accountId || !projectRef || !normalized) return;
    const otherHistories = this.sqlHistory.filter(item => item.accountId !== accountId || item.projectRef !== projectRef);
    const sameProject = this.sqlHistory.filter(item => item.accountId === accountId && item.projectRef === projectRef && item.query !== normalized);
    this.sqlHistory = [{
      accountId,
      projectRef,
      query: normalized,
      executedAt: metadata.executedAt || new Date().toISOString(),
      durationMs: Number.isFinite(metadata.durationMs) ? metadata.durationMs : null,
      rowCount: Number.isFinite(metadata.rowCount) ? metadata.rowCount : null
    }, ...sameProject.slice(0, 19), ...otherHistories];
    this.renderSqlHistory();
  },
  clearSqlHistory() {
    const accountId = window.AUTO.supabaseProjects?.activeAccountId || "";
    let ref = "";
    try { ref = this.selectedProjectRef(); } catch (_) {}
    if (!accountId || !ref) return;
    this.sqlHistory = this.sqlHistory.filter(item => item.accountId !== accountId || item.projectRef !== ref);
    this.renderSqlHistory();
    this.status("Histórico desta sessão apagado para a conta e o projeto selecionados.");
  },
  async run(queryOverride) {
    const runButton = this.el("supabaseRunSql");
    const listButton = this.el("supabaseListTables");
    const host = this.el("supabaseSqlResults");
    if (runButton) runButton.disabled = true;
    if (listButton) listButton.disabled = true;
    const startedAt = Date.now();
    try {
      const query = this.validateReadOnlyQuery(queryOverride ?? this.el("supabaseSqlQuery")?.value);
      const ref = this.selectedProjectRef();
      const accountId = window.AUTO.supabaseProjects?.activeAccountId || "";
      if (!accountId) throw new Error("Selecione uma conta Supabase antes de consultar o banco.");
      this.status("Confirme sua identidade para executar a consulta somente leitura...");
      if (host) host.textContent = "Consultando o banco de dados...";
      const data = await this.requestReadOnly(ref, query);
      const count = Array.isArray(data) ? data.length : (Array.isArray(data?.rows) ? data.rows.length : null);
      this.addSqlHistory(accountId, ref, query, {
        executedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        rowCount: count
      });
      this.renderResults(data);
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
  explorerRows(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.rows)) return data.rows;
    return [];
  },
  explorerStatus(message) {
    const node = this.el("supabaseExplorerStatus");
    if (node) node.textContent = message;
  },
  explorerState: { schemas: [], tables: [], columns: [], schema: "", table: "", offset: 0, hasMore: false, activeFilter: null, globalSearchTerm: "", sortColumn: "", sortDirection: "ASC", selectedColumns: null, lastRows: [], busy: false },
  getVisibleExplorerColumns(keys, selectedColumns) {
    const available = Array.isArray(keys) ? keys.slice(0, 30) : [];
    if (selectedColumns === null || selectedColumns === undefined) return available;
    const selected = new Set(Array.isArray(selectedColumns) ? selectedColumns : []);
    return available.filter(key => selected.has(key));
  },
  explorerDetailDialog: null,
  sqlLiteral(value) {
    return String(value).replace(/'/g, "''");
  },
  sqlIdentifier(value) {
    const name = String(value);
    if (!name || name.length > 63 || name.includes(String.fromCharCode(0))) throw new Error("Identificador de tabela inválido.");
    return '"' + name.replace(/"/g, '""') + '"';
  },
  async explorerQuery(query, label, parameters = []) {
    const ref = this.selectedProjectRef();
    this.explorerStatus(label || "Consultando metadados...");
    return this.requestReadOnly(ref, query, parameters);
  },
  fillExplorerSelect(id, values, placeholder) {
    const select = this.el(id);
    if (!select) return;
    select.replaceChildren();
    const first = document.createElement("option");
    first.value = "";
    first.textContent = placeholder;
    select.appendChild(first);
    values.forEach(item => {
      const option = document.createElement("option");
      option.value = typeof item === "string" ? item : item.value;
      option.textContent = typeof item === "string" ? item : item.label;
      select.appendChild(option);
    });
  },
  async loadExplorerSchemas() {
    const button = this.el("supabaseExplorerLoadSchemas");
    if (this.explorerState.busy) return;
    this.explorerState.busy = true;
    if (button) button.disabled = true;
    try {
      const data = await this.explorerQuery(
        "SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN ('information_schema','pg_catalog','auth','storage','realtime','vault','extensions','graphql','graphql_public','net','cron','supabase_functions','supabase_migrations') AND left(schema_name, 3) <> 'pg_' ORDER BY schema_name LIMIT 100",
        "Carregando esquemas..."
      );
      const schemas = this.explorerRows(data).map(row => String(row.schema_name || "")).filter(Boolean);
      this.explorerState.schemas = schemas;
      this.explorerState.schema = "";
      this.explorerState.tables = [];
      this.explorerState.table = "";
      this.fillExplorerSelect("supabaseExplorerSchema", schemas, schemas.length ? "Selecione um esquema..." : "Nenhum esquema disponível");
      const schemaSelect = this.el("supabaseExplorerSchema");
      if (schemaSelect) schemaSelect.disabled = !schemas.length;
      const tableSelect = this.el("supabaseExplorerTable");
      if (tableSelect) tableSelect.disabled = true;
      this.setExplorerActionState();
      this.explorerStatus(schemas.length + " esquema(s) disponível(is). Esquemas internos foram ocultados nesta visualização.");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível carregar os esquemas.");
    } finally {
      this.explorerState.busy = false;
      if (button) button.disabled = false;
      this.setExplorerActionState();
    }
  },
  async loadExplorerTables(schema) {
    if (this.explorerState.busy) return;
    if (!this.explorerState.schemas.includes(schema)) {
      this.explorerStatus("Selecione um esquema válido.");
      return;
    }
    this.explorerState.schema = schema;
    this.explorerState.table = "";
    this.explorerState.tables = [];
    this.explorerState.selectedColumns = null;
    this.el("supabaseExplorerColumnOptions")?.replaceChildren();
    this.explorerState.offset = 0;
    this.explorerState.hasMore = false;
    const tableSelect = this.el("supabaseExplorerTable");
    if (tableSelect) tableSelect.disabled = true;
    this.explorerState.busy = true;
    this.setExplorerActionState();
    try {
      const data = await this.explorerQuery(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = '" + this.sqlLiteral(schema) + "' AND table_type = 'BASE TABLE' ORDER BY table_name LIMIT 200",
        "Carregando tabelas de " + schema + "..."
      );
      const tables = this.explorerRows(data).map(row => String(row.table_name || "")).filter(Boolean);
      this.explorerState.tables = tables;
      this.fillExplorerSelect("supabaseExplorerTable", tables, tables.length ? "Selecione uma tabela..." : "Nenhuma tabela encontrada");
      this.fillExplorerSelect("supabaseCompareTableA", tables, tables.length ? "Escolha a tabela A..." : "Nenhuma tabela encontrada");
      this.fillExplorerSelect("supabaseCompareTableB", tables, tables.length ? "Escolha a tabela B..." : "Nenhuma tabela encontrada");
      const compareA = this.el("supabaseCompareTableA");
      const compareB = this.el("supabaseCompareTableB");
      if (compareA) compareA.disabled = !tables.length;
      if (compareB) compareB.disabled = !tables.length;
      const compareStatus = this.el("supabaseCompareStatus");
      if (compareStatus) compareStatus.textContent = tables.length ? "Escolha duas tabelas diferentes para comparar." : "Nenhuma tabela disponível neste esquema.";
      this.el("supabaseCompareResults")?.replaceChildren();
      this.explorerStatus(tables.length + " tabela(s) encontrada(s) no esquema " + schema + ".");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível carregar as tabelas.");
    } finally {
      this.explorerState.busy = false;
      if (tableSelect) tableSelect.disabled = !this.explorerState.tables.length;
      this.setExplorerActionState();
    }
  },
  setExplorerActionState() {
    const valid = this.explorerState.tables.includes(this.explorerState.table);
    ["supabaseExplorerStructure", "supabaseExplorerBrowse", "supabaseExplorerRelations", "supabaseExplorerRls", "supabaseExplorerLoadColumns"].forEach(id => {
      const button = this.el(id);
      if (button) button.disabled = !valid || this.explorerState.busy;
    });
    const securityAuditButton = this.el("supabaseExplorerSecurityAudit");
    if (securityAuditButton) securityAuditButton.disabled = !this.explorerState.schemas.includes(this.explorerState.schema) || this.explorerState.busy;
    const compareA = String(this.el("supabaseCompareTableA")?.value || "");
    const compareB = String(this.el("supabaseCompareTableB")?.value || "");
    const compareButton = this.el("supabaseCompareStructures");
    if (compareButton) compareButton.disabled = this.explorerState.busy || !this.explorerState.schemas.includes(this.explorerState.schema) || !this.explorerState.tables.includes(compareA) || !this.explorerState.tables.includes(compareB) || compareA === compareB;
    const filterSelect = this.el("supabaseExplorerFilterColumn");
    const searchButton = this.el("supabaseExplorerSearch");
    if (searchButton) searchButton.disabled = !valid || this.explorerState.busy || !this.explorerState.columns.includes(String(filterSelect?.value || ""));
    const previous = this.el("supabaseExplorerPrevious");
    const next = this.el("supabaseExplorerNext");
    if (previous) previous.disabled = this.explorerState.busy || this.explorerState.offset <= 0;
    if (next) next.disabled = this.explorerState.busy || !this.explorerState.hasMore;
    const sortSelect = this.el("supabaseExplorerSortColumn");
    const sortButton = this.el("supabaseExplorerApplySort");
    if (sortButton) sortButton.disabled = !valid || this.explorerState.busy || !this.explorerState.columns.includes(String(sortSelect?.value || ""));
    const countButton = this.el("supabaseExplorerCount");
    if (countButton) countButton.disabled = !valid || this.explorerState.busy;
    const clearFiltersButton = this.el("supabaseExplorerClearFilters");
    if (clearFiltersButton) clearFiltersButton.disabled = !valid || this.explorerState.busy;
    const exportButton = this.el("supabaseExplorerExportCsv");
    if (exportButton) exportButton.disabled = this.explorerState.busy || !this.explorerState.lastRows.length;
    const copyPageButton = this.el("supabaseExplorerCopyJson");
    if (copyPageButton) copyPageButton.disabled = this.explorerState.busy || !this.explorerState.lastRows.length;
    const selectAllColumns = this.el("supabaseExplorerSelectAllColumns");
    if (selectAllColumns) selectAllColumns.disabled = this.explorerState.busy || !this.explorerState.lastRows.length;
    const clearColumns = this.el("supabaseExplorerClearColumns");
    if (clearColumns) clearColumns.disabled = this.explorerState.busy || !this.explorerState.lastRows.length;
    const columnOptions = this.el("supabaseExplorerColumnOptions");
    if (columnOptions) columnOptions.querySelectorAll("input").forEach(input => { input.disabled = this.explorerState.busy; });
  },
  createExplorerDetailDialog() {
    if (this.explorerDetailDialog) return this.explorerDetailDialog;
    const overlay = document.createElement("div");
    overlay.className = "supabase-record-dialog";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "supabaseRecordDialogTitle");
    const panel = document.createElement("div");
    panel.className = "supabase-record-dialog-panel";
    const header = document.createElement("div");
    header.className = "supabase-record-dialog-header";
    const title = document.createElement("h3");
    title.id = "supabaseRecordDialogTitle";
    title.textContent = "Detalhes do registro";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn-red supabase-record-dialog-close";
    close.textContent = "FECHAR";
    close.setAttribute("aria-label", "Fechar detalhes do registro");
    close.addEventListener("click", () => { overlay.hidden = true; });
    header.append(title, close);
    const hint = document.createElement("p");
    hint.className = "result";
    hint.textContent = "Visualização completa dos campos e valores deste registro.";
    const content = document.createElement("pre");
    content.className = "supabase-record-json";
    content.setAttribute("aria-label", "Conteúdo JSON do registro");
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn-blue";
    copy.textContent = "COPIAR JSON";
    copy.addEventListener("click", () => this.copyExplorerRecord());
    const fieldLabel = document.createElement("label");
    fieldLabel.className = "github-monitor-label";
    fieldLabel.textContent = "Copiar valor de um campo";
    const fieldSelect = document.createElement("select");
    fieldSelect.className = "github-monitor-input";
    fieldSelect.className += " supabase-record-field-select";
    fieldSelect.setAttribute("aria-label", "Selecionar campo para copiar");
    const fieldCopy = document.createElement("button");
    fieldCopy.type = "button";
    fieldCopy.className = "btn-blue supabase-record-field-copy";
    fieldCopy.textContent = "COPIAR CAMPO";
    fieldCopy.disabled = true;
    fieldSelect.addEventListener("change", () => { fieldCopy.disabled = !fieldSelect.value; });
    fieldCopy.addEventListener("click", () => this.copyExplorerField());
    panel.append(header, hint, content, copy, fieldLabel, fieldSelect, fieldCopy);
    overlay.appendChild(panel);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) overlay.hidden = true;
    });
    overlay.addEventListener("keydown", event => {
      if (event.key === "Escape") overlay.hidden = true;
    });
    document.body.appendChild(overlay);
    this.explorerDetailDialog = overlay;
    return overlay;
  },
  openExplorerRecord(row) {
    const dialog = this.createExplorerDetailDialog();
    let json;
    try { json = JSON.stringify(row, null, 2); }
    catch (_) { json = String(row); }
    dialog.dataset.recordJson = json;
    const content = dialog.querySelector(".supabase-record-json");
    if (content) content.textContent = json;
    const fieldSelect = dialog.querySelector(".supabase-record-field-select");
    if (fieldSelect) {
      fieldSelect.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Selecione um campo...";
      fieldSelect.appendChild(placeholder);
      if (row && typeof row === "object" && !Array.isArray(row)) {
        Object.keys(row).forEach(key => {
          const option = document.createElement("option");
          option.value = key;
          option.textContent = key;
          fieldSelect.appendChild(option);
        });
      }
      fieldSelect.value = "";
      const fieldCopy = dialog.querySelector(".supabase-record-field-copy");
      if (fieldCopy) fieldCopy.disabled = true;
    }
    dialog.hidden = false;
    dialog.querySelector(".supabase-record-dialog-close")?.focus();
  },
  async copyExplorerField() {
    const dialog = this.explorerDetailDialog;
    const key = dialog?.querySelector(".supabase-record-field-select")?.value;
    if (!key || !dialog?.dataset.recordJson) return;
    try {
      const record = JSON.parse(dialog.dataset.recordJson);
      if (!Object.prototype.hasOwnProperty.call(record, key)) throw new Error("Campo não encontrado no registro.");
      const value = record[key];
      const text = value === null ? "null" : (typeof value === "object" ? JSON.stringify(value) : String(value));
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("O aparelho não permitiu copiar o conteúdo.");
      }
      this.explorerStatus("Valor do campo " + key + " copiado.");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível copiar o campo.");
    }
  },
  async copyExplorerRecord() {
    const dialog = this.explorerDetailDialog;
    const json = dialog?.dataset.recordJson || "";
    if (!json) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const field = document.createElement("textarea");
        field.value = json;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("O aparelho não permitiu copiar o conteúdo.");
      }
      this.explorerStatus("JSON do registro copiado para a área de transferência.");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível copiar o JSON neste aparelho.");
    }
  },
  renderExplorerColumnOptions(keys) {
    const host = this.el("supabaseExplorerColumnOptions");
    if (!host) return;
    host.replaceChildren();
    const columns = Array.isArray(keys) ? keys.slice(0, 30) : [];
    if (!columns.length) {
      host.textContent = "Carregue uma página com registros para escolher as colunas.";
      return;
    }
    const selected = this.explorerState.selectedColumns;
    columns.forEach(key => {
      const label = document.createElement("label");
      label.className = "supabase-column-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = key;
      checkbox.checked = selected === null || selected.includes(key);
      checkbox.disabled = this.explorerState.busy;
      checkbox.addEventListener("change", () => this.updateExplorerColumnSelection());
      const name = document.createElement("span");
      name.textContent = key;
      label.append(checkbox, name);
      host.appendChild(label);
    });
  },
  updateExplorerColumnSelection() {
    const host = this.el("supabaseExplorerColumnOptions");
    if (!host) return;
    const selected = Array.from(host.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value);
    this.explorerState.selectedColumns = selected;
    this.renderExplorerRows(
      "supabaseExplorerRecordResults",
      this.explorerState.lastRows,
      "Nenhum registro encontrado nesta página."
    );
    if (!selected.length) this.explorerStatus("Nenhuma coluna selecionada. Marque ao menos uma para exibir os registros.");
  },
  setExplorerSelectedColumns(keys) {
    this.explorerState.selectedColumns = Array.from(keys || []);
    const host = this.el("supabaseExplorerColumnOptions");
    if (host) {
      host.querySelectorAll('input[type="checkbox"]').forEach(input => {
        input.checked = this.explorerState.selectedColumns.includes(input.value);
      });
    }
    this.updateExplorerColumnSelection();
  },
  renderExplorerRows(targetId, rows, emptyMessage) {
    const host = this.el(targetId);
    if (!host) return;
    host.replaceChildren();
    if (!rows.length) {
      host.textContent = emptyMessage || "Nenhum resultado encontrado.";
      return;
    }
    const availableKeys = Object.keys(rows[0] || {}).slice(0, 30);
    const keys = targetId === "supabaseExplorerRecordResults"
      ? this.getVisibleExplorerColumns(availableKeys, this.explorerState.selectedColumns)
      : availableKeys;
    if (!keys.length) {
      host.textContent = "Nenhuma coluna selecionada. Marque ao menos uma coluna acima para visualizar os registros.";
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "supabase-sql-results";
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
    rows.forEach((row, index) => {
      const tr = document.createElement("tr");
      if (targetId === "supabaseExplorerRecordResults") {
        tr.classList.add("supabase-record-row");
        tr.tabIndex = 0;
        tr.setAttribute("role", "button");
        tr.setAttribute("aria-label", "Abrir detalhes do registro " + (index + 1));
        const openDetails = () => window.AUTO.supabaseProjects?.showDetails("Detalhes do registro", row);
        tr.addEventListener("click", openDetails);
        tr.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openDetails();
          }
        });
      }
      keys.forEach(key => {
        const td = document.createElement("td");
        const value = row?.[key];
        let display = value === null ? "NULL" : (typeof value === "object" ? JSON.stringify(value) : String(value ?? ""));
        if (display.length > 4000) display = display.slice(0, 4000) + "… [valor truncado]";
        td.textContent = display;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    host.appendChild(wrap);
    if (Object.keys(rows[0] || {}).length > 30) {
      const note = document.createElement("p");
      note.className = "result";
      note.textContent = "Exibindo as primeiras 30 colunas.";
      host.appendChild(note);
    }
  },
  async copyExplorerPageJson() {
    const state = this.explorerState;
    const rows = Array.isArray(state.lastRows) ? state.lastRows : [];
    if (!rows.length || state.busy) {
      this.explorerStatus("Carregue uma página com registros antes de copiar o JSON.");
      return;
    }
    let json;
    try {
      json = JSON.stringify(rows, null, 2);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const field = document.createElement("textarea");
        field.value = json;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("O aparelho não permitiu copiar o conteúdo.");
      }
      const page = Math.floor(state.offset / 50) + 1;
      this.explorerStatus("JSON da página copiado • " + rows.length + " registro(s) • página " + page + ".");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível copiar o JSON desta página.");
    }
  },
  exportExplorerCsv() {
    const state = this.explorerState;
    const rows = Array.isArray(state.lastRows) ? state.lastRows : [];
    if (!rows.length) {
      this.explorerStatus("Carregue uma página com registros antes de exportar.");
      return;
    }
    const columns = Array.from(new Set(rows.flatMap(row => row && typeof row === "object" ? Object.keys(row) : []))).slice(0, 30);
    if (!columns.length) {
      this.explorerStatus("Não há colunas disponíveis para exportar.");
      return;
    }
    const cell = value => {
      let text = value === null || value === undefined ? "" : (typeof value === "object" ? JSON.stringify(value) : String(value));
      if (/^[\\s]*[=+@\\-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const csv = "\\uFEFF" + [
      columns.map(cell).join(","),
      ...rows.map(row => columns.map(column => cell(row?.[column])).join(","))
    ].join("\\r\\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = value => String(value || "").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 50) || "dados";
    const page = Math.floor(state.offset / 50) + 1;
    link.href = url;
    link.download = "AUTO_" + safeName(state.schema) + "_" + safeName(state.table) + "_pagina_" + page + ".csv";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.explorerStatus("Exportação CSV solicitada • " + rows.length + " registro(s) • página " + page + ".");
  },
  async inspectExplorerTable() {
    const { schema, table } = this.explorerState;
    if (!this.explorerState.tables.includes(table)) return;
    const button = this.el("supabaseExplorerStructure");
    if (this.explorerState.busy) return;
    this.explorerState.busy = true;
    if (button) button.disabled = true;
    try {
      const data = await this.explorerQuery(
        "SELECT c.ordinal_position, c.column_name, c.data_type, c.is_nullable, c.column_default, EXISTS (SELECT 1 FROM information_schema.key_column_usage k JOIN information_schema.table_constraints t ON t.constraint_catalog = k.constraint_catalog AND t.constraint_schema = k.constraint_schema AND t.constraint_name = k.constraint_name WHERE t.constraint_type = 'PRIMARY KEY' AND k.table_schema = c.table_schema AND k.table_name = c.table_name AND k.column_name = c.column_name) AS is_primary_key FROM information_schema.columns c WHERE c.table_schema = '" + this.sqlLiteral(schema) + "' AND c.table_name = '" + this.sqlLiteral(table) + "' ORDER BY c.ordinal_position LIMIT 200",
        "Consultando estrutura de " + schema + "." + table + "..."
      );
      this.renderExplorerRows("supabaseExplorerStructureResults", this.explorerRows(data), "Nenhuma coluna retornada.");
      this.explorerStatus("Estrutura carregada: " + schema + "." + table + ".");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível consultar a estrutura.");
    } finally {
      this.explorerState.busy = false;
      this.setExplorerActionState();
    }
  },
  async inspectExplorerRelations() {
    const { schema, table } = this.explorerState;
    if (!this.explorerState.tables.includes(table) || this.explorerState.busy) return;
    this.explorerState.busy = true;
    this.setExplorerActionState();
    try {
      const schemaLiteral = this.sqlLiteral(schema);
      const tableLiteral = this.sqlLiteral(table);
      this.explorerStatus("Consultando chaves e relacionamentos...");
      const constraints = await this.explorerQuery(
        "SELECT tc.constraint_type, tc.constraint_name, kcu.column_name, ccu.table_schema AS referenced_schema, ccu.table_name AS referenced_table, ccu.column_name AS referenced_column, kcu.ordinal_position FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON kcu.constraint_catalog = tc.constraint_catalog AND kcu.constraint_schema = tc.constraint_schema AND kcu.constraint_name = tc.constraint_name LEFT JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_catalog = tc.constraint_catalog AND ccu.constraint_schema = tc.constraint_schema AND ccu.constraint_name = tc.constraint_name WHERE tc.table_schema = '" + schemaLiteral + "' AND tc.table_name = '" + tableLiteral + "' AND tc.constraint_type IN ('PRIMARY KEY','FOREIGN KEY','UNIQUE','CHECK') ORDER BY tc.constraint_type, tc.constraint_name, kcu.ordinal_position LIMIT 300",
        "Carregando chaves e restrições..."
      );
      const indexes = await this.explorerQuery(
        "SELECT indexname, indexdef FROM pg_catalog.pg_indexes WHERE schemaname = '" + schemaLiteral + "' AND tablename = '" + tableLiteral + "' ORDER BY indexname LIMIT 100",
        "Carregando índices..."
      );
      this.renderExplorerRows("supabaseExplorerConstraintResults", this.explorerRows(constraints), "Nenhuma chave ou restrição encontrada.");
      this.renderExplorerRows("supabaseExplorerIndexResults", this.explorerRows(indexes), "Nenhum índice encontrado.");
      this.explorerStatus("Relacionamentos, chaves e índices consultados para " + schema + "." + table + ".");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível consultar relacionamentos e índices.");
    } finally {
      this.explorerState.busy = false;
      this.setExplorerActionState();
    }
  },
  async auditSchemaSecurity() {
    const state = this.explorerState;
    const schema = state.schema;
    if (!state.schemas.includes(schema) || state.busy) return;
    state.busy = true;
    this.setExplorerActionState();
    const status = this.el("supabaseExplorerSecurityAuditStatus");
    const host = this.el("supabaseExplorerSecurityAuditResults");
    if (host) host.textContent = "Auditando tabelas, políticas e permissões efetivas...";
    try {
      const data = await this.explorerQuery(
        "SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls, p.policyname AS policy_name, p.permissive, p.roles, p.cmd AS policy_command, p.qual AS using_expression, p.with_check AS check_expression, current_user AS inspected_role, has_table_privilege(current_user, c.oid, 'SELECT') AS can_select, has_table_privilege(current_user, c.oid, 'INSERT') AS can_insert, has_table_privilege(current_user, c.oid, 'UPDATE') AS can_update, has_table_privilege(current_user, c.oid, 'DELETE') AS can_delete, has_table_privilege(current_user, c.oid, 'TRUNCATE') AS can_truncate FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname WHERE n.nspname = $1 AND c.relkind IN ('r','p') ORDER BY c.relname, p.policyname LIMIT 500",
        "Auditando segurança do esquema " + schema + "...",
        [schema]
      );
      const rows = this.explorerRows(data);
      const tables = new Map();
      rows.forEach(row => { if (!tables.has(row.table_name)) tables.set(row.table_name, row); });
      const tableRows = Array.from(tables.values());
      const enabled = tableRows.filter(row => row.rls_enabled === true || row.rls_enabled === "true").length;
      const forced = tableRows.filter(row => row.force_rls === true || row.force_rls === "true").length;
      const withoutRls = tableRows.length - enabled;
      const policyCount = rows.filter(row => row.policy_name).length;
      const noPolicy = tableRows.filter(row => !rows.some(policy => policy.table_name === row.table_name && policy.policy_name)).length;
      const writeFlags = ["can_insert", "can_update", "can_delete", "can_truncate"];
      const writeAccess = tableRows.filter(row => writeFlags.some(key => row[key] === true || row[key] === "true")).length;
      if (status) {
        status.textContent = tableRows.length + " tabela(s) • RLS ativo: " + enabled + " • RLS desativado: " + withoutRls + " • FORCE RLS: " + forced + " • Políticas: " + policyCount + " • Tabelas sem política: " + noPolicy + " • Papel inspecionado: " + (rows[0]?.inspected_role || "indisponível") + " • Tabelas com permissão de escrita para esse papel: " + writeAccess + (rows.length >= 500 ? " • Limite de 500 linhas atingido; auditoria pode estar incompleta." : "");
        status.className = "result " + (withoutRls || noPolicy || writeAccess ? "supabase-rls-warning" : "supabase-rls-enabled");
      }
      this.renderExplorerRows("supabaseExplorerSecurityAuditResults", rows, "Nenhuma tabela comum ou particionada encontrada neste esquema.");
      this.explorerStatus("Auditoria de segurança concluída para o esquema " + schema + ". Confira os alertas e as permissões do papel inspecionado.");
    } catch (error) {
      if (status) {
        status.textContent = error?.message || "Não foi possível concluir a auditoria de segurança.";
        status.className = "result supabase-rls-warning";
      }
      if (host) host.textContent = error?.message || "Falha na auditoria.";
      this.explorerStatus(error?.message || "Não foi possível auditar a segurança.");
    } finally {
      state.busy = false;
      this.setExplorerActionState();
    }
  },
  async loadComparisonTableMetadata(ref, schema, table) {
    const parameters = [schema, table];
    const queries = [
      [
        "SELECT column_name, ordinal_position, data_type, udt_name, is_nullable, column_default, character_maximum_length, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position LIMIT 300",
        "columns"
      ],
      [
        "SELECT tc.constraint_name, tc.constraint_type, kcu.column_name, kcu.ordinal_position, kcu.position_in_unique_constraint, kcu.position_in_unique_constraint AS referenced_position, ccu.table_schema AS referenced_table_schema, ccu.table_name AS referenced_table_name, ccu.column_name AS referenced_column_name FROM information_schema.table_constraints tc LEFT JOIN information_schema.key_column_usage kcu ON kcu.constraint_catalog = tc.constraint_catalog AND kcu.constraint_schema = tc.constraint_schema AND kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name LEFT JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_catalog = tc.constraint_catalog AND ccu.constraint_schema = tc.constraint_schema AND ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema AND ccu.table_name = tc.table_name WHERE tc.table_schema = $1 AND tc.table_name = $2 ORDER BY tc.constraint_name, kcu.ordinal_position LIMIT 500",
        "constraints"
      ],
      [
        "SELECT indexname, indexdef FROM pg_catalog.pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname LIMIT 200",
        "indexes"
      ],
      [
        "SELECT policyname, permissive, roles, cmd, qual, with_check FROM pg_catalog.pg_policies WHERE schemaname = $1 AND tablename = $2 ORDER BY policyname LIMIT 200",
        "policies"
      ]
    ];
    const results = await Promise.all(queries.map(([query]) => this.requestReadOnly(ref, query, parameters)));
    const metadata = {};
    queries.forEach(([, key], index) => { metadata[key] = this.explorerRows(results[index]); });
    return metadata;
  },
  compareMetadataRows(leftRows, rightRows, keyFields, valueFields) {
    const keyOf = row => keyFields.map(key => String(row?.[key] ?? "")).join("|");
    const left = new Map(leftRows.map(row => [keyOf(row), row]));
    const right = new Map(rightRows.map(row => [keyOf(row), row]));
    const changes = [];
    for (const [key, row] of left) {
      if (!right.has(key)) changes.push({ status: "REMOVIDO NA TABELA B", name: key, left: row, right: null, type: "removed" });
      else {
        const other = right.get(key);
        const changed = valueFields.some(field => JSON.stringify(row?.[field] ?? null) !== JSON.stringify(other?.[field] ?? null));
        if (changed) changes.push({ status: "DIFERENTE", name: key, left: row, right: other, type: "changed" });
      }
    }
    for (const [key, row] of right) {
      if (!left.has(key)) changes.push({ status: "NOVO NA TABELA B", name: key, left: null, right: row, type: "added" });
    }
    return changes;
  },
  renderStructureComparison(tableA, tableB, metadataA, metadataB) {
    const host = this.el("supabaseCompareResults");
    if (!host) return;
    host.replaceChildren();
    const categories = [
      { key: "columns", title: "Colunas", keys: ["column_name"], values: ["ordinal_position", "data_type", "udt_name", "is_nullable", "column_default", "character_maximum_length", "numeric_precision", "numeric_scale"] },
      { key: "constraints", title: "Chaves e restrições", keys: ["constraint_name", "column_name"], values: ["constraint_type", "ordinal_position", "referenced_table_schema", "referenced_table_name", "referenced_column_name"] },
      { key: "indexes", title: "Índices", keys: ["indexname"], values: ["indexdef"] },
      { key: "policies", title: "Políticas RLS", keys: ["policyname"], values: ["permissive", "roles", "cmd", "qual", "with_check"] }
    ];
    let total = 0;
    categories.forEach(category => {
      const changes = this.compareMetadataRows(metadataA[category.key] || [], metadataB[category.key] || [], category.keys, category.values);
      total += changes.length;
      const section = document.createElement("section");
      section.className = "supabase-compare-category";
      const title = document.createElement("h4");
      title.textContent = category.title;
      const summary = document.createElement("p");
      summary.textContent = changes.length ? changes.length + " diferença(s) encontrada(s)." : "Sem diferenças detectadas.";
      section.append(title, summary);
      if (changes.length) {
        const list = document.createElement("ul");
        list.className = "supabase-compare-list";
        changes.forEach(change => {
          const item = document.createElement("li");
          item.className = "supabase-compare-" + change.type;
          const leftText = change.left ? JSON.stringify(change.left) : "ausente";
          const rightText = change.right ? JSON.stringify(change.right) : "ausente";
          item.textContent = change.status + " • " + change.name + "\nA: " + leftText + "\nB: " + rightText;
          list.appendChild(item);
        });
        section.appendChild(list);
      }
      host.appendChild(section);
    });
    const summary = document.createElement("p");
    summary.className = "result";
    summary.textContent = total ? "Comparação concluída: " + total + " diferença(s) entre " + tableA + " e " + tableB + "." : "Comparação concluída: nenhuma diferença detectada entre " + tableA + " e " + tableB + ".";
    host.prepend(summary);
  },
  async compareStructures() {
    const state = this.explorerState;
    const schema = state.schema;
    const tableA = String(this.el("supabaseCompareTableA")?.value || "");
    const tableB = String(this.el("supabaseCompareTableB")?.value || "");
    const status = this.el("supabaseCompareStatus");
    const host = this.el("supabaseCompareResults");
    if (state.busy) return;
    if (!state.schemas.includes(schema) || !state.tables.includes(tableA) || !state.tables.includes(tableB)) {
      if (status) status.textContent = "Selecione duas tabelas válidas do esquema carregado.";
      return;
    }
    if (tableA === tableB) {
      if (status) status.textContent = "Escolha duas tabelas diferentes para comparar.";
      return;
    }
    const projectRef = this.selectedProjectRef();
    state.busy = true;
    this.setExplorerActionState();
    if (host) host.textContent = "Consultando metadados das duas tabelas...";
    if (status) status.textContent = "Comparando colunas, restrições, índices e políticas RLS...";
    try {
      const [metadataA, metadataB] = await Promise.all([
        this.loadComparisonTableMetadata(projectRef, schema, tableA),
        this.loadComparisonTableMetadata(projectRef, schema, tableB)
      ]);
      this.renderStructureComparison(tableA, tableB, metadataA, metadataB);
      if (status) status.textContent = "Comparação concluída. Foram consultados apenas metadados; nenhuma estrutura foi alterada.";
    } catch (error) {
      if (status) status.textContent = error?.message || "Não foi possível comparar as estruturas.";
      if (host) host.textContent = error?.message || "Falha na comparação.";
    } finally {
      state.busy = false;
      this.setExplorerActionState();
    }
  },
  async inspectExplorerRls() {
    const state = this.explorerState;
    const { schema, table } = state;
    if (!state.tables.includes(table) || state.busy) return;
    state.busy = true;
    this.setExplorerActionState();
    try {
      this.explorerStatus("Consultando status e políticas RLS...");
      const statusData = await this.explorerQuery(
        "SELECT c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r','p') LIMIT 1",
        "Verificando configuração RLS...",
        [schema, table]
      );
      const policyData = await this.explorerQuery(
        "SELECT policyname, permissive, roles, cmd, qual, with_check FROM pg_catalog.pg_policies WHERE schemaname = $1 AND tablename = $2 ORDER BY policyname LIMIT 100",
        "Carregando políticas RLS...",
        [schema, table]
      );
      const statusRows = this.explorerRows(statusData);
      const policies = this.explorerRows(policyData);
      const status = this.el("supabaseExplorerRlsStatus");
      if (status) {
        if (!statusRows.length) {
          status.textContent = "Não foi possível localizar a tabela nos metadados do PostgreSQL.";
          status.className = "result";
        } else {
          const enabled = statusRows[0].rls_enabled === true || statusRows[0].rls_enabled === "true";
          const forced = statusRows[0].force_rls === true || statusRows[0].force_rls === "true";
          status.textContent = "RLS: " + (enabled ? "HABILITADO" : "DESABILITADO") + " • FORCE RLS: " + (forced ? "ATIVADO" : "DESATIVADO");
          status.className = "result " + (enabled ? "supabase-rls-enabled" : "supabase-rls-warning");
        }
      }
      const statusNode = this.el("supabaseExplorerRlsStatus");
      if (statusNode) statusNode.textContent += " • Políticas encontradas: " + policies.length + (policies.length >= 100 ? " (limite de 100)" : "");
      this.renderExplorerRows("supabaseExplorerRlsResults", policies, "Nenhuma política RLS encontrada para esta tabela.");
      this.explorerStatus("Verificação RLS concluída para " + schema + "." + table + ".");
    } catch (error) {
      const status = this.el("supabaseExplorerRlsStatus");
      if (status) status.textContent = error?.message || "Não foi possível consultar as políticas RLS.";
      this.explorerStatus(error?.message || "Não foi possível consultar RLS.");
    } finally {
      state.busy = false;
      this.setExplorerActionState();
    }
  },
  async loadExplorerColumns() {
    const { schema, table } = this.explorerState;
    if (!this.explorerState.tables.includes(table) || this.explorerState.busy) return;
    this.explorerState.busy = true;
    this.setExplorerActionState();
    try {
      const data = await this.explorerQuery(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = '" + this.sqlLiteral(schema) + "' AND table_name = '" + this.sqlLiteral(table) + "' ORDER BY ordinal_position LIMIT 200",
        "Carregando colunas para filtro..."
      );
      const columns = this.explorerRows(data).map(row => String(row.column_name || "")).filter(Boolean);
      this.explorerState.columns = columns;
      this.fillExplorerSelect("supabaseExplorerFilterColumn", columns, columns.length ? "Selecione uma coluna..." : "Nenhuma coluna disponível");
      this.fillExplorerSelect("supabaseExplorerSortColumn", columns, columns.length ? "Selecione uma coluna para ordenar..." : "Nenhuma coluna disponível");
      const select = this.el("supabaseExplorerFilterColumn");
      if (select) select.disabled = !columns.length;
      const sortSelect = this.el("supabaseExplorerSortColumn");
      if (sortSelect) sortSelect.disabled = !columns.length;
      this.explorerStatus(columns.length + " coluna(s) disponível(is) para pesquisa.");
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível carregar as colunas.");
    } finally {
      this.explorerState.busy = false;
      this.setExplorerActionState();
    }
  },
  async applyExplorerSort() {
    const state = this.explorerState;
    if (!state.tables.includes(state.table) || state.busy) return;
    const column = String(this.el("supabaseExplorerSortColumn")?.value || "");
    const direction = String(this.el("supabaseExplorerSortDirection")?.value || "ASC").toUpperCase();
    if (!state.columns.includes(column)) {
      this.explorerStatus("Carregue as colunas e selecione uma coluna válida para ordenar.");
      return;
    }
    if (direction !== "ASC" && direction !== "DESC") {
      this.explorerStatus("Direção de ordenação inválida.");
      return;
    }
    if (!window.confirm("A ordenação fará uma nova consulta aos registros da tabela. Deseja continuar?")) return;
    state.sortColumn = column;
    state.sortDirection = direction;
    state.offset = 0;
    return this.loadExplorerRecordsPage("current");
  },
  async searchExplorerRecords() {
    const state = this.explorerState;
    if (!state.tables.includes(state.table) || state.busy) return;
    const column = String(this.el("supabaseExplorerFilterColumn")?.value || "");
    const term = String(this.el("supabaseExplorerFilterTerm")?.value || "");
    const termTo = String(this.el("supabaseExplorerFilterTermTo")?.value || "");
    const mode = String(this.el("supabaseExplorerFilterMode")?.value || "contains");
    const globalTerm = String(this.el("supabaseExplorerGlobalSearch")?.value || "").trim();
    const allowedModes = ["contains", "exact", "starts", "ends", "is_null", "not_null", "equal", "not_equal", "greater", "less", "between"];
    const noValueModes = ["is_null", "not_null"], hasColumnFilter = Boolean(column);
    if (!hasColumnFilter && !globalTerm) return this.explorerStatus("Informe uma pesquisa geral ou selecione uma coluna e um filtro.");
    if (hasColumnFilter && !state.columns.includes(column)) return this.explorerStatus("Selecione uma coluna válida para o filtro.");
    if (!allowedModes.includes(mode)) return this.explorerStatus("Tipo de filtro inválido.");
    if (hasColumnFilter && !noValueModes.includes(mode) && !term.trim()) return this.explorerStatus("Digite o valor de comparação.");
    if (hasColumnFilter && mode === "between" && !termTo.trim()) return this.explorerStatus("Informe o segundo valor do intervalo.");
    if (term.length > 200 || termTo.length > 200 || globalTerm.length > 200) return this.explorerStatus("Cada valor de pesquisa deve ter no máximo 200 caracteres.");
    if (hasColumnFilter && mode === "between" && term > termTo && /^-?\\d+(?:[.,]\\d+)?$/.test(term) && /^-?\\d+(?:[.,]\\d+)?$/.test(termTo)) return this.explorerStatus("No intervalo numérico, o primeiro valor deve ser menor ou igual ao segundo.");
    if (!window.confirm("A pesquisa consultará registros da tabela e pode acessar dados fora das políticas RLS habituais. Deseja continuar?")) return;
    state.activeFilter = hasColumnFilter ? { column, term, termTo, mode } : null;
    state.globalSearchTerm = globalTerm;
    state.offset = 0;
    return this.loadExplorerRecordsPage("current");
  },
  async countExplorerRecords() {
    const state = this.explorerState;
    if (!state.tables.includes(state.table) || state.busy) return;
    if (!window.confirm("A contagem fará uma consulta COUNT(*) na tabela e pode levar algum tempo em tabelas grandes. Deseja continuar?")) return;
    state.busy = true;
    this.setExplorerActionState();
    try {
      const from = this.sqlIdentifier(state.schema) + "." + this.sqlIdentifier(state.table);
      let query = "SELECT COUNT(*)::text AS total FROM " + from;
      let parameters = [];
      if (state.activeFilter) {
        const column = this.sqlIdentifier(state.activeFilter.column);
        const mode = state.activeFilter.mode || "contains";
        const term = String(state.activeFilter.term || "");
        if (mode === "is_null") query += " WHERE " + column + " IS NULL";
        else if (mode === "not_null") query += " WHERE " + column + " IS NOT NULL";
        else if (["equal", "not_equal", "greater", "less"].includes(mode)) {
          const operator = mode === "equal" ? "=" : mode === "not_equal" ? "<>" : mode === "greater" ? ">" : "<";
          query += " WHERE " + column + " " + operator + " $1";
          parameters = [term];
        } else if (mode === "between") {
          query += " WHERE " + column + " BETWEEN $1 AND $2";
          parameters = [term, String(state.activeFilter.termTo || "")];
        } else {
          const pattern = mode === "exact" ? term : mode === "starts" ? term + "%" : mode === "ends" ? "%" + term : "%" + term + "%";
          query += " WHERE " + column + "::text ILIKE $1";
          parameters = [pattern];
        }
      }
      if (state.globalSearchTerm && state.columns.length) {
        const escapedTerm = state.globalSearchTerm.replace(/[\\%_]/g, "\\$&");
        const pattern = "%" + escapedTerm + "%";
        const clauses = state.columns.map(column => this.sqlIdentifier(column) + "::text ILIKE $" + (parameters.length + 1));
        parameters.push(pattern);
        query += (state.activeFilter ? " AND (" : " WHERE (") + clauses.join(" OR ") + ")";
      }
      const data = await this.explorerQuery(query, "Contando registros...", parameters);
      const rows = this.explorerRows(data);
      const total = rows[0]?.total;
      if (total === undefined || !/^\d+$/.test(String(total))) throw new Error("O Supabase não retornou uma contagem válida.");
      this.explorerStatus("Total encontrado: " + Number(total).toLocaleString("pt-BR") + " registro(s)" + (state.activeFilter ? " com o filtro atual." : " na tabela."));
    } catch (error) {
      this.explorerStatus(error?.message || "Não foi possível contar os registros.");
    } finally {
      state.busy = false;
      this.setExplorerActionState();
    }
  },
  async clearExplorerFilters() {
    const state = this.explorerState;
    if (!state.tables.includes(state.table) || state.busy) return;
    if (!window.confirm("Isso removerá os filtros e a ordenação e fará uma nova consulta à tabela. Deseja continuar?")) return;
    state.activeFilter = null;
    state.globalSearchTerm = "";
    const globalSearch = this.el("supabaseExplorerGlobalSearch");
    if (globalSearch) globalSearch.value = "";
    state.sortColumn = "";
    state.sortDirection = "ASC";
    state.offset = 0;
    const filterColumn = this.el("supabaseExplorerFilterColumn");
    const filterMode = this.el("supabaseExplorerFilterMode");
    const filterTerm = this.el("supabaseExplorerFilterTerm");
    const filterTermTo = this.el("supabaseExplorerFilterTermTo");
    const sortColumn = this.el("supabaseExplorerSortColumn");
    const sortDirection = this.el("supabaseExplorerSortDirection");
    if (filterColumn) filterColumn.value = "";
    if (filterMode) filterMode.value = "contains";
    if (filterTerm) { filterTerm.value = ""; filterTerm.disabled = false; filterTerm.placeholder = "Digite o valor para localizar"; }
    if (filterTermTo) { filterTermTo.value = ""; filterTermTo.hidden = true; filterTermTo.disabled = true; }
    if (sortColumn) sortColumn.value = "";
    if (sortDirection) sortDirection.value = "ASC";
    this.setExplorerActionState();
    return this.loadExplorerRecordsPage("current");
  },
  async loadExplorerRecordsPage(direction) {
    const state = this.explorerState;
    const { schema, table } = state;
    if (!state.tables.includes(table) || state.busy) return;
    const previousOffset = state.offset;
    if (direction === "next" && state.hasMore) state.offset += 50;
    if (direction === "previous") state.offset = Math.max(0, state.offset - 50);
    const browseButton = this.el("supabaseExplorerBrowse");
    state.busy = true;
    if (browseButton) browseButton.disabled = true;
    this.setExplorerActionState();
    const host = this.el("supabaseExplorerRecordResults");
    if (host) host.textContent = "Carregando registros...";
    try {
      const from = this.sqlIdentifier(schema) + "." + this.sqlIdentifier(table);
      let query = "SELECT * FROM " + from;
      let parameters = [];
      if (state.activeFilter) {
        const filterColumn = this.sqlIdentifier(state.activeFilter.column);
        const mode = state.activeFilter.mode || "contains";
        const term = String(state.activeFilter.term || "");
        if (mode === "is_null") {
          query += " WHERE " + filterColumn + " IS NULL";
        } else if (mode === "not_null") {
          query += " WHERE " + filterColumn + " IS NOT NULL";
        } else if (mode === "equal" || mode === "not_equal" || mode === "greater" || mode === "less") {
          const operator = mode === "equal" ? "=" : mode === "not_equal" ? "<>" : mode === "greater" ? ">" : "<";
          query += " WHERE " + filterColumn + " " + operator + " $1";
          parameters = [term];
        } else if (mode === "between") {
          query += " WHERE " + filterColumn + " BETWEEN $1 AND $2";
          parameters = [term, String(state.activeFilter.termTo || "")];
        } else {
          const pattern = mode === "exact" ? term : mode === "starts" ? term + "%" : mode === "ends" ? "%" + term : "%" + term + "%";
          query += " WHERE " + filterColumn + "::text ILIKE $1";
          parameters = [pattern];
        }
      }
      if (state.globalSearchTerm && state.columns.length) {
        const escapedTerm = state.globalSearchTerm.replace(/[\\%_]/g, "\\$&");
        const pattern = "%" + escapedTerm + "%";
        const clauses = state.columns.map(column => this.sqlIdentifier(column) + "::text ILIKE $" + (parameters.length + 1));
        parameters.push(pattern);
        query += (state.activeFilter ? " AND (" : " WHERE (") + clauses.join(" OR ") + ")";
      }
      if (state.sortColumn && state.columns.includes(state.sortColumn)) {
        query += " ORDER BY " + this.sqlIdentifier(state.sortColumn) + " " + (state.sortDirection === "DESC" ? "DESC" : "ASC") + " NULLS LAST, 1";
      } else {
        query += " ORDER BY 1";
      }
      query += " LIMIT 51 OFFSET " + state.offset;
      const data = await this.explorerQuery(
        query,
        state.activeFilter ? "Carregando página da pesquisa..." : "Carregando registros...",
        parameters
      );
      const rows = this.explorerRows(data);
      state.hasMore = rows.length > 50;
      state.lastRows = rows.slice(0, 50);
      const pageColumns = Object.keys(state.lastRows[0] || {}).slice(0, 30);
      this.renderExplorerColumnOptions(pageColumns);
      this.renderExplorerRows("supabaseExplorerRecordResults", state.lastRows, state.activeFilter ? "Nenhum registro corresponde ao filtro informado." : "A tabela não possui registros nesta página.");
      const page = Math.floor(state.offset / 50) + 1;
      const label = state.activeFilter ? "Pesquisa • " + state.activeFilter.column : "Registros";
      this.explorerStatus(label + " • Página " + page + " • " + Math.min(rows.length, 50) + " registro(s) exibido(s).");
    } catch (error) {
      state.offset = previousOffset;
      this.explorerStatus(error?.message || "Não foi possível carregar os registros.");
      if (host) host.textContent = error?.message || "Falha ao carregar registros.";
    } finally {
      state.busy = false;
      this.setExplorerActionState();
    }
  },
  async browseExplorerRecords(direction) {
    const state = this.explorerState;
    if (!state.tables.includes(state.table) || state.busy) return;
    if (direction === "current") {
      state.offset = 0;
      state.activeFilter = null;
    }
    if (!window.confirm("Os registros podem conter dados pessoais ou privados. A consulta usa a permissão database_read e pode não aplicar as políticas RLS normais. Deseja continuar?")) return;
    return this.loadExplorerRecordsPage(direction);
  },
  resetForAccountSwitch() {
    this.explorerState = {
      schemas: [], tables: [], columns: [], schema: "", table: "", offset: 0,
      hasMore: false, activeFilter: null, globalSearchTerm: "", sortColumn: "",
      sortDirection: "ASC", selectedColumns: null, lastRows: [], busy: false
    };
    const placeholders = {
      supabaseSqlResults: "Selecione um projeto para executar consultas.",
      supabaseExplorerConstraintResults: "Selecione uma tabela para consultar chaves e índices.",
      supabaseExplorerIndexResults: "Os índices serão exibidos após a consulta.",
      supabaseExplorerSecurityAuditResults: "Selecione um esquema para iniciar a auditoria.",
      supabaseExplorerRlsResults: "Selecione uma tabela e solicite a verificação de RLS.",
      supabaseExplorerStructureResults: "Selecione uma tabela e toque em VER ESTRUTURA.",
      supabaseExplorerRecordResults: "Os registros só serão carregados após sua confirmação.",
      supabaseCompareResults: "Selecione duas tabelas para comparar."
    };
    Object.entries(placeholders).forEach(([id, message]) => {
      const node = this.el(id);
      if (node) node.textContent = message;
    });
    ["supabaseExplorerSchema", "supabaseExplorerTable", "supabaseCompareTableA", "supabaseCompareTableB",
      "supabaseExplorerFilterColumn", "supabaseExplorerSortColumn"].forEach(id => {
      const select = this.el(id);
      if (!select) return;
      select.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Carregue os dados novamente...";
      select.appendChild(option);
      select.disabled = true;
    });
    ["supabaseExplorerGlobalSearch", "supabaseExplorerFilterTerm", "supabaseExplorerFilterTermTo"].forEach(id => {
      const input = this.el(id);
      if (input) input.value = "";
    });
    this.el("supabaseExplorerColumnOptions")?.replaceChildren();
    this.el("supabaseExplorerStatus") && (this.el("supabaseExplorerStatus").textContent = "Conta alterada. Carregue os esquemas novamente.");
    this.el("supabaseExplorerSecurityAuditStatus") && (this.el("supabaseExplorerSecurityAuditStatus").textContent = "Selecione um esquema para iniciar a auditoria.");
    this.el("supabaseExplorerRlsStatus") && (this.el("supabaseExplorerRlsStatus").textContent = "Selecione uma tabela para consultar RLS.");
    this.el("supabaseCompareStatus") && (this.el("supabaseCompareStatus").textContent = "Selecione duas tabelas diferentes.");
    this.el("supabaseSqlStatus") && (this.el("supabaseSqlStatus").textContent = "Conta alterada. Selecione um projeto para consultar.");
    this.renderSqlHistory();
    this.setExplorerActionState();
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.el("supabaseRunSql")?.addEventListener("click", () => this.run());
    this.el("supabaseClearSqlHistory")?.addEventListener("click", () => this.clearSqlHistory());
    this.el("supabaseProjectSelect")?.addEventListener("change", () => this.renderSqlHistory());
    this.renderSqlHistory();
    this.el("supabaseListTables")?.addEventListener("click", () => this.listTables());
    this.el("supabaseClearSql")?.addEventListener("click", () => {
      const input = this.el("supabaseSqlQuery");
      const output = this.el("supabaseSqlResults");
      if (input) input.value = "";
      if (output) output.textContent = "Os resultados aparecerão aqui.";
      this.status("Consulta e resultados limpos.");
    });
    this.el("supabaseExplorerLoadSchemas")?.addEventListener("click", () => this.loadExplorerSchemas());
    this.el("supabaseExplorerSchema")?.addEventListener("change", event => {
      const structure = this.el("supabaseExplorerStructureResults");
      const records = this.el("supabaseExplorerRecordResults");
      if (structure) structure.textContent = "Selecione uma tabela e toque em VER ESTRUTURA.";
      if (records) records.textContent = "Os registros só serão carregados após sua confirmação.";
      this.loadExplorerTables(event.target.value);
    });
    this.el("supabaseExplorerTable")?.addEventListener("change", event => {
      this.explorerState.table = event.target.value;
      this.explorerState.lastRows = [];
      this.explorerState.selectedColumns = null;
      this.el("supabaseExplorerColumnOptions")?.replaceChildren();
      this.explorerState.columns = [];
      this.explorerState.sortColumn = "";
      this.explorerState.sortDirection = "ASC";
      const sortSelect = this.el("supabaseExplorerSortColumn");
      if (sortSelect) { sortSelect.replaceChildren(); sortSelect.disabled = true; }
      const sortButton = this.el("supabaseExplorerApplySort");
      if (sortButton) sortButton.disabled = true;
      this.explorerState.activeFilter = null;
      const filterSelect = this.el("supabaseExplorerFilterColumn");
      if (filterSelect) { filterSelect.replaceChildren(); filterSelect.disabled = true; }
      const filterTerm = this.el("supabaseExplorerFilterTerm");
      if (filterTerm) filterTerm.value = "";
      this.explorerState.offset = 0;
      this.explorerState.hasMore = false;
      const structure = this.el("supabaseExplorerStructureResults");
      const records = this.el("supabaseExplorerRecordResults");
      const rls = this.el("supabaseExplorerRlsResults");
      if (rls) rls.textContent = "Selecione uma tabela e solicite a verificação de RLS.";
      if (structure) structure.textContent = "Toque em VER ESTRUTURA para consultar esta tabela.";
      if (records) records.textContent = "Toque em VER REGISTROS para consultar os dados, após a confirmação.";
      this.setExplorerActionState();
    });
    this.el("supabaseExplorerSecurityAudit")?.addEventListener("click", () => this.auditSchemaSecurity());
    this.el("supabaseCompareTableA")?.addEventListener("change", () => this.setExplorerActionState());
    this.el("supabaseCompareTableB")?.addEventListener("change", () => this.setExplorerActionState());
    this.el("supabaseCompareStructures")?.addEventListener("click", () => this.compareStructures());
    this.el("supabaseExplorerStructure")?.addEventListener("click", () => this.inspectExplorerTable());
    this.el("supabaseExplorerLoadColumns")?.addEventListener("click", () => this.loadExplorerColumns());
    this.el("supabaseExplorerSearch")?.addEventListener("click", () => this.searchExplorerRecords());
    this.el("supabaseExplorerGlobalSearch")?.addEventListener("keydown", event => { if (event.key === "Enter") this.searchExplorerRecords(); });
    this.el("supabaseExplorerClearFilters")?.addEventListener("click", () => this.clearExplorerFilters());
    this.el("supabaseExplorerCount")?.addEventListener("click", () => this.countExplorerRecords());
    this.el("supabaseExplorerApplySort")?.addEventListener("click", () => this.applyExplorerSort());
    this.el("supabaseExplorerSortColumn")?.addEventListener("change", () => this.setExplorerActionState());
    this.el("supabaseExplorerExportCsv")?.addEventListener("click", () => this.exportExplorerCsv());
    this.el("supabaseExplorerCopyJson")?.addEventListener("click", () => this.copyExplorerPageJson());
    this.el("supabaseExplorerSelectAllColumns")?.addEventListener("click", () => {
      const keys = Object.keys(this.explorerState.lastRows[0] || {}).slice(0, 30);
      this.setExplorerSelectedColumns(keys);
    });
    this.el("supabaseExplorerClearColumns")?.addEventListener("click", () => this.setExplorerSelectedColumns([]));
    this.el("supabaseExplorerFilterColumn")?.addEventListener("change", () => this.setExplorerActionState());
    this.el("supabaseExplorerFilterMode")?.addEventListener("change", event => {
      const rangeEnd = this.el("supabaseExplorerFilterTermTo");
      const noValue = ["is_null", "not_null"].includes(event.target.value);
      const isRange = event.target.value === "between";
      const term = this.el("supabaseExplorerFilterTerm");
      if (term) { term.disabled = noValue; term.placeholder = noValue ? "Este filtro não precisa de valor" : "Digite o valor para localizar"; }
      if (rangeEnd) { rangeEnd.hidden = !isRange; rangeEnd.disabled = !isRange; }
    });
    this.el("supabaseExplorerRelations")?.addEventListener("click", () => this.inspectExplorerRelations());
    this.el("supabaseExplorerRls")?.addEventListener("click", () => this.inspectExplorerRls());
    this.el("supabaseExplorerBrowse")?.addEventListener("click", () => {
      this.explorerState.offset = 0;
      this.browseExplorerRecords("current");
    });
    this.el("supabaseExplorerPrevious")?.addEventListener("click", () => this.browseExplorerRecords("previous"));
    this.el("supabaseExplorerNext")?.addEventListener("click", () => this.browseExplorerRecords("next"));
    this.setExplorerActionState();
  }
};
