import { randomBytes } from "node:crypto";
import {
  chmod,
  mkdir,
  open,
  rename,
  unlink,
  writeFile,
  type FileHandle
} from "node:fs/promises";
import path from "node:path";

/**
 * Ensure a directory exists and is owner-only on Unix hosts.
 *
 * Windows relies on the current-user application-data ACL, matching the rest
 * of PalmTTY's per-user state.
 */
export async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    await chmod(directory, 0o700);
  }
}

/**
 * Write a private file atomically with a sibling temp file and rename.
 *
 * The temporary file is created exclusively with 0600 and cleaned up if the
 * rename fails, so a reader never observes partially written content.
 */
export async function writePrivateAtomic(
  filePath: string,
  content: string
): Promise<void> {
  const directory = path.dirname(filePath);
  const tempPath = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`
  );
  try {
    await writeFile(tempPath, content, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx"
    });
    if (process.platform !== "win32") await chmod(tempPath, 0o600);
    await rename(tempPath, filePath);
  } finally {
    // Rename consumed the temp file on success; this only removes leftovers.
    await unlink(tempPath).catch(() => undefined);
  }
  if (process.platform !== "win32") await chmod(filePath, 0o600);
}

/**
 * Read a regular private file without reading past `maxBytes`.
 *
 * Returns `undefined` when the file is missing, is not a regular file, or is
 * larger than the caller's bound. Files are read through a bounded handle so a
 * concurrent grow cannot turn this into an unbounded read.
 */
export async function readPrivateFileBounded(
  filePath: string,
  maxBytes: number
): Promise<string | undefined> {
  let handle: FileHandle;
  try {
    handle = await open(filePath, "r");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) return undefined;
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > maxBytes) return undefined;
    return buffer.subarray(0, length).toString("utf8");
  } finally {
    await handle.close();
  }
}
