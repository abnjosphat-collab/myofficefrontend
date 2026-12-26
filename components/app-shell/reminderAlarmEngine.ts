// components/app-shell/reminderAlarmEngine.ts — the alarm plumbing behind the Tasks &
// Events reminders: which due reminders still need to fire on this device, the
// cross-tab claim that stops two tabs sounding together, and the looping
// Web Audio alarm tone. Pure where it can be (the store helpers take a
// Storage-shaped object) so the firing rules are unit-testable without a browser.

export interface DueReminder {
  id: number;
  title: string;
  reminder_at: string;
  status: string;
}

/** A tab that claimed a firing keeps other tabs quiet for this long. */
export const CLAIM_TTL_MS = 90_000;
/** The sound stops itself after this long even if nobody acts; the dialog stays. */
export const ALARM_SOUND_MS = 60_000;
const FIRED_CAP = 200;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const firedKeyFor = (userId: string) => `oz_reminderFired:${userId}`;
const claimKeyFor = (id: number) => `oz_reminderClaim:${id}`;
const firingKey = (d: DueReminder) => `${d.id}:${d.reminder_at}`;

function readStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Reminder firings already dealt with on this device, for this account. */
export function loadFired(storage: StorageLike | null, userId: string): Set<string> {
  if (!storage) return new Set();
  try {
    const raw = JSON.parse(storage.getItem(firedKeyFor(userId)) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markFired(storage: StorageLike | null, userId: string, due: DueReminder): void {
  if (!storage) return;
  try {
    const next = [...loadFired(storage, userId), firingKey(due)].slice(-FIRED_CAP);
    storage.setItem(firedKeyFor(userId), JSON.stringify(next));
  } catch { /* storage unavailable — the alarm may fire again next poll, never lost */ }
}

/** Claim this firing for this tab; false when another tab claimed it moments ago. */
export function claimDue(storage: StorageLike | null, due: DueReminder, now: number = Date.now()): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(claimKeyFor(due.id));
    if (raw) {
      const claim = JSON.parse(raw) as { at?: string; ts?: number };
      if (claim.at === due.reminder_at && typeof claim.ts === 'number' && now - claim.ts < CLAIM_TTL_MS) return false;
    }
    storage.setItem(claimKeyFor(due.id), JSON.stringify({ at: due.reminder_at, ts: now }));
    return true;
  } catch {
    return true;
  }
}

/** Due rows that have not fired on this device yet, earliest first. */
export function selectAlarms(rows: readonly DueReminder[], fired: ReadonlySet<string>): DueReminder[] {
  return rows
    .filter(r => !!r.reminder_at && !fired.has(firingKey(r)))
    .sort((a, b) => a.reminder_at.localeCompare(b.reminder_at));
}

export function browserStorage(): StorageLike | null {
  return readStorage();
}

// ─── Sound ───────────────────────────────────────────────────────────────────
// One shared AudioContext, unlocked by the first user gesture (browser autoplay
// policy). The tone is an alternating two-note alarm burst on a short loop,
// synthesized with Web Audio so no audio asset ships with the app. Every entry
// point is a safe no-op where Web Audio is unavailable (tests, old browsers).

let audioCtx: AudioContext | null = null;

export function unlockAlarmAudio(): void {
  try {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx ??= new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => undefined);
  } catch { /* audio is best-effort; the visual alarm still fires */ }
}

function burst(ctx: AudioContext, offset: number): void {
  // Six alternating tones (880 / 659 Hz), 0.28 s apart — unmistakably an alarm,
  // but with gaps, so it reads as a bell rather than a siren drone.
  for (let i = 0; i < 6; i += 1) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + offset + i * 0.28;
    osc.type = 'sine';
    osc.frequency.value = i % 2 === 0 ? 880 : 659.25;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.26);
  }
}

/** Start the looping alarm; returns the stop function (also auto-stops). */
export function startAlarmSound(): () => void {
  unlockAlarmAudio();
  const ctx = audioCtx;
  if (!ctx) return () => undefined;
  let stopped = false;
  burst(ctx, 0.05);
  const timer = window.setInterval(() => { if (!stopped) burst(ctx, 0); }, 2_200);
  const autoStop = window.setTimeout(() => { stop(); }, ALARM_SOUND_MS);
  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    window.clearTimeout(autoStop);
  }
  return stop;
}
