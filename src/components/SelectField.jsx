import { useId } from 'react';

export default function SelectField({ label, error, required = true, children, ...props }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <select {...props} id={id} required={required} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-11 w-full rounded-control border border-control bg-surface px-3 py-2 aria-invalid:border-danger">
        {children}
      </select>
      {error && <p id={`${id}-error`} className="text-sm text-danger">{error}</p>}
    </div>
  );
}
