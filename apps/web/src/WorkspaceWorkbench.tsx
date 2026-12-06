import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WorkspacePublic } from "@palmtty/protocol";
import { Button, Glass, Sheet } from "glisse";
import { ArtifactsPane } from "./ArtifactsPane.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { FilesPane } from "./FilesPane.js";
import { GitPane } from "./GitPane.js";
import { useI18n } from "./i18n.js";
import { TerminalView, type ConnectionState, type TerminalInsertRequest } from "./TerminalView.js";
import type { TouchInputMode } from "./terminal-input-router.js";
import { workbenchVisualViewportFrame } from "./visual-viewport.js";

export type WorkbenchActivity = {
  kind: "terminal";
  sessionId: string;
  onRestart(): Promise<void>;
};
type WorkbenchPane = "terminal" | "git" | "files" | "artifacts";
export type WorkbenchActivityOption = { value: string; label: string };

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

const PANE_ICONS: Record<WorkbenchPane, React.ReactElement> = {
  terminal: (
    <svg {...ICON_PROPS}>
      <path d="m5 8 4 4-4 4" />
      <path d="M13 16h6" />
    </svg>
  ),
  git: (
    <svg {...ICON_PROPS}>
      <circle cx="6" cy="6" r="2.4" />
      <circle cx="6" cy="18" r="2.4" />
      <circle cx="18" cy="8" r="2.4" />
      <path d="M6 8.4v7.2" />
      <path d="M18 10.4c0 3.2-3.2 3.6-6 3.8" />
    </svg>
  ),
  files: (
    <svg {...ICON_PROPS}>
      <path d="M4 7.5A2 2 0 0 1 6 5.5h3.6l2 2.2H18a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
    </svg>
  ),
  artifacts: (
    <svg {...ICON_PROPS}>
      <path d="M16.5 7.5 9 15a3 3 0 1 0 4.2 4.2l7.6-7.6a5 5 0 0 0-7.1-7.1L6 12.2a7 7 0 0 0 9.9 9.9" />
    </svg>
  )
};

const CHEVRON_ICON = (
  <svg {...ICON_PROPS} width={14} height={14}>
    <path d="m7 10 5 5 5-5" />
  </svg>
);

export function WorkspaceWorkbench({
  workspace,
  activity,
  activityOptions,
  onSwitchActivity,
  onOpenSettings,
  onBack
}: {
  workspace?: WorkspacePublic;
  activity: WorkbenchActivity;
  activityOptions: WorkbenchActivityOption[];
  onSwitchActivity(value: string): void;
  onOpenSettings(): void;
  onBack(): void;
}) {
  const { t } = useI18n();
  const [pane, setPane] = useState<WorkbenchPane>("terminal");
  const [touchMode, setTouchMode] = useState<TouchInputMode>(() =>
    window.matchMedia("(pointer: coarse)").matches ? "browse" : "interact"
  );
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [terminalConnection, setTerminalConnection] = useState<ConnectionState>("connecting");
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const [gitWritesEnabled, setGitWritesEnabled] = useState(false);
  const [gitHistoryPath, setGitHistoryPath] = useState<string>();
  const [terminalInsert, setTerminalInsert] = useState<TerminalInsertRequest>();
  const terminalInsertSequence = useRef(0);
  const workbenchRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setPane("terminal");
    setSwitcherOpen(false);
  }, [activity.sessionId]);

  const terminalConnectionChanged = useCallback((next: ConnectionState) => {
    setTerminalConnection(next);
  }, []);

  useLayoutEffect(() => {
    const element = workbenchRef.current;
    const visualViewport = window.visualViewport;
    if (!element || !visualViewport) return;

    let animationFrame: number | undefined;

    const clearVisualViewportFrame = () => {
      element.classList.remove("has-visual-viewport-frame");
      for (const property of [
        "--workbench-visual-top",
        "--workbench-visual-left",
        "--workbench-visual-width",
        "--workbench-visual-height"
      ]) {
        element.style.removeProperty(property);
      }
    };

    const syncVisualViewportFrame = () => {
      animationFrame = undefined;
      const frame = workbenchVisualViewportFrame(visualViewport);
      if (!frame) {
        clearVisualViewportFrame();
        return;
      }
      element.style.setProperty("--workbench-visual-top", `${frame.top}px`);
      element.style.setProperty("--workbench-visual-left", `${frame.left}px`);
      element.style.setProperty("--workbench-visual-width", `${frame.width}px`);
      element.style.setProperty("--workbench-visual-height", `${frame.height}px`);
      element.classList.add("has-visual-viewport-frame");
    };

    const scheduleVisualViewportSync = () => {
      if (animationFrame !== undefined) return;
      animationFrame = window.requestAnimationFrame(syncVisualViewportFrame);
    };

    syncVisualViewportFrame();
    visualViewport.addEventListener("resize", scheduleVisualViewportSync);
    visualViewport.addEventListener("scroll", scheduleVisualViewportSync);
    window.addEventListener("resize", scheduleVisualViewportSync);

    return () => {
      if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame);
      visualViewport.removeEventListener("resize", scheduleVisualViewportSync);
      visualViewport.removeEventListener("scroll", scheduleVisualViewportSync);
      window.removeEventListener("resize", scheduleVisualViewportSync);
      clearVisualViewportFrame();
    };
  }, []);

  const tabs: WorkbenchPane[] = [
    "terminal", ...(workspace ? (["git", "files"] as const) : []), "artifacts"
  ];
  const showFileHistory = (path: string) => {
    if (!workspace) return;
    setGitHistoryPath(path);
    setPane("git");
  };
  const insertArtifactPath = (artifactPath: string) => {
    terminalInsertSequence.current += 1;
    setTerminalInsert({ id: terminalInsertSequence.current, text: artifactPath + " " });
    setPane("terminal");
  };
  const canSwitchActivity = activityOptions.length > 1;

  return (
    <main ref={workbenchRef} className="workbench-page is-terminal">
      <Glass className="workbench-header">
        <button
          type="button"
          className="workbench-back"
          aria-label={t("workbench.back")}
          onClick={onBack}
          disabled={restarting}
        >
          <svg {...ICON_PROPS} width={20} height={20}>
            <path d="m14 6-6 6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="workbench-title"
          onClick={() => canSwitchActivity && setSwitcherOpen(true)}
          aria-haspopup={canSwitchActivity ? "dialog" : undefined}
          aria-expanded={canSwitchActivity ? switcherOpen : undefined}
          disabled={!canSwitchActivity}
        >
          <strong>{workspace?.name ?? t("workbench.session")}</strong>
          {canSwitchActivity && <span className="workbench-title-chevron">{CHEVRON_ICON}</span>}
        </button>
        <nav className="workbench-tabs" role="tablist" aria-label={t("workbench.views")}>
          {tabs.map((item) => (
            <button
              type="button"
              role="tab"
              key={item}
              className={"workbench-tab" + (pane === item ? " selected" : "")}
              aria-selected={pane === item}
              aria-label={t(`workbench.${item}`)}
              title={t(`workbench.${item}`)}
              onClick={() => {
                if (item === "git") setGitHistoryPath(undefined);
                setPane(item);
              }}
            >
              {PANE_ICONS[item]}
            </button>
          ))}
        </nav>
        <div className="workbench-actions">
          {restartError && <span className="workbench-error" title={restartError}>{restartError}</span>}
          <Button
            variant="glass"
            icon={
              <svg {...ICON_PROPS} width={18} height={18}>
                <circle cx="12" cy="12" r="1.4" />
                <circle cx="12" cy="5.5" r="1.4" />
                <circle cx="12" cy="18.5" r="1.4" />
              </svg>
            }
            aria-label={t("workbench.more")}
            onClick={() => setOverflowOpen(true)}
          />
          <span className={`connection ${terminalConnection}`}>
            <span className="connection-dot" aria-hidden="true" />
            <span className="sr-only">{t(`terminal.connection.${terminalConnection}`)}</span>
          </span>
        </div>
      </Glass>
      <Sheet
        open={overflowOpen}
        onOpenChange={setOverflowOpen}
        title={t("workbench.more")}
        closeButton
      >
        <div className="workbench-action-list">
          <Button
            variant="glass"
            disabled={restarting || terminalConnection === "stopping"}
            onClick={() => {
              setOverflowOpen(false);
              setRestartConfirmOpen(true);
            }}
          >
            {t("terminal.restart")}
          </Button>
          <Button
            variant="glass"
            onClick={() => {
              setOverflowOpen(false);
              setTouchMode((mode) => (mode === "browse" ? "interact" : "browse"));
            }}
          >
            {t("terminal.touchModeLabel", {
              mode: t(touchMode === "browse" ? "terminal.touchBrowse" : "terminal.touchInteract")
            })}
          </Button>
          <Button
            variant="glass"
            onClick={() => {
              setOverflowOpen(false);
              onOpenSettings();
            }}
          >
            {t("appearance.open")}
          </Button>
        </div>
      </Sheet>
      <div className="workbench-content">
        <div className={`workbench-pane${pane === "terminal" ? " is-active" : ""}`}>
          <TerminalView key={activity.sessionId} sessionId={activity.sessionId}
            active={pane === "terminal"} insertRequest={terminalInsert}
            touchMode={touchMode}
            onConnectionChange={terminalConnectionChanged}/>
        </div>
        {workspace && pane === "git" && (
          <div className="workbench-pane is-active">
            <GitPane workspaceId={workspace.id} writesEnabled={gitWritesEnabled}
              onEnableWrites={() => setGitWritesEnabled(true)}
              {...(gitHistoryPath ? { initialHistoryPath: gitHistoryPath } : {})}/>
          </div>
        )}
        {workspace && pane === "files" && (
          <div className="workbench-pane is-active">
            <FilesPane workspaceId={workspace.id} onShowHistory={showFileHistory}/>
          </div>
        )}
        {pane === "artifacts" && (
          <div className="workbench-pane is-active">
            <ArtifactsPane sessionId={activity.sessionId}
              canUpload={terminalConnection === "connected"} canInsert={terminalConnection === "connected"}
              onInsertPath={insertArtifactPath}/>
          </div>
        )}
      </div>
      {canSwitchActivity && (
        <Sheet
          open={switcherOpen}
          onOpenChange={setSwitcherOpen}
          title={t("workbench.activitySwitcher")}
          closeButton
        >
          <div className="activity-switcher-list">
            {activityOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={"activity-switcher-row" + (option.value === "terminal:" + activity.sessionId ? " selected" : "")}
                onClick={() => {
                  setSwitcherOpen(false);
                  onSwitchActivity(option.value);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {restartConfirmOpen && (
        <ConfirmDialog title={t("terminal.restartTitle")} message={t("terminal.restartConfirm")}
          confirmLabel={t("terminal.restart")} busy={restarting}
          onCancel={() => setRestartConfirmOpen(false)}
          onConfirm={() => {
            setRestartConfirmOpen(false);
            setRestarting(true);
            setRestartError(null);
            void activity.onRestart()
              .catch((cause: unknown) => setRestartError(
                cause instanceof Error ? cause.message : t("errors.session_restart_failed")
              ))
              .finally(() => setRestarting(false));
          }}/>
      )}
    </main>
  );
}
