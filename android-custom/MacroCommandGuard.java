package com.juliocezar.auto;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;
import java.util.LinkedHashSet;

final class MacroCommandGuard {
    enum Decision { ACCEPTED, INVALID_TOKEN, INVALID_REQUEST_ID, REPLAYED, RATE_LIMITED }
    private static final int TOKEN_BYTES=32, MAX_RECENT_IDS=50, MAX_COMMANDS_PER_WINDOW=10;
    private static final long WINDOW_MILLIS=60_000L;
    private final LinkedHashSet<String> recentRequestIds=new LinkedHashSet<>();
    private final Deque<Long> acceptedAt=new ArrayDeque<>();

    synchronized Decision validate(byte[] expectedToken, byte[] suppliedToken, String requestId, long nowElapsedMillis) {
        byte[] expected=new byte[TOKEN_BYTES], supplied=new byte[TOKEN_BYTES];
        boolean expectedValid=expectedToken!=null && expectedToken.length==TOKEN_BYTES;
        boolean suppliedValid=suppliedToken!=null && suppliedToken.length==TOKEN_BYTES;
        if(expectedValid) System.arraycopy(expectedToken,0,expected,0,TOKEN_BYTES);
        if(suppliedValid) System.arraycopy(suppliedToken,0,supplied,0,TOKEN_BYTES);
        boolean matches=MessageDigest.isEqual(expected,supplied);
        if(!expectedValid || !suppliedValid || !matches) return Decision.INVALID_TOKEN;
        if(!isValidRequestId(requestId)) return Decision.INVALID_REQUEST_ID;
        if(recentRequestIds.contains(requestId)) return Decision.REPLAYED;
        recentRequestIds.add(requestId);
        if(recentRequestIds.size()>MAX_RECENT_IDS) {
            Iterator<String> it=recentRequestIds.iterator();
            if(it.hasNext()){it.next();it.remove();}
        }
        while(!acceptedAt.isEmpty() && nowElapsedMillis-acceptedAt.peekFirst()>=WINDOW_MILLIS) acceptedAt.removeFirst();
        if(acceptedAt.size()>=MAX_COMMANDS_PER_WINDOW) return Decision.RATE_LIMITED;
        acceptedAt.addLast(nowElapsedMillis);
        return Decision.ACCEPTED;
    }

    static boolean isValidRequestId(String id) {
        return id!=null && id.length()>=1 && id.length()<=100 && id.matches("[A-Za-z0-9._:-]{1,100}");
    }

    static String sanitizeText(String value,int maxChars) {
        if(value==null || maxChars<=0) return "";
        StringBuilder out=new StringBuilder(Math.min(value.length(),maxChars));
        for(int offset=0;offset<value.length() && out.length()<maxChars;) {
            int cp=value.codePointAt(offset), count=Character.charCount(cp);
            offset+=count;
            if(Character.isISOControl(cp) || out.length()+count>maxChars) continue;
            out.appendCodePoint(cp);
        }
        return out.toString();
    }
}
