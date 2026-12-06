# Changelog

All notable PalmTTY changes are recorded here.

The project follows a Keep-a-Changelog-style structure and uses Semantic Versioning for tagged releases.



## [Unreleased]

### Added

- Add one Appearance & motion sheet as the single appearance entry: appearance (light / dark / follow system), motion & refraction (auto / full / battery saver), terminal text size, language and sign-out. It opens from the home topbar gear and the workbench overflow sheet, and a text-size change refits a mounted terminal in place without reconnecting.

### Changed

- Replace the PalmTTY-owned three-theme clear-glass material with `glisse@1.0.2` (MIT), which now owns the glass material and shell components. PalmTTY keeps one semantic layer: appearance tokens, flat content surfaces (`.pane-surface` / `.terminal-surface`), native field classes, the ambient backdrop canvas and documented `--lg-*` overrides. Glass stays chrome-only; terminal, Git, Files, Artifacts, Markdown and reader content remain flat.
- Collapse the theme choice to `light` / `dark` / `follow system`, resolved in the browser and applied as `data-theme`. xterm now has two keyed palettes (dark, light); an appearance change still updates `terminal.options.theme` in place without recreating the terminal, reconnecting the WebSocket or resetting recovery. The browser preferences are `palmtty.appearance` and `palmtty.render-mode`.
- Replace Quality / Performance rendering modes with `auto` / `full` / `reduced` (Auto / Full / Battery saver). `auto` follows `prefers-reduced-motion`; `reduced` disables glisse refraction and lowers blur. The single ambient backdrop canvas is rasterized from appearance tokens on appearance/resize only and never animates per frame.
- Rework the home information architecture into one workspace list with a strict two-level action hierarchy: a workspace row is informational (status, name, runtime summary, body not clickable) plus edit and new-session only, where every new-session adds an independent terminal; the nested session lines carry enter and terminate while running and start (confirmed restart that replaces the exited session with a new id) and clear when exited. The separate Workspaces and Activities sections are gone.
- Compress the session workbench header into one row: back, workspace/session title (session switcher when more than one live session exists), four icon tabs, connection status and an overflow button whose actions (restart / touch mode / appearance) open a native-dialog Sheet on the top layer. The permanently hidden Tools button is removed; the mobile key bar keeps its 44px targets, the Browse/Interact policy moves to that sheet, and sending a special key only restores focus when xterm already had it.
- Rewrite `scripts/theme-check.mjs` for the glisse contract: no native dialogs, `filter: blur()`, `mix-blend-mode`, `will-change`, `transition: all`, application `backdrop-filter`, component hard-coded colours or legacy material markers, while keeping the existing terminal/viewport/IME/keybar/Git-scroll/file-export contracts and real icon assets.
- Persist browser login sessions across Agent restart: only the SHA-256 digest of each random session id, its creation/expiry timestamps and a fingerprint derived from the configured access token are stored in the current-user data directory (`sessions-v1.json`, versioned strict schema, atomic `0600` write). Missing, corrupt, oversized or token-mismatched state starts an empty set without blocking Agent startup.
- Raise the default `auth.sessionTtlMinutes` from 720 (12 hours) to 43200 (30 days), with lazy sliding renewal once less than half the TTL remains (renewal writes are debounced to at most one per 60 seconds). Renewal is capped at a hard absolute ceiling of three times the TTL, the browser cookie is issued with that ceiling as `maxAge`, and `maxLoginSessions` FIFO eviction plus logout revocation are unchanged.
- Lower the bootstrap access-token minimum length from 16 to 10 characters; one shared constant drives both validation and the diagnostic message.

### Removed

- **Breaking (user-visible):** remove the Spectrum, Obsidian and Frosted themes, the clear-glass classes and tokens, the prism primary surface, the four-colour ambient identity, and the inline appearance/performance/language selectors on the connecting, login and home screens. There is no compatibility layer, alias or migration; the retired `palmtty.theme` / `palmtty.visual-performance` browser values are ignored. Visual rules now live only in `.agents/skills/palmtty-theme/SKILL.md`.

### Fixed

- Confirmation dialogs dim the whole viewport again: the card is aligned above the phone safe area instead of shrinking the glisse dialog element, whose `inset: 0` scrim child was being clipped to a band.
- Fix terminal WebSockets closing immediately under the 30-day default session TTL: the auth-expiry timer is now re-armed in bounded steps instead of exceeding Node's `2^31-1` ms timer limit (which clamped it to 1 ms).
- Keep key-bar presses from dropping keyboard focus: focus state is sampled on pointerdown and xterm is re-focused only when it had focus before the press, so typing continues while a closed soft keyboard stays closed.
- Restore the phone-anchored, safe-area-aware destructive confirmation, and give the workspace editor dialog its theme surface again instead of the browser default dialog background.
- Restore the mobile 16px editable-control coverage for glisse fields (including login), and re-assert the mobile-controls, key-bar order and Git-sidebar scroll-ownership contracts in `scripts/theme-check.mjs`.
- Move the four workbench icon tabs onto the shared compact touch target instead of ad-hoc 32–34px geometry.
- Remove the leftover `AmbientBackground` component from the retired material implementation, and read the runtime `theme-color` from `--bg-base` instead of a duplicated literal.
- Repair the corrupt committed `icon-192.png` / `icon-512.png` (bad IDAT CRC / zlib Adler-32, truncated 512) and regenerate a rounded-square icon family: `favicon.ico` (16/32/48), `icon-16/32/48/180/192/512.png` and `icon-maskable-512.png`. The manifest declares a maskable icon, `index.html` declares the `.ico`/PNG/Apple-touch set and one dynamic `theme-color`, and the Windows installer plus shortcuts use `packaging/windows/palmttty.ico`.

## [0.4.0]

### Removed

- Remove the Web application integration subsystem: the `integrations.vscodeWeb` / `integrations.harness` configuration, the managed/external launch engine, the `/api/v1/integrations*` routes, the local-operator credential handoff, `pnpm app:authorize`, the Caddy private IP gateway with its internal CA and IP-SAN certificates, the `/network-setup/` artifacts, the generated firewall helper, the workspace **Code** action and the home Code/Harness cards.
- Remove agent-hosted speech: the `speech.qwen` configuration, the authenticated Qwen3-TTS loopback proxy, `PALMTTY_QWEN_TOKEN` and the operator-installed Python sidecar (including its packaging and smoke steps).
- Delete `scripts/authorize-web-app.mjs`, `scripts/private-network.mjs`, `scripts/cleanup-code-web.ps1`, `examples/web-apps.Caddyfile`, `docs/owner/web-integrations.md`, `docs/community/web-integrations.md` and `docs/standards/vscode-web.md`.

### Changed

- Configuration now rejects the removed keys by name (`integrations`, `speech`, `server.privateGateway`) and states the operator action, instead of reporting them as unknown-key noise.
- `pnpm deploy:local` ends with a single `/api/v1/health` verification of the Agent; the integration readiness poll, `provisionPrivateNetwork` and `exportPrivateNetworkSetup` steps are gone.
- Read-aloud is browser-local only. It keeps the Chinese-only voice list, `localService` privacy labels, local-Chinese default, per-voice per-reading consent with revoke for remote/unknown voices, preview, rate/pitch/volume, chapter/page navigation and opaque progress. The engine selector is gone because there is nothing left to select.
- Invariants are renumbered: the external-web-application invariant is deleted, the speech invariant now states that no server, model process or credential exists, and the process-ownership invariant drops the managed-application clauses while keeping ownership, no-adoption and Worker-survival rules.

### Security

- Removing the private gateway also removes its trust surface: the pinned Caddy binary, the persistent CA and its private keys, the IP-SAN leaf issuance, the upstream PalmTTY-cookie stripping proxy and the administrator firewall helper.
- The removed speech proxy no longer exists as an unmanaged Agent-to-sidecar trust boundary with a separate bearer token.

### Upgrade notes

- **Breaking:** delete the `integrations:`, `speech:` and `server.privateGateway:` blocks from every configuration file. PalmTTY refuses to start and names the offending key otherwise.
- A configuration created from the **0.3.0** bundled default template does contain an active `speech:` block, and an older hand-written config may contain `integrations:` or `server.privateGateway:`; both must be edited. Only the **0.4.0** template ships without them, and `palmtty init` never rewrites an existing config.
- Host cleanup is manual and one-time: remove `%LOCALAPPDATA%\PalmTTY\private-network\` (Caddy binary plus CA private keys), remove the `PalmTTY-PrivateHTTPS` firewall rule, and remove the PalmTTY root certificate trust profile from phones or devices that installed it. Keep `PalmTTY-PrivateHTTP`; it serves PalmTTY itself.
- There is no compatibility mode, alias or shim for any removed key, route, script or UI entry.

## [0.3.0]

### Added

- Add explicit managed/external Code and Harness configuration, Agent-owned autoStart, reuse of operator-installed official Harness runtime, independent application links and explicit first-sign-in handoff. Reclaim owned app trees without terminating durable Terminal Workers; unify card/action geometry and add source one-command deployment plus scoped legacy Code cleanup. Old URL strings and the foreground joint launcher are removed.
- Provide a Windows private IP gateway with one canonical address/port source, pinned Caddy integrity, owned lifecycle and persistent CA. Remove private DNS; derive managed Code HTTPS and Harness HTTP entries, allow either app alone, strip the PalmTTY cookie upstream and document the trusted shared-IP cookie boundary.
- Provide authenticated, no-store integration-link discovery. External URLs require HTTPS or loopback HTTP and cannot include credentials, query or fragment; managed URLs derive from the gateway and listener ports.
- Provide an explicit, one-way Workspace v3 → v4 offline conversion command. It uses the canonical Workspace schema, validates records and unique IDs, never overwrites an existing v4 file, and retains the v3 source.

### Changed

- Bind owned service startup to the native listener lifecycle, fail required gateway bootstrap explicitly so user startup can retry, and share a bounded local HTTPS client for deployment/authorization with configured certificate identity verification.

- Use device-neutral workbench branding, replace global application switches with an independent Code action after the four workspace tabs and a Harness home-card link, open Code at the current host workspace folder, and distinguish missing access routes from installation failures.

- Centralize Web-app status in the protocol, preserve failures across polling, and register owned-child exit before startup readiness.
- Reuse the Windows official Harness Desktop public CLI (operator-installed official dsh on POSIX), preserve shared Desktop/Web history with upstream single-writer handoff, and remove duplicate automatic installation, installer status and release npm payload.
- Upgrade the supported source and bundled release runtime to Node.js 24 LTS, use `.node-version` (24.22.1) as the one CI/Release security baseline, align `@types/node` and frozen lockfile, verify embedded runtime/native PTY on Windows/Linux, and drop Node 22 support.
- Remove the unreleased Windows Remote App, WebRTC/AppWorker, native capture host and planned unattended RDP diagnostic code paths, package dependencies, UI, CI smoke and release assets. Terminal Session Worker remains the sole runtime activity; Git, Files and Artifacts continue to use their existing scopes.
- Increment Workspace storage generation to v4 without automatic legacy reads. External third-party Web apps have their own authentication, processes and workspaces; Codex, Pi and other CLI agents remain Terminal workloads.
- Add enhanced, sanitized Markdown file previews with GFM, syntax highlighting, KaTeX, Mermaid sandboxing and bounded safe local images; preserve existing text, history, copy/export and speech actions.
- Refine Pi/TUI mobile scroll behavior and recovery: validated SGR wheel routing with Browse/Interact semantics, canonical mouse-mode snapshot recovery, compact xterm-owned scrollbars and touch input guards.
- Improve deterministic interactive-shell startup for CLI agents and add Pi/mobile key presets. Keep bracketed paste ordered and bounded, with IME and terminal control semantics intact.

### Security

- Upgrade DOMPurify and Zod to patched versions; retain production dependency security and license checks.
- Preserve Terminal Worker authentication, bounded buffers, single input controller, Workspace/Git/file containment and exact-Origin protections. External links do not grant additional PalmTTY API or process authority.

### Upgrade notes

- **Breaking upgrade from v0.2.0:** source development and newly bundled distributions require Node.js 24 LTS; source installs must use the pinned `.node-version` runtime and re-run the frozen pnpm install/build/deploy steps. Do not retain Node 22 build or autostart assumptions.
- Workspace storage now uses **v4 only**. Stop the Agent, back up the old v3 data, and explicitly run `node scripts/migrate-workspaces-v4.mjs --from <v3-file> --to <v4-file>` after building the protocol package; the command never overwrites the target. There is no automatic v3 read or fallback.
- Remove legacy Remote App/WebRTC configuration and retired embedded-app/DNS entries. Configure Code and Harness independently as `managed` or `external`; managed Code needs an operator-installed official VS Code CLI, and managed Harness on Windows reuses the operator-installed official Harness Desktop public CLI. Each application retains its own authentication. Read [Web integrations](https://github.com/hamburger-os/PalmTTY/blob/v0.3.0/docs/community/web-integrations.md) before exposing either entry.
- A trusted private-network gateway is optional, Windows x64-only, and must be provisioned through `pnpm deploy:local`; PalmTTY/Harness private HTTP is not transport encryption, and Code's IP HTTPS requires device trust of the private CA. Existing PTYs do not survive OS reboot, logoff or Worker termination.

## [0.2.0]

### Added

- Add mobile-first Git history browsing with a first-class Changes/History switch, snapshot-stable cursor pagination, file-scoped history, commit metadata/changed-file inspection and per-commit file diff, plus a direct Files → History path.
- Add bounded complete Workspace file export (8 MiB) behind the existing authenticated exact-Origin/containment boundary, with text “Copy content”, Web Share file handoff and download fallback; 512 KiB preview truncation can no longer be mistaken for complete-file copy.
- Add vendor-neutral Session image artifacts: authenticated bounded PNG/JPEG/WebP/GIF upload/preview/delete outside the Git workspace, Host/WSL-readable local paths that can be inserted into the live terminal without implicit execution, lifecycle cleanup/recovery across Agent restart, and direct safe image preview for supported Workspace files.
- Expand the mobile terminal keybar with first-class Enter, Ctrl+J, Shift+Tab and Ctrl+D, an optional second row for navigation/editing shortcuts, accessible one-shot Ctrl/Alt state, and a shared tested terminal-key encoder so virtual keys and xterm typed input use consistent modifier semantics.
- Add first-party PalmTTY logo and 192/512 application icons, wire them into login/home branding, favicon/Apple touch metadata, and the installable Web manifest while keeping title text theme-aware.
- Add self-contained Windows/Linux release distribution with bundled Node.js, production-only Agent deployment, installed runtime manifest, per-user Windows installer, Windows/Linux portable archives, Debian package, installed `palmtty` service CLI, detached installed-runtime smoke tests, CycloneDX SBOMs, SHA256 checksums, build provenance and verified draft Release asset upload before promotion.
- Add explicit `local`, `lan`, `reverseProxy`, and direct `https` network exposure profiles, plus dedicated private-LAN and direct-HTTPS examples. LAN mode rejects non-private client source addresses and derives exact private/overlay IPv4 Origins automatically; direct HTTPS validates and loads configured certificate/key files.
- Extend `pnpm autostart status` with native launcher/runtime process details, the last Windows task result, and exposure-aware listen/browser/upstream/LAN diagnostics.

### Changed

- Govern the browser/Worker xterm family through exact pins in `terminal-stack.json` plus `pnpm terminal:check`. Browser xterm/fit move to the exact 6.1 beta pair containing the upstream touch-scroll fix, while Worker headless/serialize remain on the exact stable 6.0/0.14 pair pending separate recovery qualification.
- Replace Windows Task Scheduler's long-lived PowerShell supervisor with a console-free native GUI-subsystem host compiled during install into the current user's Local AppData. The host supervises only the Agent through a kill-on-close/silent-breakaway Job Object, creates Node with `CREATE_NO_WINDOW`, and propagates Agent exit status while independent Session Workers retain their separate lifetime.
- Replace the low-level `server.host`, `trustedOrigins`, `secureCookies`, and `unsafeAllowInsecureLan` configuration with the exposure-profile model. Removed fields are rejected rather than silently migrated.
- **Upgrade note:** moving from `0.1.0` to `0.2.0` requires replacing those legacy exposure fields with one explicit `local`, `lan`, `reverseProxy`, or `https` profile. PalmTTY intentionally provides no compatibility migration; review the current examples before restarting the Agent.

### Fixed
- Make Windows CI and installed-runtime cleanup resilient to asynchronous detached Worker shutdown and transient Win32/antivirus file locks, without hiding actual lifecycle/test failures. Keep Dependabot Node typings on the supported Node 22 runtime major.


- Isolate mobile Remote App touchpad gestures from browser page scrolling, eliminate phantom taps on pointer cancellation, and keep controls reachable inside VisualViewport.
- Do not misdiagnose genuine all-black desktop content as a failed capture: retry the same authorized window then forward an ambiguous dark frame with diagnostics.
- Retry standard PrintWindow on the same verified window when full-content capture fails or yields blank pixels, and report bounded native capture failure reasons. Stop reporting successful video merely because PrintWindow or WebRTC signaling succeeded; show the actual browser playback state and provide a manual-play action when autoplay is blocked.
- Use an almost opaque theme-aware modal backing to keep the mobile App picker legible over the Workbench; use a semantic opaque video background to prevent the ambient gradient showing through an empty Remote App viewport.
- Expand Windows Remote App discovery beyond PATH to known install roots, App Paths and capped Start Menu shortcut targets, and add searchable mobile results. Detect missing/incompatible native `@roamhq/wrtc` before AppWorker launch and validate the packaged WebRTC addon during Windows installed-runtime smoke.

- Harden mobile terminal input for iOS/CJK IMEs: defer and deduplicate keyCode-229 punctuation (including literal `/`), recover confirmed keydown-only Ctrl+letter/Ctrl+Space/Escape physical-key cases without stealing real composition, honor DECCKM application-cursor sequences in the virtual keybar, preserve bracketed-paste semantics for long text, add literal symbol fallbacks, and allow browser-local A−/A+ terminal density adjustment without reconnecting the Session.
- Prevent iPhone Safari focus/zoom state from breaking PalmTTY layout: mobile/coarse-pointer editable controls now stay at 16px or larger, SessionWorkbench continues following the current VisualViewport even when `scale !== 1`, and an opt-in `?viewportDebug=1` overlay exposes geometry/focus diagnostics without logging terminal content.
- Keep the iPhone workbench inside the real visible viewport when Safari browser chrome or the soft keyboard changes geometry: SessionWorkbench owns the current VisualViewport frame without writing browser zoom, TerminalView refits only through its mount ResizeObserver, xterm's hidden input uses a 16px mobile-safe font size, and supported browsers opt into `interactive-widget=resizes-content` as progressive enhancement.
- Fix mobile/workbench interaction ownership after iPhone and desktop validation: a tap/click-only xterm focus bridge plus explicit keyboard control activates the mobile soft keyboard without taking over swipe scrolling; xterm viewport remainder uses the theme terminal background instead of exposing a black strip; and the Git sidebar becomes the single vertical scroll owner so wheel/trackpad/touch input over change rows scrolls normally. Document QNAP reverse-proxy rules as requiring HTTP + WebSocket upstream forwarding.
- Refine one-finger mobile terminal scrollback after iPhone validation: remove PalmTTY's row-quantized touch shim so xterm's own continuous Gesture/Viewport path provides release inertia and mode-aware touch semantics, while `.xterm-screen` still suppresses browser page panning. Split the decorative terminal frame from a padding-free xterm mount so FitAddon no longer counts frame padding as usable terminal height and the final rendered row is not clipped; active terminals also refit on VisualViewport resize without sending redundant geometry.
- Keep Windows scheduled-task status locale-independent by querying structured UTF-8 data instead of forwarding localized `schtasks /FO LIST /V` text, and make normal build/start/autostart documentation explicit that port `5173` belongs only to Vite development.

## [0.1.0]

### Added

- Independent detached Session Worker per terminal, with Agent-restart persistence and authenticated local IPC.
- Worker recovery metadata, per-session 256-bit secrets, startup READY handshake, heartbeat/reconnect and orphan-state cleanup.
- Cross-process integration tests proving a Worker survives creator-Agent exit and can be rediscovered with replay intact.
- Persistent Web-managed workspace catalog with authenticated create/edit/delete, separate from operator YAML configuration.
- Host runtime adapter for Windows/Linux/macOS design, plus a structured Windows WSL adapter; Ubuntu CI exercises the Linux host path.
- Current-user Agent autostart management: Windows Task Scheduler logon registration and Linux `systemd --user`, with install/status/restart/uninstall commands, strict optional environment-file loading, Linux secret-file permission enforcement, and Worker-safe systemd `KillMode=process`.
- English and Simplified Chinese Web UI with persisted language preference.
- PalmTTY-owned Spectrum / Obsidian / Frosted visual themes, Quality / Performance rendering modes, reduced-motion handling, semantic liquid-glass surfaces, and matching theme/review Agent Skills.
- Runtime-aware remote directory picker for Host/WSL workspaces, unified terminal profiles that expose known Host shells and registered WSL distributions directly, a Custom advanced fallback, bounded Workspace environment variables, and one-click startup presets for common terminal coding agents.
- Explicit Session lifecycle actions: terminate active Sessions through `stopping → exited`, restart a terminal by replacing its PTY/Session from the latest validated Workspace, retain exited terminal state for review, and clear retained Sessions independently.
- Lightweight Session workbench with Terminal / Git / Files tabs. Terminal transport remains mounted while switching panes; Git now exposes explicit repository scope, porcelain-v2 status, structured diff/history/branches, typed rename-aware stage/unstage, explicit repository-wide stage-all/unstage-all, restore/commit/branch/stash and non-interactive fetch/pull/push with stale/incomplete-state protection, repository-level write serialization and trust acknowledgement; Files remains Workspace-root-scoped read-only browsing/UTF-8 preview.
- Default private-LAN development access: Vite listens on `0.0.0.0:5173`, the root launcher discovers current private/overlay IPv4 addresses, and only those exact development Origins are injected into the development Agent while the Agent itself stays on its configured endpoint.
- Windows development Worker/PTTY spawn-phase tracing that records lifecycle stage names only, so transient console-window flashes can be localized without logging command arguments, environment values, startup input, or terminal I/O.

- Windows-first PowerShell 7 terminal sessions through node-pty / ConPTY.
- Mobile React + xterm.js PWA with touch special-key controls and an on-demand long-text input dialog.
- Server-side headless terminal snapshot plus bounded sequenced replay.
- Single-user bootstrap-token authentication with HttpOnly session cookies.
- Exact Origin checks, non-loopback safety gates, bounded rate-limit/session state and socket backpressure.
- Windows and Ubuntu CI, including deterministic end-to-end HTTP/WebSocket/SessionManager lifecycle coverage and a separate Windows node-pty + PowerShell/ConPTY Unicode smoke test.
- Frozen pnpm lockfile, production dependency vulnerability audit, and automated production dependency license-policy review.
- Four-layer project documentation and docs-sync Agent Skill.
- Apache-2.0 licensing.
- Community governance files, contribution templates and security automation.
- Guarded manual Release workflow that locks an immutable `main` SHA, re-runs Windows/Ubuntu CI, dependency security/license review and CodeQL, then creates an annotated tag and verified GitHub Release with rollback on failure.
- Root `package.json` as the single release/runtime version source; private workspace packages no longer carry duplicate version fields and `/api/v1/health` reports that root version.

### Fixed
- Make Draft Release publication object-stable: validate the Create Release REST response directly, retain its Release ID for promotion/rollback, and stop depending on access-sensitive draft enumeration to rediscover a release that was just created.
- Fix GitHub Release verification for pre-created annotated tags: source authority now comes from the verified remote peeled tag target, while Release metadata no longer incorrectly requires `target_commitish` to equal the locked SHA after the tag already exists.
- Fix reusable Release gate concurrency/ref handling so Security Audit and CodeQL cannot cancel each other under the caller workflow context, while each gate checks out the exact passed release SHA.
- Remove the redundant Release workflow acceptance checkbox; real-device/deployment checks remain recommended operator evidence while publication is gated by protected `main` plus immutable-SHA CI/security/license/CodeQL checks.
- Align quick-start documentation with the example Agent port `17688` instead of the stale `7688` URL/diagnostic example.
- Normalize balanced outer single/double quotes in Web Workspace environment values, so proxy entries copied as `HTTP_PROXY="http://127.0.0.1:10808"` reach child processes as `http://127.0.0.1:10808` instead of a URL containing literal quote characters; reject unmatched outer quotes.
- Enumerate WSL distributions with `wsl.exe --list --quiet` for terminal profiles instead of starting a distro and probing its shells, removing the cold-start-dependent first-scan failure mode; hide Docker Desktop and Rancher Desktop utility distributions from the user-facing profile list.
- Keep Host and WSL working-directory drafts separate in the Workspace editor so a Windows path is not silently reused as a WSL cwd.
- Refresh Windows Machine/User environment values for every new/restarted Host terminal so CLIs installed into the user PATH after Agent startup become available without restarting PalmTTY.
- Preserve existing `WSLENV` entries/flags while forwarding Workspace variables with the documented colon-delimited syntax.
- Preflight terminal restart before terminating the current PTY, so an invalid/deleted Workspace does not destroy an otherwise usable Session.
- Refined Web surface ownership: Workspace/confirmation dialogs now use a dedicated readability-first modal material, long Workspace forms keep fixed header/footer actions around one scrolling body, and mobile touch targets use shared sizing tokens.
- Removed the terminal's double-surface visual seam by making the host gutter and xterm canvas share the active theme background, softened the Spectrum terminal field, and isolated locale/theme presentation updates from the terminal transport lifecycle.
- Replaced the workspace browser-native delete confirmation with the shared themed confirmation flow and kept theme changes isolated from xterm/WebSocket recovery state.
- Made terminal recovery geometry-aware: the browser now sends its fitted rows/columns in the resume handshake, the Worker resizes canonical PTY/xterm state before recovery, and geometry changes force a fresh snapshot so refresh/reconnect cannot restore a snapshot into a mismatched viewport.
- Treat the terminal recovery `hello` as a completion boundary, serialize browser xterm writes, freeze fitting while recovery is in flight, and prevent disconnected/recovering input from being silently dropped.
- Removed the duplicate workspace-dialog scrollbar by making the form the single vertical scroll owner.
- Fixed the workspace editor so it opens immediately even while runtime capability detection is still pending; modal activation is idempotent under React StrictMode, and capability probing is reused for the lifetime of the Agent process.
- Increased xterm line height and terminal bottom spacing so the final rendered row is not visually clipped against the mobile controls.
- Added Agent TCP endpoint bind probing to host preflight, with actionable Windows `EACCES/WSAEACCES` diagnostics; the root development launcher now derives and injects Vite's proxy target from the same PalmTTY config, while Vite uses strict port 5173 and stays host-config independent during test/build.
- Removed the manual LAN-development Origin step: `pnpm dev` now generates exact RFC1918/link-local/100.64/10 Origins for the current workstation at startup, leaves production Origin policy unchanged, and prints a Windows Private-network firewall hint when LAN URLs are available.
- Isolated Worker recovery state into `runtime-v4`, matching private Worker IPC protocol generation 4 so new Agents do not rediscover previous-generation Worker state.
- Recognize current-user Windows App Execution Aliases during shell resolution so Store/MSIX-installed PowerShell 7 is not misreported as missing; prefer the user activation alias over protected package PATH entries and report executable paths mistakenly used as workspace `cwd` as not-a-directory configuration errors.
- Renamed the host runtime check from `doctor` to `preflight` so pnpm 10's built-in `pnpm doctor` can no longer bypass PalmTTY startup validation; `pnpm dev` now explicitly runs the project preflight first, and preflight reports all detected host configuration failures together.
- Made generic Windows ConPTY and detached-Worker integration tests portable to hosts without PowerShell 7 while keeping official Windows CI pinned to real PowerShell 7 coverage.
- Replaced the ambiguous red Session × with explicit “Terminate” and “Clear” actions, added a real `stopping` state, and made retained-session deletion immediate instead of waiting for the retention timer.
- Switched PalmTTY's Windows PTY path to node-pty's bundled ConPTY DLL backend so explicit termination avoids node-pty 1.1.0's console-list helper, reducing the observed teardown console-window flash and avoiding that helper's upstream race path.

### Security

- Directory browsing is an authenticated + exact-Origin read-only API that returns directories only, with rate, entry-count, process-output, and timeout bounds.
- Workspace mutation is an explicit authenticated + exact-Origin-protected API; bounded Workspace environment variables are persistent configuration, while Session creation/restart do not accept ad-hoc cwd/shell/env overrides.
- Directory and terminal-profile inspection APIs require authentication + exact Origin and remain bounded; terminal-profile discovery is limited to known Host shells and registered WSL distributions and does not expose arbitrary command execution.
- Workspace Files/Git APIs require authentication + exact Origin and independent read/write/remote rate limits. File paths are canonical Workspace-relative paths with Host/WSL symlink containment and 512 KiB text-preview limits. Git reads disable external diff/textconv/fsmonitor and stay bounded; typed writes require a complete current state token, reject truncated status, serialize by resolved repository, and destructive restore verifies the viewed diff snapshot, hooks/interactive prompts are disabled, repository filters require explicit trust acknowledgement, and helper subprocesses strip the reserved `PALMTTY_*` control namespace, any separately configured login-token variable and askpass entry points.
- LAN development keeps authentication + exact-Origin enforcement: generated development Origins are concrete in-memory values, never wildcards, are accepted only by the development Agent, and do not alter the configured Agent bind address or production startup policy.
- Worker secrets never reach the browser and are excluded from argv/URL/default logs; the `PALMTTY_*` control namespace plus any separately configured login-token variable is reserved from Workspace mutation and stripped before Worker bootstrap/from Worker/PTTY environments.
- Stale Worker records are cleaned without PID-based process killing, avoiding PID-reuse hazards.
- Worker IPC terminal input and frames/backpressure are bounded.
- Session lifecycle mutations have a dedicated rate limit; retained-session retirement is authenticated Worker IPC and is rejected while the Session is active/stopping.

- Application heartbeat detects half-open mobile WebSocket connections.
- Established terminal WebSockets expire with the login session.
- Exited sessions and rate-limiter/login-session state are bounded.

## Release history

Versioned sections above are the canonical human-written release notes. The guarded Release workflow publishes the matching section to GitHub Releases.
