import path from "node:path";
import { z } from "zod";
import {
  ensurePrivateDirectory,
  readPrivateFileBounded,
  writePrivateAtomic
} from "./private-file.js";
import { userDataDir } from "./user-paths.js";

export const LOGIN_SESSION_STORE_VERSION = 1 as const;
export const LOGIN_SESSION_STORE_FILENAME = "sessions-v1.json";
export const LOGIN_SESSION_PERSIST_DEBOUNCE_MS = 60_000;

const MAX_LOGIN_SESSION_FILE_BYTES = 1024 * 1024;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/u;

export type PersistedLoginSession = {
  digest: string;
  createdAt: number;
  expiresAt: number;
};

const PersistedLoginSessionSchema = z.object({
  digest: z.string().regex(DIGEST_PATTERN),
  createdAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().positive()
}).strict();

function sessionFileSchema(maxSessions: number) {
  return z.object({
    version: z.literal(LOGIN_SESSION_STORE_VERSION),
    tokenFingerprint: z.string().regex(DIGEST_PATTERN),
    sessions: z.array(PersistedLoginSessionSchema).max(maxSessions * 4)
  }).strict();
}

export function defaultLoginSessionsPath(): string {
  return path.join(userDataDir(), LOGIN_SESSION_STORE_FILENAME);
}

/**
 * Load persisted login sessions.
 *
 * Every failure mode (missing, oversized, corrupt, wrong version, token
 * rotation) is treated as an empty set: the Agent must still start.
 */
export async function loadLoginSessions(
  filePath: string,
  options: { tokenFingerprint: string; maxSessions: number; now: number }
): Promise<PersistedLoginSession[]> {
  try {
    const source = await readPrivateFileBounded(
      filePath,
      MAX_LOGIN_SESSION_FILE_BYTES
    );
    if (source === undefined) return [];
    const parsed = sessionFileSchema(options.maxSessions).parse(
      JSON.parse(source)
    );
    if (parsed.tokenFingerprint !== options.tokenFingerprint) return [];
    return parsed.sessions.filter(
      (session) => session.expiresAt > options.now
    );
  } catch {
    return [];
  }
}

export async function saveLoginSessions(
  filePath: string,
  document: {
    tokenFingerprint: string;
    sessions: readonly PersistedLoginSession[];
  }
): Promise<void> {
  const source = `${JSON.stringify({
    version: LOGIN_SESSION_STORE_VERSION,
    tokenFingerprint: document.tokenFingerprint,
    sessions: document.sessions
  }, null, 2)}\n`;
  await ensurePrivateDirectory(path.dirname(filePath));
  await writePrivateAtomic(filePath, source);
}
