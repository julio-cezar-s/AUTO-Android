window.AUTO = window.AUTO || {};

window.AUTO.device = {
  battery: null,

  isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  },

  plugin(name) {
    return window.AUTO?.nativePlugins?.[name] || null;
  }
};
