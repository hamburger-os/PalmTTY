import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfig } from "@palmtty/config";
import { AuthService, AUTH_EXPIRY_TIMER_STEP_MS, MIN_BOOTSTRAP_TOKEN_LENGTH, nextAuthExpiryDelay } from "./auth.js";

const TOKEN = "0123456789abcdef0123456789abcdef";
const TTL_MINUTES = 5;
const TTL_MS = TTL_MINUTES * 60_000;
const tempDirs = new Set<string>();

afterEach(async () => {
  for (const directory of tempDirs) {
    await rm(directory, { recursive: true, force: true });
  }
  tempDirs.clear();
});

function authConfig() {
  return parseConfig({
    auth: {
      enabled: true,
      tokenEnv: "TEST_TOKEN",
      maxLoginSessions: 2,
      sessionTtlMinutes: TTL_MINUTES
    }
  }).auth;
}

async function tempSessionsPath(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "palmtty-auth-"));
  tempDirs.add(directory);
  return path.join(directory, "sessions-v1.json");
}

async function createAuth(options: {
  filePath?: string;
  token?: string;
  now?: number;
} = {}): Promise<{ auth: AuthService; filePath: string }> {
  const filePath = options.filePath ?? await tempSessionsPath();
  const auth = new AuthService(
    authConfig(),
    { TEST_TOKEN: options.token ?? TOKEN },
    { sessionsPath: filePath }
  );
  await auth.initialize(options.now);
  return { auth, filePath };
}

describe("authentication", () => {
  it("accepts the configured token and creates a login session", async () => {
    const { auth } = await createAuth();
    expect(auth.verifyToken("client", "bad-token")).toBe(false);
    expect(auth.verifyToken("client", TOKEN)).toBe(true);
    const session = await auth.createLoginSession(1_000);
    expect(await auth.isAuthenticated(session, 1_001)).toBe(true);
  });

  it("enforces the 10-character bootstrap token floor", async () => {
    expect(MIN_BOOTSTRAP_TOKEN_LENGTH).toBe(10);
    const filePath = await tempSessionsPath();
    expect(() => new AuthService(
      authConfig(),
      { TEST_TOKEN: "a".repeat(MIN_BOOTSTRAP_TOKEN_LENGTH - 1) },
      { sessionsPath: filePath }
    )).toThrow(/TEST_TOKEN[\s\S]*10/u);

    const { auth } = await createAuth({
      filePath,
      token: "a".repeat(MIN_BOOTSTRAP_TOKEN_LENGTH)
    });
    const session = await auth.createLoginSession(1_000);
    expect(await auth.isAuthenticated(session, 1_001)).toBe(true);
  });

  it("counts only failed attempts against the login budget", async () => {
    const { auth } = await createAuth();
    const now = 5_000;

    // A correct credential is accepted even right before the budget is spent,
    // and success resets the counter.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(auth.verifyToken("client", "wrong-token", now)).toBe(false);
    }
    expect(auth.isLoginBlocked("client", now)).toBe(false);
    expect(auth.verifyToken("client", TOKEN, now)).toBe(true);
    expect(auth.isLoginBlocked("client", now)).toBe(false);

    // Five consecutive failures block further attempts for the window.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(auth.verifyToken("client", "wrong-token", now)).toBe(false);
    }
    expect(auth.isLoginBlocked("client", now)).toBe(true);
    expect(auth.loginRetryAfterMs("client", now)).toBe(60_000);
    expect(auth.verifyToken("client", TOKEN, now)).toBe(true);

    // The window expires.
    expect(auth.isLoginBlocked("client", now + 60_000)).toBe(false);
  });

  it("caps sliding renewal at the absolute lifetime ceiling", async () => {
    const { auth } = await createAuth(); // sessionTtlMinutes: 5 → 5-minute TTL
    const ttl = 5 * 60_000;
    const session = await auth.createLoginSession(0);

    // Renewal keeps a used device alive...
    expect(await auth.isAuthenticated(session, ttl * 0.7)).toBe(true);
    expect(await auth.isAuthenticated(session, ttl * 1.4)).toBe(true);
    expect(await auth.isAuthenticated(session, ttl * 2.1)).toBe(true);
    // ...but it can never outlive the hard ceiling (3 × TTL from creation).
    expect(await auth.isAuthenticated(session, ttl * 3 - 1_000)).toBe(true);
    expect(await auth.isAuthenticated(session, ttl * 3 + 1)).toBe(false);
  });

  it("bounds long auth-expiry timer delays", async () => {
    // A 30-day remaining lifetime must not become one overflowing setTimeout.
    expect(nextAuthExpiryDelay(30 * 24 * 60 * 60_000)).toBe(AUTH_EXPIRY_TIMER_STEP_MS);
    expect(nextAuthExpiryDelay(1_500)).toBe(1_500);
    expect(nextAuthExpiryDelay(0)).toBe(1);
    expect(AUTH_EXPIRY_TIMER_STEP_MS).toBeLessThan(2_147_483_647);
  });

  it("expires login sessions at their absolute expiry", async () => {    const { auth, filePath } = await createAuth();
    const session = await auth.createLoginSession(1_000);
    expect(await auth.isAuthenticated(session, 1_000 + TTL_MS + 1)).toBe(false);

    await auth.flushPersistence();
    const restarted = await createAuth({ filePath, now: 1_000 + TTL_MS + 1 });
    expect(await restarted.auth.isAuthenticated(session, 1_000 + TTL_MS + 1))
      .toBe(false);
  });

  it("bounds active login sessions and evicts the oldest", async () => {
    const { auth, filePath } = await createAuth();
    const first = await auth.createLoginSession(1_000);
    const second = await auth.createLoginSession(1_001);
    const third = await auth.createLoginSession(1_002);
    expect(await auth.isAuthenticated(first, 1_003)).toBe(false);
    expect(await auth.isAuthenticated(second, 1_003)).toBe(true);
    expect(await auth.isAuthenticated(third, 1_003)).toBe(true);

    const persisted = JSON.parse(await readFile(filePath, "utf8")) as {
      sessions: Array<{ digest: string }>;
    };
    expect(persisted.sessions).toHaveLength(2);
  });

  it("reports remaining login lifetime", async () => {
    const { auth } = await createAuth();
    const session = await auth.createLoginSession(1_000);
    expect(await auth.remainingSessionMs(session, 1_001)).toBe(TTL_MS - 1);
  });

  it("persists digest-only sessions across an Agent restart", async () => {
    const { auth, filePath } = await createAuth();
    const session = await auth.createLoginSession(1_000);

    const source = await readFile(filePath, "utf8");
    expect(source).not.toContain(session);
    const persisted = JSON.parse(source) as {
      version: number;
      tokenFingerprint: string;
      sessions: Array<{ digest: string; createdAt: number; expiresAt: number }>;
    };
    expect(persisted.version).toBe(1);
    expect(persisted.tokenFingerprint).toMatch(/^[0-9a-f]{64}$/u);
    expect(persisted.sessions).toHaveLength(1);
    expect(persisted.sessions[0]?.digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(persisted.sessions[0]?.digest).not.toBe(session);

    const restarted = await createAuth({ filePath, now: 1_001 });
    expect(await restarted.auth.isAuthenticated(session, 1_001)).toBe(true);
  });

  it("invalidates persisted sessions when the access token rotates", async () => {
    const { auth, filePath } = await createAuth();
    const session = await auth.createLoginSession(1_000);

    const rotated = await createAuth({
      filePath,
      token: "b".repeat(43),
      now: 1_001
    });
    expect(await rotated.auth.isAuthenticated(session, 1_001)).toBe(false);
  });

  it("slides expiry after half a TTL and persists the extension", async () => {
    const { auth, filePath } = await createAuth();
    const session = await auth.createLoginSession(1_000);

    const renewedAt = 1_000 + TTL_MS - 1_000;
    expect(await auth.isAuthenticated(session, renewedAt)).toBe(true);
    expect(await auth.remainingSessionMs(session, renewedAt)).toBe(TTL_MS);
    await auth.flushPersistence();

    // Past the original absolute expiry; only the persisted slide keeps it valid.
    const verifyAt = 1_000 + TTL_MS + 1_000;
    const restarted = await createAuth({ filePath, now: verifyAt });
    expect(await restarted.auth.isAuthenticated(session, verifyAt)).toBe(true);
  });

  it("revokes exactly one session on logout and persists it", async () => {
    const { auth, filePath } = await createAuth();
    const first = await auth.createLoginSession(1_000);
    const second = await auth.createLoginSession(1_001);
    await auth.revoke(first);

    const restarted = await createAuth({ filePath, now: 1_002 });
    expect(await restarted.auth.isAuthenticated(first, 1_002)).toBe(false);
    expect(await restarted.auth.isAuthenticated(second, 1_002)).toBe(true);
  });

  it("starts with an empty set when the persisted file is corrupt", async () => {
    const filePath = await tempSessionsPath();
    await writeFile(filePath, "{not valid json", "utf8");

    const { auth } = await createAuth({ filePath, now: 1_000 });
    expect(await auth.isAuthenticated("a".repeat(43), 1_001)).toBe(false);

    // The next mutation rewrites a valid document.
    const session = await auth.createLoginSession(1_000);
    const restarted = await createAuth({ filePath, now: 1_001 });
    expect(await restarted.auth.isAuthenticated(session, 1_001)).toBe(true);
  });

  it("ignores a persisted file over the bounded read size", async () => {
    const filePath = await tempSessionsPath();
    await writeFile(filePath, "x".repeat(1024 * 1024 + 1), "utf8");

    const { auth } = await createAuth({ filePath, now: 1_000 });
    expect(await auth.isAuthenticated("a".repeat(43), 1_001)).toBe(false);
  });
});
