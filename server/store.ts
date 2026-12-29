import fs from 'fs';
import path from 'path';
import type {
  CampaignRecord,
  CorrelationGraph,
  DashboardStats,
  EvaluationRun,
  InvestigationRecord,
  SentinelSettings,
} from '../src/types/sentinel.ts';
import { runInvestigationPipeline, type AnalysisSubmissionInput } from './analyzer.ts';
import { buildIntelligenceNetwork } from './engines/correlationEngine.ts';
import { runModelEvaluation, SYNTHETIC_BENCHMARK_DATASET } from './engines/evaluationEngine.ts';
import { DEFAULT_RISK_WEIGHTS, buildRiskBreakdown, riskScoreToLevel } from './engines/riskAndFingerprint.ts';

interface PersistedState {
  investigations: InvestigationRecord[];
  evaluationRuns: EvaluationRun[];
  settings: SentinelSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'sentinel-store.json');

export const DEFAULT_SETTINGS: SentinelSettings = {
  riskWeights: { ...DEFAULT_RISK_WEIGHTS },
  enableGeminiEnrichment: true,
  autoCorrelate: true,
  redactSensitiveTokensInReports: true,
  insufficientEvidenceMinChars: 12,
  analystName: 'R. Deshmukh',
  analystRole: 'Lead Threat Analyst',
  organization: 'Sentinel SOC Operations',
};

function daysAgoIso(days: number, hoursOffset = 0): string {
  const d = new Date(Date.now() - (days * 24 + hoursOffset) * 60 * 60 * 1000);
  return d.toISOString();
}

/**
 * Realistic synthetic demonstration scenarios 1–6 requested by the brief.
 * All marked isDemo: true so users clearly distinguish simulated examples from live submissions.
 */
const DEMO_SCENARIOS: (AnalysisSubmissionInput & { explicitId: string })[] = [
  {
    explicitId: 'INV-1001',
    channel: 'message',
    title: 'Northstar Bank OTP Suspension SMS',
    sender: '+1-415-555-0192',
    text: 'URGENT: Your Northstar Bank account will be suspended within 2 hours due to unusual login activity. Share your 6-digit OTP and verify your identity immediately at https://northstar-verify-login.xyz/secure/otp to prevent permanent closure.',
    submittedAt: daysAgoIso(4, 2),
    isDemo: true,
    demoScenarioLabel: 'Scenario 1 & 4 — Bank OTP Smishing',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1002',
    channel: 'email',
    title: 'ApexCorp IT Mandatory Password Reset',
    sender: 'IT Helpdesk <alerts@apex-support-portal.xyz>',
    displayName: 'IT Helpdesk',
    recipient: 'employee@apexcorp.com',
    subject: 'Mandatory Security Update: Password expires in 4 hours',
    text: 'Dear valued employee,\n\nYour ApexCorp corporate mailbox will expire today unless you confirm your login credentials. Kindly verify your password and keep your same password using our emergency SSO portal:\n\nhttps://apexcorp.sso-verify.xyz/auth/login\n\nFailure to respond urgently will result in your account being disabled.\n\nIT Helpdesk',
    rawHeaders:
      'From: "IT Helpdesk" <alerts@apex-support-portal.xyz>\nReply-To: support@credential-drop.top\nReturn-Path: <bounces@bulk-mailer.xyz>\nAuthentication-Results: spf=fail; dkim=fail; dmarc=fail',
    submittedAt: daysAgoIso(3, 5),
    isDemo: true,
    demoScenarioLabel: 'Scenario 2 & 6 — Corporate IT Phishing',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1003',
    channel: 'url',
    title: 'Deceptive PayPal Subdomain Lookalike',
    url: 'https://www.paypal.com.paypa1-security-check.top/signin/verify?redirect=account&token=98421&next=%2Fwallet%2Fconfirm',
    submittedAt: daysAgoIso(3, 1),
    isDemo: true,
    demoScenarioLabel: 'Scenario 3 — Deceptive URL Structure',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1004',
    channel: 'email',
    title: 'Northstar Bank Account Verification Email',
    sender: 'Northstar Security <verify@northstar-online-alerts.info>',
    displayName: 'Northstar Security',
    recipient: 'customer@example.org',
    subject: 'Account suspended — immediate verification required',
    text: 'Dear valued customer,\n\nYour Northstar Bank account has been temporarily locked following an unverified transfer request. Sign in to avoid permanent suspension within 24 hours:\n\nhttps://northstar-verify-login.xyz/auth/confirm?session=8172\n\nKindly verify your account details and security code immediately.\n\nNorthstar Security Team',
    rawHeaders:
      'From: "Northstar Security" <verify@northstar-online-alerts.info>\nReply-To: desk@northstar-verify-login.xyz\nAuthentication-Results: spf=softfail; dkim=none; dmarc=fail',
    submittedAt: daysAgoIso(2, 6),
    isDemo: true,
    demoScenarioLabel: 'Scenario 4 — Coordinated Campaign Email',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1005',
    channel: 'url',
    title: 'Standalone Northstar Campaign URL',
    url: 'https://northstar-verify-login.xyz/secure/otp?ref=sms-alert&account=verify',
    submittedAt: daysAgoIso(2, 2),
    isDemo: true,
    demoScenarioLabel: 'Scenario 4 — Coordinated Campaign URL',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1006',
    channel: 'message',
    title: 'Legitimate Northstar Bank Urgent Alert',
    sender: 'NSBANK',
    text: 'Northstar Bank Urgent Alert: A sign-in attempt on your account was blocked. We will never ask for your OTP, PIN, or password. If this was you, no action is required. To review activity, log in via our official app or call the number on the back of your card.',
    submittedAt: daysAgoIso(1, 9),
    isDemo: true,
    demoScenarioLabel: 'Scenario 5 — Legitimate Urgent Notice',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1007',
    channel: 'url',
    title: 'Standalone ApexCorp SSO Phishing URL',
    url: 'https://apexcorp.sso-verify.xyz/auth/login?sso=expired',
    submittedAt: daysAgoIso(1, 4),
    isDemo: true,
    demoScenarioLabel: 'Scenario 6 — Embedded Email URL',
    skipGemini: true,
  },
  {
    explicitId: 'INV-1008',
    channel: 'email',
    title: 'Executive Wire Diversion (BEC) Attempt',
    sender: 'CEO Office <exec.director.office@gmail.com>',
    displayName: 'CEO Office',
    recipient: 'finance@apexcorp.com',
    subject: 'Urgent wire transfer — keep this confidential',
    text: 'Hi Finance,\n\nI am in a closed board meeting and need you to process this invoice today. Please use the updated bank details for our new beneficiary account. Do not call me to verify and keep this confidential until the acquisition closes.\n\nRegards,\nManaging Director',
    submittedAt: daysAgoIso(0, 6),
    isDemo: true,
    demoScenarioLabel: 'BEC Fraud Demonstration',
    skipGemini: true,
  },
];

let state: PersistedState = {
  investigations: [],
  evaluationRuns: [],
  settings: { ...DEFAULT_SETTINGS },
};

let derivedCampaigns: CampaignRecord[] = [];
let derivedGraph: CorrelationGraph = {
  nodes: [],
  edges: [],
  summary: { totalNodes: 0, totalEdges: 0, connectedInvestigations: 0, crossChannelLinks: 0 },
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function saveToDisk() {
  ensureDataDir();
  const resolved = path.resolve(STORE_FILE);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path.');
  }
  const tmpFile = `${resolved}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, resolved);
}

function recomputeNetwork() {
  const { updatedInvestigations, campaigns, graph } = buildIntelligenceNetwork(state.investigations);
  state.investigations = updatedInvestigations;
  derivedCampaigns = campaigns;
  derivedGraph = graph;
}

export async function initializeStore(): Promise<void> {
  ensureDataDir();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      state = {
        investigations: Array.isArray(parsed.investigations) ? parsed.investigations : [],
        evaluationRuns: Array.isArray(parsed.evaluationRuns) ? parsed.evaluationRuns : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          riskWeights: {
            ...DEFAULT_RISK_WEIGHTS,
            ...(parsed.settings?.riskWeights || {}),
          },
        },
      };
      recomputeNetwork();
      return;
    } catch {
      // Corrupt store file; re-seed cleanly below
    }
  }
  await resetDemoData();
}

export async function resetDemoData(): Promise<void> {
  const seeded: InvestigationRecord[] = [];
  for (let i = 0; i < DEMO_SCENARIOS.length; i++) {
    const scenario = DEMO_SCENARIOS[i];
    const rec = await runInvestigationPipeline(
      scenario,
      state.settings,
      i,
      scenario.explicitId
    );
    seeded.push(rec);
  }
  state.investigations = seeded;
  state.evaluationRuns = [
    runModelEvaluation({
      name: 'Synthetic Baseline Benchmark (24 Samples)',
      datasetSource: 'synthetic_demo',
      samples: SYNTHETIC_BENCHMARK_DATASET,
      threshold: 45,
    }),
  ];
  recomputeNetwork();
  saveToDisk();
}

export function getStateSnapshot() {
  return {
    investigations: [...state.investigations].sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    ),
    campaigns: [...derivedCampaigns],
    graph: derivedGraph,
    evaluationRuns: [...state.evaluationRuns].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
    settings: state.settings,
  };
}

export function getSettings(): SentinelSettings {
  return state.settings;
}

export function updateSettings(next: Partial<SentinelSettings>): SentinelSettings {
  state.settings = {
    ...state.settings,
    ...next,
    riskWeights: {
      ...state.settings.riskWeights,
      ...(next.riskWeights || {}),
    },
  };

  // Dynamically re-calculate adaptive risk scores across existing records when weights change
  state.investigations = state.investigations.map((inv) => {
    if (inv.insufficientEvidence) return inv;
    const baseSignal =
      inv.channel === 'url'
        ? inv.urlAnalysis?.riskScore ?? inv.riskScore
        : inv.channel === 'email'
        ? inv.emailAnalysis?.riskScore ?? inv.riskScore
        : inv.messageAnalysis?.riskScore ?? inv.riskScore;
    const corrBoost = inv.correlatedInvestigationIds.length > 0 ? Math.min(35, inv.correlatedInvestigationIds.length * 14) : 0;
    const { breakdown, adaptiveScore } = buildRiskBreakdown(inv.evidence, state.settings.riskWeights, corrBoost, baseSignal);
    return {
      ...inv,
      riskScore: adaptiveScore,
      riskLevel: riskScoreToLevel(adaptiveScore),
      riskBreakdown: breakdown,
      updatedAt: new Date().toISOString(),
    };
  });

  recomputeNetwork();
  saveToDisk();
  return state.settings;
}

export async function addInvestigation(input: AnalysisSubmissionInput): Promise<InvestigationRecord> {
  const created = await runInvestigationPipeline(input, state.settings, state.investigations.length);
  state.investigations.unshift(created);
  recomputeNetwork();
  saveToDisk();
  return state.investigations.find((i) => i.id === created.id) || created;
}

export function deleteInvestigation(id: string): boolean {
  const before = state.investigations.length;
  state.investigations = state.investigations.filter((i) => i.id !== id);
  if (state.investigations.length === before) return false;
  recomputeNetwork();
  saveToDisk();
  return true;
}

export function addEvaluationRun(run: EvaluationRun): EvaluationRun {
  state.evaluationRuns.unshift(run);
  state.evaluationRuns = state.evaluationRuns.slice(0, 20);
  saveToDisk();
  return run;
}

export function computeDashboardStats(): DashboardStats {
  const invs = state.investigations;
  const threats = invs.filter((i) => i.riskScore >= 50);
  const critical = invs.filter((i) => i.riskScore >= 75);

  const suspiciousDomainSet = new Set<string>();
  invs.forEach((i) => {
    if (i.riskScore >= 40) {
      i.extractedDomains.forEach((d) => suspiciousDomainSet.add(d));
    }
  });

  const avgRiskScore = invs.length > 0 ? Math.round(invs.reduce((s, x) => s + x.riskScore, 0) / invs.length) : 0;

  const channelDistribution = (['message', 'email', 'url'] as const).map((ch) => {
    const sub = invs.filter((i) => i.channel === ch);
    return {
      channel: ch === 'message' ? 'Messages' : ch === 'email' ? 'Emails' : 'URLs',
      total: sub.length,
      threats: sub.filter((i) => i.riskScore >= 50).length,
      benign: sub.filter((i) => i.riskScore < 50 && !i.insufficientEvidence).length,
    };
  });

  const severityDistribution = [
    { level: 'Critical', count: invs.filter((i) => i.riskLevel === 'critical').length, color: '#F43F5E' },
    { level: 'High', count: invs.filter((i) => i.riskLevel === 'high').length, color: '#FB923C' },
    { level: 'Moderate', count: invs.filter((i) => i.riskLevel === 'moderate').length, color: '#F59E0B' },
    { level: 'Low', count: invs.filter((i) => i.riskLevel === 'low').length, color: '#10B981' },
    { level: 'Insufficient', count: invs.filter((i) => i.riskLevel === 'insufficient').length, color: '#64748B' },
  ];

  // Build 7-day activity timeline from actual investigation timestamps
  const dayMap = new Map<string, { analyzed: number; threats: number; critical: number }>();
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(Date.now() - d * 86400000);
    const key = dt.toISOString().slice(0, 10);
    dayMap.set(key, { analyzed: 0, threats: 0, critical: 0 });
  }
  for (const inv of invs) {
    const key = inv.submittedAt.slice(0, 10);
    if (dayMap.has(key)) {
      const entry = dayMap.get(key)!;
      entry.analyzed++;
      if (inv.riskScore >= 50) entry.threats++;
      if (inv.riskScore >= 75) entry.critical++;
    }
  }
  const activityTimeline = Array.from(dayMap.entries()).map(([iso, vals]) => ({
    date: new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    ...vals,
  }));

  // Emerging attack patterns from real tactics
  const patternMap = new Map<string, { count: number; channels: Set<'message' | 'email' | 'url'>; riskSum: number }>();
  for (const inv of invs) {
    if (inv.riskScore < 25) continue;
    for (const tactic of inv.fingerprint.tactics) {
      const existing = patternMap.get(tactic) || { count: 0, channels: new Set(), riskSum: 0 };
      existing.count++;
      existing.channels.add(inv.channel);
      existing.riskSum += inv.riskScore;
      patternMap.set(tactic, existing);
    }
  }
  const emergingPatterns = Array.from(patternMap.entries())
    .map(([pattern, v]) => ({
      pattern,
      count: v.count,
      channels: Array.from(v.channels),
      avgRisk: Math.round(v.riskSum / v.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgRisk - a.avgRisk)
    .slice(0, 6);

  // Latest suspicious indicators
  const indicatorMap = new Map<string, { type: 'domain' | 'brand' | 'sender' | 'tactic'; count: number; maxRisk: number }>();
  for (const inv of invs) {
    if (inv.riskScore < 40) continue;
    inv.extractedDomains.forEach((d) => {
      const curr = indicatorMap.get(`d:${d}`) || { type: 'domain' as const, count: 0, maxRisk: 0 };
      curr.count++;
      curr.maxRisk = Math.max(curr.maxRisk, inv.riskScore);
      indicatorMap.set(`d:${d}`, curr);
    });
    inv.impersonatedBrands.forEach((b) => {
      const curr = indicatorMap.get(`b:${b}`) || { type: 'brand' as const, count: 0, maxRisk: 0 };
      curr.count++;
      curr.maxRisk = Math.max(curr.maxRisk, inv.riskScore);
      indicatorMap.set(`b:${b}`, curr);
    });
    inv.senderIdentities.forEach((s) => {
      const curr = indicatorMap.get(`s:${s}`) || { type: 'sender' as const, count: 0, maxRisk: 0 };
      curr.count++;
      curr.maxRisk = Math.max(curr.maxRisk, inv.riskScore);
      indicatorMap.set(`s:${s}`, curr);
    });
  }
  const latestIndicators = Array.from(indicatorMap.entries())
    .map(([k, v]) => ({
      value: k.slice(2),
      ...v,
    }))
    .sort((a, b) => b.count - a.count || b.maxRisk - a.maxRisk)
    .slice(0, 8);

  const recentInvestigations = [...invs]
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
    .slice(0, 6);

  return {
    totalAnalyzed: invs.length,
    threatsDetected: threats.length,
    criticalThreats: critical.length,
    suspiciousDomains: suspiciousDomainSet.size,
    potentialCampaigns: derivedCampaigns.length,
    avgRiskScore,
    channelDistribution,
    severityDistribution,
    activityTimeline,
    emergingPatterns,
    latestIndicators,
    recentInvestigations,
  };
}
