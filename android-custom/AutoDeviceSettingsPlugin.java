package com.juliocezar.auto;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AutoDeviceSettings")
public class AutoDeviceSettingsPlugin extends Plugin {
    @PluginMethod
    public void openSystemUpdateSettings(PluginCall call) {
        try {
            Intent updateIntent = new Intent("android.settings.SYSTEM_UPDATE_SETTINGS");
            PackageManager packageManager = getContext().getPackageManager();
            ResolveInfo selected = null;
            for (ResolveInfo candidate : packageManager.queryIntentActivities(
                    updateIntent, PackageManager.MATCH_SYSTEM_ONLY)) {
                if (candidate.activityInfo != null && candidate.priority > 0
                        && (selected == null || candidate.priority > selected.priority)) {
                    selected = candidate;
                }
            }
            if (selected == null || selected.activityInfo == null) {
                call.reject("A tela de atualização do sistema não está disponível nesta versão do Android ou neste aparelho.");
                return;
            }
            updateIntent.setComponent(new ComponentName(
                    selected.activityInfo.packageName, selected.activityInfo.name));
            getActivity().startActivity(updateIntent);
            resolve(call, "Tela oficial de atualização do Android aberta. A verificação e instalação são controladas pelo sistema.");
        } catch (Exception error) {
            call.reject("Não foi possível abrir a tela oficial de atualização do Android.", error);
        }
    }

    @PluginMethod
    public void openAllApps(PluginCall call) {
        try {
            launch(new Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS),
                new Intent(Settings.ACTION_SETTINGS));
            resolve(call, "Gerenciador de aplicativos aberto.");
        } catch (Exception error) {
            call.reject("Não foi possível abrir o gerenciador de aplicativos do Android.", error);
        }
    }

    @PluginMethod
    public void openPermissionManager(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_PRIVACY_SETTINGS));
            resolve(call, "Painel de privacidade do Android aberto.");
        } catch (Exception error) {
            call.reject("Painel de privacidade indisponível neste aparelho.", error);
        }
    }

    @PluginMethod
    public void openNotificationManager(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                try {
                    getActivity().startActivity(new Intent(Settings.ACTION_ALL_APPS_NOTIFICATION_SETTINGS));
                    resolve(call, "Lista de notificações dos aplicativos aberta.");
                    return;
                } catch (ActivityNotFoundException unavailable) {
                    // Em versões modificadas pelo fabricante, abre as notificações do próprio AUTO.
                }
            }
            Intent ownNotifications = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            ownNotifications.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            getActivity().startActivity(ownNotifications);
            resolve(call, "Tela de notificações do AUTO aberta. A lista geral não está disponível.");
        } catch (Exception error) {
            call.reject("Não foi possível abrir as configurações de notificações.", error);
        }
    }

    @PluginMethod
    public void openAppInfo(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                .setData(Uri.parse("package:" + getContext().getPackageName())));
            resolve(call, "Informações do AUTO abertas.");
        } catch (Exception error) {
            call.reject("Não foi possível abrir as informações do AUTO.", error);
        }
    }

    private void launch(Intent primary, Intent fallback) {
        try {
            getActivity().startActivity(primary);
        } catch (ActivityNotFoundException unavailable) {
            getActivity().startActivity(fallback);
        }
    }

    private void resolve(PluginCall call, String message) {
        JSObject result = new JSObject();
        result.put("message", message);
        call.resolve(result);
    }
}
