import { useEffect, useId, useRef } from 'react';
import Button from './Button.jsx';
import FormFeedback from './FormFeedback.jsx';
import { dialogPanel } from './styles.js';

/** A modal confirmation. The parent owns `open`; Escape and Cancel call `onCancel`, which should clear it. */
export default function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = 'Cancel', pendingLabel, variant = 'primary', pending, error, onConfirm, onCancel }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const id = useId();

  useEffect(() => {
    if (open && !dialog.current.open) {
      dialog.current.showModal();
      cancel.current.focus();
    } else if (!open && dialog.current.open) {
      dialog.current.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      className={dialogPanel}
    >
      <h2 id={`${id}-title`} className="text-section font-semibold">{title}</h2>
      <div id={`${id}-description`} aria-live="polite" className="mt-3 wrap-anywhere text-muted">{children}</div>
      <form onSubmit={(event) => { event.preventDefault(); onConfirm(); }} aria-busy={pending}>
        <FormFeedback error={open ? error : undefined} pending={open && pending ? pendingLabel : undefined} />
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button ref={cancel} variant="secondary" disabled={pending} onClick={onCancel}>{cancelLabel}</Button>
          <Button type="submit" variant={variant} disabled={pending}>{confirmLabel}</Button>
        </div>
      </form>
    </dialog>
  );
}
