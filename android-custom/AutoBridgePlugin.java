package com.juliocezar.auto;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "AutoBridge")
public class AutoBridgePlugin extends Plugin {
    private static final String KEY_ALIAS = "auto_bridge_credential_v1";
    private static final String PREFS = "auto_bridge_secure";
    private static final String CREDENTIAL_KEY = "encrypted_device_credential";
    private static final String DEVICE_ID_KEY = "device_id";
    private static final String BRIDGE_ORIGIN = "https://auto-ai-bridge.juliocezar-s.workers.dev";
    private static final int MAX_SNAPSHOT_BYTES = 16 * 1024;

    @PluginMethod
    public void openVerification(PluginCall call) {
        String target = call.getString("url");
        if (!"https://github.com/login/device".equals(target)) {
            call.reject("Endereço de verificação não autorizado.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(target));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível abrir a página oficial do GitHub.");
        }
    }

    @PluginMethod
    public void getDeviceId(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("deviceId", getOrCreateDeviceId());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível identificar este aparelho com segurança.");
        }
    }

    @PluginMethod
    public void hasCredential(PluginCall call) {
        boolean exists = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .contains(CREDENTIAL_KEY);
        JSObject result = new JSObject();
        result.put("exists", exists);
        call.resolve(result);
    }

    @PluginMethod
    public void registerDevice(PluginCall call) {
        String githubToken = call.getString("githubAccessToken");
        if (githubToken == null || githubToken.length() < 20 || githubToken.length() > 500) {
            call.reject("Token temporário do GitHub inválido.");
            return;
        }
        new Thread(() -> {
            try {
                String deviceId = getOrCreateDeviceId();
                JSONObject body = new JSONObject();
                body.put("deviceId", deviceId);
                JSONObject response = postJson("/device/register", body, githubToken);
                String credential = response.optString("credential", "");
                if (!credential.matches("[A-Za-z0-9_-]{43}")) {
                    throw new Exception("invalid_credential");
                }
                saveCredential(credential);
                JSObject result = new JSObject();
                result.put("expiresAt", response.optString("expiresAt", ""));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Não foi possível concluir o pareamento seguro com o AUTO AI Bridge.");
            }
        }, "AUTO-Bridge-Register").start();
    }

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot == null) {
            call.reject("Diagnóstico do aparelho ausente.");
            return;
        }
        new Thread(() -> {
            try {
                byte[] raw = snapshot.toString().getBytes(StandardCharsets.UTF_8);
                if (raw.length == 0 || raw.length > MAX_SNAPSHOT_BYTES) {
                    throw new Exception("snapshot_size");
                }
                String credential = readCredential();
                JSONObject response = postJson("/device/snapshot", new JSONObject(snapshot.toString()), credential);
                if (!response.optBoolean("saved", false)) throw new Exception("not_saved");
                JSObject result = new JSObject();
                result.put("saved", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Não foi possível sincronizar o diagnóstico. Verifique o pareamento e a conexão.");
            }
        }, "AUTO-Bridge-Sync").start();
    }

    @PluginMethod
    public void clearCredential(PluginCall call) {
        new Thread(() -> {
            boolean serverRevoked = false;
            try {
                String credential = readCredential();
                JSONObject response = postJson("/device/revoke", new JSONObject(), credential);
                serverRevoked = response.optBoolean("revoked", false);
            } catch (Exception ignored) { }
            boolean removed = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(CREDENTIAL_KEY).commit();
            try {
                KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
                keyStore.load(null);
                if (keyStore.containsAlias(KEY_ALIAS)) keyStore.deleteEntry(KEY_ALIAS);
            } catch (Exception ignored) { }
            if (!removed) {
                call.reject("O Android não confirmou a remoção da credencial.");
                return;
            }
            JSObject result = new JSObject();
            result.put("serverRevoked", serverRevoked);
            call.resolve(result);
        }, "AUTO-Bridge-Revoke").start();
    }

    private String getOrCreateDeviceId() {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String existing = prefs.getString(DEVICE_ID_KEY, null);
        if (existing != null && existing.matches("[A-Fa-f0-9]{32}")) return existing;
        String created = UUID.randomUUID().toString().replace("-", "");
        if (!prefs.edit().putString(DEVICE_ID_KEY, created).commit()) {
            throw new IllegalStateException("device_id_not_saved");
        }
        return created;
    }

    private void saveCredential(String credential) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
        byte[] encrypted = cipher.doFinal(credential.getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV();
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.write(iv.length);
        output.write(iv);
        output.write(encrypted);
        String encoded = Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
        boolean saved = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(CREDENTIAL_KEY, encoded).commit();
        if (!saved) throw new IllegalStateException("credential_not_saved");
    }

    private String readCredential() throws Exception {
        String encoded = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(CREDENTIAL_KEY, null);
        if (encoded == null || encoded.isEmpty()) throw new IllegalStateException("credential_missing");
        byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
        if (payload.length < 30) throw new IllegalStateException("credential_invalid");
        int ivLength = payload[0] & 0xff;
        if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength) {
            throw new IllegalStateException("credential_invalid");
        }
        byte[] iv = new byte[ivLength];
        byte[] encrypted = new byte[payload.length - 1 - ivLength];
        System.arraycopy(payload, 1, iv, 0, ivLength);
        System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) throw new IllegalStateException("keystore_key_missing");
        SecretKey key = (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        }
        KeyGenerator generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore"
        );
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build();
        generator.init(spec);
        return generator.generateKey();
    }

    private JSONObject postJson(String path, JSONObject body, String bearer) throws Exception {
        if (!path.equals("/device/register") && !path.equals("/device/snapshot") && !path.equals("/device/revoke")) {
            throw new IllegalArgumentException("endpoint_not_allowed");
        }
        if (bearer == null || bearer.length() < 20 || bearer.length() > 500) {
            throw new IllegalArgumentException("bearer_invalid");
        }
        HttpsURLConnection connection = null;
        try {
            URL url = new URL(BRIDGE_ORIGIN + path);
            connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(18000);
            connection.setDoOutput(true);
            connection.setUseCaches(false);
            connection.setRequestProperty("Authorization", "Bearer " + bearer);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] payload = body.toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(payload.length);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload);
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                ? connection.getInputStream() : connection.getErrorStream();
            String responseText = "";
            if (stream != null) {
                try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[2048];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        if (output.size() + count > 8192) throw new IllegalStateException("response_too_large");
                        output.write(buffer, 0, count);
                    }
                    responseText = output.toString("UTF-8");
                }
            }
            if (status < 200 || status >= 300) throw new IllegalStateException("bridge_http_" + status);
            return new JSONObject(responseText);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
