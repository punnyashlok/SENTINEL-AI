import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plus,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { ChannelType, InvestigationRecord } from '../types/sentinel';
import { defangUrl, formatDateTime } from '../lib/formatters';
import {
  EvidenceList,
  FingerprintPanel,
  HighlightedText,
  RiskBreakdownBars,
  RiskMeter,
  SeverityIndicator,
} from './ui/RiskPrimitives';

type DetailTab = 'forensics' | 'evidence' | 'fingerprint';

export function ChannelIntelligenceView({
  channel,
  investigations,
  selectedId,
  onSelectId,
  onOpenReport,
  onNewInvestigation,
}: {
  channel: ChannelType;
  investigations: InvestigationRecord[];
  selectedId?: string | null;
  onSelectId: (id: string) => void;
  onOpenReport: (inv: InvestigationRecord) => void;
  onNewInvestigation: () => void;
}) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<DetailTab>('forensics');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return investigations
      .filter((i) => i.channel === channel)
      .filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q) ||
          i.classification.toLowerCase().includes(q) ||
          i.extractedDomains.some((d) => d.includes(q))
      );
  }, [investigations, channel, search]);

  const active = filtered.find((i) => i.id === selectedId) || filtered[0] || null;

  const meta =
    channel === 'message'
      ? { title: 'Messages', subtitle: 'SMS and chat deception inspection with legitimate-urgency discrimination.' }
      : channel === 'email'
      ? { title: 'Emails', subtitle: 'Sender alignment, BEC cues, and supplied SPF/DKIM/DMARC header checks.' }
      : { title: 'URLs', subtitle: 'Safe static analysis of domain structure, homoglyphs, and brand spoofing.' };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            {meta.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">{meta.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onNewInvestigation}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 hover:bg-white text-[#090C12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Analyze {channel}</span>
        </button>
      </div>

      {filtered.length === 0 && !search ? (
        <div className="py-16 text-center space-y-3">
          <p className="text-sm text-slate-400">No {channel} investigations yet.</p>
          <button
            type="button"
            onClick={onNewInvestigation}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            Start an investigation →
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Open Master List */}
          <div className="lg:col-span-4 lg:pr-6 lg:hairline-r space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${channel}s…`}
                className="w-full rounded-lg bg-white/[0.03] border border-white/[0.07] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
              />
            </div>

            <div className="divide-y divide-white/[0.06] max-h-[640px] overflow-y-auto">
              {filtered.map((item) => {
                const isSelected = active?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectId(item.id);
                      setTab('forensics');
                    }}
                    className={`w-full text-left py-3.5 px-2.5 -mx-2.5 rounded-lg transition-colors space-y-1 ${
                      isSelected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-500">{item.id}</span>
                      <SeverityIndicator level={item.riskLevel} />
                    </div>
                    <div className={`text-sm line-clamp-1 ${isSelected ? 'text-white font-medium' : 'text-slate-200'}`}>
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Risk {item.riskScore} · {item.confidence}% conf{item.isDemo ? ' · Demo' : ''}
                    </div>
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">No matches for “{search}”.</p>
              )}
            </div>
          </div>

          {/* Open Detail Pane */}
          <div className="lg:col-span-8 space-y-6">
            {active && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-slate-500">
                      {active.id} · {formatDateTime(active.submittedAt)}
                      {active.isDemo ? ' · Simulated' : ''}
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-slate-100">
                      {active.title}
                    </h2>
                    <p className="text-xs text-slate-400">{active.classification}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenReport(active)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Report</span>
                  </button>
                </div>

                <RiskMeter
                  riskScore={active.riskScore}
                  riskLevel={active.riskLevel}
                  confidence={active.confidence}
                  insufficientEvidence={active.insufficientEvidence}
                  insufficientReason={active.insufficientReason}
                />

                {/* Tabs */}
                <div className="flex items-center gap-6 hairline-b text-xs">
                  {([
                    ['forensics', 'Forensics'],
                    ['evidence', `Evidence (${active.evidence.length})`],
                    ['fingerprint', 'Fingerprint'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTab(key)}
                      className={`pb-3 font-medium border-b-2 transition-colors whitespace-nowrap ${
                        tab === key
                          ? 'border-cyan-400 text-slate-100'
                          : 'border-transparent text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {tab === 'forensics' && (
                  <div className="space-y-7">
                    {channel === 'message' && active.messageAnalysis && (
                      <>
                        {active.messageAnalysis.legitimateUrgencySignals.length > 0 && (
                          <div className="flex items-start gap-2.5 text-xs text-emerald-300 py-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              Legitimate urgency cues detected ({active.messageAnalysis.legitimateUrgencySignals.join(' · ')}).
                            </span>
                          </div>
                        )}
                        <HighlightedText
                          text={active.messageAnalysis.content}
                          highlights={active.messageAnalysis.highlights}
                        />
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs pt-2 hairline-t">
                          <div>
                            <dt className="text-slate-500 mb-1">Sender</dt>
                            <dd className="font-mono text-slate-200">{active.messageAnalysis.senderInfo || 'Not provided'}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500 mb-1">Tactics</dt>
                            <dd className="text-slate-200">{active.messageAnalysis.tactics.join(' · ') || 'None'}</dd>
                          </div>
                        </dl>
                      </>
                    )}

                    {channel === 'email' && active.emailAnalysis && (
                      <>
                        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs pb-5 hairline-b font-mono">
                          {(['spf', 'dkim', 'dmarc'] as const).map((k) => {
                            const val = active.emailAnalysis!.headerAuth[k];
                            const col =
                              val === 'pass'
                                ? 'text-emerald-400'
                                : val === 'fail' || val === 'reject'
                                ? 'text-rose-400'
                                : val === 'softfail' || val === 'quarantine'
                                ? 'text-amber-400'
                                : 'text-slate-500';
                            return (
                              <div key={k}>
                                <dt className="text-[11px] text-slate-500 uppercase font-sans">{k}</dt>
                                <dd className={`mt-1 uppercase font-medium ${col}`}>{val}</dd>
                              </div>
                            );
                          })}
                          <div>
                            <dt className="text-[11px] text-slate-500 font-sans">Reply-To</dt>
                            <dd className={`mt-1 font-medium ${active.emailAnalysis.headerAuth.replyToMismatch ? 'text-rose-400' : 'text-slate-400'}`}>
                              {active.emailAnalysis.headerAuth.replyToMismatch === true
                                ? 'Mismatch'
                                : active.emailAnalysis.headerAuth.replyToMismatch === false
                                ? 'Match'
                                : 'Unavailable'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-slate-500 font-sans">Return-Path</dt>
                            <dd className={`mt-1 font-medium ${active.emailAnalysis.headerAuth.returnPathMismatch ? 'text-rose-400' : 'text-slate-400'}`}>
                              {active.emailAnalysis.headerAuth.returnPathMismatch === true
                                ? 'Mismatch'
                                : active.emailAnalysis.headerAuth.returnPathMismatch === false
                                ? 'Match'
                                : 'Unavailable'}
                            </dd>
                          </div>
                        </dl>

                        {active.emailAnalysis.becIndicators.length > 0 && (
                          <div className="flex items-start gap-2.5 text-xs text-orange-300">
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>BEC cue: {active.emailAnalysis.becIndicators.join(' · ')}</span>
                          </div>
                        )}

                        <div className="space-y-2">
                          <div className="text-xs text-slate-500">
                            From: <span className="font-mono text-slate-300">{active.emailAnalysis.senderAddress}</span>
                            {' · '}Subject: <span className="text-slate-200">{active.emailAnalysis.subject || '—'}</span>
                          </div>
                          <HighlightedText
                            text={active.emailAnalysis.body}
                            highlights={active.emailAnalysis.highlights}
                          />
                        </div>
                      </>
                    )}

                    {channel === 'url' && active.urlAnalysis && (
                      <>
                        <div className="bg-white/[0.025] rounded-lg px-5 py-4 space-y-2">
                          <div className="font-mono text-xs flex flex-wrap gap-0.5 break-all">
                            {active.urlAnalysis.tokenHighlights.map((tok, i) => (
                              <span
                                key={i}
                                title={tok.note || tok.role}
                                className={tok.suspicious ? 'bg-rose-500/20 text-rose-200 border-b border-rose-400 px-0.5' : 'text-slate-300'}
                              >
                                {tok.segment}
                              </span>
                            ))}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 break-all">
                            Defanged: {defangUrl(active.urlAnalysis.rawUrl)}
                          </div>
                        </div>

                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-5 text-xs py-4 hairline-b">
                          <div>
                            <dt className="text-slate-500">Domain</dt>
                            <dd className="font-mono text-slate-200 mt-1 break-all">{active.urlAnalysis.registeredDomain || '—'}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Subdomains</dt>
                            <dd className="font-mono text-slate-200 mt-1">{active.urlAnalysis.subdomainDepth}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Protocol</dt>
                            <dd className="text-slate-200 mt-1">{active.urlAnalysis.usesHttps ? 'HTTPS (transit only)' : 'HTTP'}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Brand match</dt>
                            <dd className={`mt-1 ${active.urlAnalysis.brandMatch ? 'text-rose-300 font-medium' : 'text-slate-400'}`}>
                              {active.urlAnalysis.brandMatch ? active.urlAnalysis.brandMatch.brand : 'None'}
                            </dd>
                          </div>
                        </dl>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                          {[
                            { label: 'IP host', flag: active.urlAnalysis.hasIpAddress },
                            { label: 'Punycode', flag: active.urlAnalysis.hasPunycode },
                            { label: 'Homoglyphs', flag: active.urlAnalysis.hasHomoglyphs },
                            { label: 'Shortener', flag: active.urlAnalysis.isShortener },
                            { label: 'Embedded @', flag: active.urlAnalysis.hasEmbeddedCredentials },
                            { label: 'Odd encoding', flag: active.urlAnalysis.hasUnusualEncoding },
                          ].map((chk) => (
                            <div key={chk.label} className="flex items-center justify-between py-1.5 hairline-b">
                              <span className="text-slate-400">{chk.label}</span>
                              {chk.flag ? (
                                <span className="inline-flex items-center gap-1 text-rose-400">
                                  <XCircle className="w-3.5 h-3.5" /> Yes
                                </span>
                              ) : (
                                <span className="text-slate-600">No</span>
                              )}
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-slate-500">{active.urlAnalysis.reputationNote}</p>
                      </>
                    )}

                    <div className="pt-4 hairline-t grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div>
                        <h3 className="text-xs font-medium text-slate-400 mb-2">Risk breakdown</h3>
                        <RiskBreakdownBars breakdown={active.riskBreakdown} />
                      </div>
                      <div>
                        <h3 className="text-xs font-medium text-slate-400 mb-2">Recommended action</h3>
                        <ul className="space-y-2 text-xs text-slate-300 leading-relaxed list-disc pl-4">
                          {active.recommendedActions.map((act, i) => (
                            <li key={i}>{act}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'evidence' && <EvidenceList evidence={active.evidence} />}

                {tab === 'fingerprint' && (
                  <FingerprintPanel
                    fingerprint={active.fingerprint}
                    matches={active.fingerprintMatches}
                    onSelectInvestigation={(id) => onSelectId(id)}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
