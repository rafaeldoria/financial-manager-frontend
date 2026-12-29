import { useEffect, useId, useRef } from 'react';
import Button from './Button.jsx';
import FormFeedback from './FormFeedback.jsx';
import { dialogPanel } from './styles.js';

/**
 * A modal confirmation. The parent owns `open`; Escape and Cancel call `onCancel`, which should clear it.
 * Cancel takes the focus on opening, unless `initialFocus` names another element.
 */
export default function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = 'Cancel', pendingLabel, variant = 'primary', pending, error, confirmDisabled, initialFocus, onConfirm, onCancel }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const id = useId();

  useEffect(() => {
    if (open && !dialog.current.open) {
      dialog.current.showModal();
      (initialFocus?.current ?? cancel.current).focus();
    } else if (!open && dialog.current.open) {
      dialog.current.close();
    }
  }, [open, initialFocus]);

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
          <Button type="submit" variant={variant} disabled={pending || confirmDisabled}>{confirmLabel}</Button>
        </div>
      </form>
    </dialog>
  );
}
