---
name: palmtty-theme
description: "Single source of truth for PalmTTY's glisse-based material, semantic content surfaces, ambient refraction backdrop, light/dark appearance, render-quality modes, terminal palette integration, motion, performance, and mobile rendering constraints."
license: Apache-2.0
metadata:
  version: "2.0.0"
---

# PalmTTY Theme System — visual SSOT

This file is the single source of truth for PalmTTY's visual material, appearance, motion and rendering-performance rules. The material is the `glisse` library; PalmTTY owns the semantic layer, flat content surfaces and ambient backdrop that feeds it.

Do not copy TauTerm component layouts or business UI into PalmTTY. Do not maintain a second visual/theme specification in `docs/`; `docs/` points here.

## 1. Ownership: two owners, no third material

1. **`glisse@1.0.2` (MIT)** — a React component library implementing Apple's Liquid Glass. It owns the material and the shell components: `Glass`, `Button`, `Dialog`, `Sheet`, `Menu`, `SegmentedControl`, `Input`, `Select`, `Spinner`. It is a runtime dependency of `apps/web` and the only source of glass pixels, rims, refraction, corner shaping and pressed/selected chrome states.
2. **PalmTTY** — owns the single semantic layer that glisse reads:
   - `apps/web/src/theme.css`: semantic tokens (appearance), flat content surfaces (`.pane-surface`, `.terminal-surface`), native field classes (`.palm-input`, `.palm-textarea`, `.palm-select`), ambient backdrop canvas styling, and documented glisse token overrides such as `--lg-fill`, `--lg-glass`, `--lg-blur`, `--lg-corner-shape: squircle`.
   - `apps/web/src/theme.tsx`: presentation state only — appearance, render quality, reduced-motion state, document datasets, `<meta name="theme-color">`, the two xterm palettes.
   - `apps/web/src/AmbientBackdrop.tsx`: the single rasterized backdrop canvas.
3. **`apps/web/src/styles.css`** — PalmTTY page, pane and workbench layout/geometry only. It must not invent colours or a second material.

Business components consume glisse components and semantic classes; they do not fork glisse internals, copy its CSS, or define their own palette/material. Override glisse only through its documented CSS custom properties, and only in `theme.css`.

There is no compatibility layer for the retired PalmTTY clear-glass material. Do not reintroduce `.glass-*` classes, `prism-primary`, `--specular-*`, `--clear-*`, `--spectrum-*`, `.ambient-field*`, or old theme ids; no aliases, no legacy reads, no migration shims.

## 2. Glass is chrome, content is flat

A visual region has exactly one surface owner. A region is either glass chrome (glisse) or a flat PalmTTY content surface — never both, and never two glass layers stacked to look "more glassy".

Glass chrome (glisse `Glass`, `Button`, `Dialog`, `Sheet`, `Menu`):

- sticky home topbar and login/connecting card;
- home workspace rows;
- mobile key bar, and glisse `Dialog`/`Sheet` surfaces: destructive confirmation, appearance sheet, session switcher;
- the session workbench header is a single chrome row; it must not grow a second material layer or a second row.

Flat content (readability wins over decoration):

- terminal viewport (`.terminal-surface`, opaque and theme-aligned);
- Git, Files, Artifacts and Markdown/reader panes (`.pane-surface`);
- long-form workspace and directory dialogs: native `<dialog class="palm-dialog">` whose viewport geometry is owned by `styles.css`, with flat content surfaces inside. Do not place a glass card behind form text.

Never place glass behind or inside terminal output, code, diff, file or document text. Do not put a generic glass surface behind xterm, and do not wrap a content pane's scroll body in a `Glass` merely for decoration. Pane toolbars and action rows are ordinary content controls, not a second material layer. No content region uses a backdrop blur: glass chrome may refract the ambient canvas, but content readability comes from the flat/opaque semantic surface.

## 3. PalmTTY-owned surfaces and tokens

All concrete colour values live in `theme.css`, except the explicit xterm palettes in `theme.tsx`. Business/component CSS consumes tokens only.

- **Semantic tokens**: `--bg-*`, `--text-*`, `--border-*`, `--shadow*`, `--flat-shell/-panel/-modal/-content/-control`, `--control-*`, `--input-*`, `--accent`, `--success/--warning/--danger*`, `--overlay`, plus radius, spacing, type scale, `--touch-target` (44px), `--touch-target-compact` (36px) and transitions. Dark is the base scope; `html[data-theme="light"]` overrides it.
- **Accent anchors** (`--accent-red/-yellow/-green/-blue`) are not a brand identity or ambient field: syntax highlighting, armed keys and the connecting ring are their only consumers. There is no four-colour ambient brand.
- **Flat content surfaces**: `.pane-surface` (background + border + inset content shadow). These are the only backgrounds for read-only content panes.
- **Terminal surface**: `.terminal-surface` stays opaque; its background comes from `--terminal-background`, which the terminal host receives from the active xterm palette. The terminal must not become transparent to expose the backdrop.
- **Native fields**: `.palm-input`, `.palm-textarea`, `.palm-select` for long-form editors that keep their own DOM/validation. On coarse-pointer/mobile layouts every editable control is at least 16px. Native select popups set a matching `color-scheme`.
- **glisse token overrides** (only these, and only in `theme.css`): `--lg-fill`, `--lg-foreground`, `--lg-muted`, `--lg-destructive`, `--lg-glass`, `--lg-glass-active`, `--lg-scrim`, `--lg-rim-shine`, `--lg-corner-shape: squircle`, `--lg-blur`, `--lg-selection`, `--lg-tab-selection`. Light appearance re-tunes `--lg-glass`, `--lg-glass-active`, `--lg-rim-shine`; render quality re-tunes `--lg-blur`.

## 4. Appearance: light / dark / system

`Appearance = "light" | "dark" | "system"` is the whole theme choice. There are no named themes and no per-theme veils.

- `system` follows `prefers-color-scheme`; resolution happens in `theme.tsx` and is applied as `data-theme="light|dark"` on the document root, together with `color-scheme` and the dynamic `<meta name="theme-color">`.
- The document also carries `data-render="full|reduced"` and `data-motion="full|reduced|paused"`.
- Browser preference keys are `palmtty.appearance` and `palmtty.render-mode`. The retired `palmtty.theme` / `palmtty.visual-performance` values are ignored: no migration, no compatibility shim.
- The xterm palette set is **two** palettes (dark, light) keyed by the resolved appearance. An appearance change updates `terminal.options.theme` in place and must not:
  - recreate xterm;
  - close/reopen the WebSocket;
  - reset `lastSeq`;
  - trigger snapshot/replay;
  - alter canonical Worker geometry or runtime state.
- Changing appearance must never mutate Workspace, Session, authentication, protocol or Worker state. Presentation state is not a dependency of the terminal transport lifecycle.

## 5. Render quality: auto / full / reduced

`RenderMode = "auto" | "full" | "reduced"` (UI: 自动 / 完整 / 省电; Auto / Full / Battery saver) resolves to `full | reduced`.

- `auto` follows the operating system's `prefers-reduced-motion` setting.
- `reduced` sets `data-glisse-refraction="off"` on the document (glisse disables its expensive backdrop bending for the nearest subtree) and lowers `--lg-blur` (10px) plus the backdrop's decorative intensity. Decorative motion still honors reduced-motion.
- Render quality changes rendering cost, never product identity or information architecture: no layout, semantics, terminal, session or reconnect difference.
- Reduced motion and a hidden document pause decorative animation; transitions shorten. Do not run decorative animation for a hidden tab.

## 6. Ambient backdrop: the refraction source

Liquid glass needs a real image behind it to bend. PalmTTY provides exactly one:

- A single fixed, full-viewport `<canvas class="ambient-backdrop" data-glisse-backdrop>` rendered once at the app root, behind all UI, `pointer-events: none`, `aria-hidden`.
- It is rasterized from the appearance layer's `--backdrop-base` and `--backdrop-blob-*` tokens into a deliberately neutral multi-blob radial gradient. The appearance layer owns the colours; the component has no palette of its own.
- It repaints only when the resolved appearance or the viewport size changes (resize/orientation), never per frame: no animation loop, no `setInterval`, no continuous gradient/background-position animation. It is a static image with one paint per state change.
- It is not a brand identity: there is no coloured ambient field, no four-colour spectrum, no moving light. Do not add decorative motion to it.
- It exists for glisse to refract. Content surfaces stay flat and do not sample it.

## 7. Forbidden for persistent material/effects

These are product rules, and `scripts/theme-check.mjs` (`pnpm theme:check`) statically enforces the high-confidence subset:

- `filter: blur()`; `mix-blend-mode`; `will-change`; `transition: all`;
- `backdrop-filter` anywhere in application source — the library owns material internals, the app must not add its own backdrop filter;
- native `alert()` / `confirm()` / `prompt()` as product UI;
- continuous gradient/background-position animation, permanent `will-change`, large-area backdrop blur, or any second ambient animation;
- hard-coded colour values outside `theme.css` / `theme.tsx` (including `rgba()` and hex in component or layout CSS);
- retired markers: `glass-shell|panel|card|modal|content|control|input|select`, `prism-primary`, `--spectrum-*`, `data-performance`, the old `AppearanceControls` inline selectors.

The gate also requires the current contract markers: `html[data-theme="light"]`, `html[data-render="reduced"]`, `.pane-surface`, `.terminal-surface`, `.palm-input`, `.palm-textarea`, `.palm-select`, `.ambient-backdrop`, `--lg-fill`, `--lg-scrim`; the `theme.tsx` appearance/render types and storage keys; the ambient canvas/`data-glisse-backdrop` markers with no `setInterval`; the `AppearanceSheet`; real icon assets on disk; the one-row workbench tabs with the removed Tools button absent; and the existing terminal/viewport/IME/keybar/Git-scroll/file-export contracts.

Do not weaken or bypass the gate to accommodate a component; fix the component.

## 8. Controls and dialogs

- Product UI uses glisse controls (`Button`, `Input`, `Select`, `SegmentedControl`, `Menu`, `Spinner`) for the regions glisse owns; flat content uses semantic content controls and `.palm-*` native fields.
- Binary confirmation, the appearance sheet and the session switcher use glisse `Dialog` / `Sheet`. The safe action stays focused first for destructive flows; async confirmations stay open with the safe action focused, busy controls disabled, and local errors visible until success.
- Long-form workspace and directory dialogs stay native `<dialog class="palm-dialog">` — `styles.css` owns their viewport geometry and backdrop, and their bodies use one scroll owner with flat content surfaces; they do not become a stacked glass shell behind form text.
- The **appearance sheet** is the single appearance entry: appearance (light/dark/system), motion & refraction (auto/full/reduced), terminal text size, language, and sign-out. Terminal text size writes the existing `palmtty.terminalFontSize` preference and dispatches a `palmtty:terminal-font-size` event so a mounted terminal refits in place. It opens from the home topbar gear and from the workbench header overflow sheet. The old inline appearance/language selects on connecting/login/home are deleted; do not reintroduce inline appearance controls.
- Long workspace/editor dialogs use a fixed header, one scrollable body and a fixed footer. The dialog itself must not become a second competing scroll owner. Bounded nested data regions such as the directory list may scroll independently.
- Interactive geometry must remain stable on hover/selected states. Avoid scale/translate where it causes layout or pointer-target instability.

## 9. Terminal integration

The terminal is a content surface, not a second application shell.

The xterm palettes are owned by `theme.tsx`. The terminal host receives the active xterm background through a CSS custom property so the host gutter and xterm canvas are one visual surface; the business component must not duplicate terminal colour values.

The Session workbench's Terminal / Git / Files / Artifacts selection is presentation state; PalmTTY embeds no third-party page, pane or iframe. Cards and links use the existing semantic control/card tokens. Switching away from Terminal must keep the live terminal mounted, suppress hidden-pane geometry propagation, and safely refit when Terminal becomes active again; it must not reconnect merely because another pane was viewed.

Browser glyph rendering prefers one version-pinned xterm WebGL2 addon with custom Box Drawing/Block Elements glyphs, improving vertically adjacent cell borders in Pi-like fullscreen TUIs. Construction/activation failure or context loss must fall back to xterm's built-in DOM renderer in the same terminal instance; WebGL disposal cannot reconnect the socket, change PTY/Worker state, add a second scrollbar or touch gesture engine, or duplicate theme palette values. The renderer lives only with its terminal instance and is disposed before xterm itself. Keep existing lineHeight and FitAddon geometry unless a separate device-tested change justifies altering typography.

On touch devices, a one-finger vertical drag that starts inside the terminal surface belongs to xterm, not to the surrounding page. The terminal stack version is governed by `terminal-stack.json`. PalmTTY must not translate touch pixels into terminal rows or install application-level `touchstart`/`touchmove` handlers: xterm's own Gesture/Viewport path owns continuous pixel scrolling, inertia, alternate-buffer key translation and mouse-protocol wheel reporting. Browser page panning is suppressed only at the xterm screen boundary with `touch-action: none`, while events continue through xterm's own listener path. Do not add a second DOM scroll viewport, a document-level touch handler, global gesture interception, or a competing scroll physics implementation.

Keyboard activation is a separate responsibility from touch scrolling. A normal click/tap may synchronously bridge to `terminal.focus()` so mobile Safari/Chrome can activate xterm's hidden textarea, and the mobile key bar may expose an explicit keyboard-focus button. That bridge must not inspect or translate touch deltas, call `preventDefault()`, or become a second gesture recognizer. On coarse-pointer/mobile layouts, every editable `input`, `textarea`, and `select` must render at 16px or larger; this includes xterm's hidden helper textarea and the appearance sheet's controls, because sub-16px editable controls can trigger iOS focus zoom.

IME compatibility is a narrow browser-input boundary, not a second terminal implementation. PalmTTY may use xterm's public `textarea`, `attachCustomKeyEventHandler`, `input`, `paste`, and `modes` APIs to compensate for confirmed keyCode-229 gaps, but it must leave genuine composition owned by xterm, buffer/deduplicate xterm `onData` from the same pending transaction, and never inspect terminal output to infer a CLI. Physical Ctrl+letter/Ctrl+Space/Escape recovery is limited to confirmed non-composing keyCode-229 keydown events. Long-text input uses xterm paste semantics so bracketed-paste mode is preserved, with Enter explicit rather than implicit. Virtual cursor keys honor xterm's current DECCKM/application-cursor mode instead of hard-coding normal CSI arrows.

Mobile viewport geometry has one owner above the terminal: the Session workbench follows the current `window.visualViewport` rectangle, including its offset during soft-keyboard/browser-chrome changes and while the user is pinch-zoomed. Resize and scroll events update that presentation frame. `visualViewport.scale` is diagnostic state, never a gate that disables viewport framing; PalmTTY must not write or reset the user's zoom. The viewport meta may opt into `interactive-widget=resizes-content` as progressive enhancement, but correctness must not depend on browser support for that hint. An opt-in `?viewportDebug=1` overlay may report viewport/focus metrics without logging terminal content or secrets.

Fit geometry has a separate ownership rule: the visual `.terminal-frame` may own border, radius, padding and clipping, but xterm must be opened into a nested `.terminal-mount` whose box is geometry-only and has no padding or border. FitAddon measures the xterm element's parent; decorative spacing on that parent can overestimate rows and clip the final rendered line. Resize observation targets the mount. Soft-keyboard/browser-chrome geometry reaches xterm only because the workbench changes the mount's size and its ResizeObserver schedules a fit; TerminalView must not create a competing VisualViewport listener.

Terminal text contrast wins over decorative transparency. The terminal viewport stays opaque and appearance-aligned rather than making xterm transparent merely to expose the ambient field.

## 10. Mobile-first constraints

PalmTTY is primarily operated from a phone.

- Preserve safe-area insets.
- Keep the current visual viewport as the Session workbench's mobile layout frame at every zoom level so the header, terminal and key bar remain above the soft keyboard; preserve user pinch zoom instead of disabling or resetting it.
- Keep mobile editable controls at 16px or larger; achieve compactness with spacing and control dimensions, not sub-16px form text.
- Keep terminal viewport ownership simple: one decorative frame around one padding-free xterm mount; xterm remains the only terminal scroll-physics implementation.
- Controls must remain reachable in portrait and short landscape layouts.
- Workspace dialogs keep one intentional body scroll owner with header/footer actions always reachable; nested data regions may scroll only when bounded.
- Dense workbench regions also need one intentional vertical scroll owner. In particular, the Git sidebar owns scrolling for repository summary, the first-class Changes/History switch, change/history lists and Git tools; group/list descendants must not create nested competing vertical scrollers. Commit detail/diff replaces the Git list on narrow screens and must keep an explicit back action reachable. Files and Artifacts use one list scroller plus one independent preview scroller on wide screens; on narrow screens the selected preview replaces the list rather than creating side-by-side overflow. File preview actions (copy/share-download/history) belong to the preview toolbar/action row, must remain reachable as touch targets, and must not create a new vertical scroll owner. Image previews use ordinary bounded `<img>` content inside `.pane-surface`, never a new backdrop/material layer.
- The workbench header is one row: back, workspace/session title (session switcher when more than one live session), four icon tabs (labels remain accessible names), connection status, and a single overflow button for restart / touch mode / appearance. Its actions open a **native-dialog `Sheet`**, never an in-place popover: the workbench is a full-screen fixed layer and the terminal pane is absolutely positioned, so an in-place menu is painted over by the terminal canvas on iOS Safari and cannot be tapped. It stays within its mobile height budget; do not add a second header row or a Tools button.
- High-frequency touch targets use the shared 44px target where space allows; compact secondary controls use the shared compact target rather than ad-hoc geometry.
- Avoid desktop-only hover as the only affordance.
- Avoid decorative rendering work that competes with xterm output/reconnect rendering.

Markdown preview is one read-only Files content surface, not a nested glass shell. Safe formatting, footnotes, GFM alerts, syntax highlighting, display math and local images inherit semantic text/surface tokens; no hard-coded per-appearance business colours. Its article owns vertical scrolling, while tables, long math and code may scroll horizontally without page pan. Mermaid uses a bounded iframe in the same content region, not a second app-level overlay. Lazy media loading never adds a touch recognizer or competes with xterm gesture ownership.

## 11. Presentation state

Appearance, render quality, language and terminal font size are local browser preferences and may be persisted in localStorage. They are presentation state, not Agent configuration and not Session authority.

Changing appearance must never mutate Workspace, Session, authentication, protocol, or Worker state. It must never restart or reconnect a live terminal.

## 12. Review rules

A theme/UI change is incomplete until reviewed with `.agents/skills/palmtty-theme-review/SKILL.md`.

At minimum validate:

- light / dark × follow-system;
- auto / full / reduced, and system reduced-motion;
- login/connecting/home with live and exited sessions;
- appearance sheet opened from home and from the workbench;
- workspace create/edit + directory picker + destructive confirmation;
- session switcher sheet;
- terminal connected/reconnecting/closed and the four icon tabs;
- Files text/image preview plus copy/share-download/history actions, Git Changes/History list → commit detail → file diff navigation, and Artifacts empty/list/preview/upload/delete states on wide and narrow layouts;
- portrait and short landscape;
- appearance changes while a terminal stays connected (no reconnect);
- favicon/installability and icon assets.

Hard-coded visual colour values belong only in `theme.css` or the explicit xterm palette definitions in `theme.tsx`. Business/component layout CSS consumes tokens.

### TUI touch wheel report integrity (2026-10-14)

In the xterm onData-to-PTY adapter, complete SGR mouse reports must be syntactically validated before IME or key-modifier processing. xterm Gesture may produce inertia CHANGE reports without client coordinates, generating NaN wheel fields and printable NaNM remnants in full-screen TUI input. Normal wheel reports pass without alteration; only missing NaN wheel positions may reuse the last recently verified wheel coordinates. Other malformed reports are dropped. This validation does not implement a new gesture recognizer, alter touch-action, add a second scroll viewport, or parse TUI vendors. Real-device swipe/inertia and no-prompt-contamination regression tests remain mandatory.

## Native dialog viewport positioning

The glisse `Dialog`/`Sheet` component controls appearance only: application CSS must not override native dialog `position`, `inset`, `height`, or `margin` through the material component. `styles.css` owns `dialog.palm-dialog:modal` viewport positioning and the native `.palm-dialog` backdrop, and `--lg-scrim` is the single token behind glisse's dialog/sheet scrim child. Compact destructive confirmations align above the phone safe-area bottom edge by adjusting only the dialog's alignment (`place-items`) and safe-area padding; never shrink the dialog element to move its card, because glisse's scrim is an `inset: 0` child, so a shrunken dialog turns the scrim into a band and leaves the page undimmed. Workspace and long-text dialogs retain bounded content scrolling. Async confirmations stay open with the safe action focused, busy controls disabled, and local errors visible until success. Never scroll the document to the top just to show a confirmation.
