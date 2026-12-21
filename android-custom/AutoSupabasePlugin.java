package com.juliocezar.auto;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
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

@CapacitorPlugin(name = "AutoSupabase")
public class AutoSupabasePlugin extends Plugin {
    private static final String KEY_ALIAS = "auto_supabase_token_v1";
    private static final String PREFS = "auto_supabase_secure";
    private static final String TOKEN_KEY = "encrypted_management_token";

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
        if (token == null || !token.matches("sbp_[A-Za-z0-9_-]{16,490}")) {
            call.reject("Informe um token pessoal válido do Supabase.");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            authenticate(call, new BiometricPrompt.CryptoObject(cipher), token, true);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a proteção nativa do Supabase.", error);
        }
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        try {
            String encoded = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(TOKEN_KEY, null);
            if (encoded == null || encoded.isEmpty()) {
                call.reject("Nenhum token Supabase protegido foi salvo neste aparelho.");
                return;
            }
            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length < 30) {
                call.reject("A credencial protegida do Supabase está inválida.");
                return;
            }
            int ivLength = payload[0] & 0xff;
            if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength) {
                call.reject("A credencial protegida do Supabase está inválida.");
                return;
            }
            byte[] iv = new byte[ivLength];
            byte[] encrypted = new byte[payload.length - 1 - ivLength];
            System.arraycopy(payload, 1, iv, 0, ivLength);
            System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);

            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                call.reject("A chave segura do Supabase não está disponível. A credencial continua salva.");
                return;
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, (SecretKey) keyStore.getKey(KEY_ALIAS, null), new GCMParameterSpec(128, iv));
            authenticate(call, new BiometricPrompt.CryptoObject(cipher), encrypted, false);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a leitura protegida do Supabase.", error);
        }
    }

    @PluginMethod
    public void deleteToken(PluginCall call) {
        boolean removed = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(TOKEN_KEY).commit();
        if (!removed) {
            call.reject("O Android não confirmou a remoção do token Supabase.");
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


    private static final String ACCOUNTS_KEY_ALIAS = "auto_supabase_accounts_v1";
    private static final String ACCOUNT_TOKEN_PREFIX = "account_token_";
    private static final String ACCOUNT_NAME_PREFIX = "account_name_";
    private static final String ACCOUNT_TOKEN_VERSION_PREFIX = "account_token_version_";
    private static final String ACCOUNTS_KEY_ALIAS_V2 = "auto_supabase_accounts_v2";

    @PluginMethod
    public void listAccounts(PluginCall call) {
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSArray accounts = new JSArray();
            for (java.util.Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
                String key = entry.getKey();
                if (!key.startsWith(ACCOUNT_NAME_PREFIX) || !(entry.getValue() instanceof String)) continue;
                String accountId = key.substring(ACCOUNT_NAME_PREFIX.length());
                String name = (String) entry.getValue();
                if (!prefs.contains(ACCOUNT_TOKEN_PREFIX + accountId) || name.trim().isEmpty()) continue;
                JSObject item = new JSObject();
                item.put("id", accountId);
                item.put("name", name);
                accounts.put(item);
            }
            JSObject result = new JSObject();
            result.put("accounts", accounts);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível listar as contas Supabase salvas.", error);
        }
    }

    @PluginMethod
    public void hasAccountToken(PluginCall call) {
        String accountId = call.getString("accountId");
        if (!validAccountId(accountId)) {
            call.reject("Identificador de conta inválido.");
            return;
        }
        boolean exists = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .contains(ACCOUNT_TOKEN_PREFIX + accountId);
        JSObject result = new JSObject();
        result.put("exists", exists);
        call.resolve(result);
    }

    @PluginMethod
    public void saveAccountToken(PluginCall call) {
        String accountId = call.getString("accountId");
        String name = call.getString("name");
        String token = call.getString("token");
        if (!validAccountId(accountId) || name == null || name.trim().isEmpty() || name.trim().length() > 48) {
            call.reject("Informe um identificador e um nome de conta válidos (até 48 caracteres).");
            return;
        }
        if (token == null || !token.matches("sbp_[A-Za-z0-9_-]{16,490}")) {
            call.reject("Informe um Personal Access Token válido do Supabase.");
            return;
        }
        try {
            authenticateAccountV2(call, accountId, name.trim(), token, null, null, true);
        } catch (Exception error) {
            call.reject("Não foi possível iniciar a autenticação protegida da conta Supabase.", error);
        }
    }

    @PluginMethod
    public void getAccountToken(PluginCall call) {
        String accountId = call.getString("accountId");
        if (!validAccountId(accountId)) {
            call.reject("Identificador de conta inválido.");
            return;
        }
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String encoded = prefs.getString(ACCOUNT_TOKEN_PREFIX + accountId, null);
            if (encoded == null || encoded.isEmpty()) {
                call.reject("Não existe token protegido para esta conta Supabase.");
                return;
            }
            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length < 30) {
                call.reject("A credencial protegida desta conta está inválida.");
                return;
            }
            int ivLength = payload[0] & 0xff;
            if (ivLength < 12 || ivLength > 16 || payload.length <= 1 + ivLength) {
                call.reject("A credencial protegida desta conta está inválida.");
                return;
            }
            byte[] iv = new byte[ivLength];
            byte[] encrypted = new byte[payload.length - 1 - ivLength];
            System.arraycopy(payload, 1, iv, 0, ivLength);
            System.arraycopy(payload, 1 + ivLength, encrypted, 0, encrypted.length);
            if ("2".equals(prefs.getString(ACCOUNT_TOKEN_VERSION_PREFIX + accountId, "1"))) {
                authenticateAccountV2(call, accountId, null, null, encrypted, iv, false);
                return;
            }
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            if (!keyStore.containsAlias(ACCOUNTS_KEY_ALIAS)) {
                call.reject("A chave segura das contas Supabase não está disponível. Os dados continuam salvos.");
                return;
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, (SecretKey) keyStore.getKey(ACCOUNTS_KEY_ALIAS, null), new GCMParameterSpec(128, iv));
            authenticateAccount(call, new BiometricPrompt.CryptoObject(cipher), accountId, null, encrypted, false);
        } catch (Exception error) {
            call.reject("Não foi possível preparar a leitura protegida desta conta Supabase.", error);
        }
    }

    @PluginMethod
    public void deleteAccount(PluginCall call) {
        String accountId = call.getString("accountId");
        if (!validAccountId(accountId)) {
            call.reject("Identificador de conta inválido.");
            return;
        }
        authenticateAccountManagement(call, accountId);
    }

    private boolean validAccountId(String accountId) {
        return accountId != null && accountId.matches("[A-Za-z0-9_-]{8,64}");
    }

    private SecretKey getOrCreateAccountsKeyV2() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(ACCOUNTS_KEY_ALIAS_V2)) return (SecretKey) keyStore.getKey(ACCOUNTS_KEY_ALIAS_V2, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            ACCOUNTS_KEY_ALIAS_V2, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(30,
                KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
        } else {
            builder.setUserAuthenticationValidityDurationSeconds(30);
        }
        generator.init(builder.build());
        return generator.generateKey();
    }

    private int accountAuthenticators() {
        int authenticators = androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG;
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            authenticators |= androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return authenticators;
    }

    private void authenticateAccountManagement(PluginCall call, String accountId) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    android.content.SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                    boolean removed = prefs.edit()
                        .remove(ACCOUNT_TOKEN_PREFIX + accountId)
                        .remove(ACCOUNT_NAME_PREFIX + accountId)
                        .remove(ACCOUNT_TOKEN_VERSION_PREFIX + accountId)
                        .commit();
                    if (!removed) {
                        call.reject("O Android não confirmou a remoção da conta Supabase.");
                        return;
                    }
                    boolean remaining = false;
                    boolean remainingV2 = false;
                    for (String key : prefs.getAll().keySet()) {
                        if (key.startsWith(ACCOUNT_TOKEN_PREFIX)) {
                            remaining = true;
                            String otherId = key.substring(ACCOUNT_TOKEN_PREFIX.length());
                            if ("2".equals(prefs.getString(ACCOUNT_TOKEN_VERSION_PREFIX + otherId, "1"))) remainingV2 = true;
                        }
                    }
                    if (!remaining) {
                        try {
                            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
                            keyStore.load(null);
                            if (keyStore.containsAlias(ACCOUNTS_KEY_ALIAS)) keyStore.deleteEntry(ACCOUNTS_KEY_ALIAS);
                            if (keyStore.containsAlias(ACCOUNTS_KEY_ALIAS_V2)) keyStore.deleteEntry(ACCOUNTS_KEY_ALIAS_V2);
                        } catch (Exception error) {
                            call.reject("A conta foi removida, mas não foi possível limpar a chave segura.", error);
                            return;
                        }
                    } else if (!remainingV2) {
                        try {
                            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
                            keyStore.load(null);
                            if (keyStore.containsAlias(ACCOUNTS_KEY_ALIAS_V2)) keyStore.deleteEntry(ACCOUNTS_KEY_ALIAS_V2);
                        } catch (Exception error) {
                            call.reject("A conta foi removida, mas não foi possível limpar a chave da nova proteção.", error);
                            return;
                        }
                    }
                    call.resolve();
                }
                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Autenticação cancelada ou indisponível: " + message);
                }
                @Override
                public void onAuthenticationFailed() { }
            });
        BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Remover conta Supabase")
            .setSubtitle("Confirme sua identidade para excluir a credencial")
            .setDescription("A remoção afeta somente a conta selecionada.")
            .setAllowedAuthenticators(accountAuthenticators());
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) {
            builder.setNegativeButtonText("Cancelar");
        }
        prompt.authenticate(builder.build());
    }

    private void authenticateAccountV2(PluginCall call, String accountId, String name, String token,
            byte[] encrypted, byte[] iv, boolean encrypt) {
        BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    try {
                        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                        SecretKey key = getOrCreateAccountsKeyV2();
                        if (encrypt) cipher.init(Cipher.ENCRYPT_MODE, key);
                        else cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                        byte[] output = cipher.doFinal(encrypt
                            ? token.getBytes(StandardCharsets.UTF_8)
                            : encrypted);
                        if (encrypt) {
                            byte[] nonce = cipher.getIV();
                            byte[] payload = new byte[1 + nonce.length + output.length];
                            payload[0] = (byte) nonce.length;
                            System.arraycopy(nonce, 0, payload, 1, nonce.length);
                            System.arraycopy(output, 0, payload, 1 + nonce.length, output.length);
                            String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
                            boolean saved = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                                .edit()
                                .putString(ACCOUNT_TOKEN_PREFIX + accountId, encoded)
                                .putString(ACCOUNT_NAME_PREFIX + accountId, name)
                                .putString(ACCOUNT_TOKEN_VERSION_PREFIX + accountId, "2")
                                .commit();
                            if (!saved) throw new IllegalStateException("O Android não confirmou a gravação permanente.");
                            call.resolve();
                        } else {
                            JSObject resultData = new JSObject();
                            resultData.put("token", new String(output, StandardCharsets.UTF_8));
                            call.resolve(resultData);
                        }
                    } catch (Exception error) {
                        call.reject("Falha ao processar a credencial protegida desta conta Supabase.", error);
                    }
                }
                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    call.reject("Autenticação cancelada ou indisponível: " + message);
                }
                @Override
                public void onAuthenticationFailed() { }
            });
        BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
            .setTitle(encrypt ? "Proteger conta Supabase" : "Acessar conta Supabase")
            .setSubtitle(encrypt ? "Confirme sua identidade para salvar a conta" : "Confirme sua identidade para liberar a conta")
            .setDescription("Use biometria forte ou o PIN, padrão ou senha do aparelho. A credencial permanece protegida pelo Android Keystore.")
            .setAllowedAuthenticators(accountAuthenticators());
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) {
            builder.setNegativeButtonText("Cancelar");
        }
        prompt.authenticate(builder.build());
    }

    private SecretKey getOrCreateAccountsKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(ACCOUNTS_KEY_ALIAS)) return (SecretKey) keyStore.getKey(ACCOUNTS_KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            ACCOUNTS_KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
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

    private void authenticateAccount(PluginCall call, BiometricPrompt.CryptoObject crypto,
            String accountId, String name, Object value, boolean encrypt) {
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
                                .edit()
                                .putString(ACCOUNT_TOKEN_PREFIX + accountId, encoded)
                                .putString(ACCOUNT_NAME_PREFIX + accountId, name)
                                .commit();
                            if (!saved) throw new IllegalStateException("O Android não confirmou a gravação permanente.");
                            call.resolve();
                        } else {
                            byte[] plain = authenticated.doFinal((byte[]) value);
                            JSObject resultData = new JSObject();
                            resultData.put("token", new String(plain, StandardCharsets.UTF_8));
                            call.resolve(resultData);
                        }
                    } catch (Exception error) {
                        call.reject("Falha ao processar a credencial criptografada desta conta Supabase.", error);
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
            .setTitle(encrypt ? "Proteger conta Supabase" : "Acessar conta Supabase")
            .setSubtitle(encrypt ? "Confirme sua identidade para salvar a conta" : "Confirme sua identidade para liberar a conta")
            .setDescription("A credencial é protegida por criptografia Android Keystore.")
            .setAllowedAuthenticators(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Cancelar")
            .build();
        prompt.authenticate(info, crypto);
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
                        call.reject("Falha ao processar a credencial criptografada do Supabase.", error);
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
            .setTitle(encrypt ? "Proteger acesso ao Supabase" : "Acessar Supabase")
            .setSubtitle(encrypt ? "Confirme sua identidade para salvar o token" : "Confirme sua identidade para liberar o token")
            .setDescription("A credencial é protegida por criptografia Android Keystore.")
            .setAllowedAuthenticators(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Cancelar")
            .build();
        prompt.authenticate(info, crypto);
    }
}
