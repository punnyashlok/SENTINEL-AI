import { useState } from 'react';
import { FileText, Network } from 'lucide-react';
import type { CampaignRecord, InvestigationRecord } from '../types/sentinel';
import { channelLabel, formatDateTime } from '../lib/formatters';
import { SeverityIndicator } from './ui/RiskPrimitives';

export function CampaignsView({
  campaigns,
  investigations,
  selectedCampaignId,
  onSelectCampaign,
  onOpenReport,
  onNavigateNetwork,
}: {
  campaigns: CampaignRecord[];
  investigations: InvestigationRecord[];
  selectedCampaignId?: string | null;
  onSelectCampaign: (id: string) => void;
  onOpenReport: (inv: InvestigationRecord) => void;
  onNavigateNetwork: () => void;
}) {
  const [localSelected, setLocalSelected] = useState<string | null>(selectedCampaignId || null);
  const activeId = selectedCampaignId || localSelected;
  const active = campaigns.find((c) => c.id === activeId) || campaigns[0] || null;
  const memberRecords = active
    ? active.investigationIds.map((id) => investigations.find((i) => i.id === id)).filter((x): x is InvestigationRecord => Boolean(x))
    : [];

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            Campaigns
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Related attacks grouped by shared domains, senders, brands, and deception tactics.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateNetwork}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
        >
          <Network className="w-3.5 h-3.5" />
          <span>Open correlation graph</span>
        </button>
      </div>

      {campaigns.length === 0 ? (
        <p className="text-sm text-slate-400 py-12 text-center">
          No multi-record campaign clusters formed yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Open campaign selector */}
          <div className="lg:col-span-4 lg:pr-6 lg:hairline-r divide-y divide-white/[0.06]">
            {campaigns.map((cmp) => {
              const selected = active?.id === cmp.id;
              return (
                <button
                  key={cmp.id}
                  type="button"
                  onClick={() => {
                    setLocalSelected(cmp.id);
                    onSelectCampaign(cmp.id);
                  }}
                  className={`w-full text-left py-4 px-2.5 -mx-2.5 rounded-lg transition-colors space-y-1.5 ${
                    selected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-500">{cmp.id}</span>
                    <SeverityIndicator level={cmp.riskLevel} />
                  </div>
                  <div className="text-sm font-medium text-slate-100">{cmp.name}</div>
                  <div className="text-xs text-slate-500">
                    {cmp.investigationIds.length} records · {cmp.channels.map(channelLabel).join(' / ')}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Open campaign detail */}
          <div className="lg:col-span-8 space-y-8">
            {active && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-slate-500">
                      {active.id} · {active.threatCategory}{active.isDemo ? ' · Simulated' : ''}
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-slate-100">{active.name}</h2>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-3xl font-semibold text-rose-400">{active.riskScore}</div>
                    <div className="text-[11px] text-slate-500">{active.associationConfidence}% confidence</div>
                  </div>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{active.groupingExplanation}</p>

                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs py-4 hairline-t hairline-b">
                  <div>
                    <dt className="text-slate-500">First observed</dt>
                    <dd className="font-mono text-slate-200 mt-1">{formatDateTime(active.firstObserved)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Last observed</dt>
                    <dd className="font-mono text-slate-200 mt-1">{formatDateTime(active.lastObserved)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Shared indicators</dt>
                    <dd className="text-slate-200 mt-1">{active.commonIndicators.slice(0, 2).join(' · ')}</dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-400">
                    Member investigations ({memberRecords.length})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="hairline-t hairline-b text-slate-500">
                          <th className="py-2.5 pr-4 font-normal">Investigation</th>
                          <th className="py-2.5 px-3 font-normal">Channel</th>
                          <th className="py-2.5 px-3 font-normal text-right">Risk</th>
                          <th className="py-2.5 pl-3 font-normal text-right">Report</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {memberRecords.map((rec) => (
                          <tr key={rec.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-4">
                              <div className="text-slate-100 font-medium">{rec.title}</div>
                              <div className="font-mono text-[11px] text-slate-500">{rec.id} · {rec.fingerprint.id}</div>
                            </td>
                            <td className="py-3 px-3 text-slate-400 whitespace-nowrap">{channelLabel(rec.channel)}</td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">{rec.riskScore}</td>
                            <td className="py-3 pl-3 text-right">
                              <button type="button" onClick={() => onOpenReport(rec)} className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200">
                                <FileText className="w-3.5 h-3.5" />
                                <span>Open</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <p className="text-xs text-slate-500">{active.attributionNote}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
