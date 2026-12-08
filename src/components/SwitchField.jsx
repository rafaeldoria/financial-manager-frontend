/** A native checkbox exposed as a switch: it applies immediately to the control it labels and works with Space. */
export default function SwitchField({ label, ...props }) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input {...props} type="checkbox" role="switch" className="peer sr-only" />
      <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full border border-control bg-canvas after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-ink after:transition-transform peer-checked:border-accent-fill peer-checked:bg-accent-fill peer-checked:after:translate-x-5 peer-checked:after:bg-on-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
      {label}
    </label>
  );
}
