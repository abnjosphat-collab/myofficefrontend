// components/app-shell/ShellTopBar.tsx — the one top bar: brand with today's date beside it,
// then notifications, settings and the account. Search lives at the top of the sidebar.
// No theme / icon-style / design switches.
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconButton, TopBar } from '@/components/ui-system';
import { formatFullDate, formatTime } from '@/lib/format';
import { AccountMenu } from './AccountMenu';
import { ShellNotifications } from './ShellNotifications';

/** Today, beside the brand (owner, 2 Jan 2027): the date is shell truth, not Home-page meta. */
function ShellClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(id); }, []);
  // The server and the browser disagree on "now"; the text is correct once the browser renders it.
  return (
    <time suppressHydrationWarning dateTime={now.toISOString()} className="hidden font-sans text-caption text-ink-muted sm:inline">
      {formatFullDate(now)}, {formatTime(now)}
    </time>
  );
}

export function ShellTopBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <TopBar
      start={(
        <span className="flex items-baseline gap-2.5">
          <Link href="/" className="focus-ring rounded-control px-1 py-0.5 font-sans text-title font-medium tracking-tight text-ink">MyOffice</Link>
          <ShellClock />
        </span>
      )}
      end={(
        <>
          <ShellNotifications />
          <IconButton icon="settings" label="Settings" variant="shell" size="shell" onClick={onOpenSettings} />
          <AccountMenu />
        </>
      )}
    />
  );
}
