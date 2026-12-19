// components/app-shell/ShellSettings.test.tsx — the Look switch (light or
// black-and-white dark) renders in app Settings only for trial-flagged profiles
// (permissions.features has 'appearance_themes'), and never in Tools settings,
// which keeps its sage floor. Also: the Account/Security/Admin sections render
// for the right accounts, the Motion choice is present, and the old dead
// "Start sections expanded" control is gone.
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({
  features: [] as string[],
  signedIn: false,
  admin: false,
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
  render(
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
