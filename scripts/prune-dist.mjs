import { readdirSync, rmSync, statSync, existsSync } from "node:fs";
import path from "node:path";

// tsc never removes output for deleted sources, so a stale dist keeps shipping
// code that no longer exists (and its stale .test.js still runs). Deleting the
// whole directory would fail while a deployed Agent is running on Windows, so
// only compiled files whose source is gone are removed.
const root = process.cwd();
const src = path.join(root, "src");
const dist = path.join(root, "dist");
if (!existsSync(dist)) process.exit(0);

const pruned = [];
const skipped = [];
for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath ?? entry.path, entry.name);
  const relative = path.relative(dist, file);
  if (!/\.(?:js|d\.ts)$/u.test(entry.name)) continue;
  if (entry.name.endsWith(".d.ts")) {
    if (existsSync(path.join(src, relative.replace(/\.d\.ts$/u, ".ts")))) continue;
  } else {
    const base = relative.replace(/\.js$/u, "");
    if (existsSync(path.join(src, `${base}.ts`)) || existsSync(path.join(src, `${base}.tsx`))) continue;
  }
  try {
    rmSync(file, { force: true });
    pruned.push(relative);
  } catch {
    // A running process may hold a generated helper open; it has no source output.
    skipped.push(relative);
  }
}

if (pruned.length) console.log(`[PalmTTY] pruned ${pruned.length} stale build output(s): ${pruned.join(", ")}`);
if (skipped.length) {
  console.warn(`[PalmTTY] could not prune locked stale output(s): ${skipped.join(", ")}; stop the deployed Agent and rebuild to remove them`);
}

// Remove directories that only held pruned outputs.
const walk = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = path.join(directory, entry.name);
    walk(child);
    if (readdirSync(child).length === 0) rmSync(child, { recursive: true, force: true });
  }
};
walk(dist);
