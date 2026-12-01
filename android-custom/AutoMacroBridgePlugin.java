package com.juliocezar.auto;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

@CapacitorPlugin(name = "AutoMacroBridge")
public class AutoMacroBridgePlugin extends Plugin {
    public static final String ACTION_COMMAND = "com.juliocezar.auto.COMMAND";
    public static final String ACTION_EVENT = "com.juliocezar.auto.EVENT";

    @Override
    public void load() {
        super.load();
        Intent launchIntent = getActivity().getIntent();
        if (launchIntent != null && ACTION_COMMAND.equals(launchIntent.getAction())) {
            dispatchCommand(launchIntent);
        }
    }

    @PluginMethod
    public void sendEvent(PluginCall call) {
        String event = call.getString("event");
        if (event == null || !event.matches("[a-zA-Z0-9_.-]{1,64}")) {
            call.reject("Nome de evento inválido.");
            return;
        }

        Intent intent = new Intent(ACTION_EVENT);
        intent.setPackage("com.arlosoft.macrodroid");
        intent.putExtra("source", "AUTO");
        intent.putExtra("event", event);

        JSObject extras = call.getObject("extras");
        if (extras != null) {
            try {
                java.util.Iterator<String> keys = extras.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    if (!key.matches("[a-zA-Z0-9_.-]{1,64}") ||
                        key.equals("source") || key.equals("event")) {
                        continue;
                    }
                    Object value = extras.get(key);
                    if (value instanceof String) {
                        String text = (String) value;
                        intent.putExtra(key, text.substring(0, Math.min(text.length(), 1000)));
                    } else if (value instanceof Boolean) {
                        intent.putExtra(key, (Boolean) value);
                    } else if (value instanceof Integer) {
                        intent.putExtra(key, (Integer) value);
                    } else if (value instanceof Double) {
                        intent.putExtra(key, (Double) value);
                    }
                }
            } catch (JSONException error) {
                call.reject("Extras inválidos.", error);
                return;
            }
        }

        try {
            getContext().sendBroadcast(intent);
            JSObject result = new JSObject();
            result.put("sent", true);
            result.put("event", event);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível enviar o evento ao MacroDroid.", error);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && ACTION_COMMAND.equals(intent.getAction())) {
            dispatchCommand(intent);
        }
    }

    private void dispatchCommand(Intent intent) {
        Bundle extras = intent.getExtras();
        String command = extras == null ? null : extras.getString("command");
        if (command == null || command.length() > 64) return;

        JSObject data = new JSObject();
        data.put("command", command);

        if (extras != null) {
            String title = extras.getString("title");
            String message = extras.getString("message");
            String requestId = extras.getString("requestId");
            if (title != null) data.put("title", title.substring(0, Math.min(title.length(), 120)));
            if (message != null) data.put("message", message.substring(0, Math.min(message.length(), 1000)));
            if (requestId != null) data.put("requestId", requestId.substring(0, Math.min(requestId.length(), 100)));
        }

        notifyListeners("commandReceived", data, true);
    }
}
