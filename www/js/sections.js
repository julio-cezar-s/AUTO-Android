window.AUTO = window.AUTO || {};

window.AUTO.sections = {
  loading: null,

  moveCredentialControls() {
    const move = (node, targetId, label) => {
      const target = document.getElementById(targetId);
      if (!node || !target) {
        window.AUTO.log?.("Não foi possível mover o controle de credencial: " + label, "warning");
        return false;
      }
      target.appendChild(node);
      return true;
    };

    move(document.getElementById("githubToken")?.closest("details"), "securityGithubMonitor", "GitHub monitoramento");
    move(document.getElementById("githubSecureManager"), "securityGithubProtected", "GitHub protegido");
    move(document.getElementById("supabaseSettings"), "securitySupabase", "Supabase");
    move(document.getElementById("cloudflareSettings"), "securityCloudflare", "Cloudflare");
  },

  load() {
    if (this.loading) return this.loading;

    const sections = [
      "device",
      "github",
      "code",
      "diagnostics",
      "supabase",
      "cloudflare",
      "security",
      "macrodroid",
      "automation",
      "activity"
    ];

    this.loading = Promise.all(sections.map(async name => {
      const placeholder = document.querySelector('[data-auto-section="' + name + '"]');
      if (!placeholder) throw new Error("Área não encontrada: " + name);

      const response = await fetch("sections/" + name + ".html");
      if (!response.ok) throw new Error("Não foi possível carregar a área: " + name);

      const markup = await response.text();
      const template = document.createElement("template");
      template.innerHTML = markup;

      // Cada área precisa permanecer em um único contêiner para que o dashboard
      // mova todo o conteúdo da seção, sem deixar blocos soltos no documento.
      const section = document.createElement("section");
      section.className = "auto-loaded-section";
      section.dataset.autoLoadedSection = name;
      section.appendChild(template.content);
      placeholder.replaceWith(section);
    })).then(() => {
      this.moveCredentialControls();
      return true;
    });

    return this.loading;
  }
};
