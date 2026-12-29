import {
  Activity,
  BarChart2,
  BookOpen,
  CalendarClock,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Scale,
  Sparkles,
  Target,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ActiveTab, ApiHealthStatus } from '../types/api';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  healthStatus: ApiHealthStatus;
  onRetryHealth: () => void;
  accountUsername: string | null;
  sessionExpiresAt: number | null;
  onLogout: () => void;
  courseCount: number;
  documentCount: number;
  topicCount: number;
}

const TABS: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'documents', label: 'Documents', shortLabel: 'Docs', icon: FileText },
  { id: 'graph', label: 'Knowledge Graph', shortLabel: 'Graph', icon: GitBranch },
  { id: 'pyq', label: 'PYQ Analytics', shortLabel: 'PYQ', icon: BarChart2 },
  { id: 'mastery', label: 'Mastery', shortLabel: 'Mastery', icon: Target },
  { id: 'planner', label: 'Study Planner', shortLabel: 'Planner', icon: CalendarClock },
  { id: 'compare', label: 'Algorithms', shortLabel: 'Compare', icon: Scale },
  { id: 'tutor', label: 'AI Tutor', shortLabel: 'Tutor', icon: Sparkles },
  { id: 'guide', label: 'Guide', shortLabel: 'Guide', icon: BookOpen },
];

export function Header({
  activeTab,
  onTabChange,
  healthStatus,
  onRetryHealth,
  accountUsername,
  sessionExpiresAt,
  onLogout,
  courseCount,
  documentCount,
  topicCount,
}: HeaderProps) {
  const expiryLabel = sessionExpiresAt
    ? new Date(sessionExpiresAt * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/94 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy text-canvas shadow-xs"
              aria-hidden="true"
            >
              <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none">
                <path
                  d="M5 19.5L10.5 12L15.5 15.5L22.5 7.5"
                  stroke="#2DD4BF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="5" cy="19.5" r="2" fill="#FAF8F4" />
                <circle cx="10.5" cy="12" r="2" fill="#FAF8F4" />
                <circle cx="15.5" cy="15.5" r="2" fill="#FAF8F4" />
                <circle cx="22.5" cy="7.5" r="2.2" fill="#2DD4BF" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-editorial text-lg sm:text-xl font-semibold tracking-tight text-navy truncate">
                  Academic Recovery
                </span>
                <span className="hidden sm:inline-flex items-center rounded-full border border-teal-border bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal-dark">
                  Local workspace
                </span>
              </div>
              <p className="text-[11px] text-slate-meta truncate">
                Adaptive study planning, retrieval &amp; mastery workspace
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accountUsername && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-xs text-navy">
                <User className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
                <span className="font-mono font-medium">{accountUsername}</span>
                {expiryLabel && (
                  <span
                    className="hidden sm:inline text-[10px] text-slate-meta"
                    title="Session expiration time (local clock)"
                  >
                    exp {expiryLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Log out"
                  title="Sign out and revoke session"
                  className="ml-1 inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-navy-muted hover:bg-crimson-soft hover:text-crimson-text"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onRetryHealth}
            title={
              healthStatus === 'online'
                ? 'FastAPI backend is reachable at /api/health. Click to re-check.'
                : healthStatus === 'offline'
                  ? 'Backend API is offline on port 8002. Click to retry.'
                  : 'Checking backend API status...'
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              healthStatus === 'online'
                ? 'border-emerald-border bg-emerald-soft text-emerald-text hover:bg-emerald-soft/80'
                : healthStatus === 'offline'
                  ? 'border-crimson-border bg-crimson-soft text-crimson-text hover:bg-crimson-soft/80'
                  : 'border-border-subtle bg-surface text-navy-muted'
            }`}
            aria-live="polite"
          >
            {healthStatus === 'online' ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : healthStatus === 'offline' ? (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Activity className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
            )}
            <span>
              {healthStatus === 'online'
                ? 'API Online'
                : healthStatus === 'offline'
                  ? 'API Offline · Retry'
                  : 'Checking…'}
            </span>
            {healthStatus === 'offline' && <RefreshCw className="h-3 w-3 ml-0.5" aria-hidden="true" />}
          </button>
          </div>
        </div>

        <nav className="flex flex-wrap md:flex-nowrap gap-1 md:overflow-x-auto pb-2 thin-scroll" aria-label="Workspace views">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badge =
              tab.id === 'dashboard' && courseCount > 0
                ? courseCount
                : tab.id === 'documents' && documentCount > 0
                  ? documentCount
                  : tab.id === 'graph' && topicCount > 0
                    ? topicCount
                    : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:px-3 sm:py-1.5 sm:text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-navy text-canvas shadow-xs'
                    : 'text-navy-muted hover:bg-subtle hover:text-navy'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">{tab.label}</span>
                <span className="md:hidden">{tab.shortLabel}</span>
                {badge !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums leading-none ${
                      isActive ? 'bg-canvas/20 text-canvas' : 'bg-subtle text-navy-muted'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
