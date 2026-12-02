package com.juliocezar.auto;

import android.content.Intent;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

@CapacitorPlugin(name = "AutoWhatsAppHistory")
public class AutoWhatsAppHistoryPlugin extends Plugin {
    private static final String PREFS = "auto_whatsapp_history";
    private static final String KEY_ITEMS = "items";

    @PluginMethod
    public void permissionState(PluginCall call) {
        boolean enabled = NotificationManagerCompat.getEnabledListenerPackages(getContext())
            .contains(getContext().getPackageName());
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível abrir as configurações de acesso às notificações.", error);
        }
    }

    @PluginMethod
    public void getMessages(PluginCall call) {
        try {
            String raw = getContext().getSharedPreferences(PREFS, 0).getString(KEY_ITEMS, "[]");
            JSONArray items = new JSONArray(raw);
            JSObject result = new JSObject();
            result.put("messages", new JSArray(items));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível carregar o histórico de notificações.", error);
        }
    }

    @PluginMethod
    public void clearMessages(PluginCall call) {
        getContext().getSharedPreferences(PREFS, 0).edit().remove(KEY_ITEMS).apply();
        call.resolve();
    }
}
