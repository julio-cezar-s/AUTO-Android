import { LocalNotifications } from "@capacitor/local-notifications";

// Expose the officially registered Capacitor plugin to the existing plain-JS app.
window.AUTO = window.AUTO || {};
window.AUTO.nativePlugins = window.AUTO.nativePlugins || {};
window.AUTO.nativePlugins.LocalNotifications = LocalNotifications;
