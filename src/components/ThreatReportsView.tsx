import { Download, FileJson } from 'lucide-react';
import type { InvestigationRecord, SentinelSettings } from '../types/sentinel';
import {
  channelLabel,
  defangUrl,
  exportInvestigationJson,
  exportInvestigationPdf,
  formatDateTime,
  redactSensitiveContent,
} from '../lib/formatters';
import { EvidenceList, FingerprintPanel, RiskMeter, SeverityIndicator } from './ui/RiskPrimitives';

export function ThreatReportsView({
  investigations,
  selectedId,
  settings,
  onSelectId,
}: {
  investigations: InvestigationRecord[];
  selectedId?: string | null;
  settings: SentinelSettings;
  onSelectId: (id: string) => void;
}) {
  const active = investigations.find((i) => i.id === selectedId) || investigations[0] || null;
  const related = active
    ? active.correlatedInvestigationIds
        .map((id) => investigations.find((i) => i.id === id))
        .filter((x): x is InvestigationRecord => Boolean(x))
    : [];

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            Reports
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Structured, redacted intelligence briefs ready for PDF or JSON export.
          </p>
        </div>

        {active && (
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => exportInvestigationJson(active, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => exportInvestigationPdf(active, related, settings)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-100 hover:bg-white text-[#090C12] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        )}
      </div>

      {!active ? (
        <p className="py-12 text-center text-sm text-slate-500">No investigations available.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Quiet Report Picker */}
          <div className="lg:col-span-3 lg:pr-5 lg:hairline-r divide-y divide-white/[0.06] max-h-[760px] overflow-y-auto">
            {investigations.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => onSelectId(inv.id)}
                className={`w-full text-left py-3 px-2 -mx-2 rounded-md transition-colors space-y-0.5 ${
                  inv.id === active.id ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-500">{inv.id}</span>
                  <span className="text-slate-400 tabular-nums">{inv.riskScore}</span>
                </div>
                <div className={`text-xs line-clamp-1 ${inv.id === active.id ? 'text-white font-medium' : 'text-slate-300'}`}>
                  {inv.title}
                </div>
              </button>
            ))}
          </div>

          {/* Open Editorial Report */}
          <article className="lg:col-span-9 space-y-8">
            <header className="space-y-2 pb-6 hairline-b">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-500">
                  {active.id} · {channelLabel(active.channel)} · {formatDateTime(active.submittedAt)}
                  {active.isDemo ? ' · Simulated' : ''}
                </span>
                <SeverityIndicator level={active.riskLevel} />
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-100">{active.title}</h2>
              <p className="text-sm text-slate-400">{active.classification} · {active.threatCategory}</p>
            </header>

            <RiskMeter
              riskScore={active.riskScore}
              riskLevel={active.riskLevel}
              confidence={active.confidence}
              insufficientEvidence={active.insufficientEvidence}
              insufficientReason={active.insufficientReason}
            />

            <section className="space-y-2">
              <h3 className="text-xs font-medium text-slate-400">Summary</h3>
              <p className="text-sm text-slate-200 leading-relaxed max-w-3xl">{active.summary}</p>
              {active.geminiEnrichment.status === 'completed' && active.geminiEnrichment.groundedAssessment && (
                <p className="text-xs text-slate-400 leading-relaxed max-w-3xl pt-1">
                  {active.geminiEnrichment.groundedAssessment}
                </p>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-medium text-slate-400">Submitted content (safe view)</h3>
                <span className="text-[11px] text-slate-600">
                  {settings.redactSensitiveTokensInReports ? 'Sensitive tokens redacted' : 'Redaction off'}
                </span>
              </div>
              <pre className="rounded-lg bg-white/[0.025] px-5 py-4 text-xs font-mono text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                {active.channel === 'url'
                  ? defangUrl(active.originalPayload.url || '')
                  : active.channel === 'email'
                  ? `From: ${active.originalPayload.sender || '—'}\nSubject: ${active.originalPayload.subject || '—'}\n\n${redactSensitiveContent(active.originalPayload.text || '', settings.redactSensitiveTokensInReports)}`
                  : `Sender: ${active.originalPayload.sender || 'Unspecified'}\n\n${redactSensitiveContent(active.originalPayload.text || '', settings.redactSensitiveTokensInReports)}`}
              </pre>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-medium text-slate-400">Evidence</h3>
              <EvidenceList evidence={active.evidence} />
            </section>

            {related.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-medium text-slate-400">
                  Correlated investigations {active.campaignId ? `(${active.campaignId})` : ''}
                </h3>
                <div className="divide-y divide-white/[0.06] hairline-t hairline-b">
                  {related.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectId(r.id)}
                      className="w-full text-left py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.02] text-xs"
                    >
                      <span>
                        <span className="font-mono text-cyan-300 mr-2">{r.id}</span>
                        <span className="text-slate-200">{r.title}</span>
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {channelLabel(r.channel)} · {r.riskScore}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <FingerprintPanel
              fingerprint={active.fingerprint}
              matches={active.fingerprintMatches}
              onSelectInvestigation={onSelectId}
            />

            <section className="space-y-2 pt-4 hairline-t">
              <h3 className="text-xs font-medium text-slate-400">Recommended actions</h3>
              <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-300 leading-relaxed">
                {active.recommendedActions.map((act, i) => (
                  <li key={i}>{act}</li>
                ))}
              </ol>
            </section>

            <footer className="text-[11px] text-slate-600 pt-4 hairline-t flex flex-wrap justify-between gap-2">
              <span>{settings.analystName} · {settings.organization}</span>
              <span>Local analysis · External threat feeds disconnected</span>
            </footer>
          </article>
        </div>
      )}
    </div>
  );
}
