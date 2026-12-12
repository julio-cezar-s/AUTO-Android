"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("www/js/diagnostics.js", "utf8");
const context = { window: { AUTO: {} }, document: {} };
vm.runInNewContext(source, context, { filename: "diagnostics.js" });
const diagnostics = context.window.AUTO.diagnostics;

test("relatório não recomenda ações quando as métricas estão normais", () => {
  const report = diagnostics.buildPerformanceReport({
    totalRamBytes: 8 * 1024 ** 3,
    availableRamBytes: 3 * 1024 ** 3,
    totalStorageBytes: 128 * 1024 ** 3,
    freeStorageBytes: 50 * 1024 ** 3,
    thermalStatus: 0,
    batteryTemperatureC: 29,
    batteryHealth: 2,
    lowMemory: false
  });
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].level, "good");
});

test("identifica armazenamento, RAM, temperatura e bateria em condição crítica", () => {
  const report = diagnostics.buildPerformanceReport({
    totalRamBytes: 8 * 1024 ** 3,
    availableRamBytes: 400 * 1024 ** 2,
    totalStorageBytes: 128 * 1024 ** 3,
    freeStorageBytes: 5 * 1024 ** 3,
    thermalStatus: 4,
    batteryTemperatureC: 47,
    batteryHealth: 3,
    lowMemory: true
  });
  const levels = report.items.map(item => item.level);
  assert.ok(report.items.some(item => item.title.includes("Armazenamento")));
  assert.ok(report.items.some(item => item.title.includes("RAM")));
  assert.ok(report.items.some(item => item.title.includes("Temperatura do sistema")));
  assert.ok(report.items.some(item => item.title.includes("Bateria muito quente")));
  assert.ok(report.items.some(item => item.title.includes("Condição da bateria")));
  assert.ok(levels.includes("critical"));
});

test("métricas indisponíveis não são interpretadas como zero nem geram falso alerta", () => {
  const report = diagnostics.buildPerformanceReport({
    totalRamBytes: null,
    availableRamBytes: null,
    totalStorageBytes: null,
    freeStorageBytes: null,
    thermalStatus: null,
    batteryTemperatureC: null,
    batteryHealth: null,
    lowMemory: false
  });
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].level, "good");
});

test("sinalização lowMemory é respeitada mesmo sem números de RAM", () => {
  const report = diagnostics.buildPerformanceReport({
    totalRamBytes: null,
    availableRamBytes: null,
    totalStorageBytes: 64 * 1024 ** 3,
    freeStorageBytes: 30 * 1024 ** 3,
    thermalStatus: 0,
    batteryTemperatureC: 30,
    batteryHealth: 2,
    lowMemory: true
  });
  assert.ok(report.items.some(item => item.title.includes("pouca memória")));
});


test("atalho da Assistência Samsung usa somente o método nativo dedicado", () => {
  assert.match(source, /async openDeviceCare\(\)/);
  assert.match(source, /plugin\.openDeviceCare\(\)/);
  assert.match(source, /Assistência do aparelho aberta/);
  assert.match(source, /Este recurso está disponível somente no APK Android atualizado/);
});


test("barras de RAM e armazenamento mantêm o gradiente neon completo", () => {
  const css = fs.readFileSync("www/css/style-diagnostics.css", "utf8");
  assert.match(css, /\.diagnostic-track span\{[^}]*background-image:linear-gradient\(90deg,#14e087 0%,#14e087 12%,#b8f52b 28%,#ffd13d 52%,#ff7a29 76%,#ff384a 100%\)/);
  assert.match(source, /bar\.style\.backgroundSize = \(10000 \/ Math\.max\(percent, 1\)\) \+ "% 100%"/);
  assert.match(source, /diagnosticsRamBar/);
  assert.match(source, /diagnosticsStorageBar/);
});


test("diagnóstico da CPU identifica processadores disponíveis e não afirma núcleos físicos", () => {
  assert.equal(diagnostics.cpuProcessorLabel({ cpuCores: 8, cpuArchitecture: "arm64-v8a" }),
    "8 processadores lógicos disponíveis ao app • arm64-v8a");
  assert.equal(diagnostics.cpuProcessorLabel({ cpuCores: 0, cpuArchitecture: "arm64-v8a" }), "arm64-v8a");
});

test("modelo e fabricante do SoC ausentes ou desconhecidos são apresentados com segurança", () => {
  assert.equal(diagnostics.cpuSocValue("Exynos 1480"), "Exynos 1480");
  assert.equal(diagnostics.cpuSocValue("Samsung"), "Samsung");
  assert.equal(diagnostics.cpuSocValue(null), "Não informado pelo Android");
  assert.equal(diagnostics.cpuSocValue("unknown"), "Não informado pelo Android");
});

test("interface mantém os campos independentes de modelo e fabricante do SoC", () => {
  const section = fs.readFileSync("www/sections/diagnostics.html", "utf8");
  assert.match(section, /id="diagnosticsCpuSoc"/);
  assert.match(section, /id="diagnosticsCpuManufacturer"/);
  assert.ok(source.includes('this.setText("diagnosticsCpuSoc", this.cpuSocValue(data.cpuSocModel))'));
  assert.ok(source.includes('this.setText("diagnosticsCpuManufacturer", this.cpuSocValue(data.cpuSocManufacturer))'));
});
