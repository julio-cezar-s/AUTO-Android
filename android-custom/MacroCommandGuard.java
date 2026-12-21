package com.juliocezar.auto;

import java.security.MessageDigest;
import java.util.LinkedHashSet;
import java.util.Set;

final class MacroCommandGuard {
    enum Decision { ACCEPTED, INVALID_TOKEN, INVALID_REQUEST_ID, REPLAYED, RATE_LIMITED, CLOCK_ROLLBACK, STORAGE_ERROR }

    interface Store {
        String getString(String key, String fallback);
        long getLong(String key, long fallback);
        int getInt(String key, int fallback);
        boolean save(String requestIds, long windowStart, int acceptedCount, long lastObserved);
    }

    private static final int TOKEN_BYTES = 32;
    private static final int MAX_RECENT_IDS = 256;
    private static final int MAX_COMMANDS_PER_WINDOW = 10;
    private static final long WINDOW_MILLIS = 60_000L;
    private static final String IDS_KEY = "accepted_request_ids";
    private static final String WINDOW_KEY = "rate_window_start";
    private static final String COUNT_KEY = "rate_window_count";
    private static final String LAST_SEEN_KEY = "last_observed_wall_clock";

    private final Store store;

    MacroCommandGuard(Store store) { this.store = store; }

    synchronized Decision validate(byte[] expectedToken, byte[] suppliedToken, String requestId, long nowMillis) {
        byte[] expected = new byte[TOKEN_BYTES], supplied = new byte[TOKEN_BYTES];
        boolean expectedValid = expectedToken != null && expectedToken.length == TOKEN_BYTES;
        boolean suppliedValid = suppliedToken != null && suppliedToken.length == TOKEN_BYTES;
        if (expectedValid) System.arraycopy(expectedToken, 0, expected, 0, TOKEN_BYTES);
        if (suppliedValid) System.arraycopy(suppliedToken, 0, supplied, 0, TOKEN_BYTES);
        boolean matches = MessageDigest.isEqual(expected, supplied);
        if (!expectedValid || !suppliedValid || !matches) return Decision.INVALID_TOKEN;
        if (!isValidRequestId(requestId)) return Decision.INVALID_REQUEST_ID;

        long lastObserved = store.getLong(LAST_SEEN_KEY, 0L);
        long windowStart = store.getLong(WINDOW_KEY, 0L);
        int acceptedCount = store.getInt(COUNT_KEY, 0);
        if (nowMillis < lastObserved || (windowStart > 0 && nowMillis < windowStart))
            return Decision.CLOCK_ROLLBACK;

        Set<String> ids = readIds(store.getString(IDS_KEY, ""));
        if (ids.contains(requestId)) return Decision.REPLAYED;

        if (acceptedCount < 0 || acceptedCount > MAX_COMMANDS_PER_WINDOW ||
            (acceptedCount > 0 && windowStart <= 0)) return Decision.STORAGE_ERROR;

        if (acceptedCount == 0 || nowMillis - windowStart >= WINDOW_MILLIS) {
            windowStart = nowMillis;
            acceptedCount = 0;
        }

        if (acceptedCount >= MAX_COMMANDS_PER_WINDOW) {
            return store.save(joinIds(ids), windowStart, acceptedCount, nowMillis)
                ? Decision.RATE_LIMITED : Decision.STORAGE_ERROR;
        }

        ids.add(requestId);
        while (ids.size() > MAX_RECENT_IDS) {
            String oldest = ids.iterator().next();
            ids.remove(oldest);
        }
        if (!store.save(joinIds(ids), windowStart, acceptedCount + 1, nowMillis))
            return Decision.STORAGE_ERROR;
        return Decision.ACCEPTED;
    }

    private static Set<String> readIds(String serialized) {
        Set<String> ids = new LinkedHashSet<>();
        if (serialized == null || serialized.isEmpty()) return ids;
        for (String id : serialized.split("\\n")) {
            if (isValidRequestId(id)) ids.add(id);
        }
        return ids;
    }

    private static String joinIds(Set<String> ids) {
        StringBuilder out = new StringBuilder();
        for (String id : ids) {
            if (out.length() > 0) out.append('\n');
            out.append(id);
        }
        return out.toString();
    }

    static boolean isValidRequestId(String id) {
        return id != null && id.length() >= 1 && id.length() <= 100 &&
            id.matches("[A-Za-z0-9._:-]{1,100}");
    }

    static String sanitizeText(String value, int maxChars) {
        if (value == null || maxChars <= 0) return "";
        StringBuilder out = new StringBuilder(Math.min(value.length(), maxChars));
        for (int offset = 0; offset < value.length() && out.length() < maxChars;) {
            int cp = value.codePointAt(offset), count = Character.charCount(cp);
            offset += count;
            if (Character.isISOControl(cp) || out.length() + count > maxChars) continue;
            out.appendCodePoint(cp);
        }
        return out.toString();
    }
}
