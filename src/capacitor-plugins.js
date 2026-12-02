import { registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Geolocation } from "@capacitor/geolocation";
import { Device } from "@capacitor/device";
import { Haptics } from "@capacitor/haptics";
import { Share } from "@capacitor/share";\n

window.AUTO = window.AUTO || {};
window.AUTO.nativePlugins = window.AUTO.nativePlugins || {};
window.AUTO.nativePlugins.LocalNotifications = LocalNotifications;
window.AUTO.nativePlugins.Geolocation = Geolocation;
window.AUTO.nativePlugins.Device = Device;
window.AUTO.nativePlugins.Haptics = Haptics;
window.AUTO.nativePlugins.Share = Share;
window.AUTO.nativePlugins.AutoMacroBridge = registerPlugin("AutoMacroBridge");\nwindow.AUTO.nativePlugins.AutoDiagnostics = registerPlugin("AutoDiagnostics");
