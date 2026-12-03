window.AUTO = window.AUTO || {};

window.AUTO.githubMonitor = {
  initialized: false,
  storageKey: "auto.githubMonitor.repository.v1",
  branchStorageKey: "auto.githubMonitor.branch.v1",
  cachePrefix: "auto.githubMonitor.cache.v1:",
  tokenStorageKey: "auto.githubMonitor.token.v1",
  secureTokenKey: "github-token",
  tokenStorageReady: false,
  hasSavedToken: false,
  savedTokenSuffix: "",
  tokenStorageError: false,
  sessionToken: "",
  cacheTtl: 5 * 60 * 1000,
  cacheWarnings: [],
  owner: "julio-cezar-s",
  defaultRepository: "julio-cezar-s/AUTO-Android",
  branchesRepository: null,

  element(id) { return document.getElementById(id); },
  setText(id, value) {
    const node = this.element(id);
    if (node) node.textContent = value;
  },
  getCacheKey(path) { return this.cachePrefix + path; },
  getCached(path) {
    try {
      const raw = localStorage.getItem(this.getCacheKey(path));
      if (!raw) return null;
      const entry = JSON.parse(raw);
      return entry && Object.prototype.hasOwnProperty.call(entry, "data") ? entry : null;
    } catch (_) { return null; }
  },
  saveCache(path, data, etag, savedAt = Date.now()) {
    try {
      localStorage.setItem(this.getCacheKey(path), JSON.stringify({ data, etag: etag || null, savedAt }));
    } catch (_) {}
  },
  isNative() {
    return Boolean(window.AUTO.nativePlugins?.Capacitor?.isNativePlatform?.() || window.Capacitor?.isNativePlatform?.());
  }
};
