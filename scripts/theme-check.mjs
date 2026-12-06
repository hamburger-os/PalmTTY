import { access, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

/**
 * PalmTTY web visual/terminal contract check.
 *
 * The material is `glisse`; this gate guards what PalmTTY itself must keep
 * true: one semantic token layer, one terminal surface owner, one mobile
 * viewport owner, one key bar, one scroll owner per pane, and real icon
 * assets on disk.
 */

const root = process.cwd();
const webSource = path.join(root, "apps", "web", "src");
const publicDir = path.join(root, "apps", "web", "public");
const failures = [];

function fail(message) {
  failures.push(message);
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await sourceFiles(fullPath));
      continue;
    }
    if (/\.(?:css|ts|tsx)$/u.test(entry.name)) files.push(fullPath);
  }
  return files;
}

function relative(file) {
  return path.relative(root, file).replaceAll(path.sep, "/");
}

async function fileExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function read(file) {
  try {
    return (await readFile(file, "utf8")).replaceAll("\r\n", "\n");
  } catch {
    fail(`${relative(file)} [missing] required file is absent`);
    return "";
  }
}

function requireMarkers(file, source, markers) {
  for (const marker of markers) {
    if (!source.includes(marker)) {
      fail(`${relative(file)} [contract] missing ${JSON.stringify(marker)}`);
    }
  }
}

function forbidMarkers(file, source, markers) {
  for (const marker of markers) {
    if (source.includes(marker)) {
      fail(`${relative(file)} [contract] forbidden ${JSON.stringify(marker)}`);
    }
  }
}

function rule(selector, marker, source, label) {
  const start = source.indexOf(`${selector} {`);
  const end = start === -1 ? -1 : source.indexOf("\n}", start);
  const block = start === -1 || end === -1 ? "" : source.slice(start, end + 2);
  if (!block.includes(marker)) {
    fail(`apps/web/src/styles.css [${label}] ${selector} missing ${JSON.stringify(marker)}`);
  }
}

/** Source-wide rules: no second material implementation, no native dialogs. */
const FORBIDDEN_SOURCE_PATTERNS = [
  { pattern: /window\.(?:alert|confirm|prompt)\s*\(/u, rule: "native-dialog" },
  { pattern: /(^|[;{]\s*)filter:\s*blur\s*\(/u, rule: "filter-blur" },
  { pattern: /mix-blend-mode\s*:/u, rule: "mix-blend-mode" },
  { pattern: /will-change\s*:/u, rule: "will-change" },
  { pattern: /transition\s*:\s*all(?:\s|;|$)/u, rule: "transition-all" },
  { pattern: /backdrop-filter\s*:/u, rule: "backdrop-filter-owner" },
  { pattern: /(?:^|["'\s])glass-(?:shell|panel|card|modal|content|control|input|select)\b/u, rule: "retired-material" },
  { pattern: /\bprism-primary\b/u, rule: "retired-material" },
  { pattern: /data-performance\s*=/u, rule: "retired-material" },
  { pattern: /--spectrum-(?:red|green|blue|yellow)\b/u, rule: "retired-material" }
];

for (const file of await sourceFiles(webSource)) {
  const rel = relative(file);
  const themeOwned = rel === "apps/web/src/theme.css";
  const themeStateOwned = rel === "apps/web/src/theme.tsx";
  const colorOwned = themeOwned || themeStateOwned;
  const lines = (await read(file)).split("\n");

  lines.forEach((line, index) => {
    for (const { pattern, rule: ruleName } of FORBIDDEN_SOURCE_PATTERNS) {
      if (pattern.test(line)) {
        fail(`${rel}:${index + 1} [${ruleName}] ${line.trim()}`);
      }
    }
    // A colour built from an interpolated value is not a literal palette entry
    // (the canvas backdrop re-emits theme colours with a different alpha).
    const buildsColour = line.includes("${");
    if (!colorOwned && !buildsColour && /#[0-9a-fA-F]{3,8}\b|rgba?\s*\(/u.test(line)) {
      fail(`${rel}:${index + 1} [hard-coded-color] ${line.trim()}`);
    }
  });
}

const themeCssPath = path.join(webSource, "theme.css");
const themeTsPath = path.join(webSource, "theme.tsx");
const stylesPath = path.join(webSource, "styles.css");
const mainPath = path.join(webSource, "main.tsx");
const indexHtmlPath = path.join(root, "apps", "web", "index.html");
const manifestPath = path.join(publicDir, "manifest.webmanifest");
const terminalViewPath = path.join(webSource, "TerminalView.tsx");
const terminalKeyBarPath = path.join(webSource, "TerminalKeyBar.tsx");
const terminalImePath = path.join(webSource, "terminal-ime-input.ts");
const terminalKeyInputPath = path.join(webSource, "terminal-key-input.ts");
const terminalPreferencesPath = path.join(webSource, "terminal-preferences.ts");
const visualViewportPath = path.join(webSource, "visual-viewport.ts");
const viewportDebugPath = path.join(webSource, "ViewportDebug.tsx");
const workbenchPath = path.join(webSource, "WorkspaceWorkbench.tsx");
const workspaceDialogPath = path.join(webSource, "WorkspaceDialog.tsx");
const gitPanePath = path.join(webSource, "GitPane.tsx");
const filesPanePath = path.join(webSource, "FilesPane.tsx");
const ambientPath = path.join(webSource, "AmbientBackdrop.tsx");

const themeCss = await read(themeCssPath);
const themeTs = await read(themeTsPath);
const styles = await read(stylesPath);
const indexHtml = await read(indexHtmlPath);
const manifest = await read(manifestPath);
const terminalView = await read(terminalViewPath);
const terminalKeyBar = await read(terminalKeyBarPath);
const workbench = await read(workbenchPath);

requireMarkers(themeCssPath, themeCss, [
  'html[data-theme="light"]',
  'html[data-render="reduced"]',
  ".pane-surface",
  ".terminal-surface",
  ".palm-input",
  ".palm-textarea",
  ".palm-select",
  ".ambient-backdrop",
  "--lg-fill"
]);

requireMarkers(themeTsPath, themeTs, [
  'export type Appearance = "light" | "dark" | "system"',
  'export type RenderMode = "auto" | "full" | "reduced"',
  'palmtty.appearance',
  'palmtty.render-mode',
  "data-glisse-refraction",
  "root.dataset.theme = appearance",
  "root.dataset.render = renderMode",
  "initializeThemeDocument"
]);

requireMarkers(ambientPath, await read(ambientPath), [
  'data-glisse-backdrop=""',
  "requestAnimationFrame",
  "createRadialGradient"
]);
forbidMarkers(ambientPath, await read(ambientPath), ["setInterval("]);

requireMarkers(mainPath, await read(mainPath), [
  "<AmbientBackdrop",
  "initializeThemeDocument()"
]);

requireMarkers(indexHtmlPath, indexHtml, [
  'interactive-widget=resizes-content',
  'rel="icon"',
  'rel="apple-touch-icon"',
  'rel="manifest"',
  'name="theme-color"',
  'name="color-scheme"'
]);

requireMarkers(manifestPath, manifest, [
  '"purpose": "maskable"',
  "/icon-192.png",
  "/icon-512.png"
]);

for (const asset of [
  "favicon.ico",
  "icon-16.png",
  "icon-32.png",
  "icon-48.png",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "manifest.webmanifest",
  "logo.png"
]) {
  const assetPath = path.join(publicDir, asset);
  try {
    await access(assetPath);
    const info = await stat(assetPath);
    if (info.size < 300) fail(`apps/web/public/${asset} [icon-asset] suspiciously small (${info.size} bytes)`);
  } catch {
    fail(`apps/web/public/${asset} [icon-asset] missing`);
  }
}

if (!styles.includes("dialog.palm-dialog:modal {")) {
  fail("apps/web/src/styles.css [modal-viewport] native modal geometry must be viewport-owned");
}
if (/\.palm-dialog\s*\{[^}]*\bposition\s*:/su.test(themeCss)) {
  fail("apps/web/src/theme.css [modal-viewport] .palm-dialog must not own viewport positioning");
}
if (!styles.includes(".palm-dialog::backdrop {")) {
  fail("apps/web/src/styles.css [modal-viewport] dialog backdrop must be themed");
}
if (!themeCss.includes("--lg-scrim: var(--overlay)")) {
  fail("apps/web/src/theme.css [modal-viewport] glisse dialog/sheet scrim must be token-owned");
}

for (const marker of [
  "<TerminalView",
  'active={pane === "terminal"}',
  "workbench-pane",
  'pane === "git"',
  'pane === "files"',
  'pane === "artifacts"',
  "<ArtifactsPane",
  'className="workbench-tabs"',
  "workbench-tab",
  "ref={workbenchRef}",
  "window.visualViewport",
  'visualViewport.addEventListener("resize", scheduleVisualViewportSync);',
  'visualViewport.addEventListener("scroll", scheduleVisualViewportSync);',
  "workbenchVisualViewportFrame(visualViewport)"
]) {
  if (!workbench.includes(marker)) {
    fail(`apps/web/src/WorkspaceWorkbench.tsx [workbench-contract] missing ${JSON.stringify(marker)}`);
  }
}

forbidMarkers(workbenchPath, workbench, [
  'pane === "terminal" ? <TerminalView',
  "mobile-workbench-tools",
  "mobileToolsOpen"
]);

for (const marker of [
  'className="terminal-frame terminal-surface"',
  'className="terminal-mount"',
  '"--terminal-background"',
  "terminalThemeRef.current",
  "terminal.open(mount)",
  'mount.addEventListener("click", focusTerminal);',
  'mount.removeEventListener("click", focusTerminal);',
  "}, [sessionId]);",
  "<TerminalKeyBar",
  "new Ime229InputTransaction()",
  "recoverIme229ControlKey(event)",
  "terminal.attachCustomKeyEventHandler",
  "terminal.paste(data)",
  "applicationCursorKeysMode:"
]) {
  if (!terminalView.includes(marker)) {
    fail(`apps/web/src/TerminalView.tsx [terminal-contract] missing ${JSON.stringify(marker)}`);
  }
}

forbidMarkers(terminalViewPath, terminalView, [
  "terminal-frame glass-content",
  "terminal-touch-scroll",
  "attachTerminalTouchScroll",
  "terminal.scrollLines(",
  "touchstart",
  "touchmove",
  "window.visualViewport",
  "}, [sessionId, t]);"
]);

requireMarkers(terminalKeyBarPath, terminalKeyBar, [
  'className="keybar"',
  'onPointerDown={onInteractionStart}',
  'keyButton("Enter", "enter"',
  'shortcutButton("Ctrl+J"',
  'keyButton("Shift+Tab", "backTab")',
  'shortcutButton("Ctrl+D"',
  'shortcutButton("/", "/")',
  "aria-pressed={ctrl}",
  "aria-pressed={alt}",
  "aria-expanded={moreOpen}",
  'id="terminal-keybar-more"',
  "onClick={onToggleMore}",
  "<MobilePrimaryInputActions"
]);

requireMarkers(path.join(webSource, "MobilePrimaryInputActions.tsx"), await read(path.join(webSource, "MobilePrimaryInputActions.tsx")), [
  "onClick={onKeyboard}",
  "onClick={onLongText}"
]);

requireMarkers(terminalKeyInputPath, await read(terminalKeyInputPath), [
  'enter: "\\r"',
  "backTab: `\${ESC}[Z`",
  "APPLICATION_CURSOR_SEQUENCES",
  "modifiedNavigationSequence(",
  "applyTerminalModifiers("
]);

requireMarkers(terminalImePath, await read(terminalImePath), [
  "class Ime229InputTransaction",
  "textareaInputDelta(",
  "recoverIme229ControlKey("
]);

requireMarkers(terminalPreferencesPath, await read(terminalPreferencesPath), [
  "MIN_TERMINAL_FONT_SIZE",
  "MAX_TERMINAL_FONT_SIZE",
  "readTerminalFontSize(",
  "writeTerminalFontSize("
]);

rule(".terminal-frame", "padding: 7px 5px 8px;", styles, "mobile-terminal-scroll-contract");
rule(".terminal-mount .xterm-screen", "touch-action: none;", styles, "mobile-terminal-scroll-contract");
rule(".workbench-page", "overscroll-behavior: none;", styles, "mobile-terminal-scroll-contract");

if (
  !terminalView.includes("scrollbar: {") ||
  !terminalView.includes('width: terminalScrollbarWidth(window.matchMedia("(pointer: coarse)").matches)') ||
  /\.terminal-mount \.xterm-viewport\s*\{[^}]*scrollbar-gutter\s*:/su.test(styles)
) {
  fail("apps/web [terminal-scrollbar-geometry] xterm and FitAddon must own the only scrollbar gutter");
}

const terminalMountStart = styles.indexOf(".terminal-mount {");
const terminalMountEnd = terminalMountStart === -1 ? -1 : styles.indexOf("\n}", terminalMountStart);
const terminalMountBlock = terminalMountStart === -1 || terminalMountEnd === -1
  ? ""
  : styles.slice(terminalMountStart, terminalMountEnd + 2);
for (const forbidden of ["padding:", "border:", "overflow: hidden"]) {
  if (terminalMountBlock.includes(forbidden)) {
    fail(`apps/web/src/styles.css [terminal-fit-contract] .terminal-mount must stay geometry-only; found ${forbidden}`);
  }
}

if (
  !styles.includes(".terminal-mount .xterm-helper-textarea {\n  font-size: 16px;\n}") ||
  !styles.includes("@media (max-width: 760px), (hover: none) and (pointer: coarse) {") ||
  !styles.includes(".workbench-page.has-visual-viewport-frame {") ||
  !styles.includes("height: var(--workbench-visual-height);")
) {
  fail("apps/web/src/styles.css [mobile-viewport-contract] workbench frame and mobile-safe 16px editable controls must remain explicit");
}

// Every editable control (including glisse fields, which ship 14px) must be at
// least 16px on coarse-pointer/mobile layouts.
const mobileControlsStart = styles.indexOf(
  "@media (max-width: 760px), (hover: none) and (pointer: coarse) {"
);
const mobileControlsBlock = mobileControlsStart === -1
  ? ""
  : styles.slice(mobileControlsStart, styles.indexOf("\n}", mobileControlsStart) + 2);
for (const marker of [".lg-input input,", ".lg-select select,", "font-size: 16px;"]) {
  if (!mobileControlsBlock.includes(marker)) {
    fail(`apps/web/src/styles.css [mobile-controls-contract] 16px editable controls must cover ${marker}`);
  }
}

if (
  !styles.includes(".terminal-mount .xterm:not(.allow-transparency) .xterm-viewport,") ||
  !styles.includes("background-color: var(--terminal-background);")
) {
  fail("apps/web/src/styles.css [terminal-surface-contract] xterm viewport remainder must inherit --terminal-background");
}

if (
  !styles.includes(".git-groups,\n.git-change-list {\n  overflow: visible;\n}") ||
  !styles.includes(".git-groups {\n  display: block;\n  flex: 0 0 auto;\n}")
) {
  fail("apps/web/src/styles.css [git-scroll-contract] Git groups/change lists must not be nested scroll owners");
}

const gitSidebarStart = styles.lastIndexOf("\n.git-sidebar {");
const gitSidebarEnd = gitSidebarStart === -1 ? -1 : styles.indexOf("\n}", gitSidebarStart);
const gitSidebarBlock = gitSidebarStart === -1 || gitSidebarEnd === -1
  ? ""
  : styles.slice(gitSidebarStart, gitSidebarEnd + 2);
for (const marker of ["overflow-x: hidden;", "overflow-y: auto;", "overscroll-behavior-y: contain;"]) {
  if (!gitSidebarBlock.includes(marker)) {
    fail(`apps/web/src/styles.css [git-scroll-contract] .git-sidebar must stay the single vertical scroll owner; missing ${marker}`);
  }
}

const mobilePrimaryInputsSource = await read(path.join(webSource, "MobilePrimaryInputActions.tsx"));
const keyboardIndex = mobilePrimaryInputsSource.indexOf("onClick={onKeyboard}");
const longTextIndex = mobilePrimaryInputsSource.indexOf("onClick={onLongText}");
if (keyboardIndex === -1 || longTextIndex === -1 || keyboardIndex > longTextIndex) {
  fail("apps/web/src/MobilePrimaryInputActions.tsx [terminal-keybar-contract] Keyboard must stay ahead of Long Text");
}

requireMarkers(gitPanePath, await read(gitPanePath), [
  'type GitView = "changes" | "history"',
  'className="git-view-tabs"',
  "workspaceGitHistory(workspaceId",
  "workspaceGitCommit(workspaceId",
  "workspaceGitCommitDiff(",
  "repositoryFileHistoryPath("
]);

requireMarkers(filesPanePath, await read(filesPanePath), [
  "readWorkspaceFileContent(",
  "copySelectedFile",
  "shareSelectedFile",
  "onShowHistory",
  "file-preview-actions"
]);

for (const selector of [".git-view-tabs {", ".git-history-list {", ".file-preview-actions {"]) {
  if (!styles.includes(selector)) {
    fail(`apps/web/src/styles.css [mobile-workbench-contract] missing ${selector} layout`);
  }
}

requireMarkers(workspaceDialogPath, await read(workspaceDialogPath), [
  'className="workspace-dialog palm-dialog"',
  'className="workspace-form-body"',
  "workspace-dialog-footer"
]);

if (await fileExists(path.join(webSource, "visual-viewport.ts"))) {
  const visualViewport = await read(visualViewportPath);
  if (
    visualViewport.includes("ZOOM_EPSILON") ||
    visualViewport.includes("Math.abs(scale - 1)") ||
    visualViewport.includes("scale !== 1")
  ) {
    fail("apps/web/src/visual-viewport.ts [mobile-viewport-contract] zoom level must not disable visible-viewport framing");
  }
  if (!visualViewport.includes("return null;")) {
    fail("apps/web/src/visual-viewport.ts [mobile-viewport-contract] invalid geometry must still fail closed");
  }
}

requireMarkers(viewportDebugPath, await read(viewportDebugPath), [
  'get("viewportDebug") === "1"',
  "window.visualViewport",
  "document.documentElement.clientWidth",
  "viewport.scale",
  "document.activeElement"
]);

requireMarkers(mainPath, await read(mainPath), ["<ViewportDebug />"]);

if (await fileExists(path.join(webSource, "AppearanceControls.tsx"))) {
  fail("apps/web/src/AppearanceControls.tsx [appearance-contract] the appearance sheet replaced the old inline selectors");
}

const app = await read(path.join(webSource, "App.tsx"));
requireMarkers(path.join(webSource, "App.tsx"), app, [
  "<AppearanceSheet",
  'className="workspace-row"'
]);
forbidMarkers(path.join(webSource, "App.tsx"), app, ["AppearanceControls", "activities.empty"]);

requireMarkers(
  path.join(webSource, "AppearanceSheet.tsx"),
  await read(path.join(webSource, "AppearanceSheet.tsx")),
  ["useTheme()", "SegmentedControl", "setAppearance", "setRenderMode"]
);

if (failures.length) {
  console.error("Web visual/terminal contract check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Web visual/terminal contract check passed.");
