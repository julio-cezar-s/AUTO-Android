package com.juliocezar.auto;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Debug;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import android.os.SystemClock;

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

            File dataDirectory = Environment.getDataDirectory();
            StatFs storage = new StatFs(dataDirectory.getAbsolutePath());
            long totalStorage = storage.getTotalBytes();
            long freeStorage = storage.getAvailableBytes();

            Intent battery = context.registerReceiver(
                null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            );

            int batteryTemperature = -1;
            int batteryLevel = -1;
            int batteryHealth = -1;
            int batteryStatus = -1;
            int batteryPlugged = 0;
            int batteryVoltage = -1;
            if (battery != null) {
                batteryTemperature = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);
                int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) batteryLevel = Math.round(level * 100f / scale);
                batteryHealth = battery.getIntExtra(BatteryManager.EXTRA_HEALTH, -1);
                batteryStatus = battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                batteryPlugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                batteryVoltage = battery.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1);
            }

            int thermalStatus = -1;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (power != null) thermalStatus = power.getCurrentThermalStatus();
            }

            String[] abis = Build.SUPPORTED_ABIS;
            String architecture = (abis != null && abis.length > 0) ? abis[0] : "Não informada";

            // SOC_MODEL e SOC_MANUFACTURER existem a partir do Android 12 (API 31).
            // Em versões anteriores, ou quando o fabricante não informa o dado,
            // os campos permanecem nulos em vez de apresentar valores inventados.
            String socModel = null;
            String socManufacturer = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                socModel = Build.SOC_MODEL;
                socManufacturer = Build.SOC_MANUFACTURER;
                if (socModel != null && (socModel.trim().isEmpty() || "unknown".equalsIgnoreCase(socModel.trim()))) {
                    socModel = null;
                }
                if (socManufacturer != null && (socManufacturer.trim().isEmpty() || "unknown".equalsIgnoreCase(socManufacturer.trim()))) {
                    socManufacturer = null;
                }
            }

            JSObject result = new JSObject();
            result.put("totalRamBytes", totalRam);
            result.put("availableRamBytes", availableRam);
            result.put("usedRamBytes", usedRam);
            result.put("lowMemory", memory.lowMemory);
            result.put("appPssKb", appMemory.getTotalPss());
            result.put("totalStorageBytes", totalStorage);
            result.put("freeStorageBytes", freeStorage);
            result.put("batteryTemperatureC", batteryTemperature >= 0 ? batteryTemperature / 10.0 : (Object) null);
            result.put("batteryLevelPercent", batteryLevel);
            result.put("batteryHealth", batteryHealth);
            result.put("batteryStatus", batteryStatus);
            result.put("batteryPlugged", batteryPlugged);
            result.put("batteryVoltageMv", batteryVoltage);
            result.put("thermalStatus", thermalStatus);
            result.put("uptimeMs", SystemClock.elapsedRealtime());
            result.put("cpuCores", Runtime.getRuntime().availableProcessors());
            result.put("cpuArchitecture", architecture);
            result.put("cpuSocModel", socModel);
            result.put("cpuSocManufacturer", socManufacturer);
            result.put("appCpuTimeMs", android.os.Process.getElapsedCpuTime());
            result.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
            result.put("androidVersion", Build.VERSION.RELEASE);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível consultar o diagnóstico do aparelho.", error);
        }
    }

    @PluginMethod
    public void openDeviceCare(PluginCall call) {
        try {
            final String packageName = "com.samsung.android.lool";
            PackageManager packageManager = getContext().getPackageManager();
            Intent launchIntent = packageManager.getLaunchIntentForPackage(packageName);
            if (launchIntent == null) {
                call.reject("A Assistência do aparelho da Samsung não foi encontrada ou não possui uma tela de abertura disponível.");
                return;
            }
            getActivity().startActivity(launchIntent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível abrir a Assistência do aparelho da Samsung.", error);
        }
    }

}
