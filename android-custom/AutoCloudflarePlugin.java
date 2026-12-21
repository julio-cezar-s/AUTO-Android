package com.juliocezar.auto;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "AutoCloudflare")
public class AutoCloudflarePlugin extends Plugin {
    private static final String KEY_ALIAS = "auto_cloudflare_token_v1";
    private static final String PREFS = "auto_cloudflare_secure";
    private static final String TOKEN_KEY = "encrypted_api_token";

    @PluginMethod
    public void hasToken(PluginCall call) {
        boolean exists = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).contains(TOKEN_KEY);
        JSObject result = new JSObject();
        result.put("exists", exists);
        call.resolve(result);
    }

    @PluginMethod
    public void saveToken(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.trim().length() < 20 || token.length() > 500) {
            call.reject("Informe um API Token Cloudflare válido.");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            authenticate(call, new BiometricPrompt.CryptoObject(cipher), token, true);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a proteção nativa da Cloudflare.", error);
        }
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        try {
            String encoded = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(TOKEN_KEY, null);
            if (encoded == null || encoded.isEmpty()) {
                call.reject("Nenhum API Token Cloudflare protegido foi salvo neste aparelho.");
                return;
            }
            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length < 30) {
                call.reject("A credencial protegida da Cloudflare está inválida.");
                return;
            }
            int ivLength = payload[0] & 0xff;
            if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength) {
                call.reject("A credencial protegida da Cloudflare está inválida.");
                return;
            }
            byte[] iv = new byte[ivLength];
            byte[] encrypted = new byte[payload.length - 1 - ivLength];
            System.arraycopy(payload, 1, iv, 0, ivLength);
            System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);

            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                call.reject("A chave segura da Cloudflare não está disponível. A credencial continua salva.");
                return;
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, (SecretKey) keyStore.getKey(KEY_ALIAS, null), new GCMParameterSpec(128, iv));
            authenticate(call, new BiometricPrompt.CryptoObject(cipher), encrypted, false);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a leitura protegida da Cloudflare.", error);
        }
    }

    @PluginMethod
    public void deleteToken(PluginCall call) {
        boolean removed = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(TOKEN_KEY).commit();
        if (!removed) {
            call.reject("O Android não confirmou a remoção do API Token Cloudflare.");
            return;
        }
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            if (keyStore.containsAlias(KEY_ALIAS)) keyStore.deleteEntry(KEY_ALIAS);
        } catch (Exception error) {
            call.reject("O token foi removido, mas não foi possível limpar a chave segura.", error);
            return;
        }
        call.resolve();
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationValidityDurationSeconds(-1)
            .setInvalidatedByBiometricEnrollment(true)
            .build();
        generator.init(spec);
        return generator.generateKey();
    }

    private void authenticate(PluginCall call, BiometricPrompt.CryptoObject crypto, Object value, boolean encrypt) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    try {
                        Cipher authenticated = result.getCryptoObject().getCipher();
                        if (encrypt) {
                            byte[] plain = ((String) value).getBytes(StandardCharsets.UTF_8);
                            byte[] encrypted = authenticated.doFinal(plain);
                            byte[] iv = authenticated.getIV();
                            byte[] payload = new byte[1 + iv.length + encrypted.length];
                            payload[0] = (byte) iv.length;
                            System.arraycopy(iv, 0, payload, 1, iv.length);
                            System.arraycopy(encrypted, 0, payload, 1 + iv.length, encrypted.length);
                            String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
                            boolean saved = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                                .edit().putString(TOKEN_KEY, encoded).commit();
                            if (!saved) throw new IllegalStateException("O Android não confirmou a gravação permanente.");
                            call.resolve();
                        } else {
                            byte[] plain = authenticated.doFinal((byte[]) value);
                            JSObject resultData = new JSObject();
                            resultData.put("token", new String(plain, StandardCharsets.UTF_8));
                            call.resolve(resultData);
                        }
                    } catch (Exception error) {
                        call.reject("Falha ao processar a credencial criptografada da Cloudflare.", error);
                    }
                }
                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Autenticação cancelada ou indisponível: " + message);
                }
                @Override
                public void onAuthenticationFailed() { }
            });

        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle(encrypt ? "Proteger acesso à Cloudflare" : "Acessar Cloudflare")
            .setSubtitle(encrypt ? "Confirme sua identidade para salvar o API Token" : "Confirme sua identidade para liberar o API Token")
            .setDescription("A credencial é criptografada no Android Keystore.")
            .setAllowedAuthenticators(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Cancelar")
            .build();
        prompt.authenticate(info, crypto);
    }
}
