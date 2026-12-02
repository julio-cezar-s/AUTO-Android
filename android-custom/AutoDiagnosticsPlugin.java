package com.juliocezar.auto;

import android.app.ActivityManager;
import android.content.Context;
import android.os.BatteryManager;
import android.os.Debug;
import android.os.StatFs;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "AutoDiagnostics")
public class AutoDiagnosticsPlugin extends Plugin {
    @PluginMethod
    public void getSystemInfo(PluginCall call) {
        try {
            Context context = getContext();
            ActivityManager manager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
            manager.getMemoryInfo(memory);

            long totalRam = memory.totalMem;
            long availableRam = memory.availMem;
            long usedRam = Math.max(0L, totalRam - availableRam);

            Debug.MemoryInfo appMemory = new Debug.MemoryInfo();
            Debug.getMemoryInfo(appMemory);

            File dataDirectory = context.getFilesDir();
            StatFs storage = new StatFs(dataDirectory.getAbsolutePath());
            long totalStorage = storage.getTotalBytes();
            long freeStorage = storage.getAvailableBytes();

            IntentBattery battery = readBatteryTemperature(context);

            JSObject result = new JSObject();
            result.put("totalRamBytes", totalRam);
            result.put("availableRamBytes", availableRam);
            result.put("usedRamBytes", usedRam);
            result.put("lowMemory", memory.lowMemory);
            result.put("appPssKb", appMemory.getTotalPss());
            result.put("totalStorageBytes", totalStorage);
            result.put("freeStorageBytes", freeStorage);
            result.put("usedStorageBytes", Math.max(0L, totalStorage - freeStorage));
            if (battery.temperatureCelsius >= 0) {
                result.put("batteryTemperatureC", battery.temperatureCelsius);
            } else {
                result.put("batteryTemperatureC", (String) null);
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível consultar o diagnóstico do aparelho.", error);
        }
    }

    private IntentBattery readBatteryTemperature(Context context) {
        try {
            android.content.Intent intent = context.registerReceiver(
                null, new android.content.IntentFilter(IntentBattery.ACTION_BATTERY_CHANGED)
            );
            if (intent == null) return new IntentBattery(-1);
            int raw = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);
            return new IntentBattery(raw >= 0 ? raw / 10.0 : -1);
        } catch (Exception error) {
            return new IntentBattery(-1);
        }
    }

    private static final class IntentBattery {
        static final String ACTION_BATTERY_CHANGED = android.content.Intent.ACTION_BATTERY_CHANGED;
        final double temperatureCelsius;
        IntentBattery(double value) { temperatureCelsius = value; }
    }
}
