const variants = {
  primary: 'border-accent-fill bg-accent-fill text-on-accent enabled:hover:bg-accent-hover',
  secondary: 'border-control bg-surface text-ink enabled:hover:bg-accent-tint',
  danger: 'border-danger bg-surface text-danger aria-disabled:cursor-wait aria-disabled:opacity-75 enabled:hover:bg-danger/10',
};

export default function Button({ children, type = 'button', variant = 'primary', pendingLabel, disabled, ...props }) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || Boolean(pendingLabel)}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-control border px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:border-divider disabled:bg-canvas disabled:text-muted ${variants[variant]}`}
    >
      {pendingLabel || children}
    </button>
  );
}
