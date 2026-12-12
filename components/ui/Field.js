export default function Field({ label, hint, error, id, className = "", ...props }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="mt-1.5 min-h-12 w-full rounded-xl border border-primary/20 bg-white px-4 py-2.5 text-ink shadow-sm outline-none transition placeholder:text-ink/40 hover:border-primary/40 focus:border-primary focus:ring-4 focus:ring-primary/10"
        {...props}
      />
      {hint && !error ? <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink/55">{hint}</p> : null}
      {error ? <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-error">{error}</p> : null}
    </div>
  );
}
