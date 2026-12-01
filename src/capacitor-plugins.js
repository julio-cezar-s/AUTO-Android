import { LocalNotifications } from "@capacitor/local-notifications";
import { Geolocation } from "@capacitor/geolocation";

// Expose official Capacitor plugins to the existing plain-JS app.
window.AUTO = window.AUTO || {};
window.AUTO.nativePlugins = window.AUTO.nativePlugins || {};
window.AUTO.nativePlugins.LocalNotifications = LocalNotifications;
window.AUTO.nativePlugins.Geolocation = Geolocation;
