import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Geolocation } from "@capacitor/geolocation";
import { Device } from "@capacitor/device";
import { Haptics } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { Posthog } from "@capawesome/capacitor-posthog";


window.AUTO = window.AUTO || {};
window.AUTO.nativePlugins = window.AUTO.nativePlugins || {};
window.AUTO.nativePlugins.LocalNotifications = LocalNotifications;
window.AUTO.nativePlugins.Geolocation = Geolocation;
window.AUTO.nativePlugins.Device = Device;
window.AUTO.nativePlugins.Haptics = Haptics;
window.AUTO.nativePlugins.Share = Share;
window.AUTO.nativePlugins.Capacitor = Capacitor;
window.AUTO.nativePlugins.SecureStorage = SecureStorage;
window.AUTO.nativePlugins.BiometricAuth = BiometricAuth;
window.AUTO.nativePlugins.Posthog = Posthog;
window.AUTO.nativePlugins.AutoMacroBridge = registerPlugin("AutoMacroBridge");
window.AUTO.nativePlugins.AutoDiagnostics = registerPlugin("AutoDiagnostics");

window.AUTO.nativePlugins.AutoGitHub = registerPlugin("AutoGitHub");

window.AUTO.nativePlugins.AutoFlashlight = registerPlugin("AutoFlashlight");
window.AUTO.nativePlugins.AutoSensors = registerPlugin("AutoSensors");
