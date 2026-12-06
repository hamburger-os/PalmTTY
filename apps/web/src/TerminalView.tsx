import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ServerMessageSchema,
  WS_SUBPROTOCOL,
  type ServerMessage
} from "@palmtty/protocol";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { Button, Sheet } from "glisse";
import { useI18n } from "./i18n.js";
import { TerminalKeyBar } from "./TerminalKeyBar.js";
import {
  Ime229InputTransaction,
  recoverIme229ControlKey
} from "./terminal-ime-input.js";
import {
  applyTerminalModifiers,
  isKeyboardTerminalData,
  encodeTerminalKey,
  type TerminalKey
} from "./terminal-key-input.js";
import {
  DEFAULT_TERMINAL_FONT_SIZE,
  normalizeTerminalFontSize,
  readTerminalFontSize,
  writeTerminalFontSize
} from "./terminal-preferences.js";
import { useTheme } from "./theme.js";
import {
  TerminalInputQueue,
  utf8InputBytes
} from "./terminal-input-transport.js";
import { TerminalInputRouter, type TouchInputMode } from "./terminal-input-router.js";
import { terminalScrollbarWidth } from "./terminal-scrollbar.js";
import { installTerminalRenderer } from "./terminal-renderer.js";

export type ConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "stopping"
  | "closed";

export type TerminalInsertRequest = {
  id: number;
  text: string;
};

function websocketUrl(sessionId: string) {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/v1/sessions/${encodeURIComponent(sessionId)}/terminal`;
}

function LongInputDialog({
  connected,
  error,
  onCancel,
  onPaste
}: {
  connected: boolean;
  error: string | null;
  onCancel(): void;
  onPaste(data: string, submit: boolean): void;
}) {
  const { t } = useI18n();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("terminal.longInputTitle")}
      closeButton
    >
      <div className="long-input-body">
        <p>{t("terminal.longInputHelp")}</p>
        <textarea
          ref={textareaRef}
          className="palm-textarea"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("terminal.composer")}
          rows={8}
        />
        {error && <p className="tool-inline-error" role="alert">{error}</p>}
      </div>
      <div className="long-input-actions">
        <Button type="button" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          type="button"
          disabled={!connected || value.length === 0}
          onClick={() => onPaste(value, false)}
        >
          {t("terminal.paste")}
        </Button>
        <Button
          type="button"
          variant="filled"
          disabled={!connected || value.length === 0}
          onClick={() => onPaste(value, true)}
        >
          {t("terminal.pasteAndEnter")}
        </Button>
      </div>
    </Sheet>
  );
}

export function TerminalView({
  sessionId,
  active,
  insertRequest,
  touchMode,
  onConnectionChange
}: {
  sessionId: string;
  active: boolean;
  insertRequest: TerminalInsertRequest | undefined;
  /** Touch policy is presentation state owned by the workbench header. */
  touchMode: TouchInputMode;
  onConnectionChange(connection: ConnectionState): void;
}) {
  const { t } = useI18n();
  const { terminalTheme } = useTheme();
  const translateRef = useRef(t);
  const terminalThemeRef = useRef(terminalTheme);
  const [fontSize, setFontSize] = useState(() => {
    try {
      return readTerminalFontSize(window.localStorage);
    } catch {
      return DEFAULT_TERMINAL_FONT_SIZE;
    }
  });
  const fontSizeRef = useRef(fontSize);
  const activeRef = useRef(active);
  const terminalMountRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const inputQueueRef = useRef<TerminalInputQueue | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const refitRef = useRef<(() => void) | null>(null);
  const lastSeqRef = useRef(0);
  const reconnectAttemptRef = useRef(0);
  const [terminalGeneration, setTerminalGeneration] = useState(0);
  const intentionalCloseRef = useRef(false);
  const sessionExitedRef = useRef(false);
  const inputReadyRef = useRef(false);
  const controlRef = useRef<"owner" | "viewer">("viewer");
  const [controlRole, setControlRole] = useState<"owner" | "viewer">("viewer");
  const [protocolError, setProtocolError] = useState(false);
  const ctrlRef = useRef(false);
  const altRef = useRef(false);
  const handledInsertRef = useRef<number | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [takeoverState, setTakeoverState] = useState<"idle" | "pending" | "busy" | "failed">("idle");
  // A session-scoped component key owns this stable identity. useState,
  // unlike useMemo, is not an evictable rendering-performance cache.
  const [clientInstanceId] = useState(() => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  });
  const [inputError, setInputError] = useState<string | null>(null);
  const [ctrl, setCtrl] = useState(false);
  const [alt, setAlt] = useState(false);
  const [moreKeysOpen, setMoreKeysOpen] = useState(false);
  const [longInputOpen, setLongInputOpen] = useState(false);
  const touchModeRef = useRef<TouchInputMode>(touchMode);

  // Pressing a key-bar button moves focus to that button on pointerdown, so
  // "did the terminal have focus" must be sampled before the press rather than
  // inside the click handler.
  const typingBeforePressRef = useRef(false);

  useEffect(() => {
    touchModeRef.current = touchMode;
  }, [touchMode]);

  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  // Mobile browsers can suspend an OPEN socket and its JS event queue while
  // backgrounded. Discard stale rendering work on return and attach a new xterm
  // instance to the still-running Worker, just as a page refresh would do.
  useEffect(() => {
    let hiddenAt: number | null =
      document.visibilityState === "hidden" ? Date.now() : null;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= 1500) {
        setTerminalGeneration((previous) => previous + 1);
      }
      hiddenAt = null;
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setTerminalGeneration((previous) => previous + 1);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [sessionId]);

  useEffect(() => {
    onConnectionChange(connection);
  }, [connection, onConnectionChange]);

  useEffect(() => setInputError(null), [sessionId]);

  useEffect(() => {
    activeRef.current = active;
    if (!active) return;
    const frame = window.requestAnimationFrame(() => refitRef.current?.());
    return () => window.cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    terminalThemeRef.current = terminalTheme;
    const terminal = terminalRef.current;
    if (terminal) terminal.options.theme = terminalTheme;
  }, [terminalTheme]);

  useEffect(() => {
    fontSizeRef.current = fontSize;
    try {
      writeTerminalFontSize(window.localStorage, fontSize);
    } catch {
      // Accessing localStorage itself may be blocked in hardened contexts.
    }
    const terminal = terminalRef.current;
    if (!terminal) return;
    terminal.options.fontSize = fontSize;
    const frame = window.requestAnimationFrame(() => refitRef.current?.());
    return () => window.cancelAnimationFrame(frame);
  }, [fontSize]);

  // Appearance sheet font controls are global: they publish the chosen size and
  // the mounted terminal refits in place (no recreate, no reconnect).
  useEffect(() => {
    const onFontSize = (event: Event) => {
      const size = (event as CustomEvent<number>).detail;
      if (typeof size === "number") setFontSize(normalizeTerminalFontSize(size));
    };
    window.addEventListener("palmtty:terminal-font-size", onFontSize);
    return () => window.removeEventListener("palmtty:terminal-font-size", onFontSize);
  }, []);

  useEffect(() => {
    if (connection === "connected") return;
    ctrlRef.current = false;
    altRef.current = false;
    setCtrl(false);
    setAlt(false);
  }, [connection]);

  const terminalSurfaceStyle = terminalTheme.background
    ? ({ "--terminal-background": terminalTheme.background } as CSSProperties)
    : undefined;

  function sendInput(data: string): boolean {
    const socket = socketRef.current;
    if (!inputReadyRef.current || socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    return inputQueueRef.current?.enqueue(data) ?? false;
  }

  useEffect(() => {
    if (
      !insertRequest ||
      connection !== "connected" ||
      handledInsertRef.current === insertRequest.id
    ) {
      return;
    }
    if (!sendInput(insertRequest.text)) return;
    handledInsertRef.current = insertRequest.id;
    terminalRef.current?.focus();
  }, [connection, insertRequest]);

  useEffect(() => {
    const mount = terminalMountRef.current;
    if (!mount) return;
    intentionalCloseRef.current = false;
    sessionExitedRef.current = false;
    inputReadyRef.current = false;
    controlRef.current = "viewer";
    setControlRole("viewer");
    setProtocolError(false);
    lastSeqRef.current = 0;

    // xterm.dispose does not promise to remove the mount's DOM nodes.
    // A renderer-only resume must never leave a second screen/textarea behind.
    mount.replaceChildren();
    const terminal = new Terminal({
      cursorBlink: true,
      fontSize: fontSizeRef.current,
      lineHeight: 1.15,
      fontFamily: '"Cascadia Mono", "SFMono-Regular", Consolas, monospace',
      scrollback: 10000,
      scrollbar: {
        showScrollbar: true,
        width: terminalScrollbarWidth(window.matchMedia("(pointer: coarse)").matches)
      },
      allowProposedApi: false,
      vtExtensions: { kittyKeyboard: true },
      theme: terminalThemeRef.current
    });
    const fit = new FitAddon();
    fitRef.current = fit;
    terminal.loadAddon(fit);
    terminal.open(mount);
    const disposeRenderer = installTerminalRenderer(terminal);
    fit.fit();
    terminalRef.current = terminal;

    const focusTerminal = () => {
      if (!activeRef.current || !inputReadyRef.current) return;
      terminal.focus();
    };
    mount.addEventListener("click", focusTerminal);

    const imeInput = new Ime229InputTransaction();
    const terminalTextarea = terminal.textarea;
    let imeFallbackTimer: number | undefined;
    let imeKeyupTimer: number | undefined;
    let compositionActive = false;

    const clearImeTimers = () => {
      if (imeFallbackTimer !== undefined) {
        window.clearTimeout(imeFallbackTimer);
        imeFallbackTimer = undefined;
      }
      if (imeKeyupTimer !== undefined) {
        window.clearTimeout(imeKeyupTimer);
        imeKeyupTimer = undefined;
      }
    };

    const flushImeInput = (complete: boolean) => {
      const data = imeInput.flush(terminalTextarea?.value ?? "", complete);
      if (!data) return;
      clearImeTimers();
      terminal.input(data, true);
    };

    const scheduleImeFallback = () => {
      if (imeFallbackTimer !== undefined) return;
      // xterm 6.1 beta still has its own keydown-229 zero-delay textarea
      // fallback. Let that run first so any resulting onData is buffered by
      // this transaction before we choose one canonical payload.
      imeFallbackTimer = window.setTimeout(() => {
        imeFallbackTimer = undefined;
        flushImeInput(false);
      }, 250);
    };

    const onCompositionStart = () => {
      compositionActive = true;
      clearImeTimers();
      imeInput.cancel();
    };
    const onCompositionEnd = () => {
      compositionActive = false;
    };
    terminalTextarea?.addEventListener("compositionstart", onCompositionStart);
    terminalTextarea?.addEventListener("compositionend", onCompositionEnd);

    terminal.attachCustomKeyEventHandler((event) => {
      const recoveredControl = compositionActive
        ? undefined
        : recoverIme229ControlKey(event);
      if (recoveredControl !== undefined) {
        clearImeTimers();
        imeInput.cancel();
        ctrlRef.current = false;
        altRef.current = false;
        setCtrl(false);
        setAlt(false);
        event.preventDefault();
        terminal.input(recoveredControl, true);
        return false;
      }

      if (
        event.type === "keydown" &&
        event.keyCode === 229 &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !compositionActive
      ) {
        imeInput.begin(terminalTextarea?.value ?? "");
        scheduleImeFallback();
        return true;
      }

      if (event.type === "keyup" && imeInput.active) {
        if (imeKeyupTimer === undefined) {
          imeKeyupTimer = window.setTimeout(() => {
            imeKeyupTimer = undefined;
            if (imeFallbackTimer !== undefined) {
              window.clearTimeout(imeFallbackTimer);
              imeFallbackTimer = undefined;
            }
            flushImeInput(true);
          }, 0);
        }
      }
      return true;
    });

    const forwardTerminalData = (raw: string) => {
      const modifiers = {
        ctrl: ctrlRef.current,
        alt: altRef.current
      };
      const keyboard = isKeyboardTerminalData(raw);
      const data = keyboard ? applyTerminalModifiers(raw, modifiers) : raw;
      if (!sendInput(data) || !keyboard) return;

      if (modifiers.ctrl) {
        ctrlRef.current = false;
        setCtrl(false);
      }
      if (modifiers.alt) {
        altRef.current = false;
        setAlt(false);
      }
    };

    const inputRouter = new TerminalInputRouter();
    const dataDisposable = terminal.onData((raw) => {
      const action = inputRouter.route(
        raw, terminal.modes.mouseTrackingMode, touchModeRef.current
      );
      if (action.kind === "drop") return;
      if (action.kind === "mouse") {
        forwardTerminalData(action.data);
        return;
      }
      const data = imeInput.captureTerminalData(action.data);
      if (data !== undefined) forwardTerminalData(data);
    });
    // Deliberately do not subscribe to xterm.onBinary. That event only emits
    // legacy mouse bytes, which node-pty.write(string) cannot carry losslessly.
    // Silently dropping them avoids partial escape sequences in CLI editors.

    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let resizeFrame: number | undefined;
    let ready = false;
    let pendingWrites = 0;
    let pendingCharacters = 0;
    let lastPongAt = Date.now();
    let lastSentCols = terminal.cols;
    let lastSentRows = terminal.rows;
    let terminalWritePipeline = Promise.resolve();
    let disposed = false;

    const enqueueTerminalWrite = (data: string, reset = false): Promise<void> => {
      pendingWrites += 1;
      pendingCharacters += data.length;
      const run = terminalWritePipeline.then(() => {
        if (disposed) return;
        if (reset) terminal.reset();
        if (data.length === 0) return;
        return new Promise<void>((resolve) => terminal.write(data, resolve));
      }).finally(() => {
        pendingWrites -= 1;
        pendingCharacters -= data.length;
      });
      terminalWritePipeline = run.catch(() => undefined);
      return run;
    };

    const sendCurrentResize = () => {
      if (!ready || controlRef.current !== "owner" || !activeRef.current) return;
      fit.fit();

      const cols = terminal.cols;
      const rows = terminal.rows;
      if (cols === lastSentCols && rows === lastSentRows) return;

      const socket = socketRef.current;
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ type: "resize", cols, rows }));
      lastSentCols = cols;
      lastSentRows = rows;
    };

    const scheduleResize = () => {
      if (!activeRef.current || resizeFrame !== undefined) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = undefined;
        sendCurrentResize();
      });
    };
    refitRef.current = scheduleResize;

    const connect = () => {
      if (intentionalCloseRef.current) return;
      ready = false;
      inputReadyRef.current = false;
      setTakeoverState("idle");
      setConnection(reconnectAttemptRef.current === 0 ? "connecting" : "reconnecting");

      const socket = new WebSocket(websocketUrl(sessionId), WS_SUBPROTOCOL);
      socketRef.current = socket;
      const inputQueue = new TerminalInputQueue(socket, (failure) => {
        setInputError(translateRef.current(
          failure === "overflow" ? "terminal.inputTooLarge"
            : failure === "interrupted" ? "terminal.inputInterrupted"
              : "terminal.inputSendFailed"
        ));
      });
      inputQueueRef.current = inputQueue;

      socket.addEventListener("open", () => {
        if (socketRef.current !== socket) return;
        fit.fit();
        lastSentCols = terminal.cols;
        lastSentRows = terminal.rows;
        lastPongAt = Date.now();
        socket.send(JSON.stringify({
          type: "resume",
          lastSeq: lastSeqRef.current,
          clientInstanceId,
          cols: terminal.cols,
          rows: terminal.rows
        }));
      });

      socket.addEventListener("message", (event) => {
        if (socketRef.current !== socket || socket.readyState !== WebSocket.OPEN) return;
        let message: ServerMessage;
        try {
          message = ServerMessageSchema.parse(JSON.parse(String(event.data)));
        } catch {
          socket.close(1002, "Invalid server message");
          return;
        }

        if (message.type === "snapshot") {
          if (message.cols !== undefined && message.rows !== undefined) {
            terminal.resize(message.cols, message.rows);
          }
          lastSeqRef.current = message.seq;
          void enqueueTerminalWrite(message.data, true);
          return;
        }

        if (message.type === "output") {
          if (message.seq !== lastSeqRef.current + 1) {
            socket.close(1012, "Output gap; requesting snapshot");
            lastSeqRef.current = 0;
            return;
          }
          lastSeqRef.current = message.seq;
          void enqueueTerminalWrite(message.data);
          // A slow/mobile renderer must never animate minutes of output.
          // Closing the socket remounts a fresh xterm and fetches the current
          // canonical snapshot without interrupting the running PTY.
          if (ready && (pendingWrites > 64 || pendingCharacters > 128 * 1024)) {
            socket.close(1012, "Renderer backlog; requesting snapshot");
          }
          return;
        }

        if (message.type === "hello") {
          const role = message.role ?? "viewer";
          controlRef.current = role;
          setControlRole(role);
          setTakeoverState("idle");
          if (role === "viewer") terminal.resize(message.cols, message.rows);
          if (role === "owner" && (message.cols !== terminal.cols || message.rows !== terminal.rows)) {
            lastSeqRef.current = 0;
            socket.close(1012, "Recovery geometry mismatch");
            return;
          }

          const recoveryRendered = terminalWritePipeline;
          void recoveryRendered.then(() => {
            if (
              socketRef.current !== socket ||
              intentionalCloseRef.current ||
              sessionExitedRef.current
            ) return;
            reconnectAttemptRef.current = 0;
            ready = message.state === "running";
            inputReadyRef.current = ready && controlRef.current === "owner";
            lastPongAt = Date.now();
            setConnection(
              message.state === "running"
                ? "connected"
                : message.state === "stopping"
                  ? "stopping"
                  : message.state === "starting"
                    ? "connecting"
                    : "closed"
            );
            if (ready) scheduleResize();
          });
          return;
        }

        if (message.type === "control") {
          controlRef.current = message.role;
          setControlRole(message.role);
          setTakeoverState(message.role === "owner" ? "idle" : "busy");
          inputReadyRef.current = false;
          if (message.role === "owner") {
            // The Agent has recovered our Worker subscription, potentially
            // replacing the viewer's old-geometry screen with a snapshot.
            // Do not permit PTY input until xterm has parsed that snapshot.
            void terminalWritePipeline.then(() => {
              if (disposed || socketRef.current !== socket ||
                  !ready || controlRef.current !== "owner") return;
              inputReadyRef.current = true;
              scheduleResize();
            });
          }
          return;
        }
        if (message.type === "pong") {
          lastPongAt = Date.now();
          return;
        }

        if (message.type === "exit") {
          sessionExitedRef.current = true;
          ready = false;
          inputReadyRef.current = false;
          void enqueueTerminalWrite(
            `\r\n\u001b[90m${translateRef.current("terminal.sessionExited", {
              code: message.exitCode === undefined ? "" : ` (${message.exitCode})`
            })}\u001b[0m\r\n`
          );
          setConnection("closed");
          return;
        }

        if (message.type === "error") {
          setTakeoverState((current) => current === "pending" ? "failed" : current);
          void enqueueTerminalWrite(
            `\r\n\u001b[31m[PalmTTY] ${message.message}\u001b[0m\r\n`
          );
        }
      });

      socket.addEventListener("close", (event) => {
        if (socketRef.current !== socket) return;
        inputQueue.abort(true);
        inputQueueRef.current = null;
        socketRef.current = null;
        ready = false;
        inputReadyRef.current = false;
        if (intentionalCloseRef.current || sessionExitedRef.current) {
          setConnection("closed");
          return;
        }
        // A 1002 protocol close means this browser bundle and the running
        // Agent disagree about WS_SUBPROTOCOL. Retrying cannot repair it.
        if (event.code === 1002) {
          setProtocolError(true);
          setConnection("closed");
          return;
        }
        // A retired session can no longer be resumed. Retrying its old ID
        // indefinitely hides a successful server-side replacement.
        if (event.code === 1000 && (
          event.reason === "Session removed" ||
          event.reason === "Exited session retention expired"
        )) {
          setConnection("closed");
          return;
        }
        if (event.code === 1008) {
          if (event.reason === "Authentication expired") {
            window.location.reload();
            return;
          }
          setConnection("closed");
          return;
        }
        setConnection("reconnecting");
        reconnectAttemptRef.current += 1;
        const delay = Math.min(5000, 400 * 2 ** Math.min(reconnectAttemptRef.current, 4));
        // Reuse a valid renderer/sequence after a brief socket interruption.
        // A corrupt or overloaded renderer requires a fresh canonical snapshot.
        const remount = event.code === 1012 && (
          event.reason === "Output gap; requesting snapshot" ||
          event.reason === "Renderer backlog; requesting snapshot" ||
          event.reason === "Recovery geometry mismatch" ||
          event.reason === "Control geometry changed"
        );
        reconnectTimer = window.setTimeout(() => {
          if (remount) setTerminalGeneration((previous) => previous + 1);
          else connect();
        }, remount ? Math.min(delay, 400) : delay);
      });
    };

    const observer = new ResizeObserver(() => {
      if (ready && activeRef.current) scheduleResize();
    });
    observer.observe(mount);

    connect();
    heartbeatTimer = window.setInterval(() => {
      const socket = socketRef.current;
      if (!ready || socket?.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (now - lastPongAt > 45_000) {
        socket.close(1012, "Heartbeat timeout");
        return;
      }
      socket.send(JSON.stringify({ type: "ping", id: String(now) }));
    }, 15_000);

    return () => {
      disposed = true;
      intentionalCloseRef.current = true;
      inputReadyRef.current = false;
      refitRef.current = null;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer);
      if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame);
      observer.disconnect();
      clearImeTimers();
      imeInput.cancel();
      terminalTextarea?.removeEventListener("compositionstart", onCompositionStart);
      terminalTextarea?.removeEventListener("compositionend", onCompositionEnd);
      mount.removeEventListener("click", focusTerminal);
      dataDisposable.dispose();
      inputQueueRef.current?.abort(true);
      inputQueueRef.current = null;
      socketRef.current?.close(1000, "Leaving terminal view");
      socketRef.current = null;
      disposeRenderer();
      fitRef.current = null;
      terminal.dispose();
      terminalRef.current = null;
    };
  }, [sessionId, terminalGeneration, clientInstanceId]);

  // Sending a special key must not pop the soft keyboard when it is closed.
  // It also must not close it: restore focus only when the terminal had it
  // before the press (sampled on pointerdown by the key bar).
  const refocusIfTyping = () => {
    if (typingBeforePressRef.current) terminalRef.current?.focus();
  };

  const noteKeybarPress = () => {
    const active = document.activeElement;
    typingBeforePressRef.current =
      active instanceof HTMLElement && active.closest(".xterm") !== null;
  };

  const toggleCtrl = () => {
    if (connection !== "connected") return;
    ctrlRef.current = !ctrlRef.current;
    setCtrl(ctrlRef.current);
    refocusIfTyping();
  };

  const toggleAlt = () => {
    if (connection !== "connected") return;
    altRef.current = !altRef.current;
    setAlt(altRef.current);
    refocusIfTyping();
  };

  const clearModifiers = () => {
    ctrlRef.current = false;
    altRef.current = false;
    setCtrl(false);
    setAlt(false);
  };

  const sendKey = (key: TerminalKey) => {
    const data = encodeTerminalKey(
      key,
      {
        ctrl: ctrlRef.current,
        alt: altRef.current
      },
      {
        applicationCursorKeysMode:
          terminalRef.current?.modes.applicationCursorKeysMode ?? false
      }
    );
    if (!sendInput(data)) return;
    clearModifiers();
    refocusIfTyping();
  };

  const sendKeyData = (data: string) => {
    if (!sendInput(data)) return;
    clearModifiers();
    refocusIfTyping();
  };


  const adjustFontSize = (delta: number) => {
    setFontSize((current) => normalizeTerminalFontSize(current + delta));
  };

  return (
    <section className="terminal-pane-shell">
      <div
        className="terminal-frame terminal-surface"
        style={terminalSurfaceStyle}
      >
        <div ref={terminalMountRef} className="terminal-mount" />
      </div>

      {connection === "connected" && controlRole === "viewer" && (
        <div className="tool-hint" role="status">
          {t("terminal.viewerMode")}{" "}
          <button type="button" className="ghost compact"
            disabled={takeoverState === "pending"}
            onClick={() => {
              const socket = socketRef.current;
              const terminal = terminalRef.current;
              if (socket?.readyState === WebSocket.OPEN && terminal) {
                setTakeoverState("pending");
                // Viewer geometry is deliberately held at the Worker's size.
                // Propose the actual visible layout without resizing the
                // observer until the Agent grants the new controller lease.
                const dimensions = fitRef.current?.proposeDimensions();
                socket.send(JSON.stringify({
                  type: "takeControl",
                  cols: dimensions?.cols ?? terminal.cols,
                  rows: dimensions?.rows ?? terminal.rows
                }));
              }
            }}>{takeoverState === "pending" ? t("terminal.takingControl") : t("terminal.takeControl")}</button>
          {takeoverState === "busy" && <span>{t("terminal.controlBusy")}</span>}
          {takeoverState === "failed" && <span>{t("terminal.controlFailed")}</span>}
        </div>
      )}
      {protocolError && (
        <p className="tool-inline-error" role="alert">{t("terminal.protocolMismatch")}</p>
      )}
      {inputError && (
        <p className="tool-inline-error" role="alert">
          {inputError}{" "}
          <button type="button" className="ghost compact"
            aria-label={t("terminal.dismissInputError")}
            onClick={() => setInputError(null)}>×</button>
        </p>
      )}
      <TerminalKeyBar
        connected={connection === "connected" && controlRole === "owner"}
        ctrl={ctrl}
        alt={alt}
        moreOpen={moreKeysOpen}
        onInteractionStart={noteKeybarPress}
        onFocusKeyboard={() => terminalRef.current?.focus()}
        onToggleCtrl={toggleCtrl}
        onToggleAlt={toggleAlt}
        onToggleMore={() => setMoreKeysOpen((open) => !open)}
        onSendKey={sendKey}
        onSendData={sendKeyData}
        onLongInput={() => {
          clearModifiers();
          setInputError(null);
          setLongInputOpen(true);
        }}
        fontSize={fontSize}
        onDecreaseFontSize={() => adjustFontSize(-1)}
        onIncreaseFontSize={() => adjustFontSize(1)}
      />

      {longInputOpen && (
        <LongInputDialog
          connected={connection === "connected" && controlRole === "owner"}
          error={inputError}
          onCancel={() => setLongInputOpen(false)}
          onPaste={(data, submit) => {
            const terminal = terminalRef.current;
            if (
              !terminal ||
              !inputReadyRef.current ||
              socketRef.current?.readyState !== WebSocket.OPEN
            ) return;
            // Reserve room for bracketed-paste delimiters and explicit Enter.
            if (!inputQueueRef.current?.canAccept(utf8InputBytes(data) + 32)) {
              setInputError(t("terminal.inputTooLarge"));
              return;
            }
            clearModifiers();
            terminal.paste(data);
            if (submit) terminal.input("\r", true);
            setLongInputOpen(false);
            terminal.focus();
          }}
        />
      )}
    </section>
  );
}
