import { useId } from 'react';

export default function TextField({ label, hint, error, action, ...props }) {
  const id = useId();
  const descriptions = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  const input = (
    <input
      {...props}
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={descriptions || undefined}
      className="min-h-11 w-full min-w-0 rounded-control border border-control bg-surface px-3 py-2 placeholder:text-muted aria-invalid:border-danger disabled:bg-canvas"
    />
  );

  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      {action ? <div className="flex gap-2">{input}{action}</div> : input}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
