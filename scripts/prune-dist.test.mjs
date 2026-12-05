import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(fileURLToPath(new URL("../", import.meta.url)), "scripts", "prune-dist.mjs");

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "palmtty-prune-"));
  await mkdir(path.join(root, "src", "git"), { recursive: true });
  await mkdir(path.join(root, "dist", "git"), { recursive: true });
  await mkdir(path.join(root, "dist", "gone"), { recursive: true });
  // Source-backed output survives pruning.
  await writeFile(path.join(root, "src", "index.ts"), "export const a = 1;\n");
  await writeFile(path.join(root, "dist", "index.js"), "export const a = 1;\n");
  await writeFile(path.join(root, "src", "git", "runner.ts"), "export const b = 1;\n");
  await writeFile(path.join(root, "dist", "git", "runner.js"), "export const b = 1;\n");
  // Output whose source is gone is pruned, including its compiled test and its now-empty directory.
  await writeFile(path.join(root, "dist", "gone", "removed.js"), "export {};\n");
  await writeFile(path.join(root, "dist", "removed.test.js"), "export {};\n");
  await writeFile(path.join(root, "dist", "removed.d.ts"), "export {};\n");
  // Generated, source-less artifacts must never be pruned.
  await writeFile(path.join(root, "dist", "palmtty-process-host-abc.exe"), "stub");
  await writeFile(path.join(root, "dist", "process-host.sha256"), "abc");
  return root;
}

test("prunes output whose source is gone and keeps source-backed and generated files", async () => {
  const root = await fixture();
  try {
    const result = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /pruned 3 stale build output\(s\)/u);

    const files = (await readdir(root, { recursive: true })).map((entry) => entry.replaceAll(path.sep, "/")).sort();
    assert.ok(files.includes("dist/index.js"));
    assert.ok(files.includes("dist/git/runner.js"));
    assert.ok(files.includes("dist/palmtty-process-host-abc.exe"));
    assert.ok(files.includes("dist/process-host.sha256"));
    assert.ok(!files.includes("dist/removed.test.js"));
    assert.ok(!files.includes("dist/removed.d.ts"));
    assert.ok(!files.some((entry) => entry.startsWith("dist/gone/")), "empty pruned directory should be removed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("is a no-op without a dist directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "palmtty-prune-empty-"));
  try {
    const result = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /pruned/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
