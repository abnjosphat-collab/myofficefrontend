# MOTION_INVENTORY — every element, one row (motion half, 29 Oct 2026)

States: **done** (first run, proof cited) / **to do N1** (this batch) /
**to do N2** (next batch) / **no motion** (reason). Gallery sections:
Springs, AnimatedIcon, IconSwap, Number, Presence, DataRegion, Indicator,
Overlay, Press, Zoom, Matrix + new N1: Selection, Progress, Disclosure,
Toast, Sidebar. A check in `scripts/motion-consistency.mjs` fails if any
non-test tsx under the four dirs below is missing from this file.

## Layer (`components/ui-system/motion/`) — done, B3 (`6198471`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| presets (smooth/gentle/snappy/quick, FADE, SPIN, HIGHLIGHT_WASH_S, CHECK/SAVE holds) | `motion/presets.ts` | the only duration/bounce source; cap test | done | Springs |
| MotionProvider / useMotionSafe / useIsReducedMotion | `motion/MotionProvider.tsx`, `useMotionSafe.ts` | default smooth, `reducedMotion="user"`, SSR-match settle | done (B5 #418 fix) | Springs |
| AnimatedIcon (bounce/wiggle discrete; pulse/rotate/scale/connecting indefinite; appear/disappear) | `motion/AnimatedIcon.tsx` | effect-meaning matrix | done | AnimatedIcon |
| IconSwap (down-up default, up-up progress, slash magic-replace) | `motion/IconSwap.tsx` | content replace | done | IconSwap |
| NumberTransition (digit columns, no per-frame renders, SR final only) | `motion/NumberTransition.tsx` | number roll | done | Number |
| Presence / MotionList / MotionListItem / MotionTable (fade+6px in, fade+collapse out, 1.2 s wash) | `motion/Presence.tsx` | appear/disappear, insert highlight | done | Presence |
| Indicator (measurement + CSS spring, no layoutId) | `motion/Indicator.tsx` | sliding selection | done | Indicator |
| DrawerDragPanel (coarse-pointer drag, velocity kept) | `motion/DrawerDragPanel.tsx` | drawer gesture | done | Overlay |
| SheetDragPanel (handle-only coarse-pointer drag down, velocity kept) | `motion/SheetDragPanel.tsx` | sheet gesture | done | — (overtime pilot) |
| ZoomLink / ZoomTarget / ZoomBoundary / zoomRegistry | `motion/Zoom.tsx`, `zoomRegistry.ts` | card/detail/button zoom, mid-flight reversal, missing-source fallback | done | Zoom |
| RouteFade (page-to-page FADE on pathname change; reduced and /tools render untouched) | `motion/RouteFade.tsx` | route change | done | — (layout) |

## New layer pieces — to do N1

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| CheckMark (tick stroke 0→1 snappy ≈0.15 s, reverse; indeterminate bar scales from centre) | `motion/CheckMark.tsx` (new) | selection tick draw | to do N1 | Selection ticks |
| ProgressFill bar (scaleX smooth) + ring (dashoffset smooth, ≤0.5 s) + indeterminate pulse + NumberTransition % | `motion/ProgressFill.tsx` (new) | fill/progress | to do N1 | Progress |
| Disclosure (chevron 90° snappy + content Presence smooth, reversible; reduced fade) | `motion/Disclosure.tsx` (new) | show-more/collapsible | to do N1 | Disclosure |

## Overlays (`components/ui-system/overlays/`) — done unless noted

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| Dialog (scale 0.98→1 smooth + fade quick; zoomId path) | `overlays/Dialog.tsx` | surface open | done B3/B4 | Overlay |
| Drawer (edge slide gentle; drag-dismiss; zoom-drawer path) | `overlays/Drawer.tsx` | surface open | done B3/B4 | Overlay |
| BottomSheet (bottom slide gentle; handle drag-dismiss; zoom-sheet fallback) | `overlays/BottomSheet.tsx` | surface open | done (pilot: overtime detail phones) | — (overtime pilot) |
| Menu / Popover / Tooltip (fade + 4 px from trigger side, 0.15 s) | `overlays/Menu.tsx`, `Popover.tsx`, `Tooltip.tsx` via `surfaces.ts` | surface open | done B3 | Overlay |
| Select list, Combobox list | `overlays/Select.tsx`, `Combobox.tsx` via `surfaces.ts` | surface open; highlight instant (keyboard); selected check appears | done B3 | Overlay |
| Confirm | `overlays/Confirm.tsx` | Dialog motion (scale+fade); button-source zoom NOT applied — promise API erases the source (ASSUMPTIONS.md) | done (Dialog part); zoom no-motion + reason | Overlay |
| PointerEventsGuard | `overlays/PointerEventsGuard.tsx` | no motion (null render; B5 wedge fix) | no motion (non-visual) | — |
| dialogFocus | `overlays/dialogFocus.ts` | no motion (focus helper) | no motion (non-visual) | — |

## Primitives (`components/ui-system/primitives/`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| Button / IconButton (Press 0.98 snappy CSS; success + iconSwap IconSwap up-up; pending spinner instant) | `primitives/Button.tsx` | press + replace | done B3/B4 | Press, IconSwap |
| Tabs indicator | `primitives/Tabs.tsx` | sliding pill, spring token | done B3 | Indicator |
| Segmented pill | `primitives/Segmented.tsx` | SlidingIndicator | done B3 | Indicator |
| Card | `primitives/Card.tsx` | none of its own; moves only as MotionList child by callers | no motion (container) | Presence |
| Checkbox (tick + indeterminate) | `primitives/Checkbox.tsx` | CheckMark stroke draw/reverse, indeterminate centre-scale | to do N1 | Selection ticks |
| Field errors (message fade + 2 px rise in, fade out, reserved min-height; icon wiggles once on first-error) | `primitives/Field.tsx` | Presence + ErrorWiggle | partly (wiggle done B4; fade+reserve to do N1) | Presence, AnimatedIcon |
| Focus-first-error dispatch | `patterns/focusFirstError.ts` | no motion (event only) | no motion (non-visual) | — |
| Input / SearchField input | `primitives/Input.tsx`, `SearchField.tsx` | colour fade on focus only; nothing on typing (restraint) | no motion (typing) | — |
| SearchField spinner | `primitives/SearchField.tsx` | spinner rotate while loading | done (shared spinner) | AnimatedIcon |
| Progress bar + % | `primitives/Progress.tsx` | ProgressFill (scaleX, no width anim) + rolling % | to do N1 | Progress |
| Rating (read-only 1–5 display, colour never sole signal) | `primitives/Rating.tsx` | no motion (read-only display, never interactive) | no motion + reason | — |
| EmailLink / PhoneLinks (displayed email and phone values) | `primitives/ContactLink.tsx` | no motion (plain anchors; hover underline only) | no motion + reason | — |
| Skeleton / SkeletonRows | `primitives/Skeleton.tsx` | calm opacity pulse (`animate-pulse`, no shimmer; stopped under reduced motion by the global rule); crossfade out via DataRegion | done (pulse is the calm token; verified 29 Oct) | DataRegion |
| StatusBadge value/tone change | `primitives/Badge.tsx` | content crossfade 0.15 s (Presence swapKey, IconSwap-style) | to do N1 | Presence |
| Tag chips (picked values) | `primitives/Badge.tsx` (Tag) | Presence appear/disappear | to do N1 | Presence |
| CountBadge | `primitives/Badge.tsx` | rolls via NumberTransition where counts change (BellBadge done) | done B4 (BellBadge) | Number |

## Patterns (`components/ui-system/patterns/`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| BellBadge (count rolls, 9+ cap) + IconButton bounceTrigger | `patterns/BellBadge.tsx` | bounce on rise + number roll | done B4 | AnimatedIcon, Number |
| BulkBar (Presence + rolling counts incl. filter-driven) | `patterns/BulkBar.tsx` | appear/disappear + number roll | done B4 | Presence, Number |
| documents local BulkBar | `app/documents/BulkBar.tsx` | Presence + rolling count sentence | done B4s3 | Presence |
| BulkEdit | `patterns/BulkEdit.tsx` | dialog/form motion of its host (no own motion) | done via host | Overlay |
| Chart frame (first-draw 400 ms ease-out, still 450 ms after; never on refresh/filter; static reduced) | `patterns/Chart.tsx` | first draw only | done B4s4 | Matrix |
| ChartPanel / Distribution bars | `patterns/ChartPanel.tsx`, `Distribution.tsx` | static (plain widths, no animation) | no motion (chart restraint) | — |
| ChoiceCards selection | `patterns/ChoiceCards.tsx` | tick draws via CheckMark; selected-card ring fades (already `transition-colors`) | to do N1 (tick) | Selection ticks |
| DataRegion (skeleton→content crossfade 0.15 s phases, identical both modes) | `patterns/DataRegion.tsx` | crossfade | done B3 | DataRegion |
| EmptyState icon | `patterns/DataRegion.tsx:22` (EmptyState) | AnimatedIcon appear once on first show | to do N1 | AnimatedIcon |
| DataTable rows (fade on add/remove, stillKey remount; `rowZoomId` registers the tr as a zoom source, same id namespace as cards) | `patterns/DataTable.tsx` | fade-only + zoom (caller-wired) | done B4, zoom N5 (maintenance rows) | Presence, Zoom |
| DestinationSearch / ShellSearch / HomeSearch results panel | `patterns/DestinationSearch.tsx`, `app-shell/ShellSearch.tsx`, `home/HomeSearch.tsx` | surface motion on open; nothing per keystroke | done B3 (surface) | Overlay |
| ExportButton / DownloadButton (IconSwap download→spinner→check, toast + row count) | `patterns/ExportButton.tsx`, `shared/DownloadButton.tsx` | replace + appear | done B4 | IconSwap |
| Fact | `patterns/Fact.tsx` | none (static label/value) | no motion (static text) | — |
| FormDialog (saving→saved 0.25 s hold→close, submit success, first-error wiggle) | `patterns/FormDialog.tsx` | replace + wiggle | done B4 | IconSwap, AnimatedIcon |
| FormGuard | `patterns/FormGuard.tsx` | no UI (close-confirm hook) | no motion (non-visual) | — |
| LoadingPulse | `patterns/LoadingPulse.tsx` | calm pulse (permanent framer exception, B3) | done (exception) | DataRegion |
| MetricTile (numbers roll; selected ring fades; strings static) | `patterns/MetricTile.tsx` | number roll + colour fade | done B4 | Number |
| MoreMenu | `patterns/MoreMenu.tsx` | menu surface | done B3 | Overlay |
| MultiSelectFilter chips + button count ("3 types") | `patterns/MultiSelectFilter.tsx` | chips Presence; count rolls | to do N1 | Presence, Number |
| OptionChecklist / PeopleChecklist rows + chips + count line | `patterns/OptionChecklist.tsx`, `PeopleChecklist.tsx` | Checkbox→CheckMark; chips Presence; count rolls | to do N1 | Selection ticks, Presence, Number |
| PeoplePicker | `patterns/PeoplePicker.tsx` | checklist/dialog motion of its parts (no own motion) | done via parts | Selection ticks |
| NameTypeahead (type-to-search name box; inline completion + popover list) | `patterns/NameTypeahead.tsx` | popover surface of its parts (no own motion) | done via parts | Overlay |
| nameMatch (rankNames/inlineCompletion) | `patterns/nameMatch.ts` | no motion (pure ranking helper) | no motion (non-visual) | — |
| PageHeader | `patterns/PageHeader.tsx` | none (static title block) | no motion (static) | — |
| Pagination ("Page X of Y" static) | `patterns/Pagination.tsx` | none (B4-5: matrix row skipped, not improvised) | no motion + reason | — |
| RecordActions | `patterns/RecordActions.tsx` | menu/dialog motion of its parts | done via parts | Overlay |
| RecordCard (selectable checkbox; moves as MotionList child; ZoomLink by callers) | `patterns/RecordCard.tsx` | appear/disappear + zoom (caller-wired) | done B4 (callers) | Presence, Zoom |
| UpdatedCaption ("Updated just now") | `patterns/UpdatedCaption.tsx` | none (quiet caption; re-renders on 30 s beat, no transition) | no motion (caption) | — |
| ViewToggle pill | `patterns/ViewToggle.tsx` | SlidingIndicator (1.0→1.08 scale stays: selected option scales while selected) | done B3/B4 | Indicator |
| tableLogic / dataStatus | `patterns/tableLogic.ts`, `dataStatus.ts` | no motion (pure logic) | no motion (non-visual) | — |

## Shell (`components/ui-system/shell/`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| SidebarFrame collapse (labels crossfade first, rail width on one CSS spring; main content settles, no animation) | `shell/Frame.tsx:70-98` | spring width + label fade | partly (width on `duration-slow`+`ease`, no crossfade → to do N1) | Sidebar |
| Sidebar drawer (mobile, Radix slide) | `shell/Frame.tsx:111-129` | slide from left | done | Overlay |
| Nav active indicator (desktop bar + mobile strip) | `shell/Frame.tsx:55-63`, `shell/Nav.tsx` | sliding bar, spring | done B3/B4 | Indicator |
| TopBar / AppFrame | `shell/Frame.tsx` | none (sticky chrome) | no motion (chrome) | — |

## Shared (`components/shared/`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| Compressor floor: view pill, view switch, runway + drawer expanders, chevrons, pods, week bars, `AnimatedText` titles | `app/compressors/*`, `shared/floor/motion.tsx`, `floor.module.css` | pill slide; Presence crossfade/expand; chevron snappy; pods enter; bars sweep | done N2 (pods MotionList + UnitGrid memo, bars scaleY, AnimatedText to Presence fade, Slab press) | Presence, Indicator |
| Floor Slab / CountUp / Ring / Fan / AnimatedText | `shared/floor/motion.tsx` | CountUp→NumberTransition done; Ring gentle token; Fan CSS loops kept (B4-13); Slab static; AnimatedText per-word rise | done N2 (Ring via ProgressFill, AnimatedText via Presence fade, Slab press) | Number |
| FloorBackdrop / FloorProvider / themes / signals | `shared/floor/FloorBackdrop.tsx`, `FloorProvider.tsx`, `floor-themes.css`, `themes.ts`, `signals.ts` | canvases keep look, stop when hidden, static frame reduced (MeshCanvas visibility + reduced gates) | done (verified 29 Oct) | — |
| Deep-space canvases (AuthLayout, ToolsModals) | `shared/deep-space/*` (3 files) | keep look; stop when hidden; static frame reduced (rAF cancel + `document.hidden` + reduced gates) | done (verified 29 Oct) | — |
| TagField chips | `shared/TagField.tsx` | chips Presence; (count n/a — list only) | to do N1 | Presence |
| PhotoUpload progress + thumbnails | `shared/PhotoUpload.tsx` | ProgressFill + new-thumbnail appear / removed collapse-out | to do N1 | Progress, Presence |
| SignaturePad thumbnails | `shared/SignaturePad.tsx` | new appears / removed collapses (Presence/MotionList) | to do N1 | Presence |
| Timesheet DayBreakdown / DayCards / DayTable / TotalsStrip | `shared/timesheet/*` | table/list motion of hosts (no own motion) | done via hosts | Presence |
| ContactButtons / DallaglioLogo / ListInput / PersonInput / PredictiveInput / RecentChoices / RecordHistory / RegisterCheck / SectionBadge / ShiftTimeRange / SignatureField / SparesEditor / SuggestField | `shared/*.tsx` (13 files) | field/menu/dialog motion of their parts (no own motion) | done via parts | — |
| Appearance fields + provider | `ui-system/appearance/*` | none (settings controls use Checkbox/Segmented parts) | done via parts | — |
| Foundations (glyph set, class helpers, chart theme) | `ui-system/foundations/Icon.tsx`, `glyphs.ts`, `icon-meanings.ts`, `cn.ts`, `gestures.ts`, `typography.ts`, `chartTheme.ts` | none of their own (glyphs move only inside AnimatedIcon/IconSwap; press/close tokens consumed by Buttons) | no motion (foundations) | — |
| Barrels | `ui-system/index.ts`, `motion/index.ts` | re-export only, no motion of their own | no motion (non-visual) | — |
| Shared hooks (`useResetOnOpen`, `useMarkDirty`, `useActionFeedback`, `useMediaQuery`, `usePersistentState`…) | `lib/*`, `ui-system/hooks/*` | no motion (logic only) | no motion (non-visual) | — |

## App shell + home (`components/app-shell/`, `components/home/`)

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| ShellNotifications panel + items + unread dot | `app-shell/ShellNotifications.tsx` | Popover surface done; items → MotionList/Presence; unread dot appears/disappears | partly (to do N1: items + dot) | Overlay, Presence |
| AccountMenu (+ sign-in dialog, SecurityPanel) | `app-shell/AccountMenu.tsx` | menu + dialog surfaces done; loading avatar already calm `animate-pulse` (reduced-safe globally) | done (verified 29 Oct) | Overlay |
| QuickActionsManagePanel | `app-shell/QuickActionsManagePanel.tsx` | shared Dialog surface (no own motion) | done via host (verified 29 Oct) | Overlay |
| ActiveNoticesPopup | `app-shell/ActiveNoticesPopup.tsx` | Presence + MotionList | done B4 | Presence |
| ShellSidebar / ShellTopBar / ShellBrand / ShellSettings / ShellFeedback | `app-shell/*` | nav bars + dialog/menu surfaces of parts | done B3/B4 | Indicator, Overlay |
| AuthForm / AuthLayout / mfa-ui | `app-shell/auth/*`, `mfa-ui.tsx` | dialog surface + deep-space canvas rules | done / verify N1 | Overlay |
| AppShell / context / ServiceWorkerRegistrar / UsageTracker | `app-shell/*` | no motion (chrome/logic) | no motion (non-visual) | — |
| HomeSearch + ModuleBrowser + Snapshot | `home/HomeSearch.tsx`, `ModuleBrowser.tsx`, `Snapshot.tsx` | search surface done (both render shared DestinationSearch); module rows static | done B3 (surface; verified 29 Oct) | Overlay |
| useTypewriterPlaceholder | `home/useTypewriterPlaceholder.ts` | typewriter guide (permanent framer exception, B3) | done (exception) | — |

## Page-local animations (all card pages done B4s2: MotionList + calmKey + ZoomLink card/detail + New-button zoom)

Covered pages: maintenance, breakdowns, contractors, drivers, employees,
equipment, inventory, leaves, noticeboard, overtime, pachedu, PPE, pto,
requisitions, safety_complaints, services, sheq_inspection, shifts,
sop-library, spares, standby, tasks-events, vfl, work_stoppage, documents
(FileList/FolderGrid), tools (ToolPod), compliance-register,
condition-monitoring, near_miss, availabilities, admin. Motion = the shared
pieces above; no page owns timing. Exceptions: compressors (own CSS enter —
to do N2), `test-homepage/*` (design study, permanent exception),
`/dev/motion` (the gallery itself), `/personell`, `/testtools`,
`/deep-space-preview`, `/login-preview` (untouched by rule).

## Toaster

| Element | File | Motion | State | Gallery |
|---|---|---|---|---|
| `<Toaster>` enter from edge (smooth spring), stack re-flow, swipe keeps velocity, success appears once / error wiggles once, reduced fade | `app/layout.tsx:120` (sonner, no fork) + `patterns/ToastSetup.tsx` | spring tokens + AnimatedIcon | to do N1 | Toast |

## No motion, on purpose (plan §2.2 + matrix "not used")

Page navigation, sorting, filtering, typing, pagination, hovering ordinary
rows, chart redraws after refresh/filter, input focus (colour fade only),
keyboard highlight in lists, `/personell`, `/testtools`,
`/deep-space-preview`, `/login-preview`, breathe/parallax/page-transitions/
scroll-linked/confetti (never calm), `animate-bounce`/`animate-ping`
(banned), page-to-page transitions (restraint). Star/pin/favourites keep the
instant flip (one glyph, B4-22/27); sound-mute has no icon control (B4-6);
toggle switches flip instantly (colour + label carry state); "Page X of Y",
Tabs/Nav/FolderTree counts, "n of m" captions static (B4-5).