import { useId } from 'react';

export default function CheckboxField({ label, hint, ...props }) {
  const id = useId();

  return (
    <div className="flex min-h-11 items-start gap-3">
      <input {...props} id={id} type="checkbox" aria-describedby={hint ? `${id}-hint` : undefined} className="mt-3 size-5 shrink-0 accent-accent-fill" />
      <label htmlFor={id} className="py-2 text-sm font-semibold">
        {label}
        {hint && <span id={`${id}-hint`} className="block font-normal text-muted">{hint}</span>}
      </label>
    </div>
  );
}
