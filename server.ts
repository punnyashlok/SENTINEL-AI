import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { getGeminiConfigurationStatus } from './server/engines/geminiEnricher.ts';
import { runModelEvaluation, SYNTHETIC_BENCHMARK_DATASET } from './server/engines/evaluationEngine.ts';
import {
  addEvaluationRun,
  addInvestigation,
  computeDashboardStats,
  deleteInvestigation,
  getSettings,
  getStateSnapshot,
  initializeStore,
  resetDemoData,
  updateSettings,
} from './server/store.ts';
import type { EvaluationSample } from './src/types/sentinel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const submissionItemSchema = z.object({
  channel: z.enum(['auto', 'message', 'email', 'url']).default('auto'),
  title: z.string().max(180).optional(),
  text: z.string().max(25000).optional(),
  sender: z.string().max(320).optional(),
  subject: z.string().max(500).optional(),
  recipient: z.string().max(320).optional(),
  displayName: z.string().max(160).optional(),
  rawHeaders: z.string().max(25000).optional(),
  url: z.string().max(2048).optional(),
});

const analyzeRequestSchema = z.object({
  items: z.array(submissionItemSchema).min(1).max(10),
  caseGroupId: z.string().max(80).optional(),
});

const settingsPatchSchema = z.object({
  riskWeights: z
    .object({
      linguistic: z.number().min(0).max(100),
      impersonation: z.number().min(0).max(100),
      url: z.number().min(0).max(100),
      credentials: z.number().min(0).max(100),
      financial: z.number().min(0).max(100),
      correlation: z.number().min(0).max(100),
    })
    .optional(),
  enableGeminiEnrichment: z.boolean().optional(),
  autoCorrelate: z.boolean().optional(),
  redactSensitiveTokensInReports: z.boolean().optional(),
  insufficientEvidenceMinChars: z.number().min(4).max(100).optional(),
  analystName: z.string().min(1).max(80).optional(),
  analystRole: z.string().min(1).max(80).optional(),
  organization: z.string().min(1).max(100).optional(),
});

const evaluationRunSchema = z.object({
  name: z.string().max(140).optional(),
  datasetSource: z.enum(['synthetic_demo', 'user_uploaded']).default('synthetic_demo'),
  threshold: z.number().min(10).max(95).optional(),
  samples: z
    .array(
      z.object({
        id: z.string().max(64).optional(),
        channel: z.enum(['message', 'email', 'url']),
        content: z.string().min(1).max(5000),
        sender: z.string().max(320).optional(),
        subject: z.string().max(500).optional(),
        label: z.enum(['malicious', 'benign']),
        category: z.string().max(80).optional(),
      })
    )
    .max(500)
    .optional(),
});

async function startServer() {
  await initializeStore();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers appropriate for iframe-hosted AI Studio preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const buildSystemStatus = () => {
    const gemini = getGeminiConfigurationStatus();
    const snap = getStateSnapshot();
    return {
      localHeuristics: 'operational' as const,
      geminiStatus: gemini.status,
      geminiModel: gemini.model,
      externalThreatFeeds: 'disconnected' as const,
      persistenceMode: 'local_file_store' as const,
      totalInvestigations: snap.investigations.length,
      totalCampaigns: snap.campaigns.length,
    };
  };

  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const snap = getStateSnapshot();
    res.json({
      stats: computeDashboardStats(),
      investigations: snap.investigations,
      campaigns: snap.campaigns,
      graph: snap.graph,
      evaluationRuns: snap.evaluationRuns,
      settings: snap.settings,
      systemStatus: buildSystemStatus(),
    });
  });

  app.get('/api/investigations', (_req: Request, res: Response) => {
    const snap = getStateSnapshot();
    res.json({ investigations: snap.investigations });
  });

  app.post('/api/investigations/analyze', async (req: Request, res: Response) => {
    const parsed = analyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid investigation submission payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    try {
      const groupId = parsed.data.items.length > 1
        ? parsed.data.caseGroupId || `CASE-${Date.now().toString(36).toUpperCase()}`
        : parsed.data.caseGroupId;

      const createdIds: string[] = [];
      for (const item of parsed.data.items) {
        const record = await addInvestigation({
          ...item,
          caseGroupId: groupId,
          isDemo: false,
        });
        createdIds.push(record.id);
      }

      const snap = getStateSnapshot();
      const created = snap.investigations.filter((i) => createdIds.includes(i.id));

      res.status(201).json({
        created,
        stats: computeDashboardStats(),
        investigations: snap.investigations,
        campaigns: snap.campaigns,
        graph: snap.graph,
        systemStatus: buildSystemStatus(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Analysis pipeline error.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/investigations/:id', (req: Request, res: Response) => {
    const rawId = req.params.id;
    if (!rawId || rawId.length > 64 || !/^[A-Za-z0-9_-]+$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid investigation ID.' });
      return;
    }

    const deleted = deleteInvestigation(rawId);
    if (!deleted) {
      res.status(404).json({ error: 'Investigation not found.' });
      return;
    }

    const snap = getStateSnapshot();
    res.json({
      deletedId: rawId,
      stats: computeDashboardStats(),
      investigations: snap.investigations,
      campaigns: snap.campaigns,
      graph: snap.graph,
      systemStatus: buildSystemStatus(),
    });
  });

  app.post('/api/evaluations/run', (req: Request, res: Response) => {
    const parsed = evaluationRunSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid evaluation dataset payload.' });
      return;
    }

    const source = parsed.data.datasetSource;
    const samples: EvaluationSample[] =
      source === 'user_uploaded' && parsed.data.samples && parsed.data.samples.length > 0
        ? parsed.data.samples.map((s, idx) => ({
            id: s.id || `UP-${idx + 1}`,
            channel: s.channel,
            content: s.content,
            sender: s.sender,
            subject: s.subject,
            label: s.label,
            category: s.category || 'Uploaded',
          }))
        : SYNTHETIC_BENCHMARK_DATASET;

    const run = runModelEvaluation({
      name: parsed.data.name,
      datasetSource: source,
      samples,
      threshold: parsed.data.threshold ?? 45,
    });

    addEvaluationRun(run);
    const snap = getStateSnapshot();
    res.status(201).json({
      run,
      evaluationRuns: snap.evaluationRuns,
    });
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    const parsed = settingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update.' });
      return;
    }
    const updated = updateSettings(parsed.data);
    const snap = getStateSnapshot();
    res.json({
      settings: updated,
      stats: computeDashboardStats(),
      investigations: snap.investigations,
      campaigns: snap.campaigns,
      graph: snap.graph,
    });
  });

  app.get('/api/settings', (_req: Request, res: Response) => {
    res.json({ settings: getSettings() });
  });

  app.post('/api/demo/reset', async (_req: Request, res: Response) => {
    await resetDemoData();
    const snap = getStateSnapshot();
    res.json({
      stats: computeDashboardStats(),
      investigations: snap.investigations,
      campaigns: snap.campaigns,
      graph: snap.graph,
      evaluationRuns: snap.evaluationRuns,
      settings: snap.settings,
      systemStatus: buildSystemStatus(),
    });
  });

  // Mount Vite middleware in dev or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SENTINEL AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SENTINEL AI server:', err);
  process.exit(1);
});
