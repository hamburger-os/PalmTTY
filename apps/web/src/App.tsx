import { useCallback, useEffect, useState } from "react";
import {
  isActiveSessionState,
  isTerminalSessionState,
  type CreateWorkspaceInput,
  type RuntimeCapabilities,
  type SessionPublic,
  type WorkspacePublic
} from "@palmtty/protocol";
import { Button, Glass, Input, Spinner } from "glisse";
import {
  ApiError,
  authStatus,
  createSession,
  createWorkspace,
  deleteSession,
  deleteWorkspace,
  listSessions,
  listWorkspaces,
  login,
  logout,
  restartSession,
  runtimeCapabilities,
  terminateSession,
  updateWorkspace
} from "./api.js";
import { AppearanceSheet } from "./AppearanceSheet.js";
import { Brand } from "./Brand.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { useI18n } from "./i18n.js";
import { WorkspaceWorkbench } from "./WorkspaceWorkbench.js";
import { WorkspaceDialog } from "./WorkspaceDialog.js";
import { workspaceRuntimeSummary } from "./workspace-runtime-helpers.js";

type AuthState = { enabled: boolean; authenticated: boolean };
type WorkspaceEditor = WorkspacePublic | "new" | null;
type SessionAction =
  | { kind: "start"; session: SessionPublic }
  | { kind: "terminate"; session: SessionPublic }
  | { kind: "clear"; session: SessionPublic }
  | null;

type SessionBusy = { id: string; kind: "start" | "terminate" | "clear" };

const ICON_PROPS = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true
};

const GEAR_ICON = (
  <svg {...ICON_PROPS}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.56V21a2 2 0 1 1-4 0v-.11a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.88.33l-.06.06a2 2 0 1 1-2.82-2.82l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.11a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.33-1.88l-.06-.06a2 2 0 1 1 2.82-2.82l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.33l.06-.06a2 2 0 1 1 2.82 2.82l-.06.06A1.7 1.7 0 0 0 19.4 9v.11a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.49 1z" />
  </svg>
);

const REFRESH_ICON = (
  <svg {...ICON_PROPS}>
    <path d="M20 11a8 8 0 0 0-14-5L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14 5l2-2" />
    <path d="M20 20v-4h-4" />
  </svg>
);

const EDIT_ICON = (
  <svg {...ICON_PROPS}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const PLUS_ICON = (
  <svg {...ICON_PROPS}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

function formatError(
  cause: unknown,
  fallback: string,
  translate: (code: string) => string
): string {
  if (cause instanceof ApiError) {
    const message = translate(cause.code);
    return cause.detail ? `${message} ${cause.detail}` : message;
  }
  if (cause instanceof Error) return translate(cause.message);
  return translate(fallback);
}

export function App() {
  const { t, error: translateError, connections } = useI18n();
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspacePublic[]>([]);
  const [sessions, setSessions] = useState<SessionPublic[]>([]);
  const [activeSession, setActiveSession] = useState<SessionPublic | null>(null);
  const [workspaceEditor, setWorkspaceEditor] = useState<WorkspaceEditor>(null);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [sessionBusy, setSessionBusy] = useState<SessionBusy | null>(null);
  const [creatingWorkspaceId, setCreatingWorkspaceId] = useState<string | null>(null);
  const [sessionAction, setSessionAction] = useState<SessionAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const refreshCatalog = useCallback(async () => {
    const [workspaceResult, sessionResult] = await Promise.all([
      listWorkspaces(), listSessions()
    ]);
    setWorkspaces(workspaceResult.workspaces);
    setSessions(sessionResult.sessions);
  }, []);

  const loadAuthenticatedState = useCallback(async () => {
    void runtimeCapabilities()
      .then((runtime) => {
        setCapabilities(runtime);
      })
      .catch(() => {
        setCapabilities(null);
        setError(translateError("runtime_capabilities_failed"));
      });
    await refreshCatalog();
  }, [refreshCatalog, translateError]);

  useEffect(() => {
    void (async () => {
      try {
        const status = await authStatus();
        setAuth(status);
        if (status.authenticated) await loadAuthenticatedState();
      } catch (cause) {
        setError(formatError(cause, "startup_failed", translateError));
      }
    })();
  }, [loadAuthenticatedState, translateError]);

  useEffect(() => {
    if (!auth?.authenticated || activeSession) return;
    const timer = window.setInterval(
      () => void refreshCatalog().catch(() => undefined),
      3000
    );
    return () => window.clearInterval(timer);
  }, [auth?.authenticated, activeSession, refreshCatalog]);

  if (auth === null) {
    return <ConnectingCard />;
  }

  if (!auth.authenticated) {
    return (
      <Login
        onLogin={async (token) => {
          setError(null);
          try {
            await login(token);
            const status = await authStatus();
            setAuth(status);
            await loadAuthenticatedState();
          } catch (cause) {
            if (
              cause instanceof ApiError &&
              cause.code === "too_many_attempts" &&
              cause.retryAfterSeconds
            ) {
              setError(
                t("errors.too_many_attempts_wait", {
                  seconds: cause.retryAfterSeconds
                })
              );
            } else {
              setError(formatError(cause, "login_failed", translateError));
            }
          }
        }}
        error={error}
      />
    );
  }

  const signOut = async () => {
    setAppearanceOpen(false);
    try {
      await logout();
    } catch (cause) {
      setError(formatError(cause, "logout_failed", translateError));
      return;
    }
    setAuth({ enabled: true, authenticated: false });
    setCapabilities(null);
    setWorkspaces([]);
    setSessions([]);
    setActiveSession(null);
    setWorkspaceEditor(null);
    setSessionAction(null);
    setError(null);
  };

  const sessionsFor = (workspaceId: string) =>
    [...sessions]
      .filter((session) => session.workspaceId === workspaceId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const liveSessionFor = (workspaceId: string) => {
    const live = sessionsFor(workspaceId).filter((session) =>
      isActiveSessionState(session.state)
    );
    return live.find((session) => session.state === "running") ?? live[0];
  };

  const createWorkspaceSession = async (workspace: WorkspacePublic) => {
    if (creatingWorkspaceId !== null) return;
    setCreatingWorkspaceId(workspace.id);
    setError(null);
    try {
      const result = await createSession(workspace.id);
      // Catalog polling pauses while a session is active, so merge the new
      // session locally or the workbench switcher would not list it.
      setSessions((current) => [
        result.session,
        ...current.filter((item) => item.id !== result.session.id)
      ]);
      setActiveSession(result.session);
    } catch (cause) {
      setError(
        formatError(cause, "session_create_failed", translateError)
      );
    } finally {
      setCreatingWorkspaceId(null);
    }
  };

  const startSession = async (session: SessionPublic) => {
    if (!isTerminalSessionState(session.state) || session.state === "stopping") {
      return false;
    }

    setSessionBusy({ id: session.id, kind: "start" });
    setActionError(null);
    try {
      // Restart retires the retained session and returns a replacement with a
      // new id, so the old row is removed and the replacement prepended.
      const result = await restartSession(session.id);
      setSessions((current) => [
        result.session,
        ...current.filter(
          (item) =>
            item.id !== session.id && item.id !== result.session.id
        )
      ]);
      setActiveSession(result.session);
      return true;
    } catch (cause) {
      setActionError(formatError(cause, "session_action_failed", translateError));
      await refreshCatalog().catch(() => undefined);
      return false;
    } finally {
      setSessionBusy(null);
    }
  };

  const stateLabel = (state: SessionPublic["state"]) => {
    switch (state) {
      case "starting": return t("sessions.state.starting");
      case "running": return t("sessions.state.running");
      case "stopping": return t("sessions.state.stopping");
      case "exited": return t("sessions.state.exited");
      case "failed": return t("sessions.state.failed");
    }
  };

  const sessionDetail = (session: SessionPublic) => {
    if (isTerminalSessionState(session.state)) {
      return session.exitCode === undefined
        ? stateLabel(session.state)
        : `${stateLabel(session.state)} · ${t("sessions.exitCode", {
            code: session.exitCode
          })}`;
    }
    return `${stateLabel(session.state)} · ${connections(session.connections)}`;
  };

  const stopSession = async (session: SessionPublic) => {
    if (!isActiveSessionState(session.state) || session.state === "stopping") return false;

    setSessionBusy({ id: session.id, kind: "terminate" });
    setActionError(null);
    try {
      await terminateSession(session.id);
      await refreshCatalog();
      return true;
    } catch (cause) {
      setActionError(formatError(cause, "session_action_failed", translateError));
      return false;
    } finally {
      setSessionBusy(null);
    }
  };

  const clearSession = async (session: SessionPublic) => {
    if (!isTerminalSessionState(session.state)) return false;

    setSessionBusy({ id: session.id, kind: "clear" });
    setActionError(null);
    try {
      await deleteSession(session.id);
      setSessions((current) => current.filter((item) => item.id !== session.id));
      return true;
    } catch (cause) {
      setActionError(formatError(cause, "session_action_failed", translateError));
      return false;
    } finally {
      setSessionBusy(null);
    }
  };

  const closeWorkspaceEditor = () => {
    if (workspaceBusy) return;
    setWorkspaceEditor(null);
    setWorkspaceError(null);
  };

  const saveWorkspace = async (input: CreateWorkspaceInput) => {
    setWorkspaceBusy(true);
    setWorkspaceError(null);
    try {
      if (workspaceEditor === "new") {
        await createWorkspace(input);
      } else if (workspaceEditor) {
        await updateWorkspace(workspaceEditor.id, input);
      }
      await refreshCatalog();
      setWorkspaceEditor(null);
    } catch (cause) {
      setWorkspaceError(
        formatError(cause, "workspace_invalid", translateError)
      );
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const removeWorkspace = async () => {
    if (!workspaceEditor || workspaceEditor === "new") return;
    setWorkspaceBusy(true);
    setWorkspaceError(null);
    try {
      await deleteWorkspace(workspaceEditor.id);
      await refreshCatalog();
      setWorkspaceEditor(null);
    } catch (cause) {
      setWorkspaceError(
        formatError(cause, "workspace_invalid", translateError)
      );
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const workbench = activeSession ? (() => {
    if (!activeSession) return null;
    const activeWorkspace = workspaces.find(
      (workspace) => workspace.id === activeSession.workspaceId
    );
    return (
      <WorkspaceWorkbench
        {...(activeWorkspace ? { workspace: activeWorkspace } : {})}
        activity={{
          kind: "terminal",
          sessionId: activeSession.id,
          onRestart: async () => {
            try {
              const result = await restartSession(activeSession.id);
              setSessions((current) => [
                ...current.filter((session) => session.id !== activeSession.id),
                result.session
              ]);
              setActiveSession(result.session);
              void refreshCatalog().catch(() => undefined);
            } catch (cause) {
              // A response may be lost after the server already changed state.
              // Reconcile the catalog rather than relying on stale client data.
              void refreshCatalog().catch(() => undefined);
              throw new Error(formatError(cause, "session_restart_failed", translateError));
            }
          }
        }}
        activityOptions={[
          ...sessions
            .filter((session) =>
              session.workspaceId === activeSession.workspaceId &&
              (
                isActiveSessionState(session.state) ||
                session.id === activeSession.id
              )
            )
            .map((session) => ({
              value: "terminal:" + session.id,
              label: t("sessions.terminal") + " · " + session.id.slice(0, 6)
            }))
        ]}
        onSwitchActivity={(value) => {
          if (!value.startsWith("terminal:")) return;
          const next = sessions.find((session) => "terminal:" + session.id === value);
          if (next) setActiveSession(next);
        }}
        onOpenSettings={() => setAppearanceOpen(true)}
        onBack={() => {
          setActiveSession(null);
          void refreshCatalog();
        }}
      />
    );
  })() : null;

  const renderWorkspace = (workspace: WorkspacePublic) => {
    const workspaceSessions = sessionsFor(workspace.id);
    const primarySession = liveSessionFor(workspace.id);
    return (
      <Glass
        key={workspace.id}
        className="workspace-row"
        style={{ borderRadius: 20 }}
      >
        <div className="workspace-row-main">
          <div className="workspace-open">
            <span
              className={"status-dot " + (primarySession ? "running" : "idle")}
              aria-hidden="true"
            />
            <span className="workspace-open-copy">
              <strong>{workspace.name}</strong>
              <small>
                {workspaceRuntimeSummary(workspace, {
                  host: t("workspaces.host"),
                  wsl: t("workspaces.wsl"),
                  defaultShell: t("workspaces.defaultShell")
                })}
              </small>
            </span>
          </div>
          <div className="workspace-row-actions">
            <Button
              variant="glass"
              icon={EDIT_ICON}
              aria-label={t("workspaces.edit")}
              title={t("workspaces.edit")}
              onClick={() => {
                setWorkspaceError(null);
                setWorkspaceEditor(workspace);
              }}
            />
            <Button
              variant="filled"
              icon={PLUS_ICON}
              aria-label={t("workspaces.newSession")}
              title={t("workspaces.newSession")}
              disabled={sessionBusy !== null || creatingWorkspaceId !== null}
              onClick={() => void createWorkspaceSession(workspace)}
            >
              <span className="workspace-primary-label">
                {t("workspaces.newSession")}
              </span>
            </Button>
          </div>
        </div>
        {workspaceSessions.length > 0 && (
          <ul className="session-lines">
            {workspaceSessions.map((session) => {
              const active = isActiveSessionState(session.state);
              const busy = sessionBusy?.id === session.id;
              const stopping = session.state === "stopping";
              const busyKind = busy ? sessionBusy.kind : null;
              return (
                <li className="session-line" key={session.id}>
                  <span
                    className={"status-dot " + session.state}
                    aria-hidden="true"
                  />
                  <span className="session-line-text">
                    {t("sessions.terminal")} · {sessionDetail(session)}
                  </span>
                  <div className="session-line-actions">
                    {active ? (
                      <>
                        <Button
                          size="sm"
                          variant="glass"
                          disabled={sessionBusy !== null || stopping}
                          onClick={() => setActiveSession(session)}
                        >
                          {t("sessions.enter")}
                        </Button>
                        <Button
                          size="sm"
                          variant="glass"
                          destructive
                          disabled={sessionBusy !== null || stopping}
                          onClick={() => {
                            setActionError(null);
                            setSessionAction({ kind: "terminate", session });
                          }}
                        >
                          {busyKind === "terminate"
                            ? t("sessions.terminating")
                            : t("sessions.terminate")}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="glass"
                          disabled={sessionBusy !== null}
                          onClick={() => {
                            setActionError(null);
                            setSessionAction({ kind: "start", session });
                          }}
                        >
                          {t("sessions.start")}
                        </Button>
                        <Button
                          size="sm"
                          variant="glass"
                          destructive
                          disabled={sessionBusy !== null}
                          onClick={() => {
                            setActionError(null);
                            setSessionAction({ kind: "clear", session });
                          }}
                        >
                          {busyKind === "clear"
                            ? t("sessions.clearing")
                            : t("sessions.clear")}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Glass>
    );
  };

  return (
    <>
      {workbench}
      {!workbench && (
        <main className="app-shell">
          <Glass className="topbar">
            <Brand />
            <Button
              variant="glass"
              icon={GEAR_ICON}
              aria-label={t("appearance.open")}
              onClick={() => setAppearanceOpen(true)}
            />
          </Glass>

          {error && <div className="error-banner" role="alert">{error}</div>}

          <section className="workspaces-section" aria-labelledby="workspaces-heading">
            <div className="section-heading">
              <div className="section-title">
                <h2 id="workspaces-heading">{t("workspaces.title")}</h2>
                <span>{workspaces.length}</span>
              </div>
              <div className="workspaces-actions">
                <Button
                  variant="glass"
                  size="sm"
                  icon={REFRESH_ICON}
                  aria-label={t("sessions.refresh")}
                  onClick={() => void refreshCatalog().catch(() => undefined)}
                />
                <Button
                  variant="filled"
                  size="sm"
                  onClick={() => {
                    setWorkspaceError(null);
                    setWorkspaceEditor("new");
                  }}
                >
                  + {t("workspaces.add")}
                </Button>
              </div>
            </div>

            {workspaces.length === 0 ? (
              <div className="empty workspace-empty pane-surface">
                {t("workspaces.empty")}
              </div>
            ) : (
              <div className="workspace-list">
                {workspaces.map(renderWorkspace)}
              </div>
            )}
          </section>

          {workspaceEditor && (
            <WorkspaceDialog
              capabilities={capabilities}
              {...(workspaceEditor === "new"
                ? {}
                : { workspace: workspaceEditor, onDelete: removeWorkspace })}
              busy={workspaceBusy}
              error={workspaceError}
              onClose={closeWorkspaceEditor}
              onSave={saveWorkspace}
            />
          )}

          {sessionAction && (
            <ConfirmDialog
              title={sessionAction.kind === "start"
                ? t("sessions.startTitle")
                : sessionAction.kind === "terminate"
                  ? t("sessions.terminateTitle")
                  : t("sessions.clearTitle")}
              message={sessionAction.kind === "start"
                ? t("sessions.startConfirm")
                : sessionAction.kind === "terminate"
                  ? t("sessions.terminateConfirm", {
                      count: sessionAction.session.connections
                    })
                  : t("sessions.clearConfirm")}
              confirmLabel={sessionAction.kind === "start"
                ? t("sessions.start")
                : sessionAction.kind === "terminate"
                  ? t("sessions.terminate")
                  : t("sessions.clear")}
              danger
              busy={sessionBusy?.id === sessionAction.session.id}
              error={actionError}
              onCancel={() => setSessionAction(null)}
              onConfirm={() => {
                const action = sessionAction;
                void (async () => {
                  const success = action.kind === "start"
                    ? await startSession(action.session)
                    : action.kind === "terminate"
                      ? await stopSession(action.session)
                      : await clearSession(action.session);
                  if (success) setSessionAction(null);
                })();
              }}
            />
          )}
        </main>
      )}

      {appearanceOpen && (
        <AppearanceSheet
          open
          onOpenChange={(next) => {
            if (!next) setAppearanceOpen(false);
          }}
          signedIn={auth.enabled}
          onSignOut={signOut}
        />
      )}
    </>
  );
}

function ConnectingCard() {
  const { t } = useI18n();
  return (
    <main className="center-card">
      <Glass className="login-card" style={{ borderRadius: 28, padding: 26 }}>
        <Brand hero />
        <p className="login-status">
          <Spinner size="sm" aria-hidden="true" />
          <span>{t("auth.connecting")}</span>
        </p>
      </Glass>
    </main>
  );
}

function Login({
  onLogin,
  error
}: {
  onLogin: (token: string) => Promise<void>;
  error: string | null;
}) {
  const { t } = useI18n();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <main className="center-card">
      <Glass className="login-card" style={{ borderRadius: 28, padding: 26 }}>
        <Brand hero />
        <p className="login-description">{t("auth.description")}</p>
        <form
          className="login-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || token.length === 0) return;
            setBusy(true);
            void onLogin(token).finally(() => setBusy(false));
          }}
        >
          <Input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={token}
            onValueChange={setToken}
            aria-label={t("auth.token")}
            placeholder={t("auth.token")}
          />
          <Button
            variant="filled"
            type="submit"
            loading={busy}
            disabled={busy || token.length === 0}
          >
            {busy ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
        </form>
        {error && <div className="error-banner" role="alert">{error}</div>}
      </Glass>
    </main>
  );
}
