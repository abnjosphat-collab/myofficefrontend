// app/auth/callback/page.tsx — handles both Supabase auth link formats that land
// here: Google OAuth's PKCE `?code=` (exchangeCodeForSession) and invite/password-
// reset emails' implicit-flow `#access_token=...&type=...` hash (setSession). Both
// are handled explicitly and synchronously in this component on purpose —
// lib/supabase.ts turns detectSessionInUrl OFF specifically so nothing processes
// the hash in the background before this code decides where "signed in" should
// route to. See the comment there for the bug that caused (same race class as the
// MFA-gate fix in auth-context.tsx: a background listener beat this page's own
// logic to setting `user`/`session`, so an invite silently signed in and landed on
// the homepage instead of the set-password screen it was supposed to show first).
'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { safeNextPath } from '@/lib/authRedirect';
import { Button, LoadingPulse, Notice } from '@/components/ui-system';
import { AuthCard, AuthPage } from '@/components/app-shell/auth/AuthLayout';

function CallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const code = searchParams.get('code');
    const next = safeNextPath(searchParams.get('next'));
    // A failed exchange used to redirect silently to '/', so an expired
    // invite link looked like a successful sign-in. Fail visibly instead.
    const fail = (message: string) => { console.error('[auth/callback]', message); setFailed(true); };

    // Invite/recovery links land here with a session but no password set (invite)
    // or an old password the user wants to replace (recovery) — send them to set
    // one instead of straight into the app.
    const routeAfterAuth = (type: string | null) => {
      if (type === 'invite' || type === 'recovery') {
        router.replace(`/auth/set-password?next=${encodeURIComponent(next)}`);
      } else {
        router.replace(next);
      }
    };

    if (code) {
      // PKCE flow — Google OAuth today. If this account has 2FA enrolled,
      // AuthContext holds user/session at null until the challenge clears, and
      // GlobalMfaGate (mounted at the root, so it's already on this page too)
      // takes over automatically.
      supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
        if (error) { fail(error.message); return; }
        routeAfterAuth(searchParams.get('type'));
      });
      return;
    }

    // Implicit flow — Supabase's default invite/password-reset email template.
    // Tokens and `type` are in the hash fragment, which useSearchParams() can't see
    // (it only reads the query string) and detectSessionInUrl is off, so nothing
    // else will touch this — read and establish the session here, explicitly.
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error }) => {
        if (error) { fail(error.message); return; }
        routeAfterAuth(hashParams.get('type'));
      });
      return;
    }

    fail('no auth code or tokens in the URL');
  }, [router, searchParams]);

  if (failed) {
    return (
      <AuthPage>
        <AuthCard title="Sign-in link problem" description="This link has expired, was already used, or is incomplete.">
          <div className="flex flex-col gap-3.5">
            <Notice tone="danger" title="Could not sign you in">Your sign-in link did not complete. Open a fresh link from your email, or sign in with your email and password instead.</Notice>
            <Button variant="primary" fullWidth asChild><Link href="/login">Go to sign in</Link></Button>
          </div>
        </AuthCard>
      </AuthPage>
    );
  }

  return (
    <AuthPage>
      <LoadingPulse screen label="Signing you in" />
    </AuthPage>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-canvas" />}>
      <CallbackHandler />
    </Suspense>
  );
}
