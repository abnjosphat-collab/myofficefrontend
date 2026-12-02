// Shared Playwright auth harness for /timesheets specs: seeds a fake Supabase
// session (aal1, no verified MFA factors) so the real app renders behind its
// actual auth gate, with zero live traffic. Extracted from timesheets-writes.

const B64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const NOW = Math.floor(Date.now() / 1000);

export const FAKE_JWT = `eyJhbGciOiJIUzI1NiJ9.${B64({
  sub: 'e2e-user', email: 'e2e@test.local', aal: 'aal1',
  amr: [{ method: 'password', timestamp: NOW }], exp: NOW + 86400,
})}.fake-sig`;

export const STORAGE_KEY = 'sb-geomlsxphwaxpaloweky-auth-token';
export const SESSION = {
  access_token: FAKE_JWT, refresh_token: 'fake-refresh', expires_at: NOW + 86400,
  user: { id: 'e2e-user', email: 'e2e@test.local', factors: [] },
};
export const PROFILE = {
  id: 'e2e-user', email: 'e2e@test.local', full_name: 'E2E Reviewer',
  avatar_url: null, role: 'admin', is_active: true, created_at: new Date().toISOString(),
};

export async function seedFakeSession(page: import('@playwright/test').Page) {
  await page.addInitScript(
    ({ key, session }) => { try { window.localStorage.setItem(key, JSON.stringify(session)); } catch { /* noop */ } },
    { key: STORAGE_KEY, session: SESSION },
  );
  await page.route('**/auth/v1/user*', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'e2e-user', email: 'e2e@test.local', factors: [] }) }),
  );
  await page.route('**/rest/v1/user_profiles*', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PROFILE) }),
  );
  // Zero live traffic: block everything that is not loopback or the mocked auth/profile above.
  await page.route(/https?:\/\/(?!127\.0\.0\.1|localhost)[^/]*\//, r => {
    const u = r.request().url();
    if (u.includes('/auth/v1/user') || u.includes('/rest/v1/user_profiles')) return r.continue();
    return r.abort('blockedbyclient');
  });
}
