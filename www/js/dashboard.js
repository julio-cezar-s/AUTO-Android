(() => {
  "use strict";

  function initializeDashboard() {
    const body = document.body;
    const status = body.querySelector(".status");
    if (!status || body.querySelector("#autoDashboardHome")) return;

    const home = document.createElement("section");
    home.id = "autoDashboardHome";
    home.className = "dashboard-home";
    home.innerHTML = '<h2>O que você deseja fazer?</h2><p class="dashboard-welcome">Escolha uma categoria para acessar as ferramentas do AUTO.</p><div class="dashboard-grid" id="autoDashboardGrid"></div>';

    const pages = document.createElement("main");
    pages.id = "autoDashboardPages";
    pages.className = "dashboard-pages";
    pages.hidden = true;

    status.insertAdjacentElement("afterend", home);
    home.insertAdjacentElement("afterend", pages);

    const findSection = (heading) => Array.from(body.querySelectorAll(":scope > .section"))
      .find((node) => node.querySelector("h2")?.textContent.trim() === heading) || null;
    const deviceHeading = Array.from(body.querySelectorAll(":scope > h2"))
      .find((node) => node.textContent.trim() === "Recursos do dispositivo");
    const deviceGrid = deviceHeading?.nextElementSibling?.classList.contains("grid")
      ? deviceHeading.nextElementSibling : null;

    const categories = [
      {
        id: "github", icon: "github", title: "GitHub",
        description: "Repositórios, commits, arquivos, compilações e credenciais.",
        nodes: [body.querySelector("#githubMonitor")]
      },
      {
        id: "code", icon: "⌨️", title: "AUTO Code",
        description: "Análise estática do código do repositório selecionado no GitHub.",
        nodes: [body.querySelector("#autoCode")]
      },
      {
        id: "diagnostics", icon: "📊", title: "Diagnóstico",
        description: "Saúde do aparelho, memória RAM e armazenamento.",
        nodes: [body.querySelector("#autoIntelligence")]
      },
      {
        id: "supabase", icon: "supabase", title: "Supabase",
        description: "Projetos, acesso protegido e integração com seus bancos de dados.",
        nodes: [body.querySelector("#supabaseIntegration")]
      },
      {
        id: "cloudflare", icon: "cloudflare", title: "Cloudflare",
        description: "Contas, zonas e serviços Cloudflare em modo somente leitura.",
        nodes: [body.querySelector("#cloudflareIntegration")]
      },
      {
        id: "security", icon: "🔐", title: "Central de Proteção",
        description: "Credenciais e acessos protegidos de GitHub, Supabase e Cloudflare.",
        nodes: [body.querySelector("#securityCredentials")]
      },
      {
        id: "whatsapp", icon: "whatsapp", title: "WhatsApp",
        description: "Abrir o WhatsApp, iniciar conversas e compartilhar conteúdo.",
        nodes: [findSection("WhatsApp")]
      },
      {
        id: "device", icon: "📱", title: "Dispositivo",
        description: "GPS, bateria, notificações, vibração e conexão.",
        nodes: [deviceHeading, deviceGrid]
      },
      {
        id: "macrodroid", icon: "🔗", title: "MacroDroid",
        description: "Integração e comunicação com o MacroDroid.",
        nodes: [findSection("Integração com MacroDroid")]
      },
      {
        id: "automation", icon: "⚡", title: "Automações e IA",
        description: "Central de automações, assistente e permissões.",
        nodes: [findSection("Central de automações")]
      },
      {
        id: "settings", icon: "🛡️", title: "Proteção das configurações",
        description: "Exportar e restaurar suas preferências com segurança.",
        nodes: [body.querySelector("#settingsBackup")]
      },
      {
        id: "activity", icon: "📋", title: "Atividades",
        description: "Registro e histórico de atividades do AUTO.",
        nodes: [findSection("Registro de atividades")]
      }
    ];

    const grid = home.querySelector("#autoDashboardGrid");
    const pageElements = new Map();

    categories.forEach((category) => {
      const contentNodes = category.nodes.filter(Boolean);
      if (!contentNodes.length) return;

      const page = document.createElement("section");
      page.className = "dashboard-page";
      page.dataset.dashboardPage = category.id;
      page.hidden = true;

      const pageHeader = document.createElement("div");
      pageHeader.className = "dashboard-page-header";

      const back = document.createElement("button");
      back.type = "button";
      back.className = "dashboard-back";
      back.textContent = "← INÍCIO";
      back.addEventListener("click", showHome);

      const title = document.createElement("h2");
      title.textContent = category.title;
      pageHeader.append(back, title);
      page.appendChild(pageHeader);

      contentNodes.forEach((node) => page.appendChild(node));
      pages.appendChild(page);
      pageElements.set(category.id, page);

      const card = document.createElement("button");
      card.type = "button";
      card.className = "dashboard-card";
      card.setAttribute("aria-label", "Abrir " + category.title);

      let icon;
      if (["github", "supabase", "cloudflare", "whatsapp"].includes(category.icon)) {
        icon = document.createElement("img");
        icon.src = "img/brands/" + category.icon + ".svg";
        icon.alt = category.title;
        icon.width = 36;
        icon.height = 36;
        icon.loading = "lazy";
      } else {
        icon = document.createElement("span");
        icon.textContent = category.icon;
        icon.setAttribute("aria-hidden", "true");
      }
      icon.className = "dashboard-card-icon";

      const name = document.createElement("span");
      name.className = "dashboard-card-title";
      name.textContent = category.title;

      const description = document.createElement("span");
      description.className = "dashboard-card-description";
      description.textContent = category.description;

      const arrow = document.createElement("span");
      arrow.className = "dashboard-card-arrow";
      arrow.textContent = "ABRIR SEÇÃO  →";

      card.append(icon, name, description, arrow);
      card.addEventListener("click", () => showPage(category.id));
      grid.appendChild(card);
    });

    function showHome() {
      pages.hidden = true;
      home.hidden = false;
      pageElements.forEach((page) => { page.hidden = true; });
      body.classList.remove("dashboard-section-open");
      window.scrollTo(0, 0);
    }

    function showPage(id) {
      const selected = pageElements.get(id);
      if (!selected) return;
      window.AUTO?.analytics?.capture("auto_dashboard_section_opened", { section: id });
      home.hidden = true;
      pages.hidden = false;
      pageElements.forEach((page) => { page.hidden = page !== selected; });
      body.classList.add("dashboard-section-open");
      window.scrollTo(0, 0);
    }

    if (!grid.children.length) {
      home.remove();
      pages.remove();
      return;
    }

    showHome();
    console.info("[AUTO] Navegação por categorias ativada.");
  }

  const startDashboard = () => {
    window.AUTO?.sections?.load?.()
      .then(initializeDashboard)
      .catch(error => console.error("[AUTO] Falha ao carregar a interface.", error));
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startDashboard, { once: true });
  } else {
    startDashboard();
  }
})();
