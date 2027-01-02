// components/shared/TimesheetSwitcher.tsx — the NEC / Artisan switcher shown at the top of both
// timesheet pages. NEC and Artisan timesheets are one module ("Timesheets") with two registers;
// this switch is how you move between them. Plain anchors on purpose: the artisan page warns on
// unsaved work via beforeunload, which only a full navigation triggers.
import { cn } from '@/components/ui-system';

export function TimesheetSwitcher({ active }: { active: 'nec' | 'artisan' }) {
  const item = (value: 'nec' | 'artisan', href: string, label: string) => (
    <a
      key={value}
      href={href}
      aria-current={active === value ? 'page' : undefined}
      className={cn(
        'focus-ring touch-target relative inline-flex h-8 items-center rounded-sm px-3 font-sans text-label font-medium transition-colors duration-[var(--mo-duration-base)]',
        active === value ? 'bg-action text-action-ink' : 'text-ink-muted hover:bg-surface-interactive hover:text-ink',
      )}
    >
      {label}
    </a>
  );
  return (
    <nav aria-label="Timesheets" className="inline-flex max-w-full flex-wrap gap-0.5 rounded-control bg-surface-muted p-0.5">
      {item('nec', '/timesheets', 'NEC')}
      {item('artisan', '/artisan-timesheets', 'Artisan')}
    </nav>
  );
}
