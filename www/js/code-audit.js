window.AUTO = window.AUTO || {};

window.AUTO.codeAudit = {
  initialized: false,
  maxFiles: 35,
  maxFileBytes: 60000,
  maxTotalBytes: 220000,
  element(id) { return document.getElementById(id); },
  status(message) {
    const node = this.element("codeAuditStatus");
    if (node) node.textContent = message;
  },
  addFinding(list, level, file, line, message) {
    list.push({ level, file, line: line || 1, message });
  },
  resolveLocalPath(fromFile, reference) {
    const raw = String(reference || "").trim();
    const clean = raw.split(/[?#]/)[0];
    if (!clean || /^(?:[a-z]+:|\/\/|#)/i.test(clean) || clean.startsWith("@")) return null;
    // Bare package names (for example "react") are not repository-relative files.
    if (!clean.startsWith("./") && !clean.startsWith("../") && !clean.startsWith("/")) return null;
    const parts = clean.startsWith("/") ? [] : fromFile.split("/").slice(0, -1);
    clean.replace(/^\//, "").split("/").forEach(part => {
      if (!part || part === ".") return;
      if (part === "..") parts.pop();
      else parts.push(part);
    });
    return parts.join("/");
  },
  resolveHtmlAssetPath(htmlFile, reference, treePaths) {
    const clean = String(reference || "").split(/[?#]/)[0];
    if (!clean || /^(?:[a-z]+:|\/\/|#)/i.test(clean)) return null;
    const normalized = clean.replace(/^\.\//, "").replace(/^\//, "");
    const candidates = [];
    if (clean.startsWith("/")) {
      candidates.push(normalized, "www/" + normalized);
    } else {
      candidates.push(this.resolveLocalPath(htmlFile, clean), normalized);
      if (htmlFile.startsWith("www/")) candidates.push("www/" + normalized);
    }
    return candidates.find(candidate => candidate && treePaths.has(candidate)) || null;
  },
  lineAt(source, index) {
    return source.slice(0, index).split("\n").length;
  },
  decodeBase64(value) {
    const binary = atob(String(value || "").replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  },
  async readFile(repository, branch, path) {
    const monitor = window.AUTO.githubMonitor;
    const encodedRepo = repository.split("/").map(encodeURIComponent).join("/");
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const data = await monitor.request("/repos/" + encodedRepo + "/contents/" + encodedPath + "?ref=" + encodeURIComponent(branch));
    if (data.encoding !== "base64" || !data.content) throw new Error("Conteúdo indisponível");
    return this.decodeBase64(data.content);
  },
  scanJavaScript(path, source, treePaths, findings) {
    const checks = [
      { re: /\bdebugger\s*;?/g, level: "warning", text: "Instrução debugger deixada no código." },
      { re: /\beval\s*\(/g, level: "error", text: "Uso de eval(): pode executar código dinâmico inseguro." },
      { re: /\bnew\s+Function\s*\(/g, level: "warning", text: "Construção dinâmica de função; revise a necessidade e a origem do conteúdo." },
      { re: /\b(TODO|FIXME)\b/gi, level: "warning", text: "Comentário TODO/FIXME: tarefa ou correção pendente." },
      { re: /catch\s*\([^)]*\)\s*\{\s*\}/g, level: "warning", text: "Bloco catch vazio: uma falha pode estar sendo ignorada." },
      { re: /\.innerHTML\s*\+=|\.innerHTML\s*=|\binsertAdjacentHTML\s*\(/g, level: "warning", text: "Manipulação de HTML: confirme que o conteúdo inserido é confiável ou sanitizado para evitar XSS." },
      { re: /\bdocument\.write(?:ln)?\s*\(/g, level: "warning", text: "document.write pode sobrescrever o documento e introduzir riscos ao inserir conteúdo não confiável." },
      { re: /\bwindow\.open\s*\(/g, level: "warning", text: "Abertura de janela: valide a URL e use proteção contra acesso à janela de origem quando aplicável." },
      { re: /(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, level: "error", text: "Possível token de acesso escrito diretamente no arquivo. Revogue-o se for real." },
      { re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, level: "error", text: "Possível chave privada incluída no código." }
    ];
    checks.forEach(check => {
      let match;
      while ((match = check.re.exec(source)) !== null) {
        this.addFinding(findings, check.level, path, this.lineAt(source, match.index), check.text);
        if (findings.length >= 150) break;
      }
    });
    for (const match of source.matchAll(/http:\/\/[^\s"'<>]+/gi)) {
      const url = match[0].replace(/[),;]+$/, "");
      if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url)) continue;
      this.addFinding(findings, "warning", path, this.lineAt(source, match.index),
        "URL HTTP sem criptografia encontrada no JavaScript: " + url.slice(0, 180));
    }
    const storageChecks = [
      {
        re: /\b(?:localStorage|sessionStorage)\.setItem\s*\(\s*(["'])[^"']*(?:token|senha|password|secret|credential|api[_-]?key)[^"']*\1/gi,
        text: "Chave com nome sensível gravada no armazenamento do navegador; evite guardar tokens, senhas ou credenciais em localStorage/sessionStorage."
      },
      {
        re: /\b(?:localStorage|sessionStorage)\.setItem\s*\(\s*[^,]+,\s*[^)]*(?:password|senha|accessToken|refreshToken|apiKey|secret|credential)\b/gi,
        text: "Possível dado sensível enviado ao armazenamento do navegador; confirme se é necessário e se há proteção adequada."
      }
    ];
    storageChecks.forEach(check => {
      let match;
      while ((match = check.re.exec(source)) !== null) {
        this.addFinding(findings, "warning", path, this.lineAt(source, match.index), check.text);
      }
    });
    for (const match of source.matchAll(/\bdocument\.cookie\s*=\s*([^;\n]+)/gi)) {
      const cookie = match[1];
      const missing = [];
      if (!/\bSecure\b/i.test(cookie)) missing.push("Secure");
      if (!/\bSameSite\s*=/i.test(cookie)) missing.push("SameSite");
      this.addFinding(findings, "warning", path, this.lineAt(source, match.index),
        "Cookie configurado via JavaScript; revise as flags " + (missing.length ? "ausentes (" + missing.join(", ") + ")" : "de segurança") +
        ". Cookies que protegem sessão devem ser definidos no servidor com HttpOnly quando aplicável.");
    }
    const runtimeChecks = [
      {
        re: /\bparseInt\s*\(\s*[^,()]+?\s*\)/g,
        text: "parseInt chamado sem informar a base numérica; use o segundo argumento 10 para evitar interpretações inconsistentes."
      },
      {
        re: /\.forEach\s*\(\s*async\b/g,
        text: "forEach com callback async: o loop não aguarda as Promises e pode deixar rejeições sem tratamento. Considere for...of ou Promise.all(map())."
      },
      {
        re: /\b(?:setTimeout|setInterval)\s*\(\s*["']/g,
        text: "Temporizador recebe código como texto; prefira passar uma função para evitar execução dinâmica."
      }
    ];
    runtimeChecks.forEach(check => {
      let match;
      while ((match = check.re.exec(source)) !== null) {
        this.addFinding(findings, "warning", path, this.lineAt(source, match.index), check.text);
      }
    });
    const imports = [
      ...Array.from(source.matchAll(/\b(?:import|export)\s+(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g), m => ({ value: m[1], index: m.index })),
      ...Array.from(source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g), m => ({ value: m[1], index: m.index })),
      ...Array.from(source.matchAll(/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g), m => ({ value: m[1], index: m.index }))
    ];
    imports.forEach(ref => {
      const resolved = this.resolveLocalPath(path, ref.value);
      if (!resolved) return;
      const variants = [resolved, resolved + ".js", resolved + ".mjs", resolved + ".cjs", resolved + "/index.js", resolved + "/index.mjs"];
      if (!variants.some(candidate => treePaths.has(candidate))) {
        this.addFinding(findings, "error", path, this.lineAt(source, ref.index), "Importação local não encontrada: " + ref.value);
      }
    });
  },
  scanCss(path, source, treePaths, findings) {
    for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const reference = match[1].trim();
      const resolved = this.resolveLocalPath(path, reference);
      if (!resolved) continue;
      if (!treePaths.has(resolved)) {
        this.addFinding(findings, "warning", path, this.lineAt(source, match.index), "Recurso local do CSS não encontrado: " + reference);
      }
    }
  },
  scanHtml(path, source, treePaths, findings) {
    const refs = [
      ...Array.from(source.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi), m => ({ value: m[1], kind: "script" })),
      ...Array.from(source.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.css(?:\?[^"']*)?)["']/gi), m => ({ value: m[1], kind: "estilo" })),
      ...Array.from(source.matchAll(/<(?:img|source|audio|video|track|embed|input)\b[^>]*\bsrc=["']([^"']+)["']/gi), m => ({ value: m[1], kind: "mídia" })),
      ...Array.from(source.matchAll(/<video\b[^>]*\bposter=["']([^"']+)["']/gi), m => ({ value: m[1], kind: "imagem de capa" }))
    ];
    refs.forEach(ref => {
      const value = ref.value.split("?")[0].split("#")[0];
      if (/^(https?:|data:|\/\/|#)/i.test(value)) return;
      if (!this.resolveHtmlAssetPath(path, value, treePaths)) {
        this.addFinding(findings, "error", path, this.lineAt(source, source.indexOf(ref.value)), "Arquivo " + ref.kind + " referenciado não encontrado: " + value);
      }
    });
    for (const match of source.matchAll(/<a\b[^>]*>/gi)) {
      const tag = match[0];
      if (/\btarget\s*=\s*["']_blank["']/i.test(tag) &&
          !/\brel\s*=\s*["'][^"']*\b(?:noopener|noreferrer)\b/i.test(tag)) {
        this.addFinding(findings, "warning", path, this.lineAt(source, match.index),
          'Link com target="_blank" sem rel="noopener" ou "noreferrer"; revise a proteção da nova aba.');
      }
      const href = tag.match(/\bhref\s*=\s*["'](http:\/\/[^"']+)["']/i);
      if (href) {
        this.addFinding(findings, "warning", path, this.lineAt(source, match.index),
          "Link externo usa HTTP sem criptografia: " + href[1].slice(0, 180));
      }
    }
    for (const formMatch of source.matchAll(/<form\b[^>]*>[\s\S]*?<\/form\s*>/gi)) {
      const formTag = formMatch[0].match(/^<form\b[^>]*>/i)?.[0] || "";
      const hasPassword = /<input\b[^>]*\btype=["']?password\b/i.test(formMatch[0]);
      if (!hasPassword) continue;
      const formLine = this.lineAt(source, formMatch.index);
      const action = formTag.match(/\baction\s*=\s*["']([^"']+)["']/i)?.[1] || "";
      if (/^http:\/\//i.test(action)) {
        this.addFinding(findings, "error", path, formLine,
          "Formulário envia dados para um endereço HTTP sem criptografia: " + action.slice(0, 160));
      }
      const method = formTag.match(/\bmethod\s*=\s*["']?([a-z]+)/i)?.[1]?.toLowerCase() || "get";
      if (method === "get") {
        this.addFinding(findings, "error", path, formLine,
          "Formulário com campo de senha usa GET; dados sensíveis podem aparecer na URL. Prefira POST.");
      }
      for (const inputMatch of formMatch[0].matchAll(/<input\b[^>]*\btype=["']?password\b[^>]*>/gi)) {
        if (!/\bautocomplete\s*=/i.test(inputMatch[0])) {
          this.addFinding(findings, "warning", path, formLine + this.lineAt(formMatch[0], inputMatch.index) - 1,
            "Campo de senha sem autocomplete explícito; revise o uso de current-password ou new-password.");
        }
      }
    }
    const ids = new Map();
    for (const match of source.matchAll(/\bid=["']([^"']+)["']/gi)) {
      const id = match[1];
      if (ids.has(id)) this.addFinding(findings, "warning", path, this.lineAt(source, match.index), "ID HTML duplicado: " + id);
      else ids.set(id, true);
    }
  },
  render(findings) {
    const list = this.element("codeAuditResults");
    if (!list) return;
    list.replaceChildren();
    const filter = this.element("codeAuditFilter")?.value || "all";
    const visibleFindings = findings.filter(item => filter === "all" || item.level === filter);
    if (!visibleFindings.length) {
      const item = document.createElement("div");
      item.className = "github-monitor-item";
      item.textContent = findings.length ? "Nenhum resultado corresponde a este filtro." : "Nenhum padrão problemático foi encontrado nas verificações realizadas.";
      list.appendChild(item);
      return;
    }
    findings.sort((a, b) => (a.level === "error" ? 0 : 1) - (b.level === "error" ? 0 : 1) || a.file.localeCompare(b.file) || a.line - b.line);
    visibleFindings.slice(0, 150).forEach(finding => {
      const item = document.createElement("div");
      item.className = "github-monitor-item code-audit-finding";
      const title = document.createElement("strong");
      title.textContent = (finding.level === "error" ? "ERRO • " : "ATENÇÃO • ") + finding.message;
      const detail = document.createElement("span");
      detail.textContent = finding.file + " • linha " + finding.line;
      const link = document.createElement("a");
      const repository = this.lastRepository || "";
      const branch = this.lastBranch || "main";
      const encodedPath = finding.file.split("/").map(encodeURIComponent).join("/");
      link.href = finding.url || ("https://github.com/" + repository + "/blob/" + branch.split("/").map(encodeURIComponent).join("/") + "/" + encodedPath + "#L" + finding.line);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = finding.url ? "Abrir compilação no GitHub" : "Abrir esta linha no GitHub";
      item.append(title, detail, link);
      list.appendChild(item);
    });
  },
  async inspectLatestBuildFailure(repository, encodedRepo) {
    const monitor = window.AUTO.githubMonitor;
    const runs = await monitor.request("/repos/" + encodedRepo + "/actions/runs?per_page=8");
    const failedRun = (runs.workflow_runs || []).find(run => run.status === "completed" && run.conclusion === "failure");
    if (!failedRun) return 0;

    const runUrl = failedRun.html_url || ("https://github.com/" + repository + "/actions/runs/" + failedRun.id);
    let jobsData;
    try {
      jobsData = await monitor.request("/repos/" + encodedRepo + "/actions/runs/" + failedRun.id + "/jobs?per_page=20");
    } catch (error) {
      this.addFinding(this._activeFindings, "error", ".github/workflows", 1,
        "A compilação #" + failedRun.run_number + " falhou, mas não foi possível consultar os detalhes: " + (error.message || "erro do GitHub") + ".");
      this._activeFindings[this._activeFindings.length - 1].url = runUrl;
      return 1;
    }

    const failedJobs = (jobsData.jobs || []).filter(job => job.conclusion === "failure");
    let added = 0;
    for (const job of failedJobs) {
      const failedSteps = (job.steps || []).filter(step => step.conclusion === "failure");
      let annotations = [];
      if (job.check_run_url && job.check_run_url.includes("/check-runs/")) {
        const checkRunId = job.check_run_url.split("/check-runs/").pop().split(/[/?#]/)[0];
        if (/^\d+$/.test(checkRunId)) {
          try {
            annotations = await monitor.request("/repos/" + encodedRepo + "/check-runs/" + checkRunId + "/annotations?per_page=50");
          } catch (_) {}
        }
      }
      const usefulAnnotations = Array.isArray(annotations) ? annotations.filter(item => item.message || item.title) : [];
      if (usefulAnnotations.length) {
        usefulAnnotations.slice(0, 12).forEach(annotation => {
          this.addFinding(this._activeFindings, "error", annotation.path || ".github/workflows", annotation.start_line || 1,
            "Build #" + failedRun.run_number + " • " + (job.name || "Job") + ": " + (annotation.title ? annotation.title + " — " : "") + (annotation.message || "Falha indicada pelo GitHub") +
            (annotation.end_line && annotation.end_line !== annotation.start_line ? " (linhas " + annotation.start_line + "–" + annotation.end_line + ")" : ""));
          this._activeFindings[this._activeFindings.length - 1].url = runUrl;
          added++;
        });
      } else {
        const stepNames = failedSteps.map(step => step.name).filter(Boolean);
        const detail = stepNames.length ? "Etapa com falha: " + stepNames.join(", ") + "." : "O GitHub marcou este job como falho, mas não forneceu anotação detalhada.";
        this.addFinding(this._activeFindings, "error", ".github/workflows", 1,
          "Build #" + failedRun.run_number + " • " + (job.name || "Job") + ": " + detail);
        this._activeFindings[this._activeFindings.length - 1].url = runUrl;
        added++;
      }
    }
    if (!failedJobs.length) {
      this.addFinding(this._activeFindings, "error", ".github/workflows", 1,
        "A compilação #" + failedRun.run_number + " (" + (failedRun.name || "GitHub Actions") + ") falhou; o GitHub não retornou jobs com falha.");
      this._activeFindings[this._activeFindings.length - 1].url = runUrl;
      added++;
    }
    return added;
  },
  async run() {
    const button = this.element("codeAuditRun");
    const monitor = window.AUTO.githubMonitor;
    const repository = this.element("githubRepository")?.value || monitor?.defaultRepository;
    const branch = this.element("githubBranch")?.value || localStorage.getItem(monitor?.branchStorageKey || "") || "";
    if (!monitor || !repository) {
      this.status("Monitor GitHub indisponível. Abra a área GitHub primeiro.");
      return;
    }
    if (button) { button.disabled = true; button.textContent = "ANALISANDO..."; }
    const findings = [];
    try {
      this.status("Consultando a estrutura do repositório...");
      const encodedRepo = repository.split("/").map(encodeURIComponent).join("/");
      const details = await monitor.request("/repos/" + encodedRepo);
      const selectedBranch = branch || details.default_branch;
      this.lastRepository = repository;
      this.lastBranch = selectedBranch;
      const treeData = await monitor.request("/repos/" + encodedRepo + "/git/trees/" + encodeURIComponent(selectedBranch) + "?recursive=1");
      if (treeData.truncated) this.status("A árvore é extensa; serão analisados os primeiros arquivos compatíveis.");
      const tree = Array.isArray(treeData.tree) ? treeData.tree : [];
      const treePaths = new Set(tree.filter(item => item.type === "blob").map(item => item.path));
      if (treeData.truncated) {
        this.addFinding(findings, "warning", ".",
          1, "A árvore do repositório foi truncada pelo GitHub; alguns caminhos podem não ter sido verificados.");
      }
      const candidates = tree.filter(item => item.type === "blob" && item.size <= this.maxFileBytes &&
        /\.(?:js|mjs|cjs|html|json|yml|yaml|css)$/i.test(item.path) &&
        !/(?:node_modules|\.git|dist|build|android\/\.gradle)\//i.test(item.path));
      candidates.sort((a, b) => (a.path === "www/index.html" ? -1 : b.path === "www/index.html" ? 1 : 0) || a.path.localeCompare(b.path));
      const selected = [];
      let totalBytes = 0;
      for (const file of candidates) {
        if (selected.length >= this.maxFiles || totalBytes + file.size > this.maxTotalBytes) continue;
        selected.push(file);
        totalBytes += file.size || 0;
      }
      const skippedFiles = candidates.length - selected.length;
      if (skippedFiles > 0) {
        this.addFinding(findings, "warning", ".", 1,
          "Análise parcial: " + selected.length + " de " + candidates.length +
          " arquivos compatíveis foram selecionados pelos limites de segurança; " +
          skippedFiles + " ficaram fora desta execução. Faça outra análise após restringir a branch ou os diretórios.");
      }
      if (!selected.length) throw new Error("Nenhum arquivo compatível encontrado nesta branch.");
      let completed = 0;
      for (let offset = 0; offset < selected.length; offset += 4) {
        const batch = selected.slice(offset, offset + 4);
        const results = await Promise.all(batch.map(async file => {
          try { return { file, source: await this.readFile(repository, selectedBranch, file.path) }; }
          catch (error) { return { file, error }; }
        }));
        results.forEach(result => {
          completed++;
          if (result.error) {
            this.addFinding(findings, "warning", result.file.path, 1, "Não foi possível ler este arquivo: " + (result.error.message || "erro de consulta"));
            return;
          }
          if (/\.(?:js|mjs|cjs)$/i.test(result.file.path)) this.scanJavaScript(result.file.path, result.source, treePaths, findings);
          if (/\.html$/i.test(result.file.path)) this.scanHtml(result.file.path, result.source, treePaths, findings);
          if (/\.css$/i.test(result.file.path)) this.scanCss(result.file.path, result.source, treePaths, findings);
          if (/\.json$/i.test(result.file.path)) {
            try { JSON.parse(result.source); }
            catch (error) { this.addFinding(findings, "error", result.file.path, this.lineAt(result.source, Math.max(0, Number(String(error.message).match(/position (\d+)/i)?.[1] || 0))), "JSON inválido: " + error.message); }
          }
        });
        this.status("Analisando arquivos... " + completed + "/" + selected.length);
      }
      try {
        this._activeFindings = findings;
        const buildDetails = await this.inspectLatestBuildFailure(repository, encodedRepo);
        if (buildDetails) this.status("Análise de código concluída; também encontrei detalhes de uma compilação com falha.");
      } catch (_) {
        // A análise estática continua útil mesmo quando a API de Actions não está disponível.
      } finally {
        this._activeFindings = null;
      }
      const errors = findings.filter(item => item.level === "error").length;
      const warnings = findings.length - errors;
      const title = this.element("codeAuditTitle");
      const meta = this.element("codeAuditMeta");
      const counts = this.element("codeAuditCounts");
      const partial = findings.some(item => /análise parcial|árvore do repositório foi truncada|não foi possível ler este arquivo/i.test(item.message));
      const risk = this.element("codeAuditRisk");
      if (title) title.textContent = errors ? "Análise concluída • requer atenção" : "Análise concluída";
      if (meta) meta.textContent = repository + " • branch " + selectedBranch;
      if (risk) {
        risk.textContent = partial
          ? (errors ? "Classificação: risco alto • análise parcial; alguns arquivos não foram verificados." : "Classificação: inconclusiva • análise parcial; alguns arquivos não foram verificados.")
          : errors ? "Classificação: risco alto • existem problemas que precisam de revisão."
          : warnings ? "Classificação: atenção moderada • revise os alertas encontrados."
          : "Classificação: baixo risco aparente • nenhum padrão analisado foi encontrado.";
        risk.dataset.level = partial ? "partial" : errors ? "high" : warnings ? "medium" : "low";
      }
      if (counts) counts.hidden = false;
      const errorCount = this.element("codeAuditErrors");
      const warningCount = this.element("codeAuditWarnings");
      const fileCount = this.element("codeAuditFiles");
      if (errorCount) errorCount.textContent = String(errors);
      if (warningCount) warningCount.textContent = String(warnings);
      if (fileCount) fileCount.textContent = String(completed);
      this.lastFindings = findings;
      this.render(findings);
      this.status("Concluído. Foram analisados " + completed + " arquivos, respeitando os limites leves desta versão.");
      window.AUTO.logs?.add("AUTO Code analisou " + repository + ": " + errors + " problema(s), " + warnings + " alerta(s).");
    } catch (error) {
      this.status("Não foi possível concluir a análise: " + (error.message || error));
    } finally {
      if (button) { button.disabled = false; button.textContent = "ANALISAR CÓDIGOS DO REPOSITÓRIO"; }
    }
  },
  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.element("codeAuditRun")?.addEventListener("click", () => this.run());
    this.element("codeAuditFilter")?.addEventListener("change", () => this.render(this.lastFindings || []));
  }
};