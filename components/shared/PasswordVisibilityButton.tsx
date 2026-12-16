'use client';

/** The Show/Hide toggle inside a password field — one behaviour, one style, every password input. */
export function PasswordVisibilityButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={onToggle}
      className="focus-ring absolute inset-y-0 right-0 rounded-control px-3 font-sans text-caption font-medium text-ink-muted hover:text-ink"
    >
      {shown ? 'Hide' : 'Show'}
    </button>
  );
}
