(() => {
  "use strict";

  const STORAGE_KEY = "auto.persistentSettings.v1";
  const BACKUP_SCHEMA = "auto-settings-backup";
  const BACKUP_VERSION = 1;
  const MAX_FILE_BYTES = 1024 * 1024;
  const MAX_ENTRIES = 500;
  const MAX_VALUE_LENGTH = 10000;
  const EXCLUDED = /token|password|passwd|secret|credential|api.?key|private.?key|authorization|session/i;

  const state = { pending: null };

  function eligibleControls() {
    const result = new Map();
    document.querySelectorAll("input,select,textarea").forEach(element => {
      if (!element || element.disabled || element.hasAttribute("data-no-persist")) return;
      const key = element.id || element.name || "";
      const type = String(element.type || "").toLowerCase();
      if (!key || EXCLUDED.test(key) || EXCLUDED.test(element.name || "")) return;
      if (["password", "hidden", "file", "button", "submit", "reset"].includes(type)) return;
      if (result.has(key)) return;
      result.set(key, type);
    });
    return result;
  }

  function sanitizeSettings(settings, controls) {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      throw new Error("O backup não contém uma lista válida de configurações.");
    }
    const keys = Object.keys(settings);
    if (keys.length > MAX_ENTRIES) throw new Error("O backup contém configurações demais.");
    const safe = Object.create(null);
    for (const key of keys) {
      if (!controls.has(key) || EXCLUDED.test(key)) continue;
      const saved = settings[key];
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) continue;
      const expectedType = controls.get(key);
      if (saved.type !== expectedType) continue;
      if (expectedType === "checkbox") {
        if (typeof saved.value !== "boolean") continue;
        safe[key] = { type: expectedType, value: saved.value };
      } else if (typeof saved.value === "string" && saved.value.length <= MAX_VALUE_LENGTH) {
        safe[key] = { type: expectedType, value: saved.value };
      }
    }
    if (keys.length && Object.keys(safe).length === 0) {
      throw new Error("Nenhuma configuração compatível foi encontrada. O backup pode ser de outra versão.");
    }
    return safe;
  }

  function status(message) {
    const node = document.getElementById("settingsBackupStatus");
    if (node) node.textContent = message;
  }

  function readCurrentSettings() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (_) {
      throw new Error("As configurações locais estão corrompidas e não podem ser exportadas com segurança.");
    }
  }

  function exportBackup() {
    try {
      const controls = eligibleControls();
      const settings = sanitizeSettings(readCurrentSettings(), controls);
      const payload = {
        schema: BACKUP_SCHEMA,
        version: BACKUP_VERSION,
        createdAt: new Date().toISOString(),
        app: "AUTO Android",
        settings
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const date = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = "AUTO-backup-configuracoes-" + date + ".json";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      status("Backup gerado com " + Object.keys(settings).length + " configurações. Tokens e credenciais não são incluídos.");
    } catch (error) {
      status(error?.message || "Não foi possível gerar o backup.");
    }
  }

  async function inspectFile(file) {
    state.pending = null;
    const restoreButton = document.getElementById("settingsBackupRestore");
    if (restoreButton) restoreButton.disabled = true;
    if (!file) {
      status("Selecione um arquivo JSON de backup.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      status("Arquivo muito grande. O limite é 1 MB.");
      return;
    }
    try {
      const raw = await file.text();
      const payload = JSON.parse(raw);
      if (!payload || payload.schema !== BACKUP_SCHEMA || payload.version !== BACKUP_VERSION) {
        throw new Error("Formato ou versão de backup não reconhecido. Nenhuma configuração foi alterada.");
      }
      if (typeof payload.createdAt !== "string" || !Number.isFinite(Date.parse(payload.createdAt))) {
        throw new Error("A data do backup é inválida.");
      }
      const settings = sanitizeSettings(payload.settings, eligibleControls());
      state.pending = { settings, createdAt: payload.createdAt };
      if (restoreButton) restoreButton.disabled = Object.keys(settings).length === 0;
      const date = new Date(payload.createdAt).toLocaleString("pt-BR");
      status("Backup válido: " + Object.keys(settings).length + " configurações compatíveis. Criado em " + date + ". Revise e toque em RESTAURAR.");
    } catch (error) {
      state.pending = null;
      status(error?.message || "Arquivo inválido. Nenhuma configuração foi alterada.");
    }
  }

  function restoreBackup() {
    if (!state.pending) {
      status("Primeiro selecione e valide um backup.");
      return;
    }
    const count = Object.keys(state.pending.settings).length;
    const confirmed = window.confirm("Restaurar " + count + " configurações deste backup? As configurações atuais serão substituídas. Tokens e credenciais não serão alterados.");
    if (!confirmed) {
      status("Restauração cancelada. As configurações atuais foram mantidas.");
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.pending.settings));
      if (window.AUTO?.persistence?.restore) window.AUTO.persistence.restore();
      state.pending = null;
      const fileInput = document.getElementById("settingsBackupFile");
      if (fileInput) fileInput.value = "";
      const restoreButton = document.getElementById("settingsBackupRestore");
      if (restoreButton) restoreButton.disabled = true;
      status("Restauração concluída: " + count + " configurações aplicadas. Tokens e credenciais permaneceram intactos.");
    } catch (error) {
      status(error?.message || "Falha ao restaurar. As configurações anteriores podem ter sido mantidas.");
    }
  }

  function init() {
    const exportButton = document.getElementById("settingsBackupExport");
    const fileInput = document.getElementById("settingsBackupFile");
    const restoreButton = document.getElementById("settingsBackupRestore");
    if (!exportButton || !fileInput || !restoreButton) return;
    if (exportButton.dataset.backupBound === "true") return;
    exportButton.dataset.backupBound = "true";
    exportButton.addEventListener("click", exportBackup);
    fileInput.addEventListener("change", () => inspectFile(fileInput.files?.[0]));
    restoreButton.addEventListener("click", restoreBackup);
    restoreButton.disabled = true;
    status("Backup local pronto. Somente preferências e configurações não sensíveis serão exportadas.");
  }

  window.AUTO = window.AUTO || {};
  window.AUTO.settingsBackup = {
    init,
    exportBackup,
    inspectFile,
    restoreBackup,
    sanitizeSettings
  };
})();