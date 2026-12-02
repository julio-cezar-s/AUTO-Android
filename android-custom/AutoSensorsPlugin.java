package com.juliocezar.auto;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AutoSensors")
public class AutoSensorsPlugin extends Plugin {
    @PluginMethod
    public void getSensors(PluginCall call) {
        try {
            SensorManager manager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
            if (manager == null) {
                call.reject("O serviço de sensores não está disponível neste aparelho.");
                return;
            }

            JSObject result = new JSObject();
            addSensor(result, manager, "accelerometer", Sensor.TYPE_ACCELEROMETER);
            addSensor(result, manager, "gyroscope", Sensor.TYPE_GYROSCOPE);
            addSensor(result, manager, "proximity", Sensor.TYPE_PROXIMITY);
            addSensor(result, manager, "light", Sensor.TYPE_LIGHT);
            addSensor(result, manager, "magneticField", Sensor.TYPE_MAGNETIC_FIELD);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível consultar os sensores do aparelho.", error);
        }
    }

    private void addSensor(JSObject result, SensorManager manager, String key, int type) {
        Sensor sensor = manager.getDefaultSensor(type);
        JSObject item = new JSObject();
        item.put("available", sensor != null);
        if (sensor != null) {
            item.put("name", sensor.getName());
            item.put("vendor", sensor.getVendor());
            item.put("version", sensor.getVersion());
            item.put("maximumRange", sensor.getMaximumRange());
            item.put("resolution", sensor.getResolution());
            item.put("wakeUp", sensor.isWakeUpSensor());
        }
        result.put(key, item);
    }
}
