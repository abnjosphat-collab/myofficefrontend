// components/app-shell/ShellSettings.test.tsx — the Look switch (light or
// black-and-white dark) renders in app Settings only for trial-flagged profiles
// (permissions.features has 'appearance_themes'), and never in Tools settings,
// which keeps its sage floor. Also: the Account/Security/Admin sections render
// for the right accounts, the Motion choice is present, and the old dead
// "Start sections expanded" control is gone.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({
  features: [] as string[],
  signedIn: false,
  admin: false,
  designation: null as string | null,
  signableLevels: null as number[] | null,
}));

const pushState = vi.hoisted(() => ({ value: null as null | { supported: boolean; permission: string; subscribed: boolean } }));
const enablePushMock = vi.hoisted(() => vi.fn());
const disablePushMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/pushNotify', () => ({
  getPushState: async () => pushState.value ?? { supported: false, permission: 'unsupported', subscribed: false },
  enablePush: (...args: unknown[]) => enablePushMock(...args),
  disablePush: (...args: unknown[]) => disablePushMock(...args),
}));

const savedTargets = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportTargets', () => ({
  REPORT_TARGET_FIELDS: [
    { key: 'breakdownsPerMonth', label: 'Breakdowns per month', hint: '' },
    { key: 'mttrHours', label: 'Mean time to repair (hours)', hint: '' },
    { key: 'workOrderCompletionPct', label: 'Work order completion (%)', hint: '' },
    { key: 'recoveryPct', label: 'Recovery (%)', hint: '' },
    { key: 'tonnesPerDay', label: 'Tonnes per day', hint: '' },
  ],
  refreshReportTargets: async () => ({ breakdownsPerMonth: 20, mttrHours: 4, workOrderCompletionPct: 90, recoveryPct: 92, tonnesPerDay: 1900 }),
  saveReportTargets: (...args: unknown[]) => savedTargets(...args),
}));
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: authState.signedIn ? { id: 'u1', email: 'tester@example.com' } : null,
    profile: {
      id: 'u1', email: 'tester@example.com', full_name: 'Test User', avatar_url: null,
      role: authState.admin ? 'admin' : 'user', is_active: true,
      permissions: { features: authState.features },
    },
    refreshProfile: async () => {},
    isAtLeast: (role: string) => authState.admin && role === 'admin',
    scope: null,
    department: null,
    modules: null,
    designation: authState.designation,
    signableLevels: authState.signableLevels,
  }),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { updateUser: async () => ({ error: null }) },
    from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
  },
}));
vi.mock('./mfa-ui', () => ({ SecurityPanel: () => <p>Two-factor panel</p> }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: () => {} }),
}));

import { AppearanceProvider, ConfirmProvider } from '@/components/ui-system';
import { ShellSettings } from './ShellSettings';
import { DEFAULT_OPTIONS, ToolsCustomize } from '@/app/tools/ToolsCustomize';

function renderSettings() {
  return render(
    <AppearanceProvider>
      <ConfirmProvider>
        <ShellSettings
          open
          onOpenChange={() => {}}
          sidebarCollapsed={false}
          onSidebarCollapsedChange={() => {}}
          onResetCustomizations={() => {}}
        />
      </ConfirmProvider>
    </AppearanceProvider>,
  );
}

describe('ShellSettings appearance gating', () => {
  it('hides the Look switch for unflagged profiles', () => {
    authState.features = [];
    renderSettings();
    expect(screen.queryByRole('combobox', { name: 'Look' })).not.toBeInTheDocument();
    // The shared controls stay: typeface, text size, hints.
    expect(screen.getByText('Typeface')).toBeInTheDocument();
  });

  it('shows the Look switch for trial-flagged profiles', () => {
    authState.features = ['appearance_themes'];
    renderSettings();
    expect(screen.getByRole('combobox', { name: 'Look' })).toBeInTheDocument();
  });

  it('ignores other flags', () => {
    authState.features = ['something-else'];
    renderSettings();
    expect(screen.queryByRole('combobox', { name: 'Look' })).not.toBeInTheDocument();
  });
});

describe('ShellSettings sections', () => {
  it('shows Account, Security and the Motion choice when signed in', () => {
    authState.features = [];
    authState.signedIn = true;
    authState.admin = false;
    renderSettings();
    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(screen.getByText('tester@example.com')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByText('Security')).toBeInTheDocument();
    expect(screen.getByText('Two-factor panel')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Motion' })).toBeInTheDocument();
    // The dead control is gone (it wrote a pref nothing ever read).
    expect(screen.queryByText('Start sections expanded')).not.toBeInTheDocument();
    // Admin links are role-implied: absent for a plain user.
    expect(screen.queryByRole('button', { name: 'Admin panel' })).not.toBeInTheDocument();
  });

  it('hides Account and Security when signed out', () => {
    authState.signedIn = false;
    authState.admin = false;
    renderSettings();
    expect(screen.queryByText('Account')).not.toBeInTheDocument();
    expect(screen.queryByText('Security')).not.toBeInTheDocument();
    // Device sections stay available.
    expect(screen.getByText('Appearance')).toBeInTheDocument();
    expect(screen.getByText('Data on this device')).toBeInTheDocument();
  });

  it('shows the Admin section with both links for admins', () => {
    authState.signedIn = true;
    authState.admin = true;
    renderSettings();
    expect(screen.getByRole('button', { name: 'Admin panel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shared lists' })).toBeInTheDocument();
  });
});

describe('ShellSettings signing hint, push alerts and report targets', () => {
  beforeEach(() => {
    authState.signedIn = true;
    authState.features = [];
    authState.designation = null;
    authState.signableLevels = null;
    pushState.value = null;
    enablePushMock.mockReset();
    disablePushMock.mockReset();
    savedTargets.mockReset();
    savedTargets.mockResolvedValue({});
  });

  it('explains a designation that cannot sign', () => {
    authState.admin = false;
    authState.designation = 'Clerk';
    authState.signableLevels = [];
    renderSettings();
    expect(screen.getByText(/designation \(Clerk\) does not sign leave or overtime/)).toBeInTheDocument();
  });

  it('explains what a signing designation may sign', () => {
    authState.admin = false;
    authState.designation = 'Foreman';
    authState.signableLevels = [1, 2];
    renderSettings();
    expect(screen.getByText(/can sign Foreman and Section Head requests/)).toBeInTheDocument();
  });

  it('offers to turn push alerts off when this device is subscribed', async () => {
    const user = userEvent.setup();
    authState.admin = false;
    pushState.value = { supported: true, permission: 'granted', subscribed: true };
    disablePushMock.mockResolvedValue({ supported: true, permission: 'granted', subscribed: false });
    renderSettings();
    const button = await screen.findByRole('button', { name: 'Turn off push alerts' });
    await user.click(button);
    expect(disablePushMock).toHaveBeenCalledTimes(1);
  });

  it('says push alerts are not available on unsupported browsers', async () => {
    authState.admin = false;
    pushState.value = { supported: false, permission: 'unsupported', subscribed: false };
    renderSettings();
    expect(await screen.findByText('Not available here.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /push alerts/i })).not.toBeInTheDocument();
  });

  it('shows the reason when enabling push alerts is refused', async () => {
    const user = userEvent.setup();
    authState.admin = false;
    pushState.value = { supported: true, permission: 'default', subscribed: false };
    enablePushMock.mockRejectedValue(new Error('Alerts were blocked for this site.'));
    renderSettings();
    const button = await screen.findByRole('button', { name: 'Turn on push alerts' });
    await user.click(button);
    expect(await screen.findByText('Push alerts not changed')).toBeInTheDocument();
    expect(screen.getByText(/Alerts were blocked/)).toBeInTheDocument();
  });

  it('shows report targets only to admins and refuses a blank value', async () => {
    const user = userEvent.setup();
    authState.admin = false;
    const first = renderSettings();
    await screen.findByText('Notification sound');
    expect(screen.queryByText('Report targets')).not.toBeInTheDocument();
    first.unmount();

    authState.admin = true;
    renderSettings();
    expect(await screen.findByText('Report targets')).toBeInTheDocument();
    const inputs = screen.getAllByRole('spinbutton');
    await user.clear(inputs[1]); // Mean time to repair
    await user.click(screen.getByRole('button', { name: 'Save report targets' }));
    expect(await screen.findByText(/needs a number/)).toBeInTheDocument();
    expect(savedTargets).not.toHaveBeenCalled();
  });

  it('saves edited report targets as numbers', async () => {
    const user = userEvent.setup();
    authState.admin = true;
    savedTargets.mockResolvedValue({ breakdownsPerMonth: 20, mttrHours: 6, workOrderCompletionPct: 90, recoveryPct: 92, tonnesPerDay: 1900 });
    renderSettings();
    const inputs = await screen.findAllByRole('spinbutton');
    await user.clear(inputs[1]);
    await user.type(inputs[1], '6');
    await user.click(screen.getByRole('button', { name: 'Save report targets' }));
    expect(savedTargets).toHaveBeenCalledWith(expect.objectContaining({ mttrHours: 6 }));
  });
});

describe('ToolsCustomize appearance gating', () => {
  it('never shows the Look switch, even for flagged profiles', () => {
    authState.features = ['appearance_themes'];
    render(
      <AppearanceProvider>
        <ToolsCustomize options={{ ...DEFAULT_OPTIONS }} setOptions={() => {}} />
      </AppearanceProvider>,
    );
    expect(screen.queryByRole('combobox', { name: 'Look' })).not.toBeInTheDocument();
    expect(screen.getByText('Typeface')).toBeInTheDocument();
  });
});
