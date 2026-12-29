import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import type { DashboardStats, InvestigationRecord, SystemStatus } from '../types/sentinel';
import { channelLabel, formatShortDate } from '../lib/formatters';
import { SeverityIndicator } from './ui/RiskPrimitives';

export function OverviewDashboard({
  stats,
  systemStatus,
  onNavigate,
  onOpenInvestigation,
}: {
  stats: DashboardStats;
  systemStatus: SystemStatus;
  onNavigate: (view: string) => void;
  onOpenInvestigation: (inv: InvestigationRecord) => void;
}) {
  const kpis = [
    { label: 'Analyzed', value: stats.totalAnalyzed, accent: 'text-slate-100' },
    { label: 'Threats', value: stats.threatsDetected, accent: 'text-orange-300' },
    { label: 'Critical', value: stats.criticalThreats, accent: 'text-rose-400' },
    { label: 'Campaigns', value: stats.potentialCampaigns, accent: 'text-cyan-300' },
  ];

  const maxChannelTotal = Math.max(1, ...stats.channelDistribution.map((c) => c.total));

  return (
    <div className="space-y-10 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            Overview
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Cross-channel deception detection across messages, emails, and URLs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('investigate')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 hover:bg-white text-[#090C12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New investigation</span>
        </button>
      </div>

      {/* Borderless typographic KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-y-6 md:gap-y-0 md:divide-x divide-white/[0.08]">
        {kpis.map((kpi, idx) => (
          <div key={kpi.label} className={idx === 0 ? 'md:pr-8' : 'md:px-8'}>
            <div className="text-xs text-slate-500">{kpi.label}</div>
            <div className={`font-display text-4xl font-semibold tabular-nums mt-2 ${kpi.accent}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Primary Chart + Minimal Channel Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-4 hairline-t items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Activity (7 days)
            </h2>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="text-cyan-300/90">Analyzed</span>
              <span className="text-rose-400/90">Critical</span>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.activityTimeline} margin={{ top: 8, right: 4, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillAnalyzedClean" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillCriticalClean" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#F43F5E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="date" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F141D',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#E5E7EB',
                  }}
                />
                <Area type="monotone" dataKey="analyzed" name="Analyzed" stroke="#22D3EE" strokeWidth={1.75} fill="url(#fillAnalyzedClean)" />
                <Area type="monotone" dataKey="critical" name="Critical" stroke="#F43F5E" strokeWidth={1.75} fill="url(#fillCriticalClean)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Clean By Channel list (no chart box!) */}
        <div className="lg:col-span-4 space-y-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-100">By channel</h2>
            <button
              type="button"
              onClick={() => onNavigate('network')}
              className="text-xs text-cyan-300/90 hover:text-cyan-200 inline-flex items-center gap-1"
            >
              <span>Graph</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-5">
            {stats.channelDistribution.map((ch) => {
              const threatPct = (ch.threats / maxChannelTotal) * 100;
              const benignPct = (ch.benign / maxChannelTotal) * 100;
              return (
                <div key={ch.channel} className="space-y-2">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-slate-200 font-medium">{ch.channel}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {ch.threats} threats · {ch.total} total
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden flex">
                    <div className="h-full bg-rose-500/90" style={{ width: `${threatPct}%` }} />
                    <div className="h-full bg-emerald-400/70" style={{ width: `${benignPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 hairline-t text-xs text-slate-500 leading-relaxed">
            {stats.suspiciousDomains} suspicious domains observed ·{' '}
            {systemStatus.geminiStatus === 'configured' ? 'Gemini synthesis ready' : 'Local heuristics only'} ·{' '}
            External feeds off
          </div>
        </div>
      </div>

      {/* Clean horizontal-rule Recent Investigations table */}
      <div className="space-y-3 pt-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Recent investigations
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs text-slate-400 hover:text-slate-100 inline-flex items-center gap-1 transition-colors"
          >
            <span>View all</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="hairline-t hairline-b text-xs text-slate-500">
                <th className="py-3 pr-4 font-normal">Investigation</th>
                <th className="py-3 px-4 font-normal">Channel</th>
                <th className="py-3 px-4 font-normal">Severity</th>
                <th className="py-3 px-4 font-normal text-right">Risk</th>
                <th className="py-3 pl-4 font-normal text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {stats.recentInvestigations.map((inv) => (
                <tr
                  key={inv.id}
                  onClick={() => onOpenInvestigation(inv)}
                  className="cursor-pointer hover:bg-white/[0.025] transition-colors"
                >
                  <td className="py-3.5 pr-4">
                    <div className="text-slate-100 font-medium truncate max-w-[340px]">
                      {inv.title}
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      {inv.id}
                      {inv.campaignId ? ` · ${inv.campaignId}` : ''}
                      {inv.isDemo ? ' · Simulated' : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                    {channelLabel(inv.channel)}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <SeverityIndicator level={inv.riskLevel} />
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-200">
                    {inv.riskScore}
                  </td>
                  <td className="py-3.5 pl-4 text-right font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                    {formatShortDate(inv.submittedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
