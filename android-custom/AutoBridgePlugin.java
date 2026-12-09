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
import java.security.MessageDigest;
import java.security.SecureRandom;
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
    private static final String BRIDGE_ORIGIN = "https://auto-ai-bridge.juliocezar.workers.dev";
    private static final String GITHUB_CLIENT_ID = "Ov23liMw96nbAOS2hnGs";
    private static final int MAX_SNAPSHOT_BYTES = 16 * 1024;

    @PluginMethod
    public void openVerification(PluginCall call) {
        String target = call.getString("url");
        Uri parsed = target == null ? null : Uri.parse(target);
        if (parsed == null || !"https".equals(parsed.getScheme()) ||
            !"github.com".equals(parsed.getHost()) ||
            !"/login/oauth/authorize".equals(parsed.getPath()) ||
            !GITHUB_CLIENT_ID.equals(parsed.getQueryParameter("client_id")) ||
            !BRIDGE_ORIGIN.concat("/callback").equals(parsed.getQueryParameter("redirect_uri")) ||
            !"read:user".equals(parsed.getQueryParameter("scope")) ||
            !"S256".equals(parsed.getQueryParameter("code_challenge_method"))) {
            call.reject("Endereço de autorização não autorizado.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, parsed);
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
        new Thread(() -> {
            byte[] secretBytes = new byte[32];
            try {
                new SecureRandom().nextBytes(secretBytes);
                String deviceSecret = base64Url(secretBytes);
                String challenge = sha256Hex(deviceSecret);
                String deviceId = getOrCreateDeviceId();

                JSONObject registration = new JSONObject();
                registration.put("deviceId", deviceId);
                registration.put("challenge", challenge);
                JSONObject started = postJson("/device/register", registration, null);

                String pairingId = started.optString("pairingId", "");
                String authorizationUrl = started.optString("authorizationUrl", "");
                long expiresAt = started.optLong("expiresAt", 0L);
                if (!pairingId.matches("pair_[A-Za-z0-9_-]{32,64}") ||
                    expiresAt <= System.currentTimeMillis() ||
                    !isAllowedAuthorizationUrl(authorizationUrl)) {
                    throw new IllegalStateException("invalid_pairing_request");
                }

                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(authorizationUrl));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);

                while (System.currentTimeMillis() < expiresAt) {
                    Thread.sleep(3000L);
                    JSONObject statusBody = new JSONObject();
                    statusBody.put("pairingId", pairingId);
                    statusBody.put("deviceSecret", deviceSecret);
                    JSONObject status = postJson("/device/pair/status", statusBody, null);
                    if ("paired".equals(status.optString("status"))) {
                        String credential = status.optString("credential", "");
                        if (!credential.matches("[A-Za-z0-9_-]{43}")) {
                            throw new IllegalStateException("invalid_credential");
                        }
                        saveCredential(credential);
                        JSObject result = new JSObject();
                        result.put("expiresAt", status.optLong("expiresAt", 0L));
                        call.resolve(result);
                        return;
                    }
                    if (!"pending".equals(status.optString("status"))) {
                        throw new IllegalStateException("pairing_not_pending");
                    }
                }
                throw new IllegalStateException("pairing_expired");
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                call.reject("Pareamento interrompido. Inicie novamente.");
            } catch (Exception error) {
                call.reject("Não foi possível concluir o pareamento seguro. Verifique a autorização no GitHub e tente novamente.");
            } finally {
                java.util.Arrays.fill(secretBytes, (byte) 0);
            }
        }, "AUTO-Bridge-Register").start();
    }

    private String base64Url(byte[] value) {
        return Base64.encodeToString(value, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private String sha256Hex(String value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256")
            .digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder(64);
        for (byte item : digest) result.append(String.format(java.util.Locale.US, "%02x", item & 0xff));
        return result.toString();
    }

    private boolean isAllowedAuthorizationUrl(String value) {
        try {
            Uri uri = Uri.parse(value);
            return "https".equals(uri.getScheme()) &&
                "github.com".equals(uri.getHost()) &&
                "/login/oauth/authorize".equals(uri.getPath()) &&
                GITHUB_CLIENT_ID.equals(uri.getQueryParameter("client_id")) &&
                (BRIDGE_ORIGIN + "/callback").equals(uri.getQueryParameter("redirect_uri")) &&
                "read:user".equals(uri.getQueryParameter("scope")) &&
                "S256".equals(uri.getQueryParameter("code_challenge_method")) &&
                "false".equals(uri.getQueryParameter("allow_signup")) &&
                uri.getQueryParameter("code_challenge") != null &&
                uri.getQueryParameter("code_challenge").matches("[A-Za-z0-9_-]{43}") &&
                uri.getQueryParameter("state") != null &&
                uri.getQueryParameter("state").matches("state_[A-Za-z0-9_-]{40,80}");
        } catch (Exception ignored) {
            return false;
        }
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
        if (!path.equals("/device/register") && !path.equals("/device/pair/status") &&
            !path.equals("/device/snapshot") && !path.equals("/device/revoke")) {
            throw new IllegalArgumentException("endpoint_not_allowed");
        }
        boolean requiresBearer = path.equals("/device/snapshot") || path.equals("/device/revoke");
        if (requiresBearer && (bearer == null || !bearer.matches("[A-Za-z0-9_-]{43}"))) {
            throw new IllegalArgumentException("bearer_invalid");
        }
        if (!requiresBearer && bearer != null) {
            throw new IllegalArgumentException("unexpected_bearer");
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
            if (requiresBearer) connection.setRequestProperty("Authorization", "Bearer " + bearer);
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
