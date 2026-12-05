import { createLocalAgentClient } from "./local-agent-client.mjs";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAutostartArgs, windowsAutostartPaths, WINDOWS_TASK_NAME } from "./autostart-core.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function runPnpm(args) {
  const cli = process.env.npm_execpath;
  if (!cli || !path.isAbsolute(cli)) throw new Error("Run this command through pnpm deploy:local.");
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit", windowsHide: true });
  if (result.status !== 0) throw new Error(`Deployment step failed: ${args[0]}`);
}
function startupCommand(action) {
  if (process.platform === "win32") {
    return spawnSync("schtasks.exe", [action === "stop" ? "/End" : "/Run", "/TN", WINDOWS_TASK_NAME], { windowsHide: true, stdio: "ignore" });
  }
  return spawnSync("systemctl", ["--user", action === "stop" ? "stop" : "start", "palmtty.service"], { stdio: "ignore" });
}
function hasInstalledStartup() {
  const result = process.platform === "win32"
    ? spawnSync("schtasks.exe", ["/Query", "/TN", WINDOWS_TASK_NAME], { windowsHide: true, stdio: "ignore" })
    : spawnSync("systemctl", ["--user", "cat", "palmtty.service"], { stdio: "ignore" });
  return result.status === 0;
}

/** The Agent is the only remaining deployed process; its health endpoint is the acceptance signal. */
async function verifyAgent(request, agentUrl) {
  const deadline = Date.now() + 120_000;
  let problem;
  while (Date.now() < deadline) {
    try {
      const response = await request("/api/v1/health", { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        const { version } = await response.json();
        console.log(`[PalmTTY] Local deployment verified: PalmTTY ${version ?? "unknown"} answered on ${agentUrl}.`);
        return;
      }
      problem = new Error(`health returned HTTP ${response.status}`);
    } catch (error) {
      // A local TLS/identity failure is permanent; retrying it for two minutes
      // would only hide the real cause behind a timeout.
      if (error instanceof Error && error.message.startsWith("local_agent_")) throw error;
      problem = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Deployment health check timed out: " + (problem?.message ?? "no response"));
}

/**
 * Health is unauthenticated, so it cannot prove the configured token works.
 * A wrong or missing tokenEnv would otherwise deploy "verified" and fail at the
 * browser login screen instead.
 */
async function verifyAuthentication(config, request, origin) {
  if (!config.auth.enabled) return;
  const token = process.env[config.auth.tokenEnv];
  if (!token) throw new Error(`deployment_authentication_failed: ${config.auth.tokenEnv} is not set in the deployment environment`);
  const login = await request("/api/v1/auth/login", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ token }),
    signal: AbortSignal.timeout(5000)
  });
  if (login.status === 401) throw new Error(`deployment_authentication_failed: ${config.auth.tokenEnv} was rejected by the Agent`);
  if (!login.ok) throw new Error(`deployment_authentication_failed: login returned HTTP ${login.status}`);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  if (cookie) {
    await request("/api/v1/auth/logout", {
      method: "POST", headers: { origin, cookie }, signal: AbortSignal.timeout(3000)
    }).catch(() => undefined);
  }
  console.log(`[PalmTTY] Authenticated login verified with ${config.auth.tokenEnv}.`);
}

async function main() {
  let args = process.argv.slice(2);
  if (args.length === 1 && ["-h", "--help"].includes(args[0])) {
    console.log("pnpm deploy:local [--config <path>] [--env-file <path>]\nBuild, preflight, install current-user startup, and verify the Agent answers.\nWindows: without arguments reuse the existing installation's config/env-file paths.");
    return;
  }
  if (!args.length && process.platform === "win32") {
    try {
      const manifest = JSON.parse(await readFile(windowsAutostartPaths().installation, "utf8"));
      args = ["--config", manifest.configPath, ...(manifest.envFile ? ["--env-file", manifest.envFile] : [])];
    } catch { /* A first installation uses explicit options or the standard config location. */ }
  }
  parseAutostartArgs(["install", ...args]);
  runPnpm(["install", "--frozen-lockfile"]);
  runPnpm(["build"]);
  const { configPathFromEnvironment, exposureOrigins, loadConfig, localAgentUrl } = await import("../packages/config/dist/index.js");
  const { loadEnvironmentFile } = await import("../apps/agent/dist/environment-file.js");
  const parsed = parseAutostartArgs(["install", ...args]);
  if (parsed.envFile) await loadEnvironmentFile(parsed.envFile);
  const config = await loadConfig(parsed.configPath ?? configPathFromEnvironment());
  const agentArgs = ["--config", parsed.configPath ?? configPathFromEnvironment(), ...(parsed.envFile ? ["--env-file", parsed.envFile] : [])];
  const preflight = () => spawnSync(process.execPath, [path.join(root, "apps/agent/dist/index.js"), "--preflight", ...agentArgs], { cwd: root, encoding: "utf8", windowsHide: true });
  let probe = preflight(), stopped = false;
  // Upgrade the registered user service, never kill a guessed port owner/PID.
  // Other preflight errors leave the current service untouched.
  const problems = (probe.stderr ?? "").split(/\r?\n/u).filter((line) => line.startsWith("- "));
  if (probe.status !== 0 && problems.length === 1 && problems[0].includes("already in use") && hasInstalledStartup()) {
    if (startupCommand("stop").status !== 0) throw new Error("Could not stop the registered user startup instance.");
    stopped = true;
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      probe = preflight();
      if (probe.status === 0) break;
    }
  }
  if (probe.status !== 0) {
    if (stopped) startupCommand("start");
    process.stderr.write(probe.stderr ?? "");
    throw new Error("Preflight failed; no unknown listener was stopped.");
  }
  try { runPnpm(["autostart", "install", ...args]); }
  catch (error) { if (stopped) startupCommand("start"); throw error; }
  const request = await createLocalAgentClient(config);
  await verifyAgent(request, localAgentUrl(config));
  await verifyAuthentication(config, request, exposureOrigins(config)[0]);
}
main().catch((error) => { console.error("[PalmTTY] " + error.message); process.exitCode = 1; });
