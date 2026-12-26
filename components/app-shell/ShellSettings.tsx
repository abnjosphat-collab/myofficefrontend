// components/app-shell/ShellSettings.tsx — the one settings surface (replaces the old Preferences
// panel, the bottom-bar settings menu and the scattered theme / icon-style / font buttons).
// There is a single appearance and no icon-style switch. The light/dark switch
// appears only for the trial flag (permissions.features has 'appearance_themes').
//
// Sections: Account (name, password, the access this account already carries),
// Appearance (+ the Motion choice), Layout, Notification sound, Security
// (two-factor, embedded from the account menu's old dialog), Admin links for
// admin accounts, and Data on this device (the reset paths). Appearance,
// layout, motion, sound, favourites and quick actions follow the account
// across browsers (see useAppShellState); the Data section stays device-local.
'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  AppearanceFields, Button, Checkbox, Dialog, Field, Input, Notice, Select, StatusBadge,
  useAppearance, useConfirm,
} from '@/components/ui-system';
import { PasswordVisibilityButton } from '@/components/shared/PasswordVisibilityButton';
import { useAuth } from '@/lib/auth-context';
import { clearInputHistory } from '@/lib/inputHistory';
import { ROLE_LABELS } from '@/lib/roles';
import { profileFeatures } from '@/lib/scope';
import { supabase } from '@/lib/supabase';
import {
  getDefaultView, getMotionPref, onPrefsChange, setDefaultView, setMotionPref,
  type MotionPref, type ModuleView,
} from '@/lib/prefs';
import { toast } from 'sonner';
import { disablePush, enablePush, getPushState, type PushState } from '@/lib/pushNotify';
import { refreshReportTargets, saveReportTargets, REPORT_TARGET_FIELDS, type ReportTargets } from '@/lib/reportTargets';
import { playSound, setMuted, setVoice, useSoundPrefs, VOICES, VOICE_KEYS, type SoundVoice } from '@/lib/notificationSound';
import { SecurityPanel } from './mfa-ui';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line-subtle pb-5 last:border-b-0 last:pb-0">
      <h3 className="mb-3 font-display text-title font-semibold text-ink">{title}</h3>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

const VIEW_OPTIONS = [
  { value: 'grid', label: 'Cards' },
  { value: 'list', label: 'List' },
];

const MOTION_OPTIONS = [
  { value: 'auto', label: 'Auto — follow my device', description: 'Uses your device reduced-motion setting' },
  { value: 'reduce', label: 'Reduce motion', description: 'Animation off across the app' },
];

/** Account: who is signed in, their display name, a password change, and the
 * access limits their role already carries (scope/department/modules are set
 * by an admin on the account — shown here so nothing is a surprise). */
const SIGN_LEVEL_NAMES = ['Foreman', 'Section Head', 'HOD'];

function AccountSection() {
  const { user, profile, refreshProfile, scope, department, modules, designation, signableLevels } = useAuth();
  // The field shows the typed override, or the profile's name until edited;
  // a successful save clears the override so the refreshed profile shows.
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const name = nameOverride ?? profile?.full_name ?? '';
  const [nameError, setNameError] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  if (!user) return null;

  const role = profile?.role ?? 'user';
  const access: string[] = [];
  if (scope) access.push(`only ${scope} records`);
  if (department) access.push(`only the ${department} register`);
  if (modules) access.push(`limited to ${modules.length} modules`);

  const saveName = async () => {
    setNameError(''); setNameBusy(true);
    const { error } = await supabase.from('user_profiles').update({ full_name: name.trim() }).eq('id', user.id);
    setNameBusy(false);
    if (error) { setNameError(error.message); return; }
    await refreshProfile();
    setNameOverride(null);
    toast.success('Name saved.');
  };

  const savePassword = async () => {
    const problems: { password?: string; confirm?: string } = {};
    if (password.length < 6) problems.password = 'Use at least 6 characters.';
    else if (password !== confirm) problems.confirm = 'Enter the same password again.';
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setPasswordError(''); setPasswordBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setPasswordBusy(false);
    if (error) { setPasswordError(error.message); return; }
    setPassword(''); setConfirm('');
    toast.success('Password changed.');
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="neutral" icon="shield">{ROLE_LABELS[role]}</StatusBadge>
        {access.length > 0 && (
          <p className="font-sans text-body-sm text-ink-muted">This account sees {access.join(' · ')}.</p>
        )}
      </div>
      <Field label="Email" description="The address you sign in with. Ask an admin to change it.">
        <p className="font-sans text-body text-ink">{user.email}</p>
      </Field>
      {signableLevels !== null && (
        <Field
          label="Signing access"
          description={designation
            ? (signableLevels.length > 0
                ? `Your designation (${designation}) can sign ${signableLevels.map(l => SIGN_LEVEL_NAMES[l - 1]).join(' and ')} requests.`
                : `Your designation (${designation}) does not sign leave or overtime requests, so no sign options appear for this account.`)
            : 'This account is not linked to a personnel record, so it cannot sign leave or overtime requests. Ask an admin to link it in the Admin panel.'}
        >
          <p className="font-sans text-body text-ink">{designation ?? 'Not linked'}</p>
        </Field>
      )}
      <Field label="Display name" error={nameError || undefined}>
        <Input
          value={name}
          maxLength={80}
          autoComplete="name"
          onChange={event => setNameOverride(event.target.value)}
          placeholder="Your name as shown across MyOffice"
        />
      </Field>
      <div>
        <Button
          pending={nameBusy}
          disabled={nameBusy || name.trim() === '' || name.trim() === (profile?.full_name ?? '')}
          onClick={saveName}
        >
          Save name
        </Button>
      </div>
      <Field label="New password" error={fieldErrors.password} description="For signing in with email. Leave blank to keep your current password.">
        <div className="relative">
          <Input
            type={showPassword ? 'text' : 'password'}
            className="pr-16"
            autoComplete="new-password"
            value={password}
            onChange={event => { setPassword(event.target.value); setFieldErrors(f => ({ ...f, password: undefined })); }}
          />
          <PasswordVisibilityButton shown={showPassword} onToggle={() => setShowPassword(s => !s)} />
        </div>
      </Field>
      <Field label="Confirm new password" error={fieldErrors.confirm}>
        <Input
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={event => { setConfirm(event.target.value); setFieldErrors(f => ({ ...f, confirm: undefined })); }}
        />
      </Field>
      {passwordError && <Notice tone="danger" title="Password not saved">{passwordError}</Notice>}
      <div>
        <Button pending={passwordBusy} disabled={passwordBusy || password === ''} onClick={savePassword}>Change password</Button>
      </div>
    </>
  );
}

/** Push alerts on this device: a system notification for a due task reminder,
 * even with no MyOffice tab open. Off until the person turns it on here (the
 * browser asks permission at that moment). */
function PushAlertsSection() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void getPushState().then(next => { if (live) setState(next); }).catch(() => { if (live) setState(null); });
    return () => { live = false; };
  }, []);

  const toggle = async (on: boolean) => {
    setError(''); setBusy(true);
    try {
      setState(on ? await enablePush() : await disablePush());
      toast.success(on ? 'Push alerts are on for this device.' : 'Push alerts are off for this device.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change push alerts.');
    } finally {
      setBusy(false);
    }
  };

  if (state && !state.supported) {
    return (
      <Field label="Push alerts" description="This browser or device does not support push alerts. Chrome or Edge on desktop or Android works best.">
        <p className="font-sans text-body-sm text-ink-muted">Not available here.</p>
      </Field>
    );
  }

  return (
    <>
      <Field
        label="Push alerts for task reminders"
        description={state?.subscribed
          ? 'On — a reminder alert reaches this device even when MyOffice is closed.'
          : 'Off — reminders only sound while a MyOffice tab is open on this device.'}
      >
        <div>
          <Button
            pending={busy}
            disabled={busy || state === null}
            onClick={() => void toggle(!state?.subscribed)}
          >
            {state?.subscribed ? 'Turn off push alerts' : 'Turn on push alerts'}
          </Button>
        </div>
      </Field>
      {error && <Notice tone="danger" title="Push alerts not changed">{error}</Notice>}
    </>
  );
}

/** The engineering report targets (admin only): the numbers the monthly
 * report judges itself against. Saved to the server, so every account
 * sees the same targets; blank/invalid values are refused with the reason. */
function ReportTargetsSection() {
  const [values, setValues] = useState<Partial<Record<keyof ReportTargets, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void refreshReportTargets().then(current => {
      if (!live) return;
      setValues(Object.fromEntries(Object.entries(current).map(([k, v]) => [k, String(v)])) as Partial<Record<keyof ReportTargets, string>>);
    });
    return () => { live = false; };
  }, []);

  const save = async () => {
    setError('');
    const parsed = {} as ReportTargets;
    for (const field of REPORT_TARGET_FIELDS) {
      const raw = values[field.key] ?? '';
      const number = Number(raw);
      if (raw.trim() === '' || !Number.isFinite(number) || number < 0) {
        setError(`${field.label} needs a number.`);
        return;
      }
      parsed[field.key] = number;
    }
    setBusy(true);
    try {
      await saveReportTargets(parsed);
      toast.success('Report targets saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the report targets.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {REPORT_TARGET_FIELDS.map(field => (
        <Field key={field.key} label={field.label} description={field.hint}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            value={values[field.key] ?? ''}
            onChange={event => setValues(v => ({ ...v, [field.key]: event.target.value }))}
          />
        </Field>
      ))}
      {error && <Notice tone="danger" title="Report targets not saved">{error}</Notice>}
      <div>
        <Button pending={busy} disabled={busy} onClick={save}>Save report targets</Button>
      </div>
    </>
  );
}

export function ShellSettings({
  open, onOpenChange, sidebarCollapsed, onSidebarCollapsedChange, onResetCustomizations,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sidebarCollapsed: boolean;
  onSidebarCollapsedChange: (collapsed: boolean) => void;
  onResetCustomizations: () => void;
}) {
  const router = useRouter();
  const { reset } = useAppearance();
  const { user, profile, isAtLeast } = useAuth();
  const showThemes = profileFeatures(profile).includes('appearance_themes');
  const sound = useSoundPrefs();
  const confirm = useConfirm();
  const defaultView = useSyncExternalStore(onPrefsChange, getDefaultView, () => 'grid' as ModuleView);
  const motionPref = useSyncExternalStore(onPrefsChange, getMotionPref, () => 'auto' as MotionPref);

  const resetFavourites = async () => {
    const ok = await confirm({
      title: 'Reset favourites and shortcuts?',
      message: 'Favourites, quick actions and usage history go back to the defaults. Your records are not affected.',
      confirmLabel: 'Reset',
      destructive: true,
    });
    if (!ok) return;
    onResetCustomizations();
    toast.success('Favourites and shortcuts were reset.');
  };

  const resetLayoutAndSounds = () => {
    setDefaultView('grid');
    setMotionPref('auto');
    setVoice('chime');
    setMuted(false);
    toast.success('Layout, motion and sounds were restored to the defaults.');
  };

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      description="Your account, appearance, layout, sounds and security. Changes apply right away and follow your account across browsers."
      size="md"
    >
      <div className="flex flex-col gap-5">
        {user && (
          <Section title="Account">
            <AccountSection />
          </Section>
        )}

        <Section title="Appearance">
          <AppearanceFields showThemes={showThemes} />
          <Field label="Motion" description="Reduce turns animation off across the app. Auto follows your device's reduced-motion setting.">
            <Select
              aria-label="Motion"
              value={motionPref}
              onValueChange={value => setMotionPref(value as MotionPref)}
              options={MOTION_OPTIONS}
            />
          </Field>
        </Section>

        <Section title="Layout">
          <Field label="Default view for module lists" description="Modules you open for the first time start in this view; a module remembers your last choice itself.">
            <Select aria-label="Default view for module lists" value={defaultView} onValueChange={value => setDefaultView(value as ModuleView)} options={VIEW_OPTIONS} />
          </Field>
          <Checkbox label="Use the compact sidebar on large screens" checked={sidebarCollapsed} onChange={event => onSidebarCollapsedChange(event.target.checked)} />
        </Section>

        <Section title="Notification sound">
          <Field label="Sound" description="Played when something is saved or needs attention — on the compressors floor and for urgent notifications.">
            <Select
              aria-label="Notification sound"
              value={sound.voice}
              disabled={sound.muted}
              onValueChange={value => { setVoice(value as SoundVoice); playSound('saved', value as SoundVoice); }}
              options={VOICE_KEYS.map(k => ({ value: k, label: VOICES[k].label, description: VOICES[k].description }))}
            />
          </Field>
          <Checkbox label="Mute notification sounds" checked={sound.muted} onChange={event => setMuted(event.target.checked)} />
          <PushAlertsSection />
        </Section>

        {isAtLeast('admin') && (
          <Section title="Report targets">
            <ReportTargetsSection />
          </Section>
        )}

        {user && (
          <Section title="Security">
            <SecurityPanel />
          </Section>
        )}

        {isAtLeast('admin') && (
          <Section title="Admin">
            <div className="flex flex-wrap gap-2">
              <Button icon="admin-role" onClick={() => go('/admin')}>Admin panel</Button>
              <Button icon="settings" onClick={() => go('/admin/lists')}>Shared lists</Button>
            </div>
          </Section>
        )}

        <Section title="Data on this device">
          <div className="flex flex-wrap gap-2">
            <Button
              icon="reset"
              onClick={() => { clearInputHistory(); toast.success('Typing suggestions were cleared.'); }}
            >
              Clear typing suggestions
            </Button>
            <Button variant="ghost" icon="reset" onClick={resetLayoutAndSounds}>Restore default layout, motion and sounds</Button>
            <Button variant="danger-quiet" icon="reset" onClick={resetFavourites}>Reset favourites and shortcuts</Button>
            <Button variant="ghost" onClick={reset}>Restore default appearance</Button>
          </div>
        </Section>
      </div>
    </Dialog>
  );
}
