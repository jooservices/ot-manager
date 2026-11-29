import { type ReactNode, useState } from "react";
import { Alert, Backdrop, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Snackbar, Stack, Typography } from "@mui/material";

/** The waiting layer: shown while a long action runs. */
export function Waiting({ text }: { text: string }) {
  return (
    <Backdrop open={text !== ""} sx={{ zIndex: (t) => t.zIndex.modal + 10, flexDirection: "column", gap: 4 }} role="status" aria-live="polite">
      <CircularProgress />
      <Typography>{text}</Typography>
    </Backdrop>
  );
}

/** A short message at the bottom, gone after a few seconds. */
export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <Snackbar open={message !== ""} autoHideDuration={4000} onClose={onClose} message={message} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
  );
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks before something that cannot be undone. */
export function Confirm({ title, children, confirm, danger, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Typography component="div">{children}</Typography>
      </DialogContent>
      <DialogActions sx={{ p: 4 }}>
        <Button onClick={onClose}>Hủy</Button>
        <Button variant="contained" color={danger ? "error" : "primary"} onClick={onConfirm}>
          {confirm}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface FormProps {
  title: string;
  submit: string;
  children: ReactNode;
  /** Returns an error message, or "" when it worked (the dialog then closes). */
  onSubmit: () => Promise<string>;
  onClose: () => void;
  wide?: boolean;
}

/** A dialog with fields: it stays open and shows the server's message when saving fails. */
export function FormDialog({ title, submit, children, onSubmit, onClose, wide }: FormProps) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const message = await onSubmit();
    setSaving(false);
    if (message) setError(message);
    else onClose();
  };
  return (
    <Dialog open onClose={onClose} maxWidth={wide ? "md" : "xs"} fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 2 }}>
          {children}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 4 }}>
        <Button onClick={onClose}>Hủy</Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {submit}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface NoticeProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}

/** A dialog that only informs. */
export function Notice({ title, children, onClose, wide }: NoticeProps) {
  return (
    <Dialog open onClose={onClose} maxWidth={wide ? "md" : "sm"} fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>{children}</DialogContent>
      <DialogActions sx={{ p: 4 }}>
        <Button variant="contained" onClick={onClose}>
          Đóng
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** A short list of messages, at most `max`, with how many more there are. */
export function Messages({ items, severity, title, max = 8 }: { items: string[]; severity: "error" | "warning"; title: string; max?: number }) {
  if (items.length === 0) return null;
  return (
    <Alert severity={severity} sx={{ mt: 3 }}>
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        {title} ({items.length})
      </Typography>
      <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
        {items.slice(0, max).map((m) => (
          <li key={m}>{m}</li>
        ))}
        {items.length > max && <li>…và {items.length - max} mục khác</li>}
      </ul>
    </Alert>
  );
}
