package com.juliocezar.auto;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.os.Bundle;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "AutoMacroBridge")
public class AutoMacroBridgePlugin extends Plugin {
    public static final String ACTION_COMMAND = "com.juliocezar.auto.COMMAND";
    public static final String ACTION_EVENT = "com.juliocezar.auto.EVENT";

    private static final String KEY_ALIAS = "auto_macro_bridge_token_v1";
    private static final String PREFS = "auto_macro_bridge_secure";
    private static final String TOKEN_KEY = "encrypted_command_token";
    private static final int SECRET_BYTES = 32;
    private static final int BASE64_FLAGS = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;
    private final SecureRandom secureRandom = new SecureRandom();

    @Override
    public void load() {
        super.load();
        Intent launchIntent = getActivity().getIntent();
        if (launchIntent != null && ACTION_COMMAND.equals(launchIntent.getAction())) {
            dispatchCommand(launchIntent);
        }
    }

    @PluginMethod
    public void prepareCommandToken(PluginCall call) {
        try { getOrCreateSecret(); call.resolve(); }
        catch (Exception error) { call.reject("Não foi possível preparar o token seguro do MacroDroid.", error); }
    }

    @PluginMethod
    public void copyCommandToken(PluginCall call) {
        try {
            copySecret(getOrCreateSecret());
            JSObject result = new JSObject(); result.put("copied", true); call.resolve(result);
        } catch (Exception error) { call.reject("Não foi possível copiar o token do MacroDroid.", error); }
    }

    @PluginMethod
    public void regenerateCommandToken(PluginCall call) {
        try {
            byte[] secret = new byte[SECRET_BYTES];
            secureRandom.nextBytes(secret);
            saveSecret(secret);
            copySecret(secret);
            JSObject result = new JSObject(); result.put("copied", true); call.resolve(result);
        } catch (Exception error) { call.reject("Não foi possível gerar e copiar um novo token do MacroDroid.", error); }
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
        if (intent == null) return;
        Bundle extras;
        try { extras = intent.getExtras(); } catch (RuntimeException error) { return; }
        String command = readString(extras, "command");
        if (!isSupportedCommand(command)) return;
        String suppliedToken = readString(extras, "token");
        String requestId = readString(extras, "requestId");
        byte[] expected;
        try { expected = readStoredSecret(); } catch (Exception error) { return; }
        MacroCommandGuard guard = new MacroCommandGuard(new PreferenceGuardStore());
        MacroCommandGuard.Decision decision = guard.validate(
            expected, decodeToken(suppliedToken), requestId, System.currentTimeMillis()
        );
        if (decision != MacroCommandGuard.Decision.ACCEPTED) return;

        JSObject data = new JSObject();
        data.put("command", command);
        String title = readString(extras, "title");
        String message = readString(extras, "message");
        if (title != null) data.put("title", MacroCommandGuard.sanitizeText(title, 120));
        if (message != null) data.put("message", MacroCommandGuard.sanitizeText(message, 1000));
        data.put("requestId", requestId);
        notifyListeners("commandReceived", data, true);
    }

    private final class PreferenceGuardStore implements MacroCommandGuard.Store {
        private static final String IDS_KEY = "accepted_request_ids";
        private static final String WINDOW_KEY = "rate_window_start";
        private static final String COUNT_KEY = "rate_window_count";
        private static final String LAST_SEEN_KEY = "last_observed_wall_clock";

        private android.content.SharedPreferences preferences() {
            return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        }
        @Override public String getString(String key, String fallback) {
            return preferences().getString(key, fallback);
        }
        @Override public long getLong(String key, long fallback) {
            return preferences().getLong(key, fallback);
        }
        @Override public int getInt(String key, int fallback) {
            return preferences().getInt(key, fallback);
        }
        @Override public boolean save(String requestIds, long windowStart, int acceptedCount, long lastObserved) {
            return preferences().edit()
                .putString(IDS_KEY, requestIds)
                .putLong(WINDOW_KEY, windowStart)
                .putInt(COUNT_KEY, acceptedCount)
                .putLong(LAST_SEEN_KEY, lastObserved)
                .commit();
        }
    }

    private boolean isSupportedCommand(String command) {
        return "get_battery".equals(command) || "get_location".equals(command) ||
            "vibrate".equals(command) || "send_notification".equals(command) || "get_status".equals(command);
    }

    private String readString(Bundle extras, String key) {
        if (extras == null) return null;
        try { Object value = extras.get(key); return value instanceof String ? (String) value : null; }
        catch (RuntimeException error) { return null; }
    }

    private byte[] decodeToken(String token) {
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) return null;
        try {
            byte[] decoded = Base64.decode(token, BASE64_FLAGS);
            return decoded.length == SECRET_BYTES ? decoded : null;
        } catch (IllegalArgumentException error) { return null; }
    }

    private byte[] getOrCreateSecret() throws Exception {
        String stored = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(TOKEN_KEY, null);
        if (stored != null) return decryptSecret(stored);
        byte[] secret = new byte[SECRET_BYTES];
        secureRandom.nextBytes(secret);
        saveSecret(secret);
        return secret;
    }

    private byte[] readStoredSecret() throws Exception {
        String stored = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(TOKEN_KEY, null);
        return stored == null ? null : decryptSecret(stored);
    }

    private void saveSecret(byte[] secret) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
        byte[] encrypted = cipher.doFinal(secret);
        byte[] iv = cipher.getIV();
        byte[] payload = new byte[1 + iv.length + encrypted.length];
        payload[0] = (byte) iv.length;
        System.arraycopy(iv, 0, payload, 1, iv.length);
        System.arraycopy(encrypted, 0, payload, 1 + iv.length, encrypted.length);
        String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
        boolean saved = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(TOKEN_KEY, encoded).commit();
        if (!saved) throw new IllegalStateException("O Android não confirmou o armazenamento do token.");
    }

    private byte[] decryptSecret(String encoded) throws Exception {
        byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
        if (payload.length < 61) throw new IllegalStateException("O token protegido está inválido.");
        int ivLength = payload[0] & 0xff;
        if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength)
            throw new IllegalStateException("O token protegido está inválido.");
        byte[] iv = new byte[ivLength];
        byte[] encrypted = new byte[payload.length - 1 - ivLength];
        System.arraycopy(payload, 1, iv, 0, ivLength);
        System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getExistingKey(), new GCMParameterSpec(128, iv));
        byte[] secret = cipher.doFinal(encrypted);
        if (secret.length != SECRET_BYTES) throw new IllegalStateException("O token protegido possui tamanho inválido.");
        return secret;
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return (SecretKey) store.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
         .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
         .setRandomizedEncryptionRequired(true)
         .setUserAuthenticationRequired(false)
         .build();
        generator.init(spec);
        return generator.generateKey();
    }

    private SecretKey getExistingKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(KEY_ALIAS))
            throw new IllegalStateException("A chave segura do MacroDroid não está disponível.");
        return (SecretKey) store.getKey(KEY_ALIAS, null);
    }

    private void copySecret(byte[] secret) {
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) throw new IllegalStateException("A área de transferência do Android não está disponível.");
        String token = Base64.encodeToString(secret, BASE64_FLAGS);
        clipboard.setPrimaryClip(ClipData.newPlainText("Token seguro do AUTO MacroDroid", token));
    }
}
