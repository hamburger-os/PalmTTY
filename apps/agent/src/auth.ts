import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { PalmTTYConfig } from "@palmtty/config";
import {
  LOGIN_SESSION_PERSIST_DEBOUNCE_MS,
  defaultLoginSessionsPath,
  loadLoginSessions,
  saveLoginSessions,
  type PersistedLoginSession
} from "./login-session-store.js";
import { FixedWindowLimiter } from "./security.js";

export const AUTH_COOKIE = "palmtty_session";

/**
 * Single source of truth for the bootstrap access-token length floor.
 *
 * The generated token is still 32 random bytes; this is only a lower bound
 * that keeps a clearly weak configured value from being accepted.
 */
export const MIN_BOOTSTRAP_TOKEN_LENGTH = 10;

/**
 * Hard ceiling for a remembered login, as a multiple of the configured idle
 * TTL. Sliding renewal keeps an active device signed in, but the previous
 * "absolute expiry" is preserved: a session can never outlive this ceiling, so
 * a stolen cookie cannot renew itself forever.
 */
export const LOGIN_SESSION_MAX_LIFETIME_MULTIPLIER = 3;

/**
 * Node clamps `setTimeout` delays above `2^31 - 1` ms to 1 ms, while a 30-day
 * session TTL is far larger. Long expiries are therefore armed in bounded
 * steps so a single socket cannot be closed immediately by an overflowing
 * timer.
 */
export const AUTH_EXPIRY_TIMER_STEP_MS = 6 * 60 * 60 * 1000;

export function nextAuthExpiryDelay(remainingMs: number): number {
  const bounded = Math.min(Math.max(remainingMs, 1), AUTH_EXPIRY_TIMER_STEP_MS);
  return Math.min(bounded, 2_147_483_647);
}

type LoginSession = {
  createdAt: number;
  expiresAt: number;
};

export type AuthServiceOptions = {
  /** Override the persisted login-session file (tests use a temp file). */
  sessionsPath?: string;
};

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Session keys are digests so raw bearer values are never stored. */
function sessionDigest(sessionId: string): string {
  return digest(sessionId).toString("hex");
}

export function assertAuthEnvironment(
  config: PalmTTYConfig["auth"],
  env: NodeJS.ProcessEnv = process.env
): void {
  if (!config.enabled) return;
  const token = env[config.tokenEnv];
  if (!token || token.length < MIN_BOOTSTRAP_TOKEN_LENGTH) {
    throw new Error(
      `Authentication is enabled but ${config.tokenEnv} is missing or shorter than the required ${MIN_BOOTSTRAP_TOKEN_LENGTH} characters.`
    );
  }
}

export class AuthService {
  private readonly expectedToken?: Buffer;
  private readonly tokenFingerprint?: string;
  private readonly sessionsPath: string;
  private readonly loginSessions = new Map<string, LoginSession>();
  private readonly loginLimiter = new FixedWindowLimiter(5, 60_000);
  private initialized = false;
  private persistencePipeline: Promise<void> = Promise.resolve();
  private persistTimer: NodeJS.Timeout | undefined;

  constructor(
    readonly config: PalmTTYConfig["auth"],
    env: NodeJS.ProcessEnv = process.env,
    options: AuthServiceOptions = {}
  ) {
    assertAuthEnvironment(config, env);
    this.sessionsPath = options.sessionsPath ?? defaultLoginSessionsPath();
    if (config.enabled) {
      const expectedToken = digest(env[config.tokenEnv]!);
      this.expectedToken = expectedToken;
      // Binds persisted sessions to the configured token so rotation revokes
      // every remembered device without storing the token itself.
      this.tokenFingerprint = createHash("sha256")
        .update(expectedToken)
        .digest("hex");
    }
  }

  async initialize(now = Date.now()): Promise<void> {
    if (this.initialized) return;
    if (this.config.enabled && this.tokenFingerprint) {
      const persisted = await loadLoginSessions(this.sessionsPath, {
        tokenFingerprint: this.tokenFingerprint,
        maxSessions: this.config.maxLoginSessions,
        now
      });
      for (const session of persisted) {
        this.evictIfFull();
        this.loginSessions.set(session.digest, {
          createdAt: session.createdAt,
          expiresAt: session.expiresAt
        });
      }
    }
    this.initialized = true;
  }

  /** Whether this source has exhausted its failed-attempt budget. */
  isLoginBlocked(source: string, now = Date.now()): boolean {
    return this.loginLimiter.isBlocked(source, now);
  }

  /** Milliseconds the caller should wait before trying again. */
  loginRetryAfterMs(source: string, now = Date.now()): number {
    return this.loginLimiter.retryAfterMs(source, now);
  }

  verifyToken(source: string, token: string, now = Date.now()): boolean {
    if (!this.config.enabled || !this.expectedToken) return true;
    const supplied = digest(token);
    const valid = timingSafeEqual(this.expectedToken, supplied);
    if (valid) {
      this.loginLimiter.reset(source);
    } else {
      // Only failures consume the budget, so a correct credential is never
      // rejected because of earlier typos.
      this.loginLimiter.recordFailure(source, now);
    }
    return valid;
  }

  async createLoginSession(now = Date.now()): Promise<string> {
    this.requireInitialized();
    this.pruneExpired(now);
    this.evictIfFull();

    const id = randomBytes(32).toString("base64url");
    this.loginSessions.set(sessionDigest(id), {
      createdAt: now,
      expiresAt: now + this.ttlMs()
    });
    await this.persistNow();
    return id;
  }

  async isAuthenticated(
    sessionId: string | undefined,
    now = Date.now()
  ): Promise<boolean> {
    if (!this.config.enabled) return true;
    this.requireInitialized();
    return this.touchSession(sessionId, now) !== undefined;
  }

  async remainingSessionMs(
    sessionId: string | undefined,
    now = Date.now()
  ): Promise<number | undefined> {
    if (!this.config.enabled) return undefined;
    this.requireInitialized();
    const session = this.touchSession(sessionId, now);
    return session ? session.expiresAt - now : undefined;
  }

  async revoke(sessionId: string | undefined): Promise<void> {
    if (!sessionId) return;
    this.requireInitialized();
    if (this.loginSessions.delete(sessionDigest(sessionId))) {
      await this.persistNow();
    }
  }

  /** Flush a pending debounced renewal write immediately (tests/acceptance). */
  async flushPersistence(): Promise<void> {
    await this.persistNow();
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  private ttlMs(): number {
    return this.config.sessionTtlMinutes * 60_000;
  }

  private maxLifetimeMs(): number {
    return this.ttlMs() * LOGIN_SESSION_MAX_LIFETIME_MULTIPLIER;
  }

  /**
   * Look up a live session and lazily slide its absolute expiry.
   *
   * A request that arrives with less than half the TTL remaining extends the
   * session to `now + ttl`; the extension is persisted through the debounced
   * writer so authentication does not cause a disk write per request.
   */
  private touchSession(
    sessionId: string | undefined,
    now: number
  ): LoginSession | undefined {
    if (!sessionId) return undefined;
    const key = sessionDigest(sessionId);
    const session = this.loginSessions.get(key);
    if (!session) return undefined;
    if (session.expiresAt <= now) {
      this.loginSessions.delete(key);
      this.schedulePersist();
      return undefined;
    }
    const ttl = this.ttlMs();
    const hardExpiry = session.createdAt + this.maxLifetimeMs();
    if (session.expiresAt - now < ttl / 2) {
      session.expiresAt = Math.min(now + ttl, hardExpiry);
      this.schedulePersist();
    }
    return session;
  }

  private evictIfFull(): void {
    while (this.loginSessions.size >= this.config.maxLoginSessions) {
      const oldest = this.loginSessions.keys().next().value as
        | string
        | undefined;
      if (oldest === undefined) return;
      this.loginSessions.delete(oldest);
    }
  }

  private pruneExpired(now: number): void {
    let removed = false;
    for (const [key, session] of this.loginSessions) {
      if (session.expiresAt <= now) {
        this.loginSessions.delete(key);
        removed = true;
      }
    }
    if (removed) this.schedulePersist();
  }

  private schedulePersist(): void {
    if (!this.tokenFingerprint || this.persistTimer) return;
    const timer = setTimeout(() => {
      this.persistTimer = undefined;
      void this.persistNow();
    }, LOGIN_SESSION_PERSIST_DEBOUNCE_MS);
    timer.unref();
    this.persistTimer = timer;
  }

  /** Serialize persistence so concurrent requests cannot interleave writes. */
  private persistNow(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = undefined;
    }
    if (!this.tokenFingerprint) return Promise.resolve();
    const sessions: PersistedLoginSession[] = [
      ...this.loginSessions.entries()
    ].map(([digestValue, session]) => ({
      digest: digestValue,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt
    }));
    const tokenFingerprint = this.tokenFingerprint;
    const write = this.persistencePipeline.then(() =>
      saveLoginSessions(this.sessionsPath, { tokenFingerprint, sessions })
    );
    // Persistence failures are non-fatal: in-memory sessions stay authoritative.
    this.persistencePipeline = write.then(
      () => undefined,
      () => undefined
    );
    return this.persistencePipeline;
  }

  private requireInitialized(): void {
    if (!this.initialized) {
      throw new Error("Auth session store is not initialized");
    }
  }
}
