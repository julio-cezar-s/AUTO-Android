window.AUTO = window.AUTO || {};

window.AUTO.sections = {
  loading: null,

  load() {
    if (this.loading) return this.loading;

    const sections = [
      "device",
      "github",
      "code",
      "diagnostics",
      "supabase",
      "cloudflare",
      "whatsapp",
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
      placeholder.replaceWith(template.content);
    })).then(() => true);

    return this.loading;
  }
};
