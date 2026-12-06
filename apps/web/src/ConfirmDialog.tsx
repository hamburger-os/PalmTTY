import { Button, Dialog } from "glisse";
import { useI18n } from "./i18n.js";

type Props = {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onCancel(): void;
  onConfirm(): void;
};

/**
 * Binary confirmation on glisse glass.
 *
 * The safe action (cancel) stays first, so the dialog opens with focus on it;
 * a busy confirmation cannot be dismissed and keeps its local error visible.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = false,
  busy = false,
  error = null,
  onCancel,
  onConfirm
}: Props) {
  const { t } = useI18n();

  return (
    <Dialog
      open
      className="confirm-dialog"
      dismissible={!busy}
      title={title}
      description={message}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
      actions={
        <>
          <Button type="button" disabled={busy} onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="filled"
            destructive={danger}
            loading={busy}
            onClick={onConfirm}
          >
            {confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      {error && <p className="tool-inline-error" role="alert">{error}</p>}
    </Dialog>
  );
}
