package com.juliocezar.auto;

import android.app.Notification;
import android.content.Context;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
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
        String conversationTitle = clean(extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
        if (!TextUtils.isEmpty(conversationTitle)) title = conversationTitle;

        // Algumas notificações usam o formato MessagingStyle do Android.
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        boolean capturedMessagingStyle = false;
        if (messages != null) {
            int messageIndex = 0;
            for (Parcelable parcelable : messages) {
                if (!(parcelable instanceof Bundle)) {
                    messageIndex++;
                    continue;
                }
                Bundle message = (Bundle) parcelable;
                String content = clean(message.getCharSequence("text"));
                if (!TextUtils.isEmpty(content)) {
                    String sender = cleanSender(message);
                    String messageTitle = TextUtils.isEmpty(sender) ? title
                        : (TextUtils.isEmpty(title) || title.equals(sender) ? sender : title + " · " + sender);
                    long messageTime = message.getLong("time", sbn.getPostTime());
                    saveMessage(packageName, sbn.getKey(), messageTime,
                        messageIndex, messageTitle, content);
                    capturedMessagingStyle = true;
                }
                messageIndex++;
            }
        }
        if (capturedMessagingStyle) return;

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

    private void saveMessage(String packageName, String notificationKey, long timestamp,
                             int messageIndex, String title, String content) {
        String id = packageName + ":" + notificationKey + ":" + timestamp + ":" + messageIndex;
        try {
            synchronized (AutoWhatsAppNotificationService.class) {
                android.content.SharedPreferences prefs =
                    getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                JSONArray oldItems = new JSONArray(prefs.getString(KEY_ITEMS, "[]"));
                JSONArray nextItems = new JSONArray();
                boolean wasViewed = false;
                for (int i = 0; i < oldItems.length(); i++) {
                    JSONObject previous = oldItems.optJSONObject(i);
                    if (previous != null && id.equals(previous.optString("id"))) {
                        wasViewed = previous.optBoolean("viewed", false);
                        break;
                    }
                }
                nextItems.put(new JSONObject()
                    .put("id", id)
                    .put("title", title)
                    .put("text", content)
                    .put("timestamp", timestamp)
                    .put("packageName", packageName)
                    .put("viewed", wasViewed));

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

    private String cleanSender(Bundle message) {
        Object sender = message.get("sender");
        if (!(sender instanceof CharSequence)) {
            sender = message.get("sender_person");
        }
        if (sender instanceof CharSequence) {
            return clean((CharSequence) sender);
        }
        if (sender != null) {
            try {
                Object name = sender.getClass().getMethod("getName").invoke(sender);
                if (name instanceof CharSequence) return clean((CharSequence) name);
            } catch (Exception ignored) {
                // O remetente pode não estar disponível na notificação.
            }
        }
        return "";
    }

    private String clean(CharSequence value) {
        if (value == null) return "";
        return value.toString().trim();
    }
}
