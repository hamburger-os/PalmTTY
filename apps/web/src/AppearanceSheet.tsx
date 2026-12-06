import { useState } from "react";
import { Button, SegmentedControl, Select, Sheet } from "glisse";
import { useI18n, type Locale } from "./i18n.js";
import {
  useTheme,
  type Appearance,
  type RenderMode
} from "./theme.js";
import {
  MAX_TERMINAL_FONT_SIZE,
  MIN_TERMINAL_FONT_SIZE,
  readTerminalFontSize,
  writeTerminalFontSize
} from "./terminal-preferences.js";

/** Lets a mounted terminal refit without this component reaching into it. */
const TERMINAL_FONT_SIZE_EVENT = "palmtty:terminal-font-size";

function notifyTerminalFontSize(size: number): void {
  window.dispatchEvent(
    new CustomEvent<number>(TERMINAL_FONT_SIZE_EVENT, { detail: size })
  );
}

export function AppearanceSheet({
  open,
  onOpenChange,
  signedIn,
  onSignOut
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  signedIn: boolean;
  onSignOut(): void | Promise<void>;
}) {
  const { t, locale, setLocale } = useI18n();
  const {
    appearance,
    setAppearance,
    renderMode,
    setRenderMode
  } = useTheme();
  const [fontSize, setFontSize] = useState(
    () => readTerminalFontSize(window.localStorage)
  );

  const changeFontSize = (delta: number) => {
    const next = Math.min(
      MAX_TERMINAL_FONT_SIZE,
      Math.max(MIN_TERMINAL_FONT_SIZE, fontSize + delta)
    );
    if (next === fontSize) return;
    setFontSize(next);
    writeTerminalFontSize(window.localStorage, next);
    notifyTerminalFontSize(next);
  };

  return (
    <Sheet
      className="appearance-sheet"
      open={open}
      onOpenChange={onOpenChange}
      title={t("appearance.title")}
      closeButton
    >
      <div className="appearance-sheet-body">
        <section className="appearance-field">
          <h3 className="appearance-label">{t("appearance.appearance")}</h3>
          <SegmentedControl
            aria-label={t("appearance.appearance")}
            items={[
              { value: "light", label: t("appearance.light") },
              { value: "dark", label: t("appearance.dark") },
              { value: "system", label: t("appearance.system") }
            ]}
            value={appearance}
            onValueChange={(value) => setAppearance(value as Appearance)}
          />
        </section>

        <section className="appearance-field">
          <h3 className="appearance-label">{t("appearance.motion")}</h3>
          <SegmentedControl
            aria-label={t("appearance.motion")}
            items={[
              { value: "auto", label: t("appearance.renderAuto") },
              { value: "full", label: t("appearance.renderFull") },
              { value: "reduced", label: t("appearance.renderReduced") }
            ]}
            value={renderMode}
            onValueChange={(value) => setRenderMode(value as RenderMode)}
          />
        </section>

        <section className="appearance-field">
          <h3 className="appearance-label">{t("appearance.terminalText")}</h3>
          <div className="appearance-font-row">
            <Button
              variant="glass"
              aria-label={t("terminal.fontSmaller")}
              title={t("terminal.fontSmaller")}
              disabled={fontSize <= MIN_TERMINAL_FONT_SIZE}
              onClick={() => changeFontSize(-1)}
            >
              A−
            </Button>
            <span className="appearance-font-value" aria-live="polite">
              {t("appearance.fontSizeValue", { size: fontSize })}
            </span>
            <Button
              variant="glass"
              aria-label={t("terminal.fontLarger")}
              title={t("terminal.fontLarger")}
              disabled={fontSize >= MAX_TERMINAL_FONT_SIZE}
              onClick={() => changeFontSize(1)}
            >
              A+
            </Button>
          </div>
        </section>

        <section className="appearance-field">
          <h3 className="appearance-label">{t("app.language")}</h3>
          <Select
            aria-label={t("app.language")}
            items={[
              { value: "zh-CN", label: "中文" },
              { value: "en", label: "English" }
            ]}
            value={locale}
            onValueChange={(value) => setLocale(value as Locale)}
          />
        </section>

        {signedIn && (
          <div className="appearance-signout">
            <Button
              destructive
              onClick={() => {
                void onSignOut();
              }}
            >
              {t("auth.signOut")}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
