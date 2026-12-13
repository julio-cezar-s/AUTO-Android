"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("www/js/device.js", "utf8");
const html = fs.readFileSync("www/sections/device.html", "utf8");
const registry = fs.readFileSync("src/capacitor-plugins.js", "utf8");
const workflow = fs.readFileSync(".github/workflows/build-apk.yml", "utf8");
const native = fs.readFileSync("android-custom/AutoDeviceSettingsPlugin.java", "utf8");

function setup(isNative = true) {
  const calls = [];
  const ids = ["deviceSystemUpdateButton","deviceSystemUpdateResult","deviceAppsButton","deviceAppsResult","devicePermissionsButton","devicePermissionsResult","deviceNotificationsButton","deviceNotificationsResult","deviceAppInfoButton","deviceAppInfoResult"];
  const elements = Object.fromEntries(ids.map(id => [id,{textContent:id.endsWith("Button")?id:"",disabled:false}]));
  const plugin = {};
  for (const name of ["openSystemUpdateSettings","openAllApps","openPermissionManager","openNotificationManager","openAppInfo"]) {
    plugin[name] = async () => { calls.push(name); return {message:name+" OK"}; };
  }
  const window = {AUTO:{nativePlugins:{AutoDeviceSettings:plugin},logs:{add(){}}},Capacitor:{isNativePlatform:()=>isNative}};
  vm.runInNewContext(source,{window,document:{getElementById:id=>elements[id]||null}},{filename:"device.js"});
  return {device:window.AUTO.device,calls,elements,plugin};
}

test("quatro atalhos chamam seus métodos nativos correspondentes",async()=>{
  const {device,calls}=setup();
  assert.equal(await device.openSystemUpdateSettings(),true);
  assert.equal(await device.openAllApps(),true);
  assert.equal(await device.openPermissionManager(),true);
  assert.equal(await device.openNotificationManager(),true);
  assert.equal(await device.openAppInfo(),true);
  assert.deepEqual(calls,["openSystemUpdateSettings","openAllApps","openPermissionManager","openNotificationManager","openAppInfo"]);
});
test("fora do APK não chama plugin e informa indisponibilidade",async()=>{
  const {device,calls,elements}=setup(false);
  assert.equal(await device.openAllApps(),false);
  assert.deepEqual(calls,[]);
  assert.match(elements.deviceAppsResult.textContent,/APK Android atualizado/);
});
test("botão volta ao estado normal após falha",async()=>{
  const {device,elements,plugin}=setup();
  plugin.openAllApps=async()=>{throw new Error("indisponível")};
  assert.equal(await device.openAllApps(),false);
  assert.equal(elements.deviceAppsButton.disabled,false);
  assert.equal(elements.deviceAppsButton.textContent,"deviceAppsButton");
  assert.match(elements.deviceAppsResult.textContent,/não conseguiu abrir/);
});
test("atalhos novos preservam funções existentes da seção",()=>{
  for(const id of ["deviceSystemUpdateButton","deviceSystemUpdateResult","deviceAppsButton","devicePermissionsButton","deviceNotificationsButton","deviceAppInfoButton"]) assert.ok(html.includes(id));
  for(const id of ["gpsButton","batteryButton","flashlightButton","sensorsButton","sensorMonitorButton","vibrationButton","networkButton"]) assert.ok(html.includes(id));
});
test("plugin nativo está registrado e usa apenas intents de configurações",()=>{
  assert.match(registry,/registerPlugin\("AutoDeviceSettings"\)/);
  assert.match(workflow,/AutoDeviceSettingsPlugin\.java/);
  assert.match(workflow,/registerPlugin\(AutoDeviceSettingsPlugin\.class\)/);
  for(const intent of ["ACTION_MANAGE_APPLICATIONS_SETTINGS","ACTION_PRIVACY_SETTINGS","ACTION_ALL_APPS_NOTIFICATION_SETTINGS","ACTION_APPLICATION_DETAILS_SETTINGS"]) assert.ok(native.includes(intent));
  assert.match(native,/android\.settings\.SYSTEM_UPDATE_SETTINGS/);
  assert.match(native,/PackageManager\.MATCH_SYSTEM_ONLY/);
  assert.match(native,/candidate\.priority\s*>\s*0/);
  assert.match(native,/setComponent\(new ComponentName/);
  assert.doesNotMatch(native,/QUERY_ALL_PACKAGES|requestPermissions|PackageManager\.getInstalledPackages/);
});

test("carregador mantém cada seção agrupada e dashboard move todo o conteúdo de Dispositivo",()=>{
  const sections = fs.readFileSync("www/js/sections.js","utf8");
  const dashboard = fs.readFileSync("www/js/dashboard.js","utf8");
  assert.match(sections,/className\s*=\s*"auto-loaded-section"/);
  assert.match(sections,/dataset\.autoLoadedSection\s*=\s*name/);
  assert.match(sections,/section\.appendChild\(template\.content\)/);
  assert.match(dashboard,/body\.querySelector\('\[data-auto-loaded-section="device"\]'\)/);
  assert.match(dashboard,/body\.querySelectorAll\("\.auto-loaded-section \.section"\)/);
  assert.doesNotMatch(dashboard,/const deviceGrid\s*=/);
  assert.doesNotMatch(dashboard,/nodes:\s*\[deviceHeading,\s*deviceGrid\]/);
});
