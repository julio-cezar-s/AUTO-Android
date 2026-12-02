package com.juliocezar.auto;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(name = "AutoSensors")
public class AutoSensorsPlugin extends Plugin implements SensorEventListener {
    private SensorManager sensorManager;
    private final Map<Integer, String> monitoredSensors = new HashMap<>();
    private boolean monitoring = false;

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

    @PluginMethod
    public void startMonitoring(PluginCall call) {
        try {
            if (monitoring) {
                JSObject response = new JSObject();
                response.put("started", true);
                response.put("count", monitoredSensors.size());
                call.resolve(response);
                return;
            }

            sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager == null) {
                call.reject("O serviço de sensores não está disponível.");
                return;
            }

            monitoredSensors.clear();
            registerSensor(Sensor.TYPE_ACCELEROMETER, "accelerometer");
            registerSensor(Sensor.TYPE_GYROSCOPE, "gyroscope");
            registerSensor(Sensor.TYPE_PROXIMITY, "proximity");
            registerSensor(Sensor.TYPE_LIGHT, "light");
            registerSensor(Sensor.TYPE_MAGNETIC_FIELD, "magneticField");

            if (monitoredSensors.isEmpty()) {
                call.reject("Nenhum dos sensores compatíveis está disponível.");
                return;
            }

            monitoring = true;
            JSObject response = new JSObject();
            response.put("started", true);
            response.put("count", monitoredSensors.size());
            call.resolve(response);
        } catch (Exception error) {
            stopSensorListeners();
            call.reject("Não foi possível iniciar o monitor de sensores.", error);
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

    private void registerSensor(int type, String key) {
        Sensor sensor = sensorManager.getDefaultSensor(type);
        if (sensor != null && sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)) {
            monitoredSensors.put(type, key);
        }
    }

    @PluginMethod
    public void stopMonitoring(PluginCall call) {
        stopSensorListeners();
        call.resolve();
    }

    private void stopSensorListeners() {
        if (sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
        monitoredSensors.clear();
        monitoring = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!monitoring || event == null) return;
        String key = monitoredSensors.get(event.sensor.getType());
        if (key == null) return;

        JSArray values = new JSArray();
        for (float value : event.values) values.put(value);

        JSObject data = new JSObject();
        data.put("type", key);
        data.put("label", getLabel(key));
        data.put("values", values);
        data.put("accuracy", event.accuracy);
        data.put("timestamp", event.timestamp);
        data.put("unit", getUnit(key));
        notifyListeners("sensorData", data);
    }

    private String getLabel(String key) {
        switch (key) {
            case "accelerometer": return "Acelerômetro (m/s²)";
            case "gyroscope": return "Giroscópio (rad/s)";
            case "proximity": return "Proximidade (cm)";
            case "light": return "Luminosidade (lux)";
            case "magneticField": return "Campo magnético (µT)";
            default: return key;
        }
    }

    private String getUnit(String key) {
        switch (key) {
            case "accelerometer": return "m/s²";
            case "gyroscope": return "rad/s";
            case "proximity": return "cm";
            case "light": return "lux";
            case "magneticField": return "µT";
            default: return "";
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // A precisão é disponibilizada no evento sensorData.
    }
}
