import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, ShieldX } from 'lucide-react';
import type {
  DeceptionFingerprint,
  EvidenceItem,
  FingerprintMatch,
  HighlightSpan,
  RiskBreakdownCategory,
  RiskLevel,
} from '../../types/sentinel';
import { RISK_META } from '../../lib/formatters';

export function SeverityIndicator({ level }: { level: RiskLevel }) {
  const meta = RISK_META[level];
  const Icon =
    level === 'critical'
      ? ShieldX
      : level === 'high'
      ? ShieldAlert
      : level === 'moderate'
      ? AlertTriangle
      : level === 'low'
      ? CheckCircle2
      : Info;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

export function RiskMeter({
  riskScore,
  riskLevel,
  confidence,
  insufficientEvidence = false,
  insufficientReason,
  compact = false,
}: {
  riskScore: number;
  riskLevel: RiskLevel;
  confidence: number;
  insufficientEvidence?: boolean;
  insufficientReason?: string;
  compact?: boolean;
}) {
  const meta = RISK_META[riskLevel];

  if (insufficientEvidence) {
    return (
      <div className="py-3 hairline-t hairline-b">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-slate-300 font-medium text-sm">
            <Info className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Insufficient evidence to classify</span>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">Certainty {confidence}%</span>
        </div>
        {insufficientReason && (
          <p className="text-xs text-slate-400 mt-1.5">{insufficientReason}</p>
        )}
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3.5'}>
      <div className="flex items-end justify-between gap-6">
        <div>
          <div className="text-xs text-slate-500 mb-1">Risk severity</div>
          <div className="flex items-baseline gap-2.5">
            <span className={`font-display font-semibold tabular-nums ${compact ? 'text-2xl' : 'text-4xl'} ${meta.textClass}`}>
              {riskScore}
            </span>
            <span className="text-xs text-slate-600 font-mono">/ 100</span>
            <SeverityIndicator level={riskLevel} />
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500 mb-1">Confidence</div>
          <div className={`font-mono font-medium text-slate-200 tabular-nums ${compact ? 'text-lg' : 'text-2xl'}`}>
            {confidence}%
          </div>
        </div>
      </div>

      <div className="relative h-1 w-full bg-white/[0.08] overflow-hidden rounded-full">
        <div
          className={`h-full transition-all duration-300 rounded-full ${meta.barClass}`}
          style={{ width: `${Math.max(2, Math.min(100, riskScore))}%` }}
        />
      </div>
    </div>
  );
}

export function RiskBreakdownBars({ breakdown }: { breakdown: RiskBreakdownCategory[] }) {
  const active = breakdown.filter((c) => c.score > 0 || c.weight > 0);
  return (
    <div className="divide-y divide-white/[0.06]">
      {active.map((cat) => (
        <div key={cat.key} className="py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs gap-4">
            <span className="text-slate-300">{cat.label}</span>
            <span className="font-mono text-slate-400 tabular-nums whitespace-nowrap">
              {cat.score} <span className="text-slate-600">· {cat.weight}% wt</span>
            </span>
          </div>
          <div className="h-1 w-full bg-white/[0.06] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                cat.score >= 75
                  ? 'bg-rose-500'
                  : cat.score >= 50
                  ? 'bg-orange-400'
                  : cat.score >= 25
                  ? 'bg-amber-400'
                  : 'bg-cyan-400/70'
              }`}
              style={{ width: `${cat.score}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const SPAN_STYLE_MAP: Record<HighlightSpan['category'], string> = {
  credentials: 'bg-rose-500/20 text-rose-100 border-b border-rose-400/80',
  coercion: 'bg-rose-500/15 text-rose-100 border-b border-rose-400/60',
  financial: 'bg-orange-500/20 text-orange-100 border-b border-orange-400/75',
  impersonation: 'bg-orange-500/20 text-orange-100 border-b border-orange-400/75',
  url: 'bg-rose-500/18 text-cyan-200 border-b border-rose-400/80 font-mono text-[13px]',
  reward: 'bg-amber-500/18 text-amber-100 border-b border-amber-400/70',
  urgency: 'bg-amber-500/12 text-amber-100 border-b border-amber-400/50',
  legitimate_context: 'bg-emerald-500/15 text-emerald-100 border-b border-emerald-400/70',
};

export function HighlightedText({
  text,
  highlights,
}: {
  text: string;
  highlights: HighlightSpan[];
}) {
  const [selected, setSelected] = useState<HighlightSpan | null>(null);

  if (!text) return <span className="text-slate-500 text-sm">No text content submitted.</span>;

  const sorted = [...highlights].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  sorted.forEach((span, idx) => {
    const start = Math.max(cursor, span.start);
    const end = Math.min(text.length, span.end);
    if (start > cursor) {
      parts.push(<span key={`t-${idx}`}>{text.slice(cursor, start)}</span>);
    }
    if (end > start) {
      const active = selected === span;
      parts.push(
        <mark
          key={`h-${idx}`}
          onClick={() => setSelected(active ? null : span)}
          title={span.reason}
          className={`cursor-pointer rounded-[2px] px-0.5 transition-colors ${SPAN_STYLE_MAP[span.category]} ${
            active ? 'ring-1 ring-cyan-400/80' : 'hover:brightness-125'
          }`}
        >
          {text.slice(start, end)}
        </mark>
      );
      cursor = end;
    }
  });

  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }

  return (
    <div className="space-y-3">
      <div className="bg-white/[0.025] rounded-lg px-5 py-4 text-sm leading-7 text-slate-200 whitespace-pre-wrap break-words">
        {parts}
      </div>
      {selected ? (
        <div className="py-2.5 hairline-t flex items-start justify-between gap-4 text-xs">
          <div className="space-y-0.5">
            <span className="font-medium text-cyan-300 capitalize">
              {selected.category.replace('_', ' ')} — “{selected.text}”
            </span>
            <p className="text-slate-400">{selected.reason}</p>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="text-slate-500 hover:text-slate-200 shrink-0"
          >
            Dismiss
          </button>
        </div>
      ) : highlights.length > 0 ? (
        <p className="text-xs text-slate-500">
          Select any highlighted phrase to inspect why it was flagged.
        </p>
      ) : null}
    </div>
  );
}

export function EvidenceList({ evidence }: { evidence: EvidenceItem[] }) {
  if (!evidence.length) {
    return (
      <p className="text-sm text-slate-500 py-6">
        No suspicious or mitigating indicators triggered.
      </p>
    );
  }

  return (
    <div className="divide-y divide-white/[0.06] hairline-t hairline-b">
      {evidence.map((item) => {
        const sevColor =
          item.severity === 'critical'
            ? 'text-rose-400'
            : item.severity === 'high'
            ? 'text-orange-400'
            : item.severity === 'moderate'
            ? 'text-amber-400'
            : item.severity === 'info'
            ? 'text-emerald-400'
            : 'text-slate-400';
        return (
          <div key={item.id} className="py-4 space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h4 className="text-sm font-medium text-slate-100">{item.title}</h4>
                <span className={`text-xs capitalize ${sevColor}`}>{item.severity}</span>
              </div>
              <span
                className={`font-mono text-xs tabular-nums ${
                  item.weight > 0 ? 'text-rose-300/90' : item.weight < 0 ? 'text-emerald-300/90' : 'text-slate-500'
                }`}
              >
                {item.weight > 0 ? `+${item.weight}` : item.weight}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
              {item.whyItMatters}
            </p>
            <div className="text-[11px] text-slate-500 font-mono break-all">
              {item.location} · {item.detected}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function FingerprintPanel({
  fingerprint,
  matches,
  onSelectInvestigation,
}: {
  fingerprint: DeceptionFingerprint;
  matches: FingerprintMatch[];
  onSelectInvestigation?: (id: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2 hairline-b pb-2">
          <h4 className="text-xs font-medium text-slate-300">Deception fingerprint</h4>
          <span className="font-mono text-xs text-cyan-300">{fingerprint.id}</span>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-xs">
          <div>
            <dt className="text-slate-500 mb-1">Tactics</dt>
            <dd className="text-slate-200">{fingerprint.tactics.length ? fingerprint.tactics.join(' · ') : 'None triggered'}</dd>
          </div>
          <div>
            <dt className="text-slate-500 mb-1">Brands referenced</dt>
            <dd className="text-slate-200">{fingerprint.impersonatedBrands.length ? fingerprint.impersonatedBrands.join(' · ') : 'None'}</dd>
          </div>
          <div>
            <dt className="text-slate-500 mb-1">URL traits</dt>
            <dd className="text-slate-200">{fingerprint.urlProfile.length ? fingerprint.urlProfile.slice(0, 3).join(' · ') : 'No anomalies'}</dd>
          </div>
          <div>
            <dt className="text-slate-500 mb-1">Credential / financial cues</dt>
            <dd className="text-slate-200">
              {[...fingerprint.credentialPatterns, ...fingerprint.financialPatterns].length
                ? [...fingerprint.credentialPatterns, ...fingerprint.financialPatterns].slice(0, 3).join(' · ')
                : 'None'}
            </dd>
          </div>
        </dl>
      </div>

      {matches.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-slate-400">Similar fingerprints across investigations</h4>
          <div className="divide-y divide-white/[0.06] hairline-t hairline-b">
            {matches.map((m) => (
              <div key={m.targetInvestigationId} className="py-3.5 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectInvestigation?.(m.targetInvestigationId)}
                    className="text-sm font-medium text-slate-100 hover:text-cyan-300 text-left transition-colors"
                  >
                    {m.targetTitle}
                    <span className="ml-2 font-mono text-xs text-slate-500">{m.targetInvestigationId}</span>
                  </button>
                  <span className="font-mono text-xs text-amber-300 tabular-nums">
                    {m.similarityScore}% match
                  </span>
                </div>
                <p className="text-xs text-slate-400">{m.sharedIndicators.join(' · ')}</p>
                <p className="text-[11px] text-slate-500">
                  Indicates shared behavioral patterns only; does not prove common ownership.
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">No closely matching fingerprints found in other records.</p>
      )}
    </div>
  );
}
