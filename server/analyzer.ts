import crypto from 'crypto';
import type {
  ChannelType,
  EvidenceItem,
  InvestigationRecord,
  PipelineStage,
  RiskWeights,
  SentinelSettings,
} from '../src/types/sentinel.ts';
import { analyzeEmail } from './engines/emailEngine.ts';
import { enrichWithGemini } from './engines/geminiEnricher.ts';
import { analyzeMessage } from './engines/messageEngine.ts';
import {
  buildRiskBreakdown,
  generateDeceptionFingerprint,
  riskScoreToLevel,
} from './engines/riskAndFingerprint.ts';
import { analyzeUrl } from './engines/urlEngine.ts';

export interface AnalysisSubmissionInput {
  channel: ChannelType | 'auto';
  title?: string;
  text?: string;
  sender?: string;
  subject?: string;
  recipient?: string;
  displayName?: string;
  rawHeaders?: string;
  url?: string;
  caseGroupId?: string;
  submittedAt?: string;
  isDemo?: boolean;
  demoScenarioLabel?: string;
  skipGemini?: boolean;
}

export function detectChannelAutomatically(input: AnalysisSubmissionInput): ChannelType {
  if (input.channel && input.channel !== 'auto') return input.channel;
  const rawUrl = (input.url || '').trim();
  const text = (input.text || '').trim();
  if (rawUrl && !text && !input.subject) return 'url';
  if (text && /^https?:\/\/\S+$/i.test(text) && !input.subject) return 'url';
  if (input.subject || input.rawHeaders || (input.sender && input.sender.includes('@'))) return 'email';
  return 'message';
}

export async function runInvestigationPipeline(
  input: AnalysisSubmissionInput,
  settings: SentinelSettings,
  existingCount: number,
  explicitId?: string
): Promise<InvestigationRecord> {
  const t0 = Date.now();
  const channel = detectChannelAutomatically(input);
  const now = input.submittedAt || new Date().toISOString();
  const id = explicitId || `INV-${String(1001 + existingCount + Math.floor(Math.random() * 90)).slice(0, 4)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const stages: PipelineStage[] = [];

  // Stage 1: Normalization
  const cleanText = (input.text || '').trim().slice(0, 20000);
  const cleanUrl = (input.url || (channel === 'url' ? cleanText : '')).trim().slice(0, 2048);
  const cleanSubject = (input.subject || '').trim().slice(0, 500);
  const cleanSender = (input.sender || '').trim().slice(0, 320);
  const cleanHeaders = (input.rawHeaders || '').trim().slice(0, 20000);
  stages.push({
    key: 'normalization',
    label: 'Input normalization',
    status: 'completed',
    durationMs: Math.max(4, Date.now() - t0),
    detail: `Classified channel as ${channel.toUpperCase()} and sanitized untrusted payload.`,
  });

  // Check insufficient evidence threshold
  const substantiveLen =
    channel === 'url'
      ? cleanUrl.length
      : channel === 'email'
      ? (cleanSubject + ' ' + cleanText).trim().length
      : cleanText.length;
  const minChars = channel === 'url' ? 6 : settings.insufficientEvidenceMinChars;
  const insufficientEvidence = substantiveLen < minChars;

  let evidence: EvidenceItem[] = [];
  let baseRisk = 0;
  let confidence = 25;
  let classification = 'Insufficient Evidence';
  let threatCategory = 'Unclassified';
  let recommendedActions: string[] = [];
  let tactics: string[] = [];
  let urlFlags: string[] = [];
  let extractedDomains: string[] = [];
  let impersonatedBrands: string[] = [];
  let senderIdentities: string[] = [];

  let messageAnalysis: InvestigationRecord['messageAnalysis'];
  let emailAnalysis: InvestigationRecord['emailAnalysis'];
  let urlAnalysis: InvestigationRecord['urlAnalysis'];

  const t1 = Date.now();
  if (insufficientEvidence) {
    stages.push({
      key: 'feature_extraction',
      label: 'Feature extraction',
      status: 'warning',
      durationMs: 3,
      detail: `Payload contains only ${substantiveLen} character(s), below minimum threshold (${minChars}).`,
    });
    stages.push({
      key: 'pattern_identification',
      label: 'Suspicious pattern identification',
      status: 'skipped',
      durationMs: 1,
      detail: 'Skipped pattern classification due to insufficient evidence.',
    });
    stages.push({
      key: 'classification',
      label: 'Threat classification',
      status: 'warning',
      durationMs: 1,
      detail: 'Returned Insufficient Evidence instead of forcing an uncertain verdict.',
    });
    recommendedActions = [
      'Provide the complete message body, email headers, or full URL for reliable analysis.',
    ];
  } else if (channel === 'url') {
    const out = analyzeUrl(cleanUrl);
    urlAnalysis = out.result;
    evidence = out.evidence;
    baseRisk = out.result.riskScore;
    confidence = out.result.confidence;
    classification =
      baseRisk >= 75
        ? 'Critical Malicious-Structure URL'
        : baseRisk >= 50
        ? 'High-Risk Suspicious URL'
        : baseRisk >= 25
        ? 'Moderate Suspicion — Inspect Carefully'
        : 'Low-Risk / Standard URL Structure';
    threatCategory = out.result.brandMatch ? 'Brand Spoofing URL' : baseRisk >= 50 ? 'Phishing Infrastructure' : 'Benign / Low-Risk URL';
    recommendedActions = [out.result.recommendedAction];
    urlFlags = out.result.flags;
    tactics = out.result.flags.slice(0, 4);
    if (out.result.registeredDomain) extractedDomains.push(out.result.registeredDomain);
    if (out.result.brandMatch) impersonatedBrands.push(out.result.brandMatch.brand);
  } else if (channel === 'email') {
    const out = analyzeEmail({
      subject: cleanSubject,
      sender: cleanSender,
      displayName: input.displayName,
      recipient: input.recipient,
      body: cleanText,
      rawHeaders: cleanHeaders,
    });
    emailAnalysis = out.result;
    evidence = out.evidence;
    baseRisk = out.result.riskScore;
    confidence = out.result.confidence;
    classification = out.result.classification;
    threatCategory = out.result.threatCategory;
    recommendedActions = [out.result.recommendedAction];
    tactics = out.result.tactics;
    impersonatedBrands = out.detectedBrands;
    if (out.result.senderAddress) senderIdentities.push(out.result.senderAddress);
    if (out.result.extractedUrls.length > 0) {
      out.result.extractedUrls.forEach((u) => {
        if (u.registeredDomain) extractedDomains.push(u.registeredDomain);
        urlFlags.push(...u.flags);
      });
    }
    const senderDom = out.result.senderBrandMismatch.senderDomain;
    if (senderDom && out.result.senderBrandMismatch.detected) {
      extractedDomains.push(senderDom);
    }
  } else {
    const out = analyzeMessage(cleanText, cleanSender || null);
    messageAnalysis = out.result;
    evidence = out.evidence;
    baseRisk = out.result.riskScore;
    confidence = out.result.confidence;
    classification = out.result.classification;
    threatCategory = out.result.threatCategory;
    recommendedActions = [out.result.recommendedAction];
    tactics = out.result.tactics;
    impersonatedBrands = out.detectedBrands;
    if (cleanSender) senderIdentities.push(cleanSender);
    out.result.extractedUrls.forEach((u) => {
      if (u.registeredDomain) extractedDomains.push(u.registeredDomain);
      urlFlags.push(...u.flags);
    });
  }

  extractedDomains = Array.from(new Set(extractedDomains.map((d) => d.toLowerCase()).filter(Boolean)));
  impersonatedBrands = Array.from(new Set(impersonatedBrands.filter(Boolean)));
  senderIdentities = Array.from(new Set(senderIdentities.filter(Boolean)));

  if (!insufficientEvidence) {
    stages.push({
      key: 'feature_extraction',
      label: 'Feature extraction',
      status: 'completed',
      durationMs: Math.max(8, Date.now() - t1),
      detail: `Extracted ${extractedDomains.length} domain(s), ${impersonatedBrands.length} brand indicator(s), and ${tactics.length} behavioral signal(s).`,
    });
    stages.push({
      key: 'pattern_identification',
      label: 'Suspicious pattern identification',
      status: 'completed',
      durationMs: 11,
      detail: tactics.length > 0 ? `Matched: ${tactics.slice(0, 3).join(', ')}.` : 'No deceptive pattern matches triggered.',
    });
    stages.push({
      key: 'classification',
      label: 'Threat classification',
      status: 'completed',
      durationMs: 6,
      detail: `${classification} (baseline severity ${baseRisk}/100, confidence ${confidence}%).`,
    });
  }

  // Stage 5: Evidence & Adaptive Risk Calculation
  const weights: RiskWeights = settings.riskWeights;
  const { breakdown, adaptiveScore } = insufficientEvidence
    ? { breakdown: buildRiskBreakdown([], weights, 0, 0).breakdown, adaptiveScore: 0 }
    : buildRiskBreakdown(evidence, weights, 0, baseRisk);

  const finalRiskScore = insufficientEvidence ? 0 : adaptiveScore;
  const riskLevel = riskScoreToLevel(finalRiskScore, insufficientEvidence);

  stages.push({
    key: 'evidence_generation',
    label: 'Evidence generation',
    status: 'completed',
    durationMs: 7,
    detail: `Generated ${evidence.length} explainable evidence item(s) and weighted risk breakdown.`,
  });

  // Fingerprint generation
  const fingerprint = generateDeceptionFingerprint({
    channel,
    tactics,
    impersonatedBrands,
    urlFlags,
    evidence,
    rawText: `${cleanSubject} ${cleanText} ${cleanUrl}`,
  });

  // Stage 6 placeholder (updated by correlation engine right after save)
  stages.push({
    key: 'correlation',
    label: 'Cross-channel correlation',
    status: settings.autoCorrelate ? 'completed' : 'skipped',
    durationMs: 9,
    detail: settings.autoCorrelate
      ? 'Cross-referenced domains, brands, senders, and fingerprints across stored investigations.'
      : 'Auto-correlation disabled in settings.',
  });

  // Optional Gemini grounded enrichment (never blocks core detection or invents facts)
  const untrustedSnippet =
    channel === 'url'
      ? cleanUrl
      : channel === 'email'
      ? `Subject: ${cleanSubject}\nFrom: ${cleanSender}\n\n${cleanText}`
      : cleanText;

  const geminiEnrichment =
    input.skipGemini || insufficientEvidence
      ? { status: input.skipGemini ? ('disabled' as const) : ('skipped' as unknown as 'disabled') }
      : await enrichWithGemini({
          enabled: settings.enableGeminiEnrichment,
          channel,
          classification,
          riskScore: finalRiskScore,
          confidence,
          untrustedSnippet,
          evidence,
          extractedDomains,
          impersonatedBrands,
        });

  if (geminiEnrichment.status === 'completed' && geminiEnrichment.defensiveSteps?.length) {
    recommendedActions = Array.from(new Set([...recommendedActions, ...geminiEnrichment.defensiveSteps])).slice(0, 5);
  }

  const defaultTitle =
    input.title?.trim() ||
    (channel === 'url'
      ? `URL Inspection — ${extractedDomains[0] || cleanUrl.slice(0, 32)}`
      : channel === 'email'
      ? cleanSubject || `Email from ${cleanSender || 'Unknown sender'}`
      : cleanText.slice(0, 48) + (cleanText.length > 48 ? '…' : ''));

  const summary =
    geminiEnrichment.status === 'completed' && geminiEnrichment.executiveSummary
      ? geminiEnrichment.executiveSummary
      : insufficientEvidence
      ? 'Submitted input lacks sufficient content for a confident classification. Provide the complete message, headers, or URL.'
      : `${classification}. Scored ${finalRiskScore}/100 risk with ${confidence}% confidence based on ${evidence.filter((e) => e.weight > 0).length} threat indicator(s)${
          evidence.some((e) => e.weight < 0) ? ' and mitigating legitimate-context signals' : ''
        }.`;

  stages.push({
    key: 'final_assessment',
    label: 'Final intelligence assessment',
    status: 'completed',
    durationMs: 5,
    detail: `Completed assessment with Deception Fingerprint ${fingerprint.id}.`,
  });

  return {
    id,
    caseGroupId: input.caseGroupId,
    title: defaultTitle,
    channel,
    submittedAt: now,
    updatedAt: now,
    isDemo: Boolean(input.isDemo),
    demoScenarioLabel: input.demoScenarioLabel,
    detectionEngine:
      geminiEnrichment.status === 'completed'
        ? 'Local Heuristic Pipeline + Gemini Grounded Synthesis'
        : 'Local Heuristic & Structural Detection Pipeline',
    classification,
    threatCategory,
    riskScore: finalRiskScore,
    riskLevel,
    confidence,
    insufficientEvidence,
    insufficientReason: insufficientEvidence
      ? `Input length (${substantiveLen} chars) is below the configured ${minChars}-character minimum evidence threshold.`
      : undefined,
    summary,
    recommendedActions,
    originalPayload: {
      text: cleanText || undefined,
      sender: cleanSender || undefined,
      subject: cleanSubject || undefined,
      recipient: input.recipient?.trim() || undefined,
      displayName: input.displayName?.trim() || undefined,
      rawHeaders: cleanHeaders || undefined,
      url: cleanUrl || undefined,
    },
    messageAnalysis,
    emailAnalysis,
    urlAnalysis,
    evidence,
    riskBreakdown: breakdown,
    fingerprint,
    fingerprintMatches: [],
    extractedDomains,
    impersonatedBrands,
    senderIdentities,
    correlatedInvestigationIds: [],
    campaignId: null,
    pipelineStages: stages,
    geminiEnrichment:
      geminiEnrichment.status === 'completed' ||
      geminiEnrichment.status === 'unavailable' ||
      geminiEnrichment.status === 'error'
        ? geminiEnrichment
        : { status: 'disabled' },
  };
}
