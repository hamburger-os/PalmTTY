import os from "node:os";
import path from "node:path";

/**
 * The current-user PalmTTY data directory shared by persistent per-user state.
 *
 * Deliberately not the Worker runtime directory: on Linux that lives under
 * `$XDG_RUNTIME_DIR`, which is wiped on logout.
 */
export function userDataDir(): string {
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA ?? os.homedir(), "PalmTTY");
  }
  if (process.platform === "darwin") {
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "PalmTTY"
    );
  }
  return path.join(
    process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"),
    "palmtty"
  );
}
