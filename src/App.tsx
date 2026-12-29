import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  Layers,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquare,
  Network,
  Plus,
  Search,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type {
  CampaignRecord,
  CorrelationGraph,
  DashboardStats,
  EvaluationRun,
  EvaluationSample,
  InvestigationRecord,
  SentinelSettings,
  SystemStatus,
} from './types/sentinel';
import { OverviewDashboard } from './components/OverviewDashboard';
import { InvestigationWorkspace } from './components/InvestigationWorkspace';
import { ChannelIntelligenceView } from './components/ChannelIntelligenceView';
import { CorrelationNetworkView } from './components/CorrelationNetworkView';
import { CampaignsView } from './components/CampaignsView';
import { ThreatReportsView } from './components/ThreatReportsView';
import { HistoryView } from './components/HistoryView';
import { ModelPerformanceView } from './components/ModelPerformanceView';
import { SettingsView } from './components/SettingsView';
import { LoadingScreen } from './components/LoadingScreen';
import { StartupPage } from './components/StartupPage';
import { channelLabel, formatShortDate } from './lib/formatters';
import { SeverityIndicator } from './components/ui/RiskPrimitives';

type NavView =
  | 'overview'
  | 'investigate'
  | 'messages'
  | 'emails'
  | 'urls'
  | 'network'
  | 'campaigns'
  | 'reports'
  | 'history'
  | 'performance'
  | 'settings';

const NAV_ITEMS: { id: NavView; label: string; group: string; Icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', group: 'Workspace', Icon: LayoutDashboard },
  { id: 'investigate', label: 'Investigate', group: 'Workspace', Icon: Plus },
  { id: 'messages', label: 'Messages', group: 'Channels', Icon: MessageSquare },
  { id: 'emails', label: 'Emails', group: 'Channels', Icon: Mail },
  { id: 'urls', label: 'URLs', group: 'Channels', Icon: Globe },
  { id: 'network', label: 'Network', group: 'Intelligence', Icon: Network },
  { id: 'campaigns', label: 'Campaigns', group: 'Intelligence', Icon: Layers },
  { id: 'reports', label: 'Reports', group: 'Records', Icon: FileText },
  { id: 'history', label: 'History', group: 'Records', Icon: Clock },
  { id: 'performance', label: 'Evaluation', group: 'System', Icon: Activity },
  { id: 'settings', label: 'Settings', group: 'System', Icon: Settings },
];

export default function App() {
  const [view, setView] = useState<NavView>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [appPhase, setAppPhase] = useState<'booting' | 'startup' | 'transitioning' | 'workspace'>('booting');
  const [bootProgress, setBootProgress] = useState(18);
  const [bootMessage, setBootMessage] = useState('Connecting to workspace');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [investigations, setInvestigations] = useState<InvestigationRecord[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [graph, setGraph] = useState<CorrelationGraph | null>(null);
  const [evaluationRuns, setEvaluationRuns] = useState<EvaluationRun[]>([]);
  const [settings, setSettings] = useState<SentinelSettings | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);

  const applyPayload = useCallback(
    (data: {
      stats?: DashboardStats;
      investigations?: InvestigationRecord[];
      campaigns?: CampaignRecord[];
      graph?: CorrelationGraph;
      evaluationRuns?: EvaluationRun[];
      settings?: SentinelSettings;
      systemStatus?: SystemStatus;
    }) => {
      if (data.stats) setStats(data.stats);
      if (data.investigations) setInvestigations(data.investigations);
      if (data.campaigns) setCampaigns(data.campaigns);
      if (data.graph) setGraph(data.graph);
      if (data.evaluationRuns) setEvaluationRuns(data.evaluationRuns);
      if (data.settings) setSettings(data.settings);
      if (data.systemStatus) setSystemStatus(data.systemStatus);
    },
    []
  );

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setAppPhase('booting');
    setBootProgress(24);
    setBootMessage('Connecting to workspace');
    const startedAt = Date.now();
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) throw new Error(`Server responded with ${res.status}`);
      setBootProgress(64);
      setBootMessage('Loading investigations');
      const payload = await res.json();
      applyPayload(payload);
      setBootProgress(100);
      setBootMessage('Building correlation graph');
      const elapsed = Date.now() - startedAt;
      const minSplashMs = 1050;
      if (elapsed < minSplashMs) {
        await new Promise((r) => window.setTimeout(r, minSplashMs - elapsed));
      }
      setAppPhase('startup');
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach SENTINEL AI server.');
      setAppPhase('workspace');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  const enterWorkspace = (targetView: NavView = 'overview') => {
    setView(targetView);
    setBootProgress(35);
    setBootMessage(targetView === 'investigate' ? 'Preparing investigation workspace' : 'Opening intelligence overview');
    setAppPhase('transitioning');
    window.setTimeout(() => {
      setBootProgress(100);
    }, 80);
    window.setTimeout(() => {
      setAppPhase('workspace');
    }, 460);
  };

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setAlertsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleAnalyzeBatch = async (items: Record<string, unknown>[]): Promise<InvestigationRecord[]> => {
    const res = await fetch('/api/investigations/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Analysis failed.');
    applyPayload(data);
    return data.created || [];
  };

  const handleDeleteInvestigation = async (id: string) => {
    const res = await fetch(`/api/investigations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed.');
    applyPayload(data);
    if (selectedRecordId === id) setSelectedRecordId(null);
  };

  const handleRunEvaluation = async (payload: {
    name?: string;
    datasetSource: 'synthetic_demo' | 'user_uploaded';
    threshold: number;
    samples?: EvaluationSample[];
  }): Promise<EvaluationRun> => {
    const res = await fetch('/api/evaluations/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Evaluation failed.');
    applyPayload(data);
    return data.run;
  };

  const handleSaveSettings = async (patch: Partial<SentinelSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save settings.');
    applyPayload(data);
  };

  const handleResetDemo = async () => {
    const res = await fetch('/api/demo/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to reset demo data.');
    applyPayload(data);
    setSelectedRecordId(null);
    setSelectedCampaignId(null);
  };

  const navigate = (next: string) => {
    setView(next as NavView);
    setMobileMenuOpen(false);
    setAlertsOpen(false);
  };

  const openReport = (inv: InvestigationRecord) => {
    setSelectedRecordId(inv.id);
    navigate('reports');
  };

  const openChannelRecord = (inv: InvestigationRecord) => {
    setSelectedRecordId(inv.id);
    navigate(inv.channel === 'message' ? 'messages' : inv.channel === 'email' ? 'emails' : 'urls');
  };

  const openInvestigationById = (id: string) => {
    const found = investigations.find((i) => i.id === id);
    if (found) openReport(found);
  };

  const openCampaign = (campaignId: string) => {
    setSelectedCampaignId(campaignId);
    navigate('campaigns');
  };

  const criticalAlerts = useMemo(
    () => investigations.filter((i) => i.riskLevel === 'critical' || i.riskLevel === 'high').slice(0, 6),
    [investigations]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return {
      nav: NAV_ITEMS.filter((n) => !q || n.label.toLowerCase().includes(q)),
      invs: investigations
        .filter((i) => !q || i.id.toLowerCase().includes(q) || i.title.toLowerCase().includes(q) || i.extractedDomains.some((d) => d.includes(q)))
        .slice(0, 5),
      cmps: campaigns.filter((c) => !q || c.id.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)).slice(0, 3),
    };
  }, [searchQuery, investigations, campaigns]);

  const groups = ['Workspace', 'Channels', 'Intelligence', 'Records', 'System'];

  const renderSidebar = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#090C12] hairline-r">
      <div className="h-14 px-5 flex items-center justify-between shrink-0">
        <button type="button" onClick={() => navigate('overview')} className="flex items-center gap-2.5 min-w-0">
          <Shield className="w-4 h-4 text-cyan-400 shrink-0" />
          {(!sidebarCollapsed || isMobile) && (
            <span className="font-display font-semibold tracking-tight text-sm text-slate-100 whitespace-nowrap">
              SENTINEL AI
            </span>
          )}
        </button>
        {isMobile ? (
          <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="text-slate-600 hover:text-slate-300 transition-colors"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((grp) => (
          <div key={grp} className="space-y-0.5">
            {(!sidebarCollapsed || isMobile) && (
              <div className="px-2.5 pb-1.5 text-[11px] text-slate-600">{grp}</div>
            )}
            {NAV_ITEMS.filter((n) => n.group === grp).map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  title={sidebarCollapsed && !isMobile ? item.label : undefined}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.06] text-white font-medium'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]'
                  }`}
                >
                  <item.Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                  {(!sidebarCollapsed || isMobile) && <span>{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 hairline-t shrink-0 space-y-1">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setAppPhase('startup');
          }}
          title={sidebarCollapsed && !isMobile ? 'Startup screen' : undefined}
          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-white/[0.03] text-left transition-colors min-w-0 text-slate-500 hover:text-slate-200"
        >
          <Shield className="w-3.5 h-3.5 shrink-0" />
          {(!sidebarCollapsed || isMobile) && <span className="text-xs truncate">Startup screen</span>}
        </button>
        <button
          type="button"
          onClick={() => navigate('settings')}
          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-white/[0.03] text-left transition-colors min-w-0"
        >
          <span className="w-6 h-6 rounded-full bg-white/[0.08] flex items-center justify-center text-[10px] font-medium text-slate-200 shrink-0">
            {(settings?.analystName || 'RD').slice(0, 2).toUpperCase()}
          </span>
          {(!sidebarCollapsed || isMobile) && (
            <span className="text-xs text-slate-400 truncate">{settings?.analystName || 'R. Deshmukh'}</span>
          )}
        </button>
      </div>
    </div>
  );

  if (appPhase === 'booting' || appPhase === 'transitioning') {
    return (
      <AnimatePresence mode="wait">
        <LoadingScreen key={appPhase} message={bootMessage} progress={bootProgress} />
      </AnimatePresence>
    );
  }

  if (appPhase === 'startup') {
    return (
      <AnimatePresence mode="wait">
        <StartupPage
          key="startup"
          stats={stats}
          systemStatus={systemStatus}
          onLaunchWorkspace={() => enterWorkspace('overview')}
          onStartInvestigation={() => enterWorkspace('investigate')}
        />
      </AnimatePresence>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#090C12] text-slate-100">
      <aside className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${sidebarCollapsed ? 'w-14' : 'w-56'}`}>
        {renderSidebar(false)}
      </aside>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 w-60 h-full"
            >
              {renderSidebar(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0">
        {/* Quiet minimal top bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#090C12]/85 backdrop-blur-md px-5 lg:px-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            aria-label="Open menu"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="flex-1" />

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
              <span className="hidden md:inline font-mono text-[10px] text-slate-600">⌘K</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                className="relative p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors"
                aria-label="High-risk alerts"
              >
                <Bell className="w-4 h-4" />
                {criticalAlerts.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-500 text-[9px] font-mono font-semibold text-white flex items-center justify-center">
                    {criticalAlerts.length}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-white/[0.1] bg-[#0F141D] shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 hairline-b text-xs font-medium text-slate-200 flex justify-between">
                    <span>Alerts</span>
                    <button type="button" onClick={() => setAlertsOpen(false)} className="text-slate-500 hover:text-white">Close</button>
                  </div>
                  <div className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
                    {criticalAlerts.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">No active alerts.</div>
                    ) : (
                      criticalAlerts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => openReport(a)}
                          className="w-full text-left px-4 py-2.5 hover:bg-white/[0.03] space-y-0.5"
                        >
                          <div className="flex justify-between text-[11px]">
                            <span className="font-mono text-slate-500">{a.id}</span>
                            <SeverityIndicator level={a.riskLevel} />
                          </div>
                          <div className="text-xs text-slate-200 truncate">{a.title}</div>
                          <div className="text-[10px] text-slate-600">{channelLabel(a.channel)} · {formatShortDate(a.submittedAt)}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-5 sm:px-8 lg:px-12 pb-16 pt-2 w-full">
          {loading ? (
            <div className="space-y-6 max-w-5xl animate-pulse pt-4">
              <div className="h-8 w-40 bg-white/[0.06] rounded" />
              <div className="h-20 w-full bg-white/[0.03] rounded" />
              <div className="h-64 w-full bg-white/[0.03] rounded" />
            </div>
          ) : loadError || !stats || !graph || !settings || !systemStatus ? (
            <div className="py-16 text-center space-y-3">
              <p className="text-sm text-rose-300">{loadError || 'Unable to load workspace.'}</p>
              <button type="button" onClick={loadBootstrap} className="text-xs text-cyan-300 hover:underline">
                Retry
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={view}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
              >
                {view === 'overview' && (
                  <OverviewDashboard stats={stats} systemStatus={systemStatus} onNavigate={navigate} onOpenInvestigation={openChannelRecord} />
                )}
                {view === 'investigate' && (
                  <InvestigationWorkspace onAnalyzeBatch={handleAnalyzeBatch} onOpenReport={openReport} onNavigate={navigate} onSelectInvestigation={openInvestigationById} />
                )}
                {view === 'messages' && (
                  <ChannelIntelligenceView channel="message" investigations={investigations} selectedId={selectedRecordId} onSelectId={setSelectedRecordId} onOpenReport={openReport} onNewInvestigation={() => navigate('investigate')} />
                )}
                {view === 'emails' && (
                  <ChannelIntelligenceView channel="email" investigations={investigations} selectedId={selectedRecordId} onSelectId={setSelectedRecordId} onOpenReport={openReport} onNewInvestigation={() => navigate('investigate')} />
                )}
                {view === 'urls' && (
                  <ChannelIntelligenceView channel="url" investigations={investigations} selectedId={selectedRecordId} onSelectId={setSelectedRecordId} onOpenReport={openReport} onNewInvestigation={() => navigate('investigate')} />
                )}
                {view === 'network' && (
                  <CorrelationNetworkView graph={graph} investigations={investigations} onOpenReport={openReport} onOpenCampaign={openCampaign} />
                )}
                {view === 'campaigns' && (
                  <CampaignsView campaigns={campaigns} investigations={investigations} selectedCampaignId={selectedCampaignId} onSelectCampaign={setSelectedCampaignId} onOpenReport={openReport} onNavigateNetwork={() => navigate('network')} />
                )}
                {view === 'reports' && (
                  <ThreatReportsView investigations={investigations} selectedId={selectedRecordId} settings={settings} onSelectId={setSelectedRecordId} />
                )}
                {view === 'history' && (
                  <HistoryView investigations={investigations} onOpenReport={openReport} onOpenChannelRecord={openChannelRecord} onDelete={handleDeleteInvestigation} />
                )}
                {view === 'performance' && (
                  <ModelPerformanceView evaluationRuns={evaluationRuns} onRunEvaluation={handleRunEvaluation} />
                )}
                {view === 'settings' && (
                  <SettingsView settings={settings} systemStatus={systemStatus} onSave={handleSaveSettings} onResetDemo={handleResetDemo} />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Command Search Palette */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4">
            <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={() => setSearchOpen(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.12 }}
              className="relative z-10 w-full max-w-lg rounded-xl border border-white/[0.1] bg-[#0F141D] shadow-2xl overflow-hidden"
            >
              <div className="flex items-center gap-2.5 px-4 py-3 hairline-b">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to page, investigation, or domain…"
                  className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none"
                />
                <span className="text-[10px] font-mono text-slate-600">ESC</span>
              </div>
              <div className="max-h-80 overflow-y-auto p-2 space-y-2">
                {searchResults.nav.slice(0, 5).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      navigate(n.id);
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs text-slate-200 hover:bg-white/[0.05] text-left"
                  >
                    <n.Icon className="w-3.5 h-3.5 text-slate-400" />
                    <span>{n.label}</span>
                  </button>
                ))}
                {searchResults.invs.length > 0 && (
                  <div className="pt-2 hairline-t">
                    {searchResults.invs.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          openReport(inv);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs hover:bg-white/[0.05] text-left"
                      >
                        <span className="truncate text-slate-200">
                          <span className="font-mono text-slate-500 mr-2">{inv.id}</span>
                          {inv.title}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">{inv.riskScore}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
