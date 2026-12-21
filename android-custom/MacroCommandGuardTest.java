package com.juliocezar.auto;
import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class MacroCommandGuardTest {
    private static final byte[] TOKEN=new byte[32], WRONG=new byte[32];
    static { for(int i=0;i<32;i++){TOKEN[i]=(byte)(i+1);WRONG[i]=(byte)(i+2);} }

    @Test public void acceptsValidTokenAndId(){
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,new MacroCommandGuard().validate(TOKEN,TOKEN.clone(),"id-1",1000));
    }
    @Test public void wrongTokenDoesNotConsumeId(){
        MacroCommandGuard g=new MacroCommandGuard();
        assertEquals(MacroCommandGuard.Decision.INVALID_TOKEN,g.validate(TOKEN,WRONG,"id-1",1000));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-1",1001));
    }
    @Test public void rejectsMissingMalformedAndRepeatedIds(){
        MacroCommandGuard g=new MacroCommandGuard();
        assertEquals(MacroCommandGuard.Decision.INVALID_REQUEST_ID,g.validate(TOKEN,TOKEN.clone(),null,1000));
        assertEquals(MacroCommandGuard.Decision.INVALID_REQUEST_ID,g.validate(TOKEN,TOKEN.clone(),"bad id",1000));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-1",1000));
        assertEquals(MacroCommandGuard.Decision.REPLAYED,g.validate(TOKEN,TOKEN.clone(),"id-1",1001));
    }
    @Test public void enforcesTenAcceptedCommandsPerMinute(){
        MacroCommandGuard g=new MacroCommandGuard();
        for(int i=0;i<10;i++) assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-"+i,1000+i));
        assertEquals(MacroCommandGuard.Decision.RATE_LIMITED,g.validate(TOKEN,TOKEN.clone(),"id-10",1010));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-11",61000));
    }
    @Test public void keepsOnlyLastFiftyIds(){
        MacroCommandGuard g=new MacroCommandGuard();
        for(int i=0;i<51;i++) assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-"+i,(i/10)*60000L));
        assertEquals(MacroCommandGuard.Decision.ACCEPTED,g.validate(TOKEN,TOKEN.clone(),"id-0",300001));
    }
    @Test public void removesControlCharactersAndLimitsLength(){
        assertEquals("Aviso importante",MacroCommandGuard.sanitizeText("Aviso"+'\n'+((char)0)+" importante"+((char)127),120));
        assertEquals("123",MacroCommandGuard.sanitizeText("12345",3));
    }
}
