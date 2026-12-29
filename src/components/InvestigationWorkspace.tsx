import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  Network,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ChannelType, InvestigationRecord } from '../types/sentinel';
import { channelLabel, parseUploadedFile } from '../lib/formatters';
import {
  EvidenceList,
  FingerprintPanel,
  HighlightedText,
  RiskBreakdownBars,
  RiskMeter,
} from './ui/RiskPrimitives';

interface DraftInput {
  key: string;
  channel: ChannelType | 'auto';
  title: string;
  sender: string;
  subject: string;
  text: string;
  rawHeaders: string;
  url: string;
}

function emptyDraft(channel: ChannelType | 'auto' = 'auto'): DraftInput {
  return {
    key: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    channel,
    title: '',
    sender: '',
    subject: '',
    text: '',
    rawHeaders: '',
    url: '',
  };
}

const PIPELINE_STAGES = [
  'Normalize',
  'Extract features',
  'Detect patterns',
  'Classify',
  'Generate evidence',
  'Correlate',
  'Assess',
];

const QUICK_SCENARIOS: { label: string; drafts: Partial<DraftInput>[] }[] = [
  {
    label: 'Bank OTP SMS',
    drafts: [
      {
        channel: 'message',
        title: 'Suspected Bank OTP Smishing',
        sender: '+1-408-555-0199',
        text: 'FINAL NOTICE: Your Northstar Bank account will be blocked in 2 hours. Share your 6-digit OTP and verify your card details immediately at https://northstar-verify-login.xyz/otp',
      },
    ],
  },
  {
    label: 'IT Phishing Email',
    drafts: [
      {
        channel: 'email',
        title: 'Fake IT Password Expiry Notice',
        sender: 'ApexCorp IT Desk <security@apex-portal-reset.xyz>',
        subject: 'Urgent: Mandatory password verification required',
        text: 'Dear valued employee, your mailbox quota will expire today. Kindly verify your password and keep your same password here: https://apexcorp.sso-verify.xyz/auth/login',
        rawHeaders: 'From: "ApexCorp IT Desk" <security@apex-portal-reset.xyz>\nReply-To: collector@auth-drop.top\nAuthentication-Results: spf=fail; dkim=fail; dmarc=fail',
      },
    ],
  },
  {
    label: 'Lookalike URL',
    drafts: [
      {
        channel: 'url',
        title: 'Spoofed PayPal Login Link',
        url: 'https://www.paypal.com.paypa1-security-check.top/signin?redirect=account&token=49281',
      },
    ],
  },
  {
    label: 'Legitimate Alert',
    drafts: [
      {
        channel: 'message',
        title: 'Legitimate Bank Security Alert',
        sender: 'NSBANK',
        text: 'Northstar Bank Urgent Alert: A sign-in on a new device was blocked. We will never ask for your OTP or password. If this was you, no action is required. Log in via our official app to review.',
      },
    ],
  },
  {
    label: 'Campaign Bundle (3)',
    drafts: [
      {
        channel: 'message',
        title: 'Campaign SMS — Account Freeze',
        sender: '+1-312-555-0171',
        text: 'URGENT: Northstar Bank account suspended. Confirm KYC identity now: https://nsbank-auth-check.click/verify',
      },
      {
        channel: 'email',
        title: 'Campaign Email — Follow-up Lure',
        sender: 'Northstar Alerts <alerts@nsbank-auth-check.click>',
        subject: 'Account suspended — final confirmation required',
        text: 'Dear valued customer, verify your password within 1 hour to unlock access: https://nsbank-auth-check.click/login',
      },
      {
        channel: 'url',
        title: 'Campaign Landing URL',
        url: 'https://nsbank-auth-check.click/login?sso=northstar',
      },
    ],
  },
];

type ResultTab = 'summary' | 'evidence' | 'content' | 'fingerprint';

export function InvestigationWorkspace({
  onAnalyzeBatch,
  onOpenReport,
  onNavigate,
  onSelectInvestigation,
}: {
  onAnalyzeBatch: (items: Record<string, unknown>[]) => Promise<InvestigationRecord[]>;
  onOpenReport: (inv: InvestigationRecord) => void;
  onNavigate: (view: string) => void;
  onSelectInvestigation: (id: string) => void;
}) {
  const [drafts, setDrafts] = useState<DraftInput[]>([emptyDraft('auto')]);
  const [activeDraftIdx, setActiveDraftIdx] = useState(0);
  const [showHeaders, setShowHeaders] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(-1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<InvestigationRecord[]>([]);
  const [selectedResultIdx, setSelectedResultIdx] = useState(0);
  const [resultTab, setResultTab] = useState<ResultTab>('summary');
  const [importNote, setImportNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDraft = drafts[activeDraftIdx] || drafts[0];
  const currentResult = results[selectedResultIdx] || null;

  const updateDraft = (idx: number, patch: Partial<DraftInput>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const addDraft = () => {
    setDrafts((prev) => {
      const next = [...prev, emptyDraft('auto')];
      setActiveDraftIdx(next.length - 1);
      return next;
    });
  };

  const removeDraft = (idx: number) => {
    if (drafts.length <= 1) return;
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
    setActiveDraftIdx((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
  };

  const loadScenario = (scenario: (typeof QUICK_SCENARIOS)[number]) => {
    const next = scenario.drafts.map((d) => ({ ...emptyDraft(d.channel || 'auto'), ...d }));
    setDrafts(next);
    setActiveDraftIdx(0);
    setResults([]);
    setErrorMsg(null);
    setShowHeaders(Boolean(next[0]?.rawHeaders));
    setImportNote(`Loaded “${scenario.label}”`);
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const file = fileList[0];
    if (file.size > 1_048_576) {
      setErrorMsg('File exceeds 1 MB limit.');
      return;
    }
    if (!['.txt', '.eml', '.csv'].some((ext) => file.name.toLowerCase().endsWith(ext))) {
      setErrorMsg('Upload a .txt, .eml, or .csv file.');
      return;
    }
    try {
      const parsed = parseUploadedFile(file.name, await file.text());
      if (parsed.length === 0) {
        setErrorMsg('No valid records found in file.');
        return;
      }
      setDrafts(
        parsed.map((p) => ({
          ...emptyDraft(p.channel),
          title: p.title || '',
          sender: p.sender || '',
          subject: p.subject || '',
          rawHeaders: p.rawHeaders || '',
          text: p.text || '',
          url: p.url || '',
        }))
      );
      setActiveDraftIdx(0);
      setImportNote(`Imported ${parsed.length} item(s) from ${file.name}`);
    } catch {
      setErrorMsg('Could not read uploaded file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const items = drafts
      .map((d) => ({
        channel: d.channel,
        title: d.title.trim() || undefined,
        sender: d.sender.trim() || undefined,
        subject: d.subject.trim() || undefined,
        text: d.text.trim() || undefined,
        rawHeaders: d.rawHeaders.trim() || undefined,
        url: d.url.trim() || undefined,
      }))
      .filter((i) => i.text || i.url || i.subject);

    if (items.length === 0) {
      setErrorMsg('Enter a message, email, or URL to analyze.');
      return;
    }

    setSubmitting(true);
    setResults([]);
    setActiveStageIdx(0);
    setResultTab('summary');
    const timer = window.setInterval(() => {
      setActiveStageIdx((prev) => (prev < 5 ? prev + 1 : prev));
    }, 170);

    try {
      const created = await onAnalyzeBatch(items);
      window.clearInterval(timer);
      setActiveStageIdx(6);
      setResults(created);
      setSelectedResultIdx(0);
    } catch (err: unknown) {
      window.clearInterval(timer);
      setActiveStageIdx(-1);
      setErrorMsg(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            Investigate
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Analyze a message, email, or URL — or bundle multiple inputs to detect cross-channel links.
          </p>
        </div>
        <button
          type="button"
          onClick={addDraft}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-cyan-400" />
          <span>Add related input</span>
        </button>
      </div>

      {/* Submission Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Channel tabs + Quick samples on a single calm line */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 bg-white/[0.04] p-1 rounded-lg">
            {(['auto', 'message', 'email', 'url'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => updateDraft(activeDraftIdx, { channel: ch })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                  activeDraft.channel === ch
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ch === 'auto' ? 'Auto-detect' : ch}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="text-slate-600">Try:</span>
            {QUICK_SCENARIOS.map((sc) => (
              <button
                key={sc.label}
                type="button"
                onClick={() => loadScenario(sc)}
                className="text-slate-400 hover:text-cyan-300 transition-colors whitespace-nowrap"
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-input selector */}
        {drafts.length > 1 && (
          <div className="flex items-center gap-5 hairline-b">
            {drafts.map((d, idx) => (
              <div key={d.key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveDraftIdx(idx)}
                  className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    idx === activeDraftIdx
                      ? 'border-cyan-400 text-slate-100'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Input {idx + 1} · {d.channel === 'auto' ? 'Auto' : channelLabel(d.channel)}
                </button>
                <button
                  type="button"
                  onClick={() => removeDraft(idx)}
                  aria-label="Remove input"
                  className="pb-2.5 text-slate-600 hover:text-rose-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Email / Message metadata row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeDraft.channel === 'email' && (
            <>
              <input
                type="text"
                value={activeDraft.subject}
                onChange={(e) => updateDraft(activeDraftIdx, { subject: e.target.value })}
                placeholder="Email subject"
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
              />
              <input
                type="text"
                value={activeDraft.sender}
                onChange={(e) => updateDraft(activeDraftIdx, { sender: e.target.value })}
                placeholder="Sender (e.g. Helpdesk <alerts@domain.xyz>)"
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
              />
            </>
          )}
          {activeDraft.channel === 'message' && (
            <input
              type="text"
              value={activeDraft.sender}
              onChange={(e) => updateDraft(activeDraftIdx, { sender: e.target.value })}
              placeholder="Sender phone or ID (optional)"
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          )}
        </div>

        {/* Main Input Surface */}
        {activeDraft.channel === 'url' ? (
          <input
            type="text"
            value={activeDraft.url}
            onChange={(e) => updateDraft(activeDraftIdx, { url: e.target.value })}
            placeholder="https://suspicious-domain.example/login"
            className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-4 py-3.5 text-sm font-mono text-cyan-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
          />
        ) : (
          <textarea
            rows={5}
            value={activeDraft.text}
            onChange={(e) => updateDraft(activeDraftIdx, { text: e.target.value })}
            placeholder="Paste an SMS, email body, or URL to inspect. Links are never opened or executed."
            className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-4 py-3.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 resize-y leading-relaxed"
          />
        )}

        {/* Collapsible Raw Headers for Email */}
        {activeDraft.channel === 'email' && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowHeaders((s) => !s)}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showHeaders ? 'Hide raw email headers' : '+ Add raw email headers (optional SPF/DKIM/DMARC)'}
            </button>
            {showHeaders && (
              <textarea
                rows={3}
                value={activeDraft.rawHeaders}
                onChange={(e) => updateDraft(activeDraftIdx, { rawHeaders: e.target.value })}
                placeholder={'Reply-To: ...\nAuthentication-Results: spf=fail; dkim=none; dmarc=fail'}
                className="w-full bg-white/[0.025] border border-white/[0.08] rounded-lg px-4 py-2.5 text-xs font-mono text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
              />
            )}
          </div>
        )}

        {/* Action Row: File Import + Submit */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`flex flex-wrap items-center justify-between gap-4 pt-3 hairline-t transition-colors ${
            isDragging ? 'bg-cyan-500/5' : ''
          }`}
        >
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.eml,.csv"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Import .txt, .eml, or .csv</span>
            </button>
            {importNote && <span className="text-xs text-cyan-300/80">{importNote}</span>}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 hover:bg-white disabled:bg-slate-800 disabled:text-slate-500 text-[#090C12] font-semibold text-xs py-2.5 px-5 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing…</span>
              </>
            ) : (
              <span>Run analysis{drafts.length > 1 ? ` (${drafts.length})` : ''}</span>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 text-xs text-rose-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Compact Horizontal Pipeline Strip (appears only while running or after completion) */}
      {(submitting || results.length > 0) && (
        <div className="py-4 hairline-t hairline-b flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {PIPELINE_STAGES.map((label, idx) => {
            const done = !submitting && results.length > 0;
            const passed = submitting && activeStageIdx > idx;
            const running = submitting && activeStageIdx === idx;
            return (
              <span
                key={label}
                className={`inline-flex items-center gap-1.5 ${
                  done || passed
                    ? 'text-emerald-400'
                    : running
                    ? 'text-cyan-300'
                    : 'text-slate-600'
                }`}
              >
                {running ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : done || passed ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <span className="font-mono text-[10px]">{idx + 1}</span>
                )}
                <span>{label}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Clean Progressive-Disclosure Results */}
      {currentResult && (
        <section className="space-y-6 pt-2">
          {results.length > 1 && (
            <div className="flex flex-wrap items-center gap-5 hairline-b">
              {results.map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedResultIdx(idx)}
                  className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    idx === selectedResultIdx
                      ? 'border-cyan-400 text-slate-100'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {r.id} · {channelLabel(r.channel)} ({r.riskScore})
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-xs text-slate-500">
                {currentResult.id} · {channelLabel(currentResult.channel)}
                {currentResult.campaignId ? ` · Campaign ${currentResult.campaignId}` : ''}
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-100">
                {currentResult.classification}
              </h2>
            </div>

            <div className="flex items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('network')}
                className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-100 transition-colors"
              >
                <Network className="w-3.5 h-3.5" />
                <span>View graph</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenReport(currentResult)}
                className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export report</span>
              </button>
            </div>
          </div>

          <RiskMeter
            riskScore={currentResult.riskScore}
            riskLevel={currentResult.riskLevel}
            confidence={currentResult.confidence}
            insufficientEvidence={currentResult.insufficientEvidence}
            insufficientReason={currentResult.insufficientReason}
          />

          {/* Result Tabs */}
          <div className="flex items-center gap-6 hairline-b text-xs">
            {([
              ['summary', 'Summary'],
              ['evidence', `Evidence (${currentResult.evidence.length})`],
              ['content', 'Inspected content'],
              ['fingerprint', 'Fingerprint'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setResultTab(key)}
                className={`pb-3 font-medium border-b-2 transition-colors whitespace-nowrap ${
                  resultTab === key
                    ? 'border-cyan-400 text-slate-100'
                    : 'border-transparent text-slate-500 hover:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {resultTab === 'summary' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 space-y-5">
                <p className="text-sm text-slate-300 leading-relaxed">{currentResult.summary}</p>
                {currentResult.geminiEnrichment.status === 'unavailable' && (
                  <p className="text-xs text-slate-500">
                    Optional Gemini narrative unavailable — showing deterministic local assessment.
                  </p>
                )}
                <div className="space-y-2 pt-2">
                  <h3 className="text-xs font-medium text-slate-400">Recommended actions</h3>
                  <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-4">
                    {currentResult.recommendedActions.map((act, i) => (
                      <li key={i}>{act}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="lg:col-span-5">
                <h3 className="text-xs font-medium text-slate-400 mb-2">Risk breakdown</h3>
                <RiskBreakdownBars breakdown={currentResult.riskBreakdown} />
              </div>
            </div>
          )}

          {resultTab === 'evidence' && <EvidenceList evidence={currentResult.evidence} />}

          {resultTab === 'content' && (
            <div className="space-y-4">
              {currentResult.messageAnalysis && (
                <HighlightedText
                  text={currentResult.messageAnalysis.content}
                  highlights={currentResult.messageAnalysis.highlights}
                />
              )}
              {currentResult.emailAnalysis && (
                <HighlightedText
                  text={currentResult.emailAnalysis.body}
                  highlights={currentResult.emailAnalysis.highlights}
                />
              )}
              {currentResult.urlAnalysis && (
                <div className="space-y-2">
                  <div className="bg-white/[0.025] rounded-lg px-5 py-4 font-mono text-xs flex flex-wrap gap-0.5 break-all">
                    {currentResult.urlAnalysis.tokenHighlights.map((tok, i) => (
                      <span
                        key={i}
                        title={tok.note || tok.role}
                        className={tok.suspicious ? 'bg-rose-500/20 text-rose-200 border-b border-rose-400 px-0.5' : 'text-slate-300'}
                      >
                        {tok.segment}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">{currentResult.urlAnalysis.reputationNote}</p>
                </div>
              )}
            </div>
          )}

          {resultTab === 'fingerprint' && (
            <FingerprintPanel
              fingerprint={currentResult.fingerprint}
              matches={currentResult.fingerprintMatches}
              onSelectInvestigation={onSelectInvestigation}
            />
          )}
        </section>
      )}
    </div>
  );
}
