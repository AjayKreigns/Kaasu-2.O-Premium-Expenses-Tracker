import {lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType} from 'react';
import {Theme} from '@astryxdesign/core/theme';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {VStack} from '@astryxdesign/core/Layout';
import {Spinner} from '@astryxdesign/core/Spinner';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Center} from '@astryxdesign/core/Center';
import {useToast} from '@astryxdesign/core/Toast';
import {
  BellAlertIcon,
  BuildingLibraryIcon,
  ChartPieIcon,
  Cog6ToothIcon,
  FlagIcon,
  HomeIcon,
  PresentationChartLineIcon,
  MoonIcon,
  PlusIcon,
  RocketLaunchIcon,
  Squares2X2Icon,
  ArrowsRightLeftIcon,
} from '@heroicons/react/24/outline';
import {defaultThemeSlug, themes} from './astryx-themes';
import {StoreProvider, useStore} from './state/store';
import {UIContext, type TxPrefill, type UIActions} from './state/ui';
import {LockScreen} from './components/LockScreen';
import {hasPin} from './lib/pin';
import {TransactionDialog} from './components/TransactionDialog';
import {BudgetDialog} from './components/BudgetDialog';
import {ImportDialog} from './components/ImportDialog';
import {StatementImportDialog} from './components/StatementImportDialog';
import {QuickAddBar} from './components/QuickAddBar';
import {AutoCapture} from './components/AutoCapture';

// Each page loads on first visit, so the first screen ships (and parses) far less code.
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({default: m.Dashboard})));
const Transactions = lazy(() => import('./pages/Transactions').then(m => ({default: m.Transactions})));
const Reports = lazy(() => import('./pages/Reports').then(m => ({default: m.Reports})));
const Accounts = lazy(() => import('./pages/Accounts').then(m => ({default: m.Accounts})));
const Budgets = lazy(() => import('./pages/Budgets').then(m => ({default: m.Budgets})));
const Goals = lazy(() => import('./pages/Goals').then(m => ({default: m.Goals})));
const Investments = lazy(() => import('./pages/Investments').then(m => ({default: m.Investments})));
const Bills = lazy(() => import('./pages/Bills').then(m => ({default: m.Bills})));
const Settings = lazy(() => import('./pages/Settings').then(m => ({default: m.Settings})));

type ThemeSlug = keyof typeof themes;
type Mode = 'light' | 'dark';
type PageId = 'dashboard' | 'transactions' | 'reports' | 'accounts' | 'budget' | 'goals' | 'investments' | 'bills' | 'settings';

const GROUPS: {title: string; pages: {id: PageId; label: string; icon: typeof HomeIcon}[]}[] = [
  {
    title: 'Overview',
    pages: [
      {id: 'dashboard', label: 'Dashboard', icon: Squares2X2Icon},
      {id: 'transactions', label: 'Transactions', icon: ArrowsRightLeftIcon},
      {id: 'reports', label: 'Reports', icon: ChartPieIcon},
    ],
  },
  {
    title: 'Plan',
    pages: [
      {id: 'accounts', label: 'Accounts', icon: BuildingLibraryIcon},
      {id: 'budget', label: 'Budgets', icon: FlagIcon},
      {id: 'goals', label: 'Goals', icon: RocketLaunchIcon},
      {id: 'investments', label: 'Investments', icon: PresentationChartLineIcon},
      {id: 'bills', label: 'Bills', icon: BellAlertIcon},
    ],
  },
  {title: 'App', pages: [{id: 'settings', label: 'Settings', icon: Cog6ToothIcon}]},
];
const PAGES = GROUPS.flatMap(g => g.pages);

const VIEWS: Record<PageId, ComponentType> = {
  dashboard: Dashboard,
  transactions: Transactions,
  reports: Reports,
  accounts: Accounts,
  budget: Budgets,
  goals: Goals,
  investments: Investments,
  bills: Bills,
  settings: Settings,
};

const PageLoading = () => (
  <Center height="100%">
    <Spinner label="Loading" size="lg" />
  </Center>
);

const PALETTES: {value: ThemeSlug; label: string}[] = [
  {value: 'neutral', label: 'Neutral'},
  {value: 'matcha', label: 'Matcha'},
  {value: 'stone', label: 'Stone'},
  {value: 'butter', label: 'Butter'},
  {value: 'chocolate', label: 'Chocolate'},
];

const readPage = (): PageId => {
  // '#/investments/12' is still the Investments page; the page reads the rest itself
  const id = window.location.hash.replace(/^#\/?/, '').split('/')[0] as PageId;
  return PAGES.some(p => p.id === id) ? id : 'dashboard';
};

function loadPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [slug, setSlug] = useState<ThemeSlug>(() => loadPref('kaasu_palette', Object.keys(themes) as ThemeSlug[], defaultThemeSlug as ThemeSlug));
  const [mode, setMode] = useState<Mode>(() =>
    loadPref<Mode>('kaasu_theme_mode', ['light', 'dark'], window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  );

  useEffect(() => {
    localStorage.setItem('kaasu_palette', slug);
  }, [slug]);
  useEffect(() => {
    localStorage.setItem('kaasu_theme_mode', mode);
  }, [mode]);

  return (
    <Theme theme={themes[slug]} mode={mode}>
      <StoreProvider>
        <Shell slug={slug} onSlug={setSlug} mode={mode} onMode={setMode} />
      </StoreProvider>
    </Theme>
  );
}

interface ShellProps {
  slug: ThemeSlug;
  onSlug: (s: ThemeSlug) => void;
  mode: Mode;
  onMode: (m: Mode) => void;
}

function Shell({slug, onSlug, mode, onMode}: ShellProps) {
  const {isReady, error, generatedCount, settings} = useStore();
  const showToast = useToast();
  const [page, setPage] = useState<PageId>(readPage);
  const [txDialog, setTxDialog] = useState<{open: boolean; id?: number; prefill?: TxPrefill}>({open: false});
  const [locked, setLocked] = useState(hasPin);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setPage(readPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (generatedCount > 0) {
      showToast({body: `Added ${generatedCount} recurring transaction${generatedCount === 1 ? '' : 's'} that came due`, uniqueID: 'recurring-added'});
    }
  }, [generatedCount, showToast]);

  const openTransaction = useCallback((id?: number, prefill?: TxPrefill) => setTxDialog({open: true, id, prefill}), []);
  const lockNow = useCallback(() => {
    if (hasPin()) setLocked(true);
  }, []);
  const actions = useMemo<UIActions>(
    () => ({openTransaction, openBudgets: () => setBudgetOpen(true), openImport: () => setImportOpen(true), openStatementImport: () => setStatementOpen(true), lockNow}),
    [openTransaction, lockNow],
  );

  // Re-lock after a period without any interaction
  useEffect(() => {
    if (locked || settings.lockMinutes <= 0 || !hasPin()) return;
    const ms = settings.lockMinutes * 60_000;
    let timer = window.setTimeout(() => setLocked(true), ms);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), ms);
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    events.forEach(e => window.addEventListener(e, bump, {passive: true}));
    return () => {
      window.clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, bump));
    };
  }, [locked, settings.lockMinutes]);

  // Quick add: press "A" anywhere outside a form field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (locked) return;
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'a' && e.key !== 'A')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      openTransaction();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openTransaction, locked]);

  // The sidebar is built from separately memoised parts. Changing page only changes which nav item is
  // selected; the header, the Add button, the quick-add box and the palette picker keep the same elements,
  // so React skips them instead of rendering them again on every tab switch.
  const navHeader = useMemo(() => <SideNavHeading heading="Kaasu" subheading="Expense tracker" icon={<Avatar name="Kaasu" src="./logo.png" size="md" />} headingHref="#/dashboard" />, []);
  const navTop = useMemo(
    () => (
      <VStack gap={2}>
        <Button label="Add transaction" variant="primary" width="100%" icon={<Icon icon={PlusIcon} />} onClick={() => openTransaction()} />
        <QuickAddBar />
      </VStack>
    ),
    [openTransaction],
  );
  const navFooter = useMemo(
    () => (
      <VStack gap={3} padding={3}>
        <Selector label="Palette" size="sm" value={slug} options={PALETTES} onChange={v => v && onSlug(v as ThemeSlug)} placement="above" />
        <Switch size="sm" label="Dark mode" labelIcon={MoonIcon} labelPosition="start" labelSpacing="spread" value={mode === 'dark'} onChange={on => onMode(on ? 'dark' : 'light')} />
      </VStack>
    ),
    [slug, mode, onSlug, onMode],
  );
  const sideNav = useMemo(() => (
    <SideNav header={navHeader} topContent={navTop} footer={navFooter}>
      {GROUPS.map(g => (
        <SideNavSection key={g.title} title={g.title}>
          {g.pages.map(p => (
            <SideNavItem key={p.id} label={p.label} icon={p.icon} href={`#/${p.id}`} isSelected={page === p.id} />
          ))}
        </SideNavSection>
      ))}
    </SideNav>
  ), [page, navHeader, navTop, navFooter]);

  const content = useMemo(() => {
    const View = VIEWS[page];    if (error) {
      return (
        <Center height="100%">
          <EmptyState title="Storage unavailable" description={error} />
        </Center>
      );
    }
    if (!isReady) {
      return (
        <Center height="100%">
          <Spinner label="Loading your data" size="lg" />
        </Center>
      );
    }
    return (
      <Suspense fallback={<PageLoading />}>
        <View />
      </Suspense>
    );
  }, [page, error, isReady]);

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  return (
    <UIContext.Provider value={actions}>
      <AppShell sideNav={sideNav} contentPadding={0}>
        {content}
      </AppShell>
      {/* Dialogs exist only while open: closed ones used to hold ~40% of the page's DOM and re-render on every change. */}
      {txDialog.open ? <TransactionDialog isOpen editId={txDialog.id} prefill={txDialog.prefill} onClose={() => setTxDialog(d => ({...d, open: false}))} /> : null}
      {budgetOpen ? <BudgetDialog isOpen onClose={() => setBudgetOpen(false)} /> : null}
      {importOpen ? <ImportDialog isOpen onClose={() => setImportOpen(false)} /> : null}
      {statementOpen ? <StatementImportDialog isOpen onClose={() => setStatementOpen(false)} /> : null}
      <AutoCapture />
    </UIContext.Provider>
  );
}
