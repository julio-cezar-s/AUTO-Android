import { DurableObject } from "cloudflare:workers";

const PAIRING_TTL_MS = 5 * 60 * 1000;

function validString(value, pattern) {
  return typeof value === "string" && pattern.test(value);
}

export class PairingCoordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS pairing_requests (
          pairing_id TEXT PRIMARY KEY,
          oauth_state TEXT NOT NULL UNIQUE,
          device_id TEXT NOT NULL,
          challenge_hash TEXT NOT NULL,
          pkce_verifier TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'oauth_consumed', 'approved', 'consumed', 'denied')),
          github_user_id TEXT,
          github_login TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(
        "CREATE INDEX IF NOT EXISTS pairing_requests_expiry ON pairing_requests(expires_at)"
      );
    });
  }

  async createPairingRequest(input) {
    if (!input || !validString(input.state, /^state_[A-Za-z0-9_-]{40,80}$/) ||
        !validString(input.pairingId, /^pair_[A-Za-z0-9_-]{32,64}$/) ||
        !validString(input.deviceId, /^[A-Za-z0-9_-]{32,64}$/) ||
        !validString(input.challenge, /^[a-f0-9]{64}$/) ||
        !validString(input.pkceVerifier, /^[A-Za-z0-9._~-]{43,128}$/) ||
        !Number.isSafeInteger(input.now) || input.now < 1) {
      throw new TypeError("Solicitação de pareamento inválida.");
    }

    const expiresAt = input.now + PAIRING_TTL_MS;
    this.ctx.storage.sql.exec(
      `INSERT INTO pairing_requests
       (pairing_id, oauth_state, device_id, challenge_hash, pkce_verifier,
        status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      input.pairingId, input.state, input.deviceId, input.challenge,
      input.pkceVerifier, input.now, expiresAt
    );
    const nextExpiry = this.ctx.storage.sql.exec("SELECT MIN(expires_at) AS expires_at FROM pairing_requests").toArray()[0]?.expires_at;
    if (Number.isSafeInteger(nextExpiry)) await this.ctx.storage.setAlarm(nextExpiry);
    return { created: true, expiresAt };
  }

  async consumeOAuthState(input) {
    if (!input || !validString(input.state, /^state_[A-Za-z0-9_-]{40,80}$/) ||
        !Number.isSafeInteger(input.now)) return null;

    const rows = this.ctx.storage.sql.exec(
      `UPDATE pairing_requests
       SET status = 'oauth_consumed'
       WHERE oauth_state = ? AND status = 'pending' AND expires_at > ?
       RETURNING pairing_id, device_id, challenge_hash, pkce_verifier`,
      input.state, input.now
    ).toArray();
    const row = rows[0];
    if (!row) return null;
    return {
      pairingId: row.pairing_id,
      deviceId: row.device_id,
      challenge: row.challenge_hash,
      pkceVerifier: row.pkce_verifier
    };
  }

  async approvePairing(input) {
    if (!input || !validString(input.pairingId, /^pair_[A-Za-z0-9_-]{32,64}$/) ||
        typeof input.githubUserId !== "string" ||
        typeof input.allowedUserId !== "string" ||
        !Number.isSafeInteger(input.now)) return false;
    if (input.githubUserId !== input.allowedUserId) return false;

    const rows = this.ctx.storage.sql.exec(
      `UPDATE pairing_requests
       SET status = 'approved', github_user_id = ?, github_login = ?
       WHERE pairing_id = ? AND status = 'oauth_consumed' AND expires_at > ?
       RETURNING pairing_id`,
      input.githubUserId,
      typeof input.githubLogin === "string" ? input.githubLogin.slice(0, 39) : "",
      input.pairingId,
      input.now
    ).toArray();
    return rows.length === 1;
  }

  async denyPairing(input) {
    if (!input || !validString(input.pairingId, /^pair_[A-Za-z0-9_-]{32,64}$/) ||
        !Number.isSafeInteger(input.now)) return false;

    const rows = this.ctx.storage.sql.exec(
      `UPDATE pairing_requests
       SET status = 'denied'
       WHERE pairing_id = ? AND status IN ('pending', 'oauth_consumed')
         AND expires_at > ?
       RETURNING pairing_id`,
      input.pairingId, input.now
    ).toArray();
    return rows.length === 1;
  }

  async consumeApprovedPairing(input) {
    if (!input || !validString(input.pairingId, /^pair_[A-Za-z0-9_-]{32,64}$/) ||
        !validString(input.challenge, /^[a-f0-9]{64}$/) ||
        !Number.isSafeInteger(input.now)) return null;

    const rows = this.ctx.storage.sql.exec(
      `UPDATE pairing_requests
       SET attempts = attempts + 1,
           status = CASE WHEN challenge_hash = ? AND status = 'approved' THEN 'consumed' ELSE status END
       WHERE pairing_id = ?
         AND status IN ('pending', 'oauth_consumed', 'approved')
         AND expires_at > ? AND attempts < 60
       RETURNING status, challenge_hash, device_id, github_user_id, github_login`,
      input.challenge, input.pairingId, input.now
    ).toArray();
    const row = rows[0];
    if (!row || row.status !== "consumed" || row.challenge_hash !== input.challenge) return null;
    return {
      deviceId: row.device_id,
      githubUserId: row.github_user_id,
      githubLogin: row.github_login
    };
  }

  async alarm() {
    this.ctx.storage.sql.exec("DELETE FROM pairing_requests WHERE expires_at <= ?", Date.now());
    const next = this.ctx.storage.sql.exec("SELECT MIN(expires_at) AS expires_at FROM pairing_requests").toArray()[0]?.expires_at;
    if (Number.isSafeInteger(next)) await this.ctx.storage.setAlarm(next);
    else await this.ctx.storage.deleteAlarm();
  }
}
