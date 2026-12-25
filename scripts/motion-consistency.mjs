// scripts/motion-consistency.mjs — the motion ratchet. All framer-motion use
// goes through components/ui-system/motion/, every duration and bounce lives
// in its presets.ts, and no logic waits on an animation. Fails docs:check on:
//   - a framer-motion import outside motion/ + the named exceptions below
//   - onAnimationComplete outside motion/ (logic must never wait on animation)
//   - a framer layout/layoutId prop outside motion/ + the named movers
//     (layout goes only on the element that moves; Recharts layout="vertical"
//     is not framer and is excluded by value)
//   - a raw transition param (duration/visualDuration/stiffness/damping/
//     bounce/mass/delay) outside motion/ + the migration allowlist
//   - a literal duration-[<n>ms] class anywhere (use a token)
//   - ease: 'linear' outside motion/ (linear lives only in SPIN)
//   - an inline ease array (ease: [...]) outside the study exception
//   - a cubic-bezier() outside the token definitions + the fan spin-up curve
//   - a @keyframes block outside the allow-list below (each entry carries why)
//   - animate-bounce / animate-ping anywhere (banned; pulse and spin have named owners)
//   - a setTimeout with a numeric-literal delay != 0 outside motion/ + the
//     named non-animation exceptions (display holds live in presets.ts)
//   - a numeric toast duration at a toast.* call site (name a preset;
//     TOAST_WARNING_MS is the one sanctioned per-toast override)
//   - a missing vendored motion inventory (coverage fails loudly, above)
// Usage: node scripts/motion-consistency.mjs [--json]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from './css-consistency.mjs';

const { join, relative } = path;

// framer-motion importers. B4 migrated the compressor/floor/popup files onto
// the presets; the loading loop stays by decision (see ASSUMPTIONS.md).
// Pruned 2026-12-25: the typewriter guide and the test-homepage study were
// deleted, and their exceptions with them — allowlists must name only files
// that exist (enforced by the inventory-missing rule's spirit: no stale
// entries sheltering code nobody can see).
const FRAMER_ALLOW = new Set([
  // B4s1: ActiveNoticesPopup migrated to Presence (was: framer exception).
  // B4s4: compressors + floor/motion migrated onto the presets.
  'components/ui-system/patterns/LoadingPulse.tsx',
]);
const FRAMER_ALLOW_DIRS = ['components/ui-system/motion/'];

// Raw transition params: same files (they migrate in B4 with their imports).
const TRANSITION_ALLOW = FRAMER_ALLOW;
const TRANSITION_ALLOW_DIRS = FRAMER_ALLOW_DIRS;

// Named moving elements allowed a layout/layoutId until B4 migrates them.
const LAYOUT_ALLOW = new Set([
  // B4s4: the compressor view-pill moved to the sliding indicator (was: layoutId exception).
  // B4s1: ActiveNoticesPopup migrated to Presence (was: card layout exception).
]);
const LAYOUT_ALLOW_DIRS = ['components/ui-system/motion/'];
// Inline ease arrays: nowhere. The design study that held the exception was
// deleted; the dev motion gallery demonstrates presets, not raw arrays.
const EASE_ARRAY_ALLOW_DIRS = [];
// Raw cubic-bezier(): only where the curve IS the sanctioned value.
const BEZIER_ALLOW = new Set([
  // The three easing tokens themselves (the only sanctioned raw curves).
  'components/ui-system/foundations/tokens.css',
  // The fan spin-up curve (kept CSS loops, B4-13): no preset equivalent.
  'components/shared/floor/floor.module.css',
]);
// @keyframes blocks: only the loops and markers below, each with its reason.
const KEYFRAMES_ALLOW = new Set([
  // Fan spin-up/spin, saved-ring, ripple, attention nudges (kept CSS loops + markers, B4-13/B5).
  'components/shared/floor/floor.module.css',
]);
// setTimeout with a numeric-literal delay: display holds and post-action
// closes live in motion/presets.ts; a literal delay outside motion/ means a
// duration was chosen where the gate cannot see it. Delay 0 (a mount-deferral
// tick, not a duration) is exempt in the rule itself. Named exceptions are
// timers that are not animation at all:
const SETTIMEOUT_ALLOW = new Set([
  // Analytics flush debounce (2 s batching window, tab-hide flush beside it).
  'lib/usage.ts',
  // Print iframe settle timing (500 ms / 80 ms waits for the print frame).
  'app/documents/viewer/printing.ts',
  // Object-URL revoke cleanup (10 s after download click; browser deadline,
  // not motion).
  'app/documents/viewer/download.ts',
  // 500 ms coalescing debounce before the overtime analysis recompute.
  'app/overtime/useOvertimeData.ts',
  // 30 s request abort timeout (network bound on the timesheet read retry).
  'app/timesheets/retryTimesheetRead.ts',
  // 600 ms shell-preferences sync debounce.
  'components/app-shell/useAppShellState.ts',
  // 20 s slow-load retry-hint threshold (data state, not a transition).
  'components/ui-system/patterns/DataRegion.tsx',
  // 800 ms account-persist debounce for personal shift presets.
  'lib/shiftTimePresetsPersonal.ts',
  // 800 ms history-persist debounce + 150 ms blur-commit race guard
  // (click-on-suggestion fires first); bespoke combobox timers, not motion.
  'components/shared/PredictiveInput.tsx',
  // Prototype sheet focus-return after close (220 ms exit wait). These
  // bespoke sheets fold onto Dialog in the overlay consolidation, which
  // owns focus return and removes the timer; until then they are named here.
  'app/experimental/employees/page.tsx',
  'app/experimental/nec-timesheets/page.tsx',
]);
// The dev motion gallery demonstrates raw values on purpose.
const SETTIMEOUT_ALLOW_DIRS = ['app/dev/'];

const MOTION_DIR = 'components/ui-system/motion/';

const ROOTS = ['app', 'components', 'hooks', 'lib'];

const inDirs = (rel, dirs) => dirs.some(d => rel.startsWith(d));
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Strip comments line-wise (doc text must never flag), keeping line breaks. */
function codeOnly(text) {
  const state = { inBlock: false };
  return text.split('\n').map(line => stripComments(line, state)).join('\n');
}

/**
 * N1 inventory coverage: every non-test ts/tsx under the four inventoried
 * dirs must appear in the motion inventory (one row per element, nothing
 * unlisted). The inventory is vendored in-repo at scripts/motion-inventory.md
 * (copied from ../audit/motion-search-next-2026-10-27/ on 2026-12-25) so CI
 * checks out the same file the ratchet reads. Absence is a finding
 * (inventory-missing), never a silent skip: coverage that cannot run must
 * fail loudly, or the gate reports clean while checking nothing.
 */
const INVENTORY_DIRS = ['components/ui-system', 'components/shared', 'components/app-shell', 'components/home'];

function loadInventorySpans(invPath) {
  const text = readFileSync(invPath, 'utf8');
  const spans = new Set();
  for (const m of text.matchAll(/`([^`]+)`/g)) {
    const s = m[1].trim().replace(/:\d+.*$/, '');
    if (/^[A-Za-z0-9@_.*/-]+\.(tsx?|css|mjs)$/i.test(s) || s.endsWith('/*') || /\/\*\.(tsx?|css)$/.test(s)) spans.add(s);
  }
  return spans;
}

function inventoryCovers(spans, rel) {
  const stripped = rel.replace(/^components\//, '');
  const candidates = [rel, stripped];
  for (const span of spans) {
    const prefix = span.endsWith('/*') ? span.slice(0, -1) : /\/\*\.(tsx?|css)$/.test(span) ? span.slice(0, span.indexOf('/*') + 1) : null;
    if (prefix) {
      if (candidates.some(c => c.startsWith(prefix))) return true;
      continue;
    }
    if (candidates.some(c => c === span || c.endsWith('/' + span))) return true;
  }
  return false;
}

export function scanText(rel, text) {
  const findings = [];
  const flag = (index, rule, message) => {
    const lineStart = text.lastIndexOf('\n', index) + 1;
    findings.push({ rule, file: rel, line: lineOf(text, index), col: index - lineStart + 1, message });
  };
  const code = codeOnly(text);
  const inMotion = rel.startsWith(MOTION_DIR);
  const framerAllowed = inMotion || FRAMER_ALLOW.has(rel) || inDirs(rel, FRAMER_ALLOW_DIRS);
  const importsFramer = /from\s+['"]framer-motion['"]|import\s*\(\s*['"]framer-motion['"]\)/.test(code);

  // Every rule counts ALL matches in the file, not the first hit: a file that
  // violates a rule five times reports five findings (2026-12-25 repair).
  if (!framerAllowed) {
    for (const m of code.matchAll(/from\s+['"]framer-motion['"]|import\s*\(\s*['"]framer-motion['"]\)/g)) {
      flag(m.index, 'framer-import',
        'framer-motion outside ui-system/motion — import the motion piece from @/components/ui-system instead');
    }
  }
  if (!inMotion) {
    for (const m of code.matchAll(/\bonAnimationComplete\b/g)) {
      flag(m.index, 'animation-complete', 'logic must never wait on an animation (no onAnimationComplete outside ui-system/motion)');
    }
    for (const m of code.matchAll(/\bease\s*:\s*['"]linear['"]/g)) {
      flag(m.index, 'linear-ease', "linear easing lives only in SPIN (presets.ts) — never for movement, never for fades");
    }
    if (!inDirs(rel, EASE_ARRAY_ALLOW_DIRS)) {
      for (const m of code.matchAll(/\bease\s*:\s*\[/g)) {
        flag(m.index, 'raw-ease', 'inline ease arrays live nowhere — use a spring preset');
      }
    }
    if (!BEZIER_ALLOW.has(rel)) {
      for (const m of code.matchAll(/cubic-bezier\s*\(/g)) {
        flag(m.index, 'raw-bezier', 'raw cubic-bezier() lives only in the easing tokens + the fan spin-up curve');
      }
    }
    if (!KEYFRAMES_ALLOW.has(rel)) {
      for (const m of code.matchAll(/@keyframes\s+([\w-]+)/g)) {
        flag(m.index, 'raw-keyframes', `keyframes @${m[1]} live only in the allow-listed loops and markers`);
      }
    }
    for (const m of code.matchAll(/animate-(bounce|ping)\b/g)) {
      flag(m.index, 'banned-animate', `animate-${m[1]} is banned — waiting pulses through the calm pulse, loading through the shared Spinner`);
    }
    // Timer durations: a numeric-literal setTimeout delay outside motion/
    // chooses a display-hold where the gate cannot see it. Presets hold every
    // hold (JUST_SAVED_MS and kin). Delay 0 is a deferral tick, not a
    // duration, and is exempt. One nested paren level is handled; deeper
    // nesting evades (ratchet limit, noted in the header).
    if (!SETTIMEOUT_ALLOW.has(rel) && !inDirs(rel, SETTIMEOUT_ALLOW_DIRS)) {
      for (const m of code.matchAll(/setTimeout\s*\((?:[^()]|\([^()]*\))*?,\s*(\d[\d_]*)\s*\)/g)) {
        if (m[1].replace(/_/g, '') === '0') continue;
        flag(m.index, 'timer-duration', `setTimeout delay ${m[1]} written inline — display holds live in motion/presets.ts`);
      }
    }
    // Toast holds: per-toast duration overrides at call sites must name a
    // preset (TOAST_WARNING_MS is the one sanctioned override). The stack
    // default lives in patterns/ToastSetup.tsx and is not a toast.* call.
    for (const m of code.matchAll(/\btoast\.\w+\s*\(/g)) {
      const window = code.slice(m.index, m.index + 300);
      const d = /\bduration\s*:\s*(\d[\d_]*)/.exec(window);
      if (d) flag(m.index + d.index, 'toast-duration', `toast duration ${d[1]} written inline — name a preset in motion/presets.ts (TOAST_MS / TOAST_WARNING_MS)`);
    }
  }
  const layoutAllowed = inMotion || LAYOUT_ALLOW.has(rel) || inDirs(rel, LAYOUT_ALLOW_DIRS);
  if (!layoutAllowed && importsFramer) {
    for (const m of code.matchAll(/\blayoutId\s*=/g)) {
      flag(m.index, 'layout-scope', 'framer layoutId goes only on a named moving element');
    }
    for (const m of code.matchAll(/[\s{]layout[\s>{}/}]/g)) {
      flag(m.index + 1, 'layout-scope', 'framer layout goes only on the element that moves, never on a generic wrapper');
    }
  }
  const transitionAllowed = inMotion || TRANSITION_ALLOW.has(rel) || inDirs(rel, TRANSITION_ALLOW_DIRS);
  if (!transitionAllowed) {
    for (const m of code.matchAll(/transition\s*=\s*\{\{/g)) {
      const window = code.slice(m.index, m.index + 400);
      if (/\b(duration|visualDuration|stiffness|damping|bounce|mass|delay)\s*:/.test(window)) {
        flag(m.index, 'raw-transition', 'durations and spring params live only in motion/presets.ts — use a preset');
      }
    }
  }
  for (const m of code.matchAll(/duration-\[\d/g)) {
    flag(m.index, 'literal-ms', 'literal duration-[<n>ms] — use a --mo-* duration token');
  }
  return findings;
}

function walk(dir, out = [], ext = /\.tsx?$/) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out, ext);
    } else if (ext.test(entry) && !/\.test\.(tsx?|css)$/.test(entry) && !/\.stories\.(tsx?|css)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const asJson = process.argv.includes('--json');
  const findings = [];
  for (const dir of ROOTS) {
    for (const file of walk(join(root, dir), [], /\.(tsx?|css)$/)) {
      const rel = relative(root, file).replace(/\\/g, '/');
      findings.push(...scanText(rel, readFileSync(file, 'utf8')));
    }
  }

  const invRel = 'scripts/motion-inventory.md';
  const invPath = join(root, invRel);
  let uncovered = [];
  try {
    const spans = loadInventorySpans(invPath);
    for (const dir of INVENTORY_DIRS) {
      for (const file of walk(join(root, dir))) {
        const rel = relative(root, file).replace(/\\/g, '/');
        if (!inventoryCovers(spans, rel)) uncovered.push(rel);
      }
    }
  } catch {
    findings.push({ rule: 'inventory-missing', file: invRel, line: 1, col: 1, message: 'motion inventory missing — coverage fails loudly instead of skipping; restore scripts/motion-inventory.md' });
  }
  for (const rel of uncovered) {
    findings.push({ rule: 'inventory-coverage', file: rel, line: 1, col: 1, message: 'component file missing from MOTION_INVENTORY.md' });
  }
  if (asJson) {
    console.log(JSON.stringify({ findings }, null, 2));
  } else if (findings.length > 0) {
    for (const f of findings) console.log(`${f.file}:${f.line}:${f.col}: ${f.message} (${f.rule})`);
    console.log(`\nmotion-consistency: ${findings.length} problem(s)`);
  } else {
    console.log('motion-consistency: clean');
  }
  process.exit(findings.length > 0 ? 1 : 0);
}
