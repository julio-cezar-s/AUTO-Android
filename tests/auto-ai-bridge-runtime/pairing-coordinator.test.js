import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const namespace = env.PAIRING_COORDINATOR;

function coordinator(name) {
  return namespace.get(namespace.idFromName(name));
}

describe("AUTO pairing Durable Object", () => {
  it("stores OAuth state once and consumes it only once", async () => {
    const stub = coordinator("oauth-state-once");
    const input = {
      state: "state_" + "a".repeat(40),
      pairingId: "pair_" + "b".repeat(32),
      deviceId: "c".repeat(32),
      challenge: "d".repeat(64),
      pkceVerifier: "e".repeat(43),
      now: 1_800_000_000_000
    };

    await stub.createPairingRequest(input);

    const first = await stub.consumeOAuthState({
      state: input.state,
      now: input.now + 1
    });
    const second = await stub.consumeOAuthState({
      state: input.state,
      now: input.now + 2
    });

    expect(first).toMatchObject({
      pairingId: input.pairingId,
      deviceId: input.deviceId,
      challenge: input.challenge,
      pkceVerifier: input.pkceVerifier
    });
    expect(second).toBeNull();
  });

  it("rejects an OAuth state after its five-minute expiry", async () => {
    const stub = coordinator("oauth-state-expired");
    const now = 1_800_000_000_000;
    const input = {
      state: "state_" + "f".repeat(40),
      pairingId: "pair_" + "g".repeat(32),
      deviceId: "h".repeat(32),
      challenge: "1".repeat(64),
      pkceVerifier: "j".repeat(43),
      now
    };

    await stub.createPairingRequest(input);

    await expect(stub.consumeOAuthState({
      state: input.state,
      now: now + 5 * 60 * 1000 + 1
    })).resolves.toBeNull();
  });

  it("only approves the configured GitHub identity", async () => {
    const stub = coordinator("github-identity-check");
    const now = 1_800_000_000_000;
    const input = {
      state: "state_" + "k".repeat(40),
      pairingId: "pair_" + "l".repeat(32),
      deviceId: "m".repeat(32),
      challenge: "2".repeat(64),
      pkceVerifier: "o".repeat(43),
      now
    };

    await stub.createPairingRequest(input);
    await stub.consumeOAuthState({ state: input.state, now: now + 1 });
    await expect(stub.approvePairing({
      pairingId: input.pairingId,
      githubUserId: "999999",
      githubLogin: "other-user",
      allowedUserId: "278554431",
      now: now + 1
    })).resolves.toBe(false);

    await expect(stub.approvePairing({
      pairingId: input.pairingId,
      githubUserId: "278554431",
      githubLogin: "julio-cezar-s",
      allowedUserId: "278554431",
      now: now + 2
    })).resolves.toBe(true);
  });

  it("does not reveal or consume a pairing when the device challenge is wrong", async () => {
    const stub = coordinator("wrong-device-challenge");
    const now = 1_800_000_000_000;
    const input = {
      state: "state_" + "p".repeat(40),
      pairingId: "pair_" + "q".repeat(32),
      deviceId: "r".repeat(32),
      challenge: "3".repeat(64),
      pkceVerifier: "t".repeat(43),
      now
    };

    await stub.createPairingRequest(input);
    await stub.consumeOAuthState({ state: input.state, now: now + 1 });
    await stub.approvePairing({
      pairingId: input.pairingId,
      githubUserId: "278554431",
      githubLogin: "julio-cezar-s",
      allowedUserId: "278554431",
      now: now + 1
    });

    await expect(stub.consumeApprovedPairing({
      pairingId: input.pairingId,
      challenge: "0".repeat(64),
      now: now + 2
    })).resolves.toBeNull();

    await expect(stub.consumeApprovedPairing({
      pairingId: input.pairingId,
      challenge: input.challenge,
      now: now + 3
    })).resolves.toMatchObject({ deviceId: input.deviceId });
  });

  it("allows only one concurrent confirmation to consume an approved pairing", async () => {
    const stub = coordinator("concurrent-pairing-consumption");
    const now = 1_800_000_000_000;
    const input = {
      state: "state_" + "u".repeat(40),
      pairingId: "pair_" + "v".repeat(32),
      deviceId: "w".repeat(32),
      challenge: "4".repeat(64),
      pkceVerifier: "y".repeat(43),
      now
    };

    await stub.createPairingRequest(input);
    await stub.consumeOAuthState({ state: input.state, now: now + 1 });
    await stub.approvePairing({
      pairingId: input.pairingId,
      githubUserId: "278554431",
      githubLogin: "julio-cezar-s",
      allowedUserId: "278554431",
      now: now + 1
    });

    const results = await Promise.all([
      stub.consumeApprovedPairing({
        pairingId: input.pairingId,
        challenge: input.challenge,
        now: now + 2
      }),
      stub.consumeApprovedPairing({
        pairingId: input.pairingId,
        challenge: input.challenge,
        now: now + 2
      })
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter(Boolean)[0]).toMatchObject({
      deviceId: input.deviceId
    });
  });
  it("limits confirmation attempts and refuses a correct secret after the limit", async () => {
    const stub = coordinator("pairing-attempt-limit");
    const now = 1_800_000_000_000;
    const input = {
      state: "state_" + "z".repeat(40),
      pairingId: "pair_" + "a".repeat(32),
      deviceId: "b".repeat(32),
      challenge: "5".repeat(64),
      pkceVerifier: "c".repeat(43),
      now
    };

    await stub.createPairingRequest(input);
    await stub.consumeOAuthState({ state: input.state, now: now + 1 });
    await stub.approvePairing({
      pairingId: input.pairingId,
      githubUserId: "278554431",
      githubLogin: "julio-cezar-s",
      allowedUserId: "278554431",
      now: now + 1
    });

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await expect(stub.consumeApprovedPairing({
        pairingId: input.pairingId,
        challenge: "6".repeat(64),
        now: now + 2 + attempt
      })).resolves.toBeNull();
    }

    await expect(stub.consumeApprovedPairing({
      pairingId: input.pairingId,
      challenge: input.challenge,
      now: now + 100
    })).resolves.toBeNull();
  });

  it("cleans expired pairing records through the Durable Object alarm", async () => {
    const stub = coordinator("pairing-expiry-cleanup");
    const now = Date.now() - 6 * 60 * 1000;
    const input = {
      state: "state_" + "d".repeat(40),
      pairingId: "pair_" + "e".repeat(32),
      deviceId: "f".repeat(32),
      challenge: "7".repeat(64),
      pkceVerifier: "g".repeat(43),
      now
    };

    await stub.createPairingRequest(input);
    await runDurableObjectAlarm(stub);
    const remaining = await runInDurableObject(stub, async (_instance, state) =>
      state.storage.sql.exec("SELECT COUNT(*) AS count FROM pairing_requests").one().count
    );
    expect(remaining).toBe(0);
    await expect(stub.consumeOAuthState({
      state: input.state,
      now: Date.now()
    })).resolves.toBeNull();
    await expect(runDurableObjectAlarm(stub)).resolves.toBe(false);
  });

});
