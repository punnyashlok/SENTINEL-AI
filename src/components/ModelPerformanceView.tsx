import React, { useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileUp, Loader2, Play } from 'lucide-react';
import type { EvaluationRun, EvaluationSample } from '../types/sentinel';
import { formatDateTime } from '../lib/formatters';

export function ModelPerformanceView({
  evaluationRuns,
  onRunEvaluation,
}: {
  evaluationRuns: EvaluationRun[];
  onRunEvaluation: (payload: {
    name?: string;
    datasetSource: 'synthetic_demo' | 'user_uploaded';
    threshold: number;
    samples?: EvaluationSample[];
  }) => Promise<EvaluationRun>;
}) {
  const [selectedRunIdx, setSelectedRunIdx] = useState(0);
  const [threshold, setThreshold] = useState(45);
  const [running, setRunning] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeRun = evaluationRuns[selectedRunIdx] || evaluationRuns[0] || null;

  const handleRunSynthetic = async () => {
    setRunning(true);
    setUploadError(null);
    try {
      await onRunEvaluation({ name: `Synthetic Benchmark (Threshold ${threshold})`, datasetSource: 'synthetic_demo', threshold });
      setSelectedRunIdx(0);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleUploadDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (file.size > 1_048_576) {
      setUploadError('Dataset exceeds 1 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      let samples: EvaluationSample[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const raw = JSON.parse(text);
        if (!Array.isArray(raw)) throw new Error('JSON must be an array.');
        samples = raw.map((r, i) => ({
          id: String(r.id || `DS-${i + 1}`),
          channel: r.channel === 'email' || r.channel === 'url' ? r.channel : 'message',
          content: String(r.content || r.text || r.url || ''),
          sender: r.sender ? String(r.sender) : undefined,
          subject: r.subject ? String(r.subject) : undefined,
          label: r.label === 'benign' ? 'benign' : 'malicious',
          category: String(r.category || 'Uploaded'),
        }));
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) throw new Error('CSV requires a header row and samples.');
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
        samples = lines.slice(1).map((line, i) => {
          const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
          const map: Record<string, string> = {};
          headers.forEach((h, idx) => (map[h] = cols[idx] || ''));
          return {
            id: map.id || `CSV-${i + 1}`,
            channel: map.channel === 'email' || map.channel === 'url' ? map.channel : 'message',
            content: map.content || map.text || map.url || '',
            sender: map.sender || undefined,
            subject: map.subject || undefined,
            label: map.label === 'benign' ? 'benign' : 'malicious',
            category: map.category || 'Uploaded',
          };
        });
      }
      samples = samples.filter((s) => s.content.length > 0).slice(0, 200);
      if (samples.length < 2) throw new Error('Need at least 2 valid samples.');
      setRunning(true);
      await onRunEvaluation({ name: `${file.name} (${samples.length} rows)`, datasetSource: 'user_uploaded', threshold, samples });
      setSelectedRunIdx(0);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse dataset.');
    } finally {
      setRunning(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const channelPerfData = activeRun
    ? [
        { channel: 'Messages', precision: activeRun.byChannel.message.precision, recall: activeRun.byChannel.message.recall, f1: activeRun.byChannel.message.f1 },
        { channel: 'Emails', precision: activeRun.byChannel.email.precision, recall: activeRun.byChannel.email.recall, f1: activeRun.byChannel.email.f1 },
        { channel: 'URLs', precision: activeRun.byChannel.url.precision, recall: activeRun.byChannel.url.recall, f1: activeRun.byChannel.url.f1 },
      ]
    : [];

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">Evaluation</h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Live accuracy and robustness tests run against the local detection pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="text-xs text-slate-500 flex items-center gap-2">
            <span>Threshold</span>
            <input
              type="number"
              min={15}
              max={90}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value) || 45)}
              className="w-14 rounded bg-white/[0.04] border border-white/[0.08] px-2 py-1 font-mono text-slate-200 tabular-nums"
            />
          </label>
          <input ref={fileRef} type="file" accept=".json,.csv" className="hidden" onChange={handleUploadDataset} />
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white">
            <FileUp className="w-3.5 h-3.5" />
            <span>Import dataset</span>
          </button>
          <button
            type="button"
            disabled={running}
            onClick={handleRunSynthetic}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-100 hover:bg-white disabled:bg-slate-800 text-[#090C12] text-xs font-semibold whitespace-nowrap"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Run benchmark</span>
          </button>
        </div>
      </div>

      {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}

      {activeRun && (
        <div className="space-y-10">
          {/* Open Metric Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-6 lg:divide-x divide-white/[0.08]">
            {[
              { label: 'Precision', value: `${activeRun.overall.precision}%`, color: 'text-cyan-300' },
              { label: 'Recall', value: `${activeRun.overall.recall}%`, color: 'text-cyan-300' },
              { label: 'F1 score', value: `${activeRun.overall.f1}%`, color: 'text-emerald-300' },
              { label: 'Accuracy', value: `${activeRun.overall.accuracy}%`, color: 'text-slate-100' },
              { label: 'FPR', value: `${activeRun.overall.fpr}%`, color: 'text-amber-300' },
              { label: 'FNR', value: `${activeRun.overall.fnr}%`, color: 'text-rose-300' },
            ].map((m, i) => (
              <div key={m.label} className={i === 0 ? 'lg:pr-6' : 'lg:px-6'}>
                <div className="text-xs text-slate-500">{m.label}</div>
                <div className={`font-display text-3xl font-semibold tabular-nums mt-1.5 ${m.color}`}>{m.value}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {activeRun.name} · {activeRun.datasetSource === 'synthetic_demo' ? 'Synthetic demonstration dataset' : 'Uploaded dataset'} · {activeRun.sampleCount} samples
            </span>
            {evaluationRuns.length > 1 && (
              <select value={selectedRunIdx} onChange={(e) => setSelectedRunIdx(Number(e.target.value))} className="bg-transparent text-slate-400 focus:outline-none">
                {evaluationRuns.map((r, i) => (
                  <option key={r.id} value={i} className="bg-[#0F141D]">
                    {r.id} · {formatDateTime(r.timestamp)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Confusion Matrix + Per-Channel Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-4 hairline-t">
            <div className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-100">Confusion matrix</h2>
              <div className="grid grid-cols-3 gap-2 text-xs text-center">
                <div />
                <div className="text-slate-500 pb-1">Pred. threat</div>
                <div className="text-slate-500 pb-1">Pred. benign</div>

                <div className="text-slate-500 flex items-center justify-end pr-3">Actual threat</div>
                <div className="bg-emerald-500/10 rounded-lg py-4">
                  <div className="font-mono text-2xl font-semibold text-emerald-300 tabular-nums">{activeRun.overall.tp}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">TP</div>
                </div>
                <div className="bg-rose-500/10 rounded-lg py-4">
                  <div className="font-mono text-2xl font-semibold text-rose-300 tabular-nums">{activeRun.overall.fn}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">FN</div>
                </div>

                <div className="text-slate-500 flex items-center justify-end pr-3">Actual benign</div>
                <div className="bg-amber-500/10 rounded-lg py-4">
                  <div className="font-mono text-2xl font-semibold text-amber-300 tabular-nums">{activeRun.overall.fp}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">FP</div>
                </div>
                <div className="bg-cyan-500/10 rounded-lg py-4">
                  <div className="font-mono text-2xl font-semibold text-cyan-300 tabular-nums">{activeRun.overall.tn}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">TN</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-100">By channel</h2>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={channelPerfData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="channel" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F141D', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', fontSize: '12px', color: '#E5E7EB' }}
                    />
                    <Bar dataKey="precision" name="Precision %" fill="#22D3EE" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="recall" name="Recall %" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="f1" name="F1 %" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Clean Robustness List */}
          <div className="space-y-2 pt-2">
            <h2 className="font-display text-sm font-semibold text-slate-100">Robustness checks</h2>
            <div className="divide-y divide-white/[0.06] hairline-t hairline-b">
              {activeRun.robustness.map((rob) => (
                <div key={rob.testType} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <span className="text-slate-200 font-medium">{rob.label}</span>
                  <div className="flex items-center gap-5 font-mono tabular-nums">
                    <span className="text-slate-500">Δ {rob.avgScoreDelta >= 0 ? `+${rob.avgScoreDelta}` : rob.avgScoreDelta}</span>
                    <span className={rob.retentionRate >= 80 ? 'text-emerald-300' : 'text-amber-300'}>
                      {rob.retentionRate}% retained
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
