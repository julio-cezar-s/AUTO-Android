package com.juliocezar.auto;

import android.content.Context;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AutoFlashlight")
public class AutoFlashlightPlugin extends Plugin {
    private CameraManager cameraManager;
    private String flashCameraId;
    private boolean enabled = false;

    private String findFlashCamera() throws CameraAccessException {
        if (cameraManager == null) {
            cameraManager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
        }
        if (cameraManager == null) return null;

        String fallback = null;
        for (String id : cameraManager.getCameraIdList()) {
            CameraCharacteristics characteristics = cameraManager.getCameraCharacteristics(id);
            Boolean hasFlash = characteristics.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            if (!Boolean.TRUE.equals(hasFlash)) continue;

            if (fallback == null) fallback = id;
            Integer facing = characteristics.get(CameraCharacteristics.LENS_FACING);
            if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                return id;
            }
        }
        return fallback;
    }

    @PluginMethod
    public void getState(PluginCall call) {
        try {
            if (flashCameraId == null) flashCameraId = findFlashCamera();
            JSObject result = new JSObject();
            result.put("available", flashCameraId != null);
            result.put("enabled", enabled);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível verificar a lanterna.", error);
        }
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        Boolean requested = call.getBoolean("enabled");
        if (requested == null) {
            call.reject("Informe se deseja ligar ou desligar a lanterna.");
            return;
        }

        try {
            if (flashCameraId == null) flashCameraId = findFlashCamera();
            if (flashCameraId == null) {
                call.reject("Este aparelho não possui flash disponível.");
                return;
            }

            cameraManager.setTorchMode(flashCameraId, requested);
            enabled = requested;

            JSObject result = new JSObject();
            result.put("available", true);
            result.put("enabled", enabled);
            call.resolve(result);
        } catch (CameraAccessException error) {
            call.reject("O flash está ocupado ou indisponível no momento.", error);
        } catch (SecurityException error) {
            call.reject("O Android bloqueou o acesso ao flash.", error);
        } catch (Exception error) {
            call.reject("Não foi possível alterar o estado da lanterna.", error);
        }
    }
}
