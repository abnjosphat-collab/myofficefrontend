import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthCallbackPage from './page';

const { replaceMock, exchangeMock, params } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  exchangeMock: vi.fn(),
  params: new Map<string, string>(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => ({ get: (key: string) => params.get(key) ?? null }),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { exchangeCodeForSession: exchangeMock, setSession: vi.fn() } },
}));
// Presentational chrome only (canvases would need WebGL); the handler is real.
vi.mock('@/components/app-shell/auth/AuthLayout', () => ({
  AuthPage: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AuthCard: ({ children, title }: { children: ReactNode; title?: string }) => <div>{title}{children}</div>,
}));

describe('auth/callback', () => {
  beforeEach(() => {
    replaceMock.mockReset();
    exchangeMock.mockReset();
    params.clear();
    params.set('code', 'fixture-code');
  });

  it('shows a failure card instead of silently redirecting home when the exchange fails', async () => {
    exchangeMock.mockResolvedValue({ error: { message: 'expired fixture' } });
    render(<AuthCallbackPage />);
    await waitFor(() => expect(screen.getByText('Could not sign you in')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login');
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('sanitizes a protocol-relative next target to home', async () => {
    params.set('next', '//evil.example/phish');
    exchangeMock.mockResolvedValue({ error: null });
    render(<AuthCallbackPage />);
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/'));
  });

  it('honours a same-app next target after a successful exchange', async () => {
    params.set('next', '/ppe');
    exchangeMock.mockResolvedValue({ error: null });
    render(<AuthCallbackPage />);
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ppe'));
  });

  it('shows the failure card when the URL carries no sign-in details', async () => {
    params.delete('code');
    render(<AuthCallbackPage />);
    await waitFor(() => expect(screen.getByText('Could not sign you in')).toBeInTheDocument());
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
