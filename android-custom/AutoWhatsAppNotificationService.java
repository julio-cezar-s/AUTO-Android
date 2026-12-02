package com.juliocezar.auto;

import android.app.Notification;
import android.content.Context;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.os.Bundle;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONObject;

public class AutoWhatsAppNotificationService extends NotificationListenerService {
    private static final String PREFS = "auto_whatsapp_history";
    private static final String KEY_ITEMS = "items";
    private static final int MAX_ITEMS = 300;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String packageName = sbn.getPackageName();
        if (!"com.whatsapp".equals(packageName) && !"com.whatsapp.w4b".equals(packageName)) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;
        if ((notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = notification.extras;
        String title = clean(extras.getCharSequence(Notification.EXTRA_TITLE));
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

        if (lines != null && lines.length > 0) {
            int lineIndex = 0;
            for (CharSequence line : lines) {
                String content = clean(line);
                if (!TextUtils.isEmpty(content)) {
                    saveMessage(packageName, sbn.getKey(), sbn.getPostTime(),
                        lineIndex, title, content);
                }
                lineIndex++;
            }
            return;
        }

        CharSequence contentValue = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (TextUtils.isEmpty(contentValue)) {
            contentValue = extras.getCharSequence(Notification.EXTRA_TEXT);
        }
        String content = clean(contentValue);
        if (!TextUtils.isEmpty(content)) {
            saveMessage(packageName, sbn.getKey(), sbn.getPostTime(), 0, title, content);
        }
    }

    private void saveMessage(String packageName, String notificationKey, long postedAt,
                             int lineIndex, String title, String content) {
        String id = packageName + ":" + notificationKey + ":" + postedAt + ":" + lineIndex;
        try {
            synchronized (AutoWhatsAppNotificationService.class) {
                android.content.SharedPreferences prefs =
                    getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                JSONArray oldItems = new JSONArray(prefs.getString(KEY_ITEMS, "[]"));
                JSONArray nextItems = new JSONArray();
                nextItems.put(new JSONObject()
                    .put("id", id)
                    .put("title", title)
                    .put("text", content)
                    .put("timestamp", postedAt)
                    .put("packageName", packageName)
                    .put("viewed", false));

                for (int i = 0; i < oldItems.length() && nextItems.length() < MAX_ITEMS; i++) {
                    JSONObject item = oldItems.optJSONObject(i);
                    if (item != null && !id.equals(item.optString("id"))) {
                        nextItems.put(item);
                    }
                }
                prefs.edit().putString(KEY_ITEMS, nextItems.toString()).apply();
            }
        } catch (Exception ignored) {
            // Falhas de uma notificação não devem interromper o serviço do Android.
        }
    }

    private String clean(CharSequence value) {
        if (value == null) return "";
        return value.toString().trim();
    }
}
