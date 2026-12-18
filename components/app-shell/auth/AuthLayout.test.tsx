// components/app-shell/auth/AuthLayout.test.tsx — sign-in surfaces carry no
// link out to the standalone Tools workspace (removed at the owner's direction).
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuthPage } from './AuthLayout';

describe('AuthPage', () => {
  it('shows no link to Tools & Equipment', () => {
    render(<AuthPage><p>sign in</p></AuthPage>);
    expect(screen.queryByRole('link', { name: /Tools & Equipment/ })).toBeNull();
    expect(screen.queryByText(/Return to Tools/)).toBeNull();
  });
});

describe('DeepSpaceStage theme (B5)', () => {
  afterEach(() => { localStorage.removeItem('myoffice.signin.theme'); localStorage.removeItem('myoffice_appearance_v1'); });
  const toggle = () => screen.getByRole('button', { name: /Switch to (light|dark)/ }).getAttribute('aria-label');

  it('follows the stored app darkness when no sign-in choice exists', () => {
    localStorage.setItem('myoffice_appearance_v1', JSON.stringify({ version: 1, font: 'inter', fontSize: 100, guidance: true, theme: 'mono', darkness: 'dark' }));
    const { unmount } = render(<AuthPage><p>sign in</p></AuthPage>);
    expect(toggle()).toBe('Switch to light');
    unmount();
    localStorage.setItem('myoffice_appearance_v1', JSON.stringify({ version: 1, font: 'inter', fontSize: 100, guidance: true, theme: 'sage', darkness: 'light' }));
    render(<AuthPage><p>sign in</p></AuthPage>);
    expect(toggle()).toBe('Switch to dark');
  });

  it('an explicit sign-in choice wins over the stored app darkness', () => {
    localStorage.setItem('myoffice_appearance_v1', JSON.stringify({ version: 1, font: 'inter', fontSize: 100, guidance: true, theme: 'mono', darkness: 'dark' }));
    localStorage.setItem('myoffice.signin.theme', 'light');
    const { unmount } = render(<AuthPage><p>sign in</p></AuthPage>);
    expect(toggle()).toBe('Switch to dark');
    unmount();
    localStorage.setItem('myoffice.signin.theme', 'dark');
    localStorage.removeItem('myoffice_appearance_v1');
    render(<AuthPage><p>sign in</p></AuthPage>);
    expect(toggle()).toBe('Switch to light');
  });

  it('server render stays light (dark settles post-mount, so hydration agrees)', async () => {
    localStorage.setItem('myoffice_appearance_v1', JSON.stringify({ version: 1, font: 'inter', fontSize: 100, guidance: true, theme: 'mono', darkness: 'dark' }));
    const { renderToString } = await import('react-dom/server');
    expect(renderToString(<AuthPage><p>sign in</p></AuthPage>)).toContain('Switch to dark');
  });
});
