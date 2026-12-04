const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("www/js/cloudflare.js", "utf8");
const pluginSource = fs.readFileSync("android-custom/AutoCloudflarePlugin.java", "utf8");
const bridgeSource = fs.readFileSync("src/capacitor-plugins.js", "utf8");
const workflowSource = fs.readFileSync(".github/workflows/build-apk.yml", "utf8");

test("Cloudflare usa plugin nativo dedicado, sem SecureStorage genérico", () => {
  assert.match(source, /AutoCloudflare/);
  assert.doesNotMatch(source, /nativePlugins\?\.SecureStorage|setKeyPrefix|secureStorage\(/);
  assert.match(bridgeSource, /registerPlugin\("AutoCloudflare"\)/);
});

test("credencial Cloudflare usa chave Android Keystore exclusiva e AES-GCM", () => {
  assert.match(pluginSource, /auto_cloudflare_token_v1/);
  assert.match(pluginSource, /auto_cloudflare_secure/);
  assert.match(pluginSource, /AES\/GCM\/NoPadding/);
  assert.match(pluginSource, /BiometricPrompt/);
});

test("workflow instala e registra o plugin nativo Cloudflare antes da compilação", () => {
  assert.match(workflowSource, /AutoCloudflarePlugin\.java/);
  assert.match(workflowSource, /registerPlugin\(AutoCloudflarePlugin\.class\)/);
});
