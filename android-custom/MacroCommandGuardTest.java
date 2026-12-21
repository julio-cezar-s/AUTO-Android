package com.juliocezar.auto;

import org.junit.Test;
import java.util.LinkedHashMap;
import java.util.Map;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class MacroCommandGuardTest {
    private static final byte[] TOKEN = new byte[32], WRONG = new byte[32];
    static { for (int i=0;i<32;i++) { TOKEN[i]=(byte)(i+1); WRONG[i]=(byte)(i+2); } }

    private static final class MemoryStore implements MacroCommandGuard.Store {
        final Map<String,Object> values = new LinkedHashMap<>();
        boolean failWrites;
        public String getString(String key,String fallback) { Object v=values.get(key); return v instanceof String?(String)v:fallback; }
        public long getLong(String key,long fallback) { Object v=values.get(key); return v instanceof Long?(Long)v:fallback; }
        public int getInt(String key,int fallback) { Object v=values.get(key); return v instanceof Integer?(Integer)v:fallback; }
        public boolean save(String ids,long start,int count,long last) {
            if(failWrites)return false;
            values.put("accepted_request_ids",ids);values.put("rate_window_start",start);
            values.put("rate_window_count",count);values.put("last_observed_wall_clock",last);return true;
        }
    }

    @Test public void acceptsValidTokenAndId() {
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard(new MemoryStore()).validate(TOKEN,TOKEN.clone(),"id-1",1000));
    }
    @Test public void wrongTokenDoesNotConsumeId() {
        MemoryStore store=new MemoryStore(); MacroCommandGuard g=new MacroCommandGuard(store);
        assertEquals(MacroCommandGuard.Decision.INVALID_TOKEN,g.validate(TOKEN,WRONG,"id-1",1000));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-1",1001));
    }
    @Test public void rejectsMissingMalformedAndRepeatedIds() {
        MemoryStore store=new MemoryStore(); MacroCommandGuard g=new MacroCommandGuard(store);
        assertEquals(MacroCommandGuard.Decision.INVALID_REQUEST_ID,g.validate(TOKEN,TOKEN.clone(),null,1000));
        assertEquals(MacroCommandGuard.Decision.INVALID_REQUEST_ID,g.validate(TOKEN,TOKEN.clone(),"bad id",1000));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-1",1000));
        assertEquals(MacroCommandGuard.Decision.REPLAYED,g.validate(TOKEN,TOKEN.clone(),"id-1",1001));
    }
    @Test public void replayProtectionSurvivesGuardAndProcessRecreation() {
        MemoryStore store=new MemoryStore();
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"persistent-id",1000));
        assertEquals(MacroCommandGuard.Decision.REPLAYED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"persistent-id",1001));
    }
    @Test public void enforcesTenCommandsAcrossGuardRecreationAndResetsAfterWindow() {
        MemoryStore store=new MemoryStore();
        for(int i=0;i<10;i++) assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-"+i,1000+i));
        assertEquals(MacroCommandGuard.Decision.RATE_LIMITED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-10",1010));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-11",61000));
    }
    @Test public void failsClosedIfDeviceClockMovesBackwards() {
        MemoryStore store=new MemoryStore();
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-1",10000));
        assertEquals(MacroCommandGuard.Decision.CLOCK_ROLLBACK,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-2",9000));
    }
    @Test public void rejectsCommandWhenPersistentWriteFails() {
        MemoryStore store=new MemoryStore();store.failWrites=true;
        assertEquals(MacroCommandGuard.Decision.STORAGE_ERROR,new MacroCommandGuard(store).validate(TOKEN,TOKEN.clone(),"id-1",1000));
    }
    @Test public void removesControlCharactersAndLimitsLength() {
        assertEquals("Aviso importante",MacroCommandGuard.sanitizeText("Aviso"+'\n'+((char)0)+" importante"+((char)127),120));
        assertEquals("123",MacroCommandGuard.sanitizeText("12345",3));
    }
    @Test public void acceptsValidRequestIdSyntax() { assertTrue(MacroCommandGuard.isValidRequestId("auto-123:456")); }
}
