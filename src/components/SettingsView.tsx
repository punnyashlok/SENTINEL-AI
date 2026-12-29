import { useState } from 'react';
import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import type { RiskWeights, SentinelSettings, SystemStatus } from '../types/sentinel';

const WEIGHT_LABELS: { key: keyof RiskWeights; label: string }[] = [
  { key: 'linguistic', label: 'Linguistic manipulation' },
  { key: 'impersonation', label: 'Identity & header spoofing' },
  { key: 'url', label: 'URL infrastructure' },
  { key: 'credentials', label: 'Credential harvesting' },
  { key: 'financial', label: 'Financial fraud cues' },
  { key: 'correlation', label: 'Cross-channel correlation' },
];

export function SettingsView({
  settings,
  systemStatus,
  onSave,
  onResetDemo,
}: {
  settings: SentinelSettings;
  systemStatus: SystemStatus;
  onSave: (patch: Partial<SentinelSettings>) => Promise<void>;
  onResetDemo: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SentinelSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSave(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await onResetDemo();
      setResetConfirm(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-10 max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">Settings</h1>
          <p className="text-sm text-slate-400 mt-1.5">Configure adaptive risk weights, privacy, and workspace data.</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 hover:bg-white disabled:bg-slate-800 text-[#090C12] text-xs font-semibold"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving…' : 'Save changes'}</span>
        </button>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4" />
          <span>Saved and recalculated risk scores.</span>
        </div>
      )}

      {/* Risk Weights */}
      <section className="space-y-5">
        <h2 className="font-display text-sm font-semibold text-slate-100">Adaptive risk weights</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-5">
          {WEIGHT_LABELS.map((item) => (
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{item.label}</span>
                <span className="font-mono text-slate-400 tabular-nums">{draft.riskWeights[item.key]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={draft.riskWeights[item.key]}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    riskWeights: { ...prev.riskWeights, [item.key]: Number(e.target.value) },
                  }))
                }
                className="w-full accent-cyan-400"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Controls */}
      <section className="space-y-2 pt-6 hairline-t">
        <h2 className="font-display text-sm font-semibold text-slate-100 mb-3">Analysis & privacy</h2>
        <div className="divide-y divide-white/[0.06]">
          {[
            {
              key: 'enableGeminiEnrichment' as const,
              title: 'Grounded Gemini synthesis',
              desc: 'Generates brief summaries strictly from extracted indicators when server key is available.',
            },
            {
              key: 'autoCorrelate' as const,
              title: 'Automatic cross-channel correlation',
              desc: 'Recomputes graph links and campaign clusters after each submission.',
            },
            {
              key: 'redactSensitiveTokensInReports' as const,
              title: 'Redact OTPs and card numbers in exports',
              desc: 'Masks 6-digit codes and payment card sequences in PDF and JSON reports.',
            },
          ].map((opt) => (
            <label key={opt.key} className="flex items-start justify-between gap-6 py-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">{opt.title}</div>
                <div className="text-xs text-slate-500 mt-0.5">{opt.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={draft[opt.key]}
                onChange={(e) => setDraft((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                className="mt-1 w-4 h-4 accent-cyan-400 shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Engine Status */}
      <section className="space-y-3 pt-6 hairline-t text-xs">
        <h2 className="font-display text-sm font-semibold text-slate-100">Engine status</h2>
        <dl className="divide-y divide-white/[0.06]">
          <div className="py-2.5 flex justify-between">
            <dt className="text-slate-500">Local detection pipeline</dt>
            <dd className="text-emerald-400">Operational</dd>
          </div>
          <div className="py-2.5 flex justify-between">
            <dt className="text-slate-500">Gemini synthesis</dt>
            <dd className={systemStatus.geminiStatus === 'configured' ? 'text-cyan-300' : 'text-amber-300'}>
              {systemStatus.geminiStatus === 'configured' ? `Configured (${systemStatus.geminiModel})` : 'Unconfigured'}
            </dd>
          </div>
          <div className="py-2.5 flex justify-between">
            <dt className="text-slate-500">External threat feeds</dt>
            <dd className="text-slate-400">Disconnected</dd>
          </div>
          <div className="py-2.5 flex justify-between">
            <dt className="text-slate-500">Stored records</dt>
            <dd className="font-mono text-slate-300 tabular-nums">{systemStatus.totalInvestigations}</dd>
          </div>
        </dl>
      </section>

      {/* Profile & Reset */}
      <section className="space-y-5 pt-6 hairline-t">
        <h2 className="font-display text-sm font-semibold text-slate-100">Analyst profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <input
            type="text"
            value={draft.analystName}
            onChange={(e) => setDraft((prev) => ({ ...prev, analystName: e.target.value }))}
            placeholder="Name"
            className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-slate-100"
          />
          <input
            type="text"
            value={draft.analystRole}
            onChange={(e) => setDraft((prev) => ({ ...prev, analystRole: e.target.value }))}
            placeholder="Role"
            className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-slate-100"
          />
          <input
            type="text"
            value={draft.organization}
            onChange={(e) => setDraft((prev) => ({ ...prev, organization: e.target.value }))}
            placeholder="Organization"
            className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-slate-100"
          />
        </div>

        <div className="pt-4 hairline-t flex items-center justify-between gap-4">
          <div className="text-xs text-slate-500">Restore the preloaded synthetic demonstration scenarios.</div>
          {resetConfirm ? (
            <div className="flex items-center gap-3 text-xs">
              <button type="button" disabled={resetting} onClick={handleReset} className="text-rose-400 font-medium">
                {resetting ? 'Resetting…' : 'Confirm reset'}
              </button>
              <button type="button" onClick={() => setResetConfirm(false)} className="text-slate-500">Cancel</button>
            </div>
          ) : (
            <button type="button" onClick={() => setResetConfirm(true)} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-300">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset demo data</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
