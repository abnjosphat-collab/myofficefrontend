// components/app-shell/modules.ts — shared module/category data + usage tracking,
// extracted from app/page.tsx so any page's shell (sidebar, search, footer) can use it.
// Icons come from the UI system's glyph layer (components/ui-system/foundations/glyphs.ts); categories are told apart by name and
// glyph, not by colour.
import {
  Users, ToolCase, Package, CalendarDays, Fan,
  HardHat, UserGear, NotePencil, Wrench, LineChart, Clock4, Megaphone,
  Layers, ShieldAlert, FileWarning, PackageOpen,
  Target, MessageSquareWarning, Upload, PackageMinus,
  Activity, FileCheck2, TrendingUp,
  HeartHandshake, GraduationCap, FileBarChart,
  Shield, Clock, Calculator, ClipboardCheck, AlertTriangle,
  Eye, Folder, AlertOctagon,
  ClipboardList, ClipboardPlus, Plus, User, Gauge,
  Sun, Receipt, Settings, Award, Truck, Radar,
  FileCheck, LayoutDashboard, IdentificationCard,
  ListTodo, BookOpen, History, FlaskConical, Car, Sparkles,
} from '@/components/ui-system';
import type { UserRole } from '@/lib/supabase';
import { trackModuleOpen } from '@/lib/usage';

export interface Module {
  icon: React.ElementType;
  title: string;
  description: string;
  href: string;
  /** Owning catalogue module, for search-index entries (sub-pages, quick actions) that follow its visibility. */
  parentHref?: string;
  /** One-line note under the sidebar row. */
  hint?: string;
  /** Cutover-hidden: kept out of everyday navigation (sidebar, Home, search destinations,
   * favorites, recents, quick actions) while the route, deep links and search-parent
   * resolution keep working. Reads/preferences are untouched — visibility only. */
  hidden?: boolean;
  tags?: string[];
  badge?: string;
  featured?: boolean;
  metrics?: { label: string; value: string }[];
}

export interface Category {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  modules: Module[];
  /** Minimum role required to see this category at all (grid + sidebar + search).
   * Omitted = visible to everyone signed in, same as every existing category. */
  minRole?: UserRole;
}

export interface QuickAction {
  id: string;
  icon: React.ElementType;
  label: string;
  href: string;
  removable?: boolean;
  auto?: boolean;
  /** Static shortcuts from QUICK_ACTIONS — dismissed by id, not href. */
  builtin?: boolean;
}

export const CATEGORIES: Category[] = [
  {
    id: 'core', title: 'Core Management', description: 'Foundational business operations',
    icon: Layers,
    modules: [
      { icon: Users,    title: 'Personnel',  description: 'Employee profiles & team structure', href: '/employees',  tags: ['HR', 'People'], badge: '12', featured: true, metrics: [{ label: 'Active', value: '48' }, { label: 'Departments', value: '6' }] },
      { icon: ToolCase, title: 'Equipment', description: 'Track equipment across your site',  href: '/equipment',  tags: ['Equipment'], badge: '48', hidden: true, metrics: [{ label: 'Total', value: '234' }, { label: 'In Use', value: '189' }] },
      { icon: Package,  title: 'Inventory',  description: 'Manage stock levels & reorder points', href: '/inventory',  tags: ['Stock'], badge: '156', metrics: [{ label: 'Items', value: '1.2k' }, { label: 'Low Stock', value: '8' }] },
      { icon: Folder,   title: 'Documents',  description: 'Centralised document repository', href: '/documents',  tags: ['Files'], badge: '234', metrics: [{ label: 'Total', value: '2.4k' }, { label: 'Recent', value: '34' }] },
      { icon: BookOpen, title: 'SOP Library', description: 'Living, versioned standard operating procedures', href: '/sop-library', tags: ['SOPs', 'Governance'] },
      { icon: PackageMinus, title: 'Stock Issues', description: 'Items issued to personnel', href: '/issues', tags: ['Inventory'], badge: '19' },
      { icon: Receipt,      title: 'Quotations',   description: 'Generate customer quotations', href: '/quotations', tags: ['Finance'] },
      { icon: Truck,        title: 'Drivers',      description: 'Authorised driver register', href: '/drivers', tags: ['Fleet'] },
      { icon: HardHat,      title: 'Contractors',  description: 'Contractor & vendor management', href: '/contractors', tags: ['Vendors'] },
      { icon: Award,        title: 'Competency',   description: 'Employee competency matrix', href: '/competency', tags: ['HR', 'Skills'] },
      { icon: Settings,     title: 'Admin Panel',  description: 'System administration', href: '/admin', tags: ['System'] },
    ],
  },
  {
    id: 'annoyances', title: 'Annoyances', description: 'Small daily interruptions, handled in one place',
    icon: ClipboardPlus,
    modules: [
      { icon: ClipboardPlus,  title: 'Requisitions', description: 'Purchase & supply requests, with Sage references', href: '/requisitions', tags: ['Procurement', 'Sage'], badge: '7' },
      { icon: IdentificationCard, title: 'Visitor gate passes', description: 'Visitor passes: prepare, print, sign and file', href: '/visitor-passes', tags: ['Visitors', 'Gate', 'Access'] },
      { icon: IdentificationCard, title: 'Staff requisitions', description: 'Staffing requests: budget, vacant positions, justification and sign-off', href: '/staff-requisitions', tags: ['Staffing', 'Vacancies', 'HR'] },
    ],
  },
  {
    id: 'manager-tools', title: 'Manager Tools', description: 'Planning and progress tracking for managers',
    icon: ListTodo, minRole: 'manager',
    modules: [
      { icon: ListTodo, title: 'Events & Tasks', description: 'Post events and to-dos, track completion by type', href: '/tasks-events', tags: ['Planning'] },
      { icon: History, title: 'Recently deleted', description: 'Put back records deleted anywhere in MyOffice', href: '/recently-deleted', tags: ['Recovery'] },
    ],
  },
  {
    id: 'operations', title: 'Operations & Maintenance', description: 'Keep operations running smoothly',
    icon: Wrench,
    modules: [
      { icon: ClipboardCheck, title: 'Maintenance',  description: 'Work orders & PM schedules',  href: '/maintenance',  tags: ['Work Orders'], badge: '23', hidden: true, metrics: [{ label: 'Open', value: '12' }, { label: 'Completed', value: '156' }] },
      { icon: AlertTriangle,  title: 'Breakdowns',   description: 'Log equipment breakdowns',    href: '/breakdowns',   tags: ['Failures'], badge: '4', metrics: [{ label: 'Critical', value: '2' }, { label: 'MTTR', value: '4.2h' }] },
      { icon: PackageOpen,    title: 'Spares',       description: 'Spare parts inventory',       href: '/spares',       tags: ['Parts'], badge: '89', metrics: [{ label: 'Available', value: '342' }, { label: 'On Order', value: '56' }] },
      { icon: Fan,            title: 'Compressors',  description: 'Monitor compressor health',  href: '/compressors',  tags: ['Equipment'], badge: '6', metrics: [{ label: 'Running', value: '4' }, { label: 'Efficiency', value: '87%' }] },
      { icon: Wrench,         title: 'Third Party Services', description: 'Contractor jobs through the PR/PO/GRV approval circuit', href: '/services', tags: ['Services', 'Invoices', 'Contractors'], badge: '34' },
      { icon: Radar,          title: 'Condition Monitoring', description: 'Oil, vibration & thermography', href: '/condition-monitoring', tags: ['Predictive'] },
      { icon: TrendingUp,     title: 'Reliability',      description: 'MTBF / MTTR metrics', href: '/reliability', tags: ['Metrics'] },
      { icon: FileCheck2,     title: 'Job Cards',        description: 'Work order job cards', href: '/job-cards', tags: ['Work Orders'] },
    ],
  },
  {
    id: 'time', title: 'Time & Attendance', description: 'Time tracking and leave management',
    icon: Clock4,
    modules: [
      { icon: NotePencil,   title: 'Timesheets', description: 'NEC cycle (13th–12th) and artisan daily timesheets', href: '/timesheets', tags: ['Attendance', 'NEC', 'Artisans', 'HR'], badge: '42', metrics: [{ label: 'Today', value: '38' }, { label: 'On Leave', value: '4' }] },
      { icon: Calculator,   title: 'Overtime',   description: 'Overtime requests & approvals', href: '/overtime',   tags: ['Payroll'], badge: '6', featured: true, metrics: [{ label: 'Pending', value: '3' }, { label: 'Approved', value: '12' }] },
      { icon: CalendarDays, title: 'Leaves',     description: 'Leave applications & balances', href: '/leaves',     tags: ['HR'], badge: '18', featured: true, metrics: [{ label: 'Pending', value: '5' }, { label: 'Available', value: '87' }] },
      { icon: Sun,          title: 'Shifts',     description: 'Shift cycles & standby rosters', href: '/shifts',     tags: ['Scheduling'], badge: '9' },
      { icon: Clock,        title: 'Standby',    description: 'Who stands standby each week, and who answers as duty official', href: '/standby', tags: ['Scheduling'], badge: '8', metrics: [{ label: 'On Call', value: '6' }, { label: 'Coverage', value: '92%' }] },
      { icon: Gauge,        title: 'Availabilities', description: 'Equipment availability records', href: '/availabilities', tags: ['Uptime'], badge: '11' },
      { icon: Gauge,        title: 'Availability Overview', description: 'Equipment availability dashboard', href: '/availability', tags: ['Uptime'] },
    ],
  },
  {
    id: 'safety', title: 'Safety & Compliance', description: 'Highest safety standards',
    icon: Shield,
    modules: [
      { icon: UserGear,      title: 'PPE',              description: 'Protective equipment tracking',  href: '/ppe',             tags: ['Safety'], badge: '56', featured: true, metrics: [{ label: 'Issued', value: '234' }, { label: 'Due', value: '18' }] },
      { icon: ClipboardList, title: 'SHEQ Inspections', description: 'Structured safety inspections', href: '/sheq_inspection', tags: ['Compliance'], badge: '12', metrics: [{ label: 'Due', value: '4' }, { label: 'Completed', value: '89' }] },
      { icon: FileWarning,   title: 'Near Miss',        description: 'Near miss reporting',            href: '/near_miss',       tags: ['Incidents'], badge: '3', metrics: [{ label: 'Open', value: '2' }, { label: 'Resolved', value: '47' }] },
      { icon: AlertOctagon,  title: 'Work Stoppage',    description: 'SHEQ hold points tracking',     href: '/work_stoppage',   tags: ['Safety'], badge: '1' },
      { icon: ShieldAlert,   title: 'SHEQ',             description: 'Safety & quality hub',          href: '/sheq',            tags: ['Compliance'], badge: '28' },
      { icon: Eye,           title: 'VFL',              description: 'Visible Felt Leadership',       href: '/vfl',             tags: ['Leadership'], badge: '9' },
      { icon: Target,        title: 'PTO',              description: 'Planned Task Observation',      href: '/pto',             tags: ['Observation'], badge: '5' },
      { icon: MessageSquareWarning, title: 'Complaints', description: 'Safety complaints register',   href: '/safety_complaints', tags: ['Complaints', 'Safety'], badge: '2' },
      { icon: FileCheck,     title: 'Compliance Register', description: 'Statutory compliance tracking', href: '/compliance-register', tags: ['Compliance'] },
      { icon: HeartHandshake, title: 'Pachedu',     description: 'Behavioural safety observations', href: '/pachedu', tags: ['Observation'] },
      { icon: GraduationCap, title: 'Training',      description: 'Training & certification tracking', href: '/training', tags: ['Certifications'] },
    ],
  },
  {
    id: 'analytics', title: 'Analytics & Insights', description: 'Turn data into intelligence',
    icon: LineChart,
    modules: [
      { icon: Megaphone, title: 'Notice Board',  description: 'Company announcements', href: '/noticeboard',   tags: ['Comms'], badge: '3' },
      { icon: LayoutDashboard, title: 'Engineering Dashboard', description: 'Live engineering KPIs', href: '/engineering-dashboard', tags: ['Dashboard'] },
      { icon: FileBarChart,    title: 'Engineering Report',    description: 'Monthly engineering report', href: '/engineering_report', tags: ['Reports'] },
      { icon: Activity,        title: 'Usage Analyzer',        description: 'How the app is used — clicks, dwell, feedback', href: '/usage-analyzer', tags: ['Analytics'] },
    ],
  },
  {
    id: 'experimental', title: 'Experimental', description: 'New modules being proven with the teams',
    icon: FlaskConical,
    modules: [
      { icon: Car, title: 'Vehicles', description: 'Fleet register & service countdowns by km and engine hours', href: '/vehicles', tags: ['Fleet', 'Vehicles', 'Service'] },
      { icon: CalendarDays, title: 'Leave Plans', description: 'Planned leave by month, ahead of requests', href: '/leave-plans', tags: ['Leave', 'Plans', 'Roster'] },
      { icon: Users, title: 'Employees experiment', description: 'Prototype register layout — synthetic people only', href: '/experimental/employees', tags: ['HR', 'People', 'Prototype'] },
      { icon: ClipboardList, title: 'NEC timesheets experiment', description: 'Person-first NEC recording loop — synthetic people only', href: '/experimental/nec-timesheets', tags: ['Timesheets', 'Payroll', 'Prototype'] },
      { icon: Sparkles, title: 'Lifted person record', description: 'One person’s record in the lifted-card style — live register data', href: '/experimental/person-record', tags: ['Design', 'Prototype', 'People'] },
    ],
  },
  {
    id: 'cmms', title: 'CMMS', description: 'Computerised maintenance management — assets, work orders, PM templates, parts, contacts, assignments',
    icon: Gauge,
    modules: [
      { icon: Wrench, title: 'Assets', description: 'Every asset in the CMMS register', href: '/cmms/assets', tags: ['CMMS', 'Assets', 'eMaint'] },
      { icon: ClipboardCheck, title: 'Work orders', description: 'Operational work orders (the maintenance register)', href: '/maintenance', tags: ['CMMS', 'Work Orders', 'Maintenance'] },
      { icon: CalendarDays, title: 'PM templates', description: 'Planned preventive templates and their intervals', href: '/cmms/scheduled-work-orders', tags: ['CMMS', 'Scheduled', 'PM', 'Templates', 'Work Orders'] },
      { icon: Package, title: 'Parts', description: 'The parts catalogue, linked to spares stock', href: '/cmms/parts', tags: ['CMMS', 'Parts', 'Catalogue'] },
      { icon: Users, title: 'Contacts', description: 'Personnel-register people linked to CMMS', href: '/cmms/contacts', tags: ['CMMS', 'Contacts', 'People'] },
      { icon: ClipboardList, title: 'Assignments', description: 'Who is assigned to which work, and when', href: '/cmms/assignments', tags: ['CMMS', 'Assignments', 'Work'] },
    ],
  },
];

export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'upload',  icon: Upload,   label: 'Upload Document',  href: '/documents', builtin: true, removable: true },
  { id: 'add-emp', icon: User,     label: 'Add Employee',     href: '/employees', builtin: true, removable: true },
];

/**
* Search-index only: real sub-pages that are not sidebar modules. Ranked by
* the shell search beside the catalogue; visibility follows the parent module.
*/
export const SEARCH_PAGES: Module[] = [
  { icon: History, title: 'Machine history', description: 'Past readings and defects for one machine', href: '/equipment/history', parentHref: '/equipment', tags: ['equipment', 'history', 'readings', 'defects'] },
  { icon: ClipboardCheck, title: 'Machine checklists', description: 'Daily, weekly and monthly machine checks', href: '/equipment/checklists', parentHref: '/equipment', tags: ['equipment', 'checklists', 'daily', 'weekly', 'monthly'] },
  { icon: LineChart, title: 'Breakdown analytics', description: 'Failure patterns and downtime analysis', href: '/breakdowns/analytics', parentHref: '/breakdowns', tags: ['breakdowns', 'analytics', 'downtime', 'failures'] },
  { icon: ClipboardList, title: 'Shared lists', description: 'Department and section lists used across the ERP', href: '/admin/lists', parentHref: '/admin', tags: ['admin', 'lists', 'departments', 'sections'] },
  { icon: Upload, title: 'Import work orders', description: 'Load job cards from a spreadsheet', href: '/maintenance/import', parentHref: '/maintenance', tags: ['maintenance', 'import', 'work orders', 'spreadsheet', 'upload'] },
  { icon: FileCheck2, title: 'Print job card', description: 'Print a job card for the workshop', href: '/maintenance/print', parentHref: '/maintenance', tags: ['maintenance', 'print', 'job card'] },
  { icon: Upload, title: 'Import spares from a spreadsheet', description: 'Bulk-load spares from a spreadsheet', href: '/spares/import', parentHref: '/spares', tags: ['spares', 'import', 'spreadsheet', 'upload'] },
];

/** Search-index only: common create actions, landing on the owning module. */
export const SEARCH_ACTIONS: Module[] = [
  { icon: Plus, title: 'New leave request', description: 'Apply for leave', href: '/leaves', parentHref: '/leaves', tags: ['new', 'apply', 'leave', 'request'] },
  { icon: Plus, title: 'New overtime request', description: 'Submit an overtime request', href: '/overtime', parentHref: '/overtime', tags: ['new', 'submit', 'overtime', 'request'] },
  { icon: UserGear, title: 'Issue PPE', description: 'Issue protective equipment to an employee', href: '/ppe', parentHref: '/ppe', tags: ['issue', 'ppe', 'protective', 'equipment'] },
  { icon: Plus, title: 'New breakdown', description: 'Record a machine breakdown', href: '/breakdowns', parentHref: '/breakdowns', tags: ['new', 'breakdown', 'machine', 'fault'] },
  { icon: Plus, title: 'New requisition', description: 'Request spares through stores', href: '/spares', parentHref: '/spares', tags: ['new', 'requisition', 'spares', 'request'] },
  { icon: Gauge, title: 'Record a compressor reading', description: 'Capture running and loaded hours', href: '/compressors', parentHref: '/compressors', tags: ['compressor', 'reading', 'hours', 'record'] },
];

export const TOTAL_MODULES = CATEGORIES.reduce((sum, c) => sum + c.modules.filter(m => !m.hidden).length, 0);
export const TOTAL_CATEGORIES = CATEGORIES.length;

export const ALL_MODULES_BY_HREF = new Map<string, { module: Module }>(
  CATEGORIES.flatMap(c => c.modules.map(m => [m.href, { module: m }] as const))
);

// ─── Usage tracking (localStorage) — powers "frequently used" auto quick actions ──

export const USAGE_KEY = 'oz_moduleUsage';
export const AUTO_QA_DISMISSED_KEY = 'oz_qaDismissed';
export const BUILTIN_QA_DISMISSED_KEY = 'oz_qaBuiltinDismissed';
export const MANUAL_QA_KEY = 'oz_qaManual';
export const INTRO_SLIDES_HIDDEN_KEY = 'oz_introSlidesHidden';
export const FAVORITES_KEY = 'oz_favorites';
export const SIDEBAR_COLLAPSED_KEY = 'oz_sidebarCollapsed';
export const FREQUENT_THRESHOLD = 3;
export const FREQUENT_LIMIT = 3;

export function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
export function writeJSON(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable — non-fatal */ }
}

export function trackModuleUsage(href: string) {
  const counts = readJSON<Record<string, number>>(USAGE_KEY, {});
  counts[href] = (counts[href] ?? 0) + 1;
  writeJSON(USAGE_KEY, counts);
  // Also record a rich timestamped event for the Usage Analyzer (single
  // instrumentation point — every module-open caller flows through here).
  trackModuleOpen(href, ALL_MODULES_BY_HREF.get(href)?.module.title);
}
