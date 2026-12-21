"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateSnapshot } = require("../src/auto-ai-bridge/device-store.js");

test("aceita métricas explicitamente indisponíveis nas versões do Android", () => {
  const snapshot = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    deviceModel: "Android device",
    androidVersion: "9",
    batteryLevelPercent: null,
    batteryTemperatureC: null,
    batteryHealth: null,
    batteryStatus: null,
    batteryPlugged: 0,
    thermalStatus: null,
    totalRamBytes: 2 * 1024 ** 3,
    availableRamBytes: 1 * 1024 ** 3,
    totalStorageBytes: 32 * 1024 ** 3,
    freeStorageBytes: 16 * 1024 ** 3
  };
  const safe = validateSnapshot(snapshot);
  assert.equal(safe.batteryLevelPercent, null);
  assert.equal(safe.batteryHealth, null);
  assert.equal(safe.batteryStatus, null);
  assert.equal(safe.thermalStatus, null);
});
