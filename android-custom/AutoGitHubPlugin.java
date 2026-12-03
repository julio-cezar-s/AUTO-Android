package com.juliocezar.auto;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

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

@CapacitorPlugin(name = "AutoGitHub")
public class AutoGitHubPlugin extends Plugin {
    private static final String KEY_ALIAS = "auto_github_token_v1";
    private static final String PREFS = "auto_github_secure";
    private static final String TOKEN_KEY = "encrypted_token";

    @PluginMethod
    public void hasToken(PluginCall call) {
        boolean exists = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .contains(TOKEN_KEY);
        com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
        result.put("exists", exists);
        call.resolve(result);
    }

    @PluginMethod
    public void unlockArea(PluginCall call) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(),
            ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    call.resolve();
                }

                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Acesso não autorizado: " + message);
                }

                @Override
                public void onAuthenticationFailed() {
                    // O Android permite nova tentativa sem liberar a área.
                }
            });

        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Desbloquear área GitHub")
            .setSubtitle("Confirme sua identidade para acessar esta área")
            .setDescription("Use biometria ou a credencial de bloqueio do aparelho.")
            .setAllowedAuthenticators(
                androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG |
                androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build();
        prompt.authenticate(info);
    }

    @PluginMethod
    public void saveToken(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.trim().isEmpty() || token.length() > 500) {
            call.reject("Informe um token válido do GitHub.");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            BiometricPrompt.CryptoObject crypto = new BiometricPrompt.CryptoObject(cipher);
            authenticate(call, crypto, "Confirme sua identidade para proteger o token", token);
        } catch (Exception error) {
            call.reject("Não foi possível preparar o armazenamento protegido.", error);
        }
    }

    @PluginMethod
    public void unlockToken(PluginCall call) {
        try {
            String encoded = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(TOKEN_KEY, null);
            if (encoded == null || encoded.isEmpty()) {
                call.reject("Nenhum token protegido foi salvo neste aparelho.");
                return;
            }

            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length < 2) {
                call.reject("A credencial protegida está inválida.");
                return;
            }
            int ivLength = payload[0] & 0xff;
            if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength) {
                call.reject("A credencial protegida está inválida.");
                return;
            }

            byte[] iv = new byte[ivLength];
            byte[] encrypted = new byte[payload.length - 1 - ivLength];
            System.arraycopy(payload, 1, iv, 0, ivLength);
            System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);

            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                call.reject("A chave segura não está disponível. A credencial não foi removida.");
                return;
            }
            SecretKey key = (SecretKey) keyStore.getKey(KEY_ALIAS, null);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            BiometricPrompt.CryptoObject crypto = new BiometricPrompt.CryptoObject(cipher);
            authenticateAndReturnToken(call, crypto, encrypted);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a leitura segura do token.", error);
        }
    }

    @PluginMethod
    public void deleteToken(PluginCall call) {
        boolean removed = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(TOKEN_KEY).commit();
        if (!removed) {
            call.reject("O Android não confirmou a remoção da credencial.");
            return;
        }
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            keyStore.deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) { }
        call.resolve();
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
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationValidityDurationSeconds(-1)
            .setInvalidatedByBiometricEnrollment(true)
            .build();
        generator.init(spec);
        return generator.generateKey();
    }

    private void authenticate(PluginCall call, BiometricPrompt.CryptoObject crypto,
                              String reason, String token) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(),
            ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    try {
                        Cipher authenticatedCipher = result.getCryptoObject().getCipher();
                        byte[] encrypted = authenticatedCipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
                        byte[] iv = authenticatedCipher.getIV();
                        byte[] payload = new byte[1 + iv.length + encrypted.length];
                        payload[0] = (byte) iv.length;
                        System.arraycopy(iv, 0, payload, 1, iv.length);
                        System.arraycopy(encrypted, 0, payload, 1 + iv.length, encrypted.length);
                        String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
                        boolean persisted = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                            .edit().putString(TOKEN_KEY, encoded).commit();
                        if (!persisted) {
                            throw new IllegalStateException("O Android não confirmou a gravação permanente da credencial.");
                        }
                        call.resolve();
                    } catch (Exception error) {
                        call.reject("Falha ao criptografar e guardar o token.", error);
                    }
                }

                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Biometria cancelada ou indisponível: " + message);
                }

                @Override
                public void onAuthenticationFailed() {
                    // O Android permite nova tentativa; não encerra a operação.
                }
            });

        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Proteção do GitHub")
            .setSubtitle(reason)
            .setDescription("O token será criptografado no armazenamento seguro deste aparelho.")
            .setAllowedAuthenticators(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Cancelar")
            .build();
        prompt.authenticate(info, crypto);
    }

    private void authenticateAndReturnToken(PluginCall call, BiometricPrompt.CryptoObject crypto,
                                             byte[] encrypted) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(),
            ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    try {
                        Cipher authenticatedCipher = result.getCryptoObject().getCipher();
                        byte[] plain = authenticatedCipher.doFinal(encrypted);
                        String token = new String(plain, StandardCharsets.UTF_8);
                        com.getcapacitor.JSObject response = new com.getcapacitor.JSObject();
                        response.put("token", token);
                        call.resolve(response);
                    } catch (Exception error) {
                        call.reject("Não foi possível descriptografar a credencial. Ela continua salva.", error);
                    }
                }

                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Autenticação cancelada ou indisponível: " + message);
                }

                @Override
                public void onAuthenticationFailed() {
                    // O Android permite nova tentativa; não libera o token.
                }
            });

        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Acessar GitHub")
            .setSubtitle("Confirme sua identidade para usar a credencial salva")
            .setDescription("O token será liberado somente em memória enquanto a área estiver desbloqueada.")
            .setAllowedAuthenticators(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Cancelar")
            .build();
        prompt.authenticate(info, crypto);
    }
}
