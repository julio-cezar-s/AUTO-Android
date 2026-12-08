(() => {
  "use strict";

  const AUTO = window.AUTO = window.AUTO || {};
  const failures = window.__AUTO_SCRIPT_ERRORS || [];
  const requiredScripts = ["js/app.js", "js/logs.js", "js/sections.js"];
  const moduleOrder = [
    ["status", "init", true],
    ["settingsBackup", "init", false],
    ["diagnostics", "init", false],
    ["deviceBridge", "init", false],
    ["githubMonitor", "init", false],
    ["codeAudit", "init", false],
    ["supabaseProjects", "init", false],
    ["supabaseDatabase", "init", false],
    ["cloudflare", "init", false],
    ["whatsapp", "init", false],
    ["githubFiles", "init", false],
    ["githubEditor", "init", false],
    ["githubFileCompare", "init", false],
    ["githubUpload", "init", false],
    ["githubSecure", "initialize", false],
    ["automations", "init", false],
    ["notifications", "init", false],
    ["permissions", "updateDisplay", false],
    ["macroDroid", "init", false],
    ["assistant", "init", false]
  ];

  let overlay;
  let message;
  let detail;
  let retryButton;

  function createScreen() {
    if (document.getElementById("autoStartupScreen")) {
      overlay = document.getElementById("autoStartupScreen");
      message = overlay.querySelector("[data-startup-message]");
      detail = overlay.querySelector("[data-startup-detail]");
      retryButton = overlay.querySelector("button");
      return;
    }

    const style = document.createElement("style");
    style.id = "autoStartupStyles";
    style.textContent = `
      #autoStartupScreen{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:#06101f;color:#f4f6fb;font:14px system-ui,sans-serif}
      #autoStartupScreen[hidden]{display:none}
      #autoStartupScreen .startup-card{width:min(420px,100%);padding:28px;border:1px solid #b68a36;border-radius:20px;background:#0b192b;box-shadow:0 18px 60px #0008;text-align:center}
      #autoStartupScreen .startup-mark{font-size:30px;font-weight:800;letter-spacing:3px;color:#d6ad58}
      #autoStartupScreen .startup-spinner{width:34px;height:34px;margin:22px auto;border:3px solid #31445c;border-top-color:#d6ad58;border-radius:50%;animation:autoStartupSpin .8s linear infinite}
      #autoStartupScreen .startup-detail{color:#aebbd0;font-size:12px;line-height:1.6;overflow-wrap:anywhere}
      #autoStartupScreen button{margin-top:18px;padding:11px 20px;border:0;border-radius:10px;background:#d6ad58;color:#111;font-weight:700}
      @keyframes autoStartupSpin{to{transform:rotate(360deg)}}
    `;
    document.head.appendChild(style);

    overlay = document.createElement("div");
    overlay.id = "autoStartupScreen";
    overlay.innerHTML = '<div class="startup-card"><div class="startup-mark">AUTO.</div><div class="startup-spinner" aria-hidden="true"></div><h2 data-startup-message>Preparando aplicativo…</h2><p class="startup-detail" data-startup-detail>Verificando componentes e carregando áreas.</p><button type="button" hidden>Tentar novamente</button></div>';
    document.body.appendChild(overlay);
    message = overlay.querySelector("[data-startup-message]");
    detail = overlay.querySelector("[data-startup-detail]");
    retryButton = overlay.querySelector("button");
    retryButton.addEventListener("click", () => window.location.reload());
  }

  function update(title, description) {
    if (message) message.textContent = title;
    if (detail) detail.textContent = description || "";
  }

  function showFailure(title, errors) {
    update(title, errors.join(" • "));
    const spinner = overlay.querySelector(".startup-spinner");
    if (spinner) spinner.hidden = true;
    retryButton.hidden = false;
    overlay.hidden = false;
    AUTO.log?.(title + " " + errors.join("; "), "error");
  }

  async function initialize(name, methodName, required) {
    const module = AUTO[name];
    const method = module?.[methodName];
    if (typeof method !== "function") {
      const text = "Módulo não disponível: " + name;
      AUTO.log?.(text, required ? "error" : "warning");
      return !required;
    }

    try {
      await Promise.resolve(method.call(module));
      return true;
    } catch (error) {
      const text = name + ": " + (error?.message || "falha na inicialização");
      AUTO.log?.(text, required ? "error" : "warning");
      return !required;
    }
  }

  async function boot() {
    createScreen();
    overlay.hidden = false;
    retryButton.hidden = true;

    const missingScripts = failures
      .map(item => item.src)
      .filter(src => requiredScripts.some(path => src.endsWith(path)));
    if (missingScripts.length) {
      showFailure("Não foi possível carregar o núcleo do AUTO.", missingScripts);
      return;
    }

    if (!AUTO.sections || typeof AUTO.sections.load !== "function") {
      showFailure("O carregador das áreas não está disponível.", ["js/sections.js"]);
      return;
    }

    try {
      update("Carregando áreas…", "Aguarde enquanto as telas do aplicativo são preparadas.");
      await AUTO.sections.load();
    } catch (error) {
      showFailure("Não foi possível carregar todas as áreas.", [error?.message || "Falha ao carregar arquivos HTML"]);
      return;
    }

    if (typeof AUTO.persistence?.init === "function") {
      try { await Promise.resolve(AUTO.persistence.init()); }
      catch (error) { AUTO.log?.("Persistência: " + (error?.message || "falha ao iniciar"), "warning"); }
    }

    update("Inicializando recursos…", "Aguardando os módulos e suas operações assíncronas.");
    if (AUTO.analytics?.init) {
      try { await Promise.resolve(AUTO.analytics.init()); }
      catch (error) { AUTO.log?.("Analytics indisponível nesta inicialização.", "warning"); }
    }
    AUTO.analytics?.capture?.("auto_app_opened");

    const requiredFailures = [];
    for (const [name, method, required] of moduleOrder) {
      update("Inicializando " + name + "…", "Preparando os recursos do aplicativo.");
      const ok = await initialize(name, method, required);
      if (!ok) requiredFailures.push(name);
    }

    if (requiredFailures.length) {
      showFailure("Um componente essencial não iniciou.", requiredFailures);
      return;
    }

    if (typeof AUTO.persistence?.restore === "function") {
      try { await Promise.resolve(AUTO.persistence.restore()); }
      catch (error) { AUTO.log?.("Não foi possível restaurar algumas preferências.", "warning"); }
    }

    AUTO.log?.("Inicialização do painel concluída.");
    overlay.hidden = true;
    document.body.classList.add("auto-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();