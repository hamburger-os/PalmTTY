---
name: palmtty-theme-review
description: "Audit PalmTTY Web UI for glisse material SSOT compliance, light/dark appearance, render-quality and reduced-motion behavior, semantic surface ownership, terminal lifecycle isolation, icon/installability, and visual performance regressions."
license: Apache-2.0
metadata:
  version: "2.0.0"
---

# PalmTTY theme and rendering review

This is a review procedure only. Read `.agents/skills/palmtty-theme/SKILL.md` first and use it as the sole visual specification. Do not add new visual rules here; if the specification is incomplete, update `palmtty-theme/SKILL.md`.

## Scope

Review:

- `apps/web/src/theme.tsx`
- `apps/web/src/theme.css`
- `apps/web/src/styles.css`
- `apps/web/src/AmbientBackdrop.tsx`
- `apps/web/src/AppearanceSheet.tsx`
- `apps/web/src/App.tsx`, `WorkspaceWorkbench.tsx` and other `apps/web/src/**/*.tsx`
- `apps/web/index.html`, `apps/web/public/manifest.webmanifest`, icon assets
- relevant owner/AI documentation

## Static scan

Run `pnpm theme:check` and `pnpm terminal:check` first. The visual gate enforces the high-confidence repository guardrails for native dialogs, forbidden rendering effects, retired material markers, component hard-coded colours, surface ownership, icon assets, the appearance sheet, the one-row workbench tabs and the terminal/FitAddon contracts.

Then use repository search equivalent to:

```bash
rg 'window\.(alert|confirm|prompt)' apps/web/src
rg 'filter:\s*blur|mix-blend-mode|will-change|transition:\s*all' apps/web/src --glob '*.css' --glob '*.tsx'
rg 'backdrop-filter\s*:' apps/web/src
rg '#[0-9a-fA-F]{3,8}|rgba?\(' apps/web/src --glob '*.css' --glob '*.tsx'
rg 'glass-(shell|panel|card|modal|content|control|input|select)|prism-primary|--spectrum-|data-performance' apps/web/src
rg 'pane-surface|terminal-surface|palm-(input|textarea|select)|ambient-backdrop|--lg-' apps/web/src
rg 'data-theme|data-render|data-motion|data-glisse-refraction|data-glisse-backdrop|prefers-reduced-motion' apps/web/src
rg 'AppearanceSheet|AppearanceControls|appearance\.(light|dark|system|renderAuto|renderFull|renderReduced)' apps/web/src
rg 'new Terminal|options\.theme|new WebSocket|lastSeq' apps/web/src/TerminalView.tsx
rg 'setInterval|requestAnimationFrame' apps/web/src/AmbientBackdrop.tsx
```

Hard-coded colours in `theme.css` and the two explicit xterm palettes in `theme.tsx` are expected. Treat hard-coded visual values anywhere else as suspicious. The ambient backdrop may use `requestAnimationFrame` only to coalesce an appearance/resize repaint; any `setInterval`, per-frame animation or continuous gradient motion is a finding.

## Manual matrix

Cover appearance light/dark × follow-system, render quality auto/full/reduced, and system reduced-motion. For each relevant combination inspect:

1. connecting, login and home;
2. home with empty and populated workspaces, including a workspace with no session, one with a live session, and one with an exited/retained session; confirm the single workspace list keeps the two-level hierarchy — the workspace row is informational plus edit + new-session (each new-session creates an additional independent terminal, its body is not clickable), and the compact nested session lines carry enter + terminate while live and start (confirmed restart that replaces the exited session) + clear when exited; confirm a destructive confirmation renders a full-viewport scrim with its card above the safe area, and that the dialog element itself is never shrunk to move the card;
3. the appearance sheet opened from the home topbar gear and from the workbench overflow sheet: appearance, motion & refraction, terminal text size (A−/A+ refits a mounted terminal in place), language and sign-out all reachable, usable, and the only appearance entry (no leftover inline selects);
4. workspace create/edit, including a form tall enough to scroll while header/footer remain reachable;
5. directory picker;
6. destructive confirmation;
7. the session workbench header as one row: back, workspace/session title, four icon tabs with accessible labels, connection status dot and an overflow button whose actions open a native-dialog `Sheet`; **open that sheet on a touch device and confirm every action is tappable** (an in-place popover over the fixed workbench + terminal canvas is a HIGH finding); when more than one live session exists the title opens the session switcher `Sheet`, which switches without recreating xterm/WebSocket state; the dead Tools button must be absent; the mobile key bar keeps its 44px targets, the Browse/Interact policy lives in the overflow sheet, and pressing Enter/`/`/arrows from the closed-keyboard browse state must not open the soft keyboard;
8. Session workbench in Terminal / Git / Files / Artifacts views; terminal connected/reconnecting/closed, checking that pane switching does not recreate xterm/WebSocket state and that the frame gutter, xterm viewport remainder and xterm canvas read as one flat terminal surface while the FitAddon mount remains geometry-only; generate more than one viewport of normal-buffer output on a real touch device/emulation and verify one-finger vertical swipes use xterm-owned continuous/inertial scrolling while the page stays fixed, all editable mobile controls compute to at least 16px, a simple tap (or the explicit keyboard button) focuses xterm and opens the mobile soft keyboard without turning swipes into focus gestures, the whole workbench (header/content/key bar) fits inside the visible area above the keyboard both at scale 1 and after pinch zoom, closing the keyboard restores the frame, initial load is not oversized, user pinch zoom still works, the final row is fully visible at the live bottom, and an alternate-buffer/mouse-tracking application keeps xterm-owned touch semantics; with an iOS Chinese IME verify literal `/`, spaces and punctuation survive keyCode-229 input without duplication, genuine Chinese composition commits once, Ctrl+J/Ctrl+C/Ctrl+Space/Escape remain usable when the platform reports physical codes, the literal slash keybar fallback works, application-cursor mode changes virtual arrow sequences correctly, long text preserves bracketed-paste semantics, and A−/A+ refit the live terminal without reconnecting; use `?viewportDebug=1` when viewport state needs evidence;
9. Files Markdown preview with safe br and formatting tags, hidden comments, footnotes, scoped heading links, local images, GFM alerts, code highlighting, KaTeX and lazy sandboxed Mermaid (including security probes, failure source fallback, remote-resource blocking, appearance tokens, portrait scrolling and cleanup); Files text/image preview including narrow and wide Markdown GFM tables (verify native legible columns, table-only horizontal scrolling, visible overflow-only swipe hint, keyboard focus and natural wrapping, and vertical article scrolling over the table), complete-text Copy, file Share/download fallback and Files → Git History navigation; Artifacts empty/list/image-preview/upload/delete states; and Git Changes/History in narrow/mobile and desktop layouts. Verify the four-icon-tab row stays usable, deep file paths prioritize basename without hiding actions, the file action row remains reachable, Artifacts mobile preview replaces the list rather than causing horizontal overflow, and switching to/from Artifacts does not recreate xterm/WebSocket state. For Git, verify a clean worktree still exposes History, history rows scroll under the sidebar's single vertical scroll owner, file-scoped history is visibly distinguishable, commit detail → changed file → diff navigation keeps its back action reachable on both widths, and no read-only history action requires enabling Git writes;
10. portrait;
11. short landscape;
12. appearance changes while a terminal remains connected, confirming there is no xterm/WebSocket recreation, no `lastSeq` reset, no snapshot/replay and no layout jump; switch light → dark → follow-system and auto → full → reduced during live output;
13. system reduced-motion: decorative motion pauses/shortens, a hidden tab stops decorative animation, `reduced` keeps content readable and its material cheaper without changing information architecture;
14. icon and installability checks: `/favicon.ico` returns an icon content type (not HTML), every declared PNG size loads, `manifest.webmanifest` declares 192/512 `any` icons plus a maskable icon, the apple-touch icon exists, `Page.getInstallabilityErrors` returns an empty list in Chromium DevTools/Playwright, the in-page brand mark renders, and no corrupt/truncated icon is served.

Check that the always-visible mobile CLI dock places Keyboard and Long Text first, pinned More opens the advanced row directly and Collapse closes it, and no obsolete full/hidden modes remain. Verify no application iframe or persistent global switcher remains. Presentation-state changes must not be wired into the terminal transport lifecycle.

## Review priorities

CRITICAL:
- unreadable terminal/content;
- appearance or render-quality changes mutate/restart terminal/session state;
- persistent rendering cost severe enough to compete with terminal use.

HIGH:
- a second material implementation or forked glisse internals;
- glass stacked on content, a generic glass surface behind xterm, or more than one surface owner in a region;
- `backdrop-filter` added by the app, large-area backdrop blur, or an animated/per-frame ambient canvas (`setInterval`, continuous gradient motion);
- padding/border/clipping placed on the xterm FitAddon mount instead of the outer terminal frame, which can overestimate rows and clip the final line;
- terminal-level VisualViewport handling that competes with the Session workbench, keyboard opening that leaves controls/input behind the soft keyboard, viewport code that disables framing when `visualViewport.scale !== 1`, or code that disables/overrides user pinch zoom;
- editable mobile controls below 16px, including appearance-sheet selects, login/Git inputs, long-input textarea or xterm helper textarea;
- an IME workaround that sends keyCode-229 text twice, steals real composition ownership from xterm, handles the same control on keydown and keyup, depends on a CLI/vendor, or bypasses bracketed-paste/application-cursor terminal modes;
- modal content transparency high enough that background cards/actions compete with form text;
- invalid/corrupt icon assets or a missing/incorrect manifest icon declaration;
- browser-native confirm/alert/prompt used as product UI.

MEDIUM:
- component-owned hard-coded palette;
- reduced-motion ignored, or `reduced` still paying refraction/animation cost;
- a live terminal reconnecting or recreating when appearance/render quality changes;
- stale three-theme or inline-appearance UI remnants;
- controls/touch targets become unreachable, including file copy/share/history or Git history back navigation;
- the mobile terminal keybar hides Enter behind the expanded row, loses accessible Ctrl/Alt pressed state, or turns the optional second row into a competing vertical scroll region;
- long modal scroll moves its header/footer actions out of reach;
- home/workbench header geometry exceeding its mobile height budget or a second header row appearing.

LOW:
- minor spacing, token or consistency drift.

## Report format

Write the report in Chinese:

```markdown
# PalmTTY 主题/UI 审查

**Theme SSOT**: palmtty-theme vX
**范围**:
**验证矩阵**:

## 发现
| 严重度 | 文件 | 问题 | 修复 |
|---|---|---|---|

## 验证
- pnpm docs:check:
- pnpm theme:check:
- pnpm terminal:check:
- pnpm typecheck:
- pnpm test:
- pnpm build:
- light/dark/system:
- auto/full/reduced:
- reduced motion:
- live terminal appearance switch:
- favicon/installability:
```

Do not add new visual rules here. If the specification is incomplete, update `palmtty-theme/SKILL.md`.

## Headless input and desktop-safe geometry regression matrix

Additional terminal TUI acceptance: with mouse reporting enabled in OpenCode (or an equivalent SGR-reporting test TUI), one-finger swipe plus inertia must not inject NaNM fragments into the prompt. Verify real SGR wheel reports still reach the TUI, while invalid reports with absent/stale coordinates are not interpreted as keyboard text. The browser must not install competing touchmove listeners or scroll physics.
