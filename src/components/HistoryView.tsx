import { useMemo, useState } from 'react';
import { FileText, Search, Trash2 } from 'lucide-react';
import type { ChannelType, InvestigationRecord, RiskLevel } from '../types/sentinel';
import { channelLabel, formatShortDate } from '../lib/formatters';
import { SeverityIndicator } from './ui/RiskPrimitives';

export function HistoryView({
  investigations,
  onOpenReport,
  onOpenChannelRecord,
  onDelete,
}: {
  investigations: InvestigationRecord[];
  onOpenReport: (inv: InvestigationRecord) => void;
  onOpenChannelRecord: (inv: InvestigationRecord) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | ChannelType>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | RiskLevel>('all');
  const [sortBy, setSortBy] = useState<'date' | 'risk'>('date');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...investigations]
      .filter((i) => (channelFilter === 'all' ? true : i.channel === channelFilter))
      .filter((i) => (severityFilter === 'all' ? true : i.riskLevel === severityFilter))
      .filter(
        (i) =>
          !q ||
          i.id.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          i.extractedDomains.some((d) => d.includes(q)) ||
          i.impersonatedBrands.some((b) => b.toLowerCase().includes(q))
      )
      .sort((a, b) =>
        sortBy === 'risk' ? b.riskScore - a.riskScore : new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      );
  }, [investigations, search, channelFilter, severityFilter, sortBy]);

  const confirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">History</h1>
          <p className="text-sm text-slate-400 mt-1.5">Search, filter, review, or delete saved investigations.</p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">{filtered.length} records</span>
      </div>

      {/* Flat borderless filter toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, title, domain, or brand…"
            className="w-full rounded-lg bg-white/[0.03] border border-white/[0.07] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as 'all' | ChannelType)}
          className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-xs text-slate-200 focus:outline-none"
        >
          <option value="all" className="bg-[#0F141D]">All channels</option>
          <option value="message" className="bg-[#0F141D]">Messages</option>
          <option value="email" className="bg-[#0F141D]">Emails</option>
          <option value="url" className="bg-[#0F141D]">URLs</option>
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'all' | RiskLevel)}
          className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-xs text-slate-200 focus:outline-none"
        >
          <option value="all" className="bg-[#0F141D]">All severities</option>
          <option value="critical" className="bg-[#0F141D]">Critical</option>
          <option value="high" className="bg-[#0F141D]">High</option>
          <option value="moderate" className="bg-[#0F141D]">Moderate</option>
          <option value="low" className="bg-[#0F141D]">Low</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'date' | 'risk')}
          className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-xs text-slate-200 focus:outline-none"
        >
          <option value="date" className="bg-[#0F141D]">Newest</option>
          <option value="risk" className="bg-[#0F141D]">Highest risk</option>
        </select>
      </div>

      {/* Open Horizontal-Rule Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="hairline-t hairline-b text-xs text-slate-500">
              <th className="py-3 pr-4 font-normal">Investigation</th>
              <th className="py-3 px-3 font-normal">Channel</th>
              <th className="py-3 px-3 font-normal">Severity</th>
              <th className="py-3 px-3 font-normal text-right">Risk</th>
              <th className="py-3 px-3 font-normal text-right">Date</th>
              <th className="py-3 pl-3 font-normal text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {filtered.map((inv) => (
              <tr key={inv.id} className="hover:bg-white/[0.025] transition-colors">
                <td className="py-3.5 pr-4">
                  <button type="button" onClick={() => onOpenChannelRecord(inv)} className="text-left group">
                    <div className="font-medium text-slate-100 group-hover:text-cyan-300 transition-colors max-w-[320px] truncate">
                      {inv.title}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {inv.id}{inv.campaignId ? ` · ${inv.campaignId}` : ''}{inv.isDemo ? ' · Simulated' : ''}
                    </div>
                  </button>
                </td>
                <td className="py-3.5 px-3 text-xs text-slate-400 whitespace-nowrap">{channelLabel(inv.channel)}</td>
                <td className="py-3.5 px-3 whitespace-nowrap"><SeverityIndicator level={inv.riskLevel} /></td>
                <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-200">{inv.riskScore}</td>
                <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                  {formatShortDate(inv.submittedAt)}
                </td>
                <td className="py-3.5 pl-3 text-right whitespace-nowrap text-xs">
                  {pendingDeleteId === inv.id ? (
                    <span className="inline-flex items-center gap-3">
                      <button type="button" disabled={deletingId === inv.id} onClick={() => confirmDelete(inv.id)} className="text-rose-400 font-medium">
                        {deletingId === inv.id ? 'Removing…' : 'Confirm'}
                      </button>
                      <button type="button" onClick={() => setPendingDeleteId(null)} className="text-slate-500 hover:text-slate-200">
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-4">
                      <button type="button" onClick={() => onOpenReport(inv)} className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300">
                        <FileText className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                      <button type="button" onClick={() => setPendingDeleteId(inv.id)} className="text-slate-600 hover:text-rose-400" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-12 text-center text-xs text-slate-500">No records match your filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
