import crypto from 'crypto';
import type {
  DeceptionFingerprint,
  EvidenceItem,
  FingerprintMatch,
  InvestigationRecord,
  RiskBreakdownCategory,
  RiskLevel,
  RiskWeights,
} from '../../src/types/sentinel.ts';

export const DEFAULT_RISK_WEIGHTS: RiskWeights = {
  linguistic: 18,
  impersonation: 24,
  url: 22,
  credentials: 18,
  financial: 10,
  correlation: 8,
};

export function riskScoreToLevel(score: number, insufficient = false): RiskLevel {
  if (insufficient) return 'insufficient';
  if (score >= 75) return 'critical';
  if (score >= 50) return 'high';
  if (score >= 25) return 'moderate';
  return 'low';
}

export function buildRiskBreakdown(
  evidence: EvidenceItem[],
  weights: RiskWeights,
  correlationBoost = 0,
  baseSignalScore = 0
): { breakdown: RiskBreakdownCategory[]; adaptiveScore: number } {
  const bucketTotals: Record<RiskBreakdownCategory['key'], number> = {
    linguistic: 0,
    impersonation: 0,
    url: 0,
    credentials: 0,
    financial: 0,
    correlation: correlationBoost,
  };

  for (const item of evidence) {
    if (item.category === 'linguistic') bucketTotals.linguistic += item.weight;
    else if (item.category === 'impersonation' || item.category === 'headers') bucketTotals.impersonation += item.weight;
    else if (item.category === 'url') bucketTotals.url += item.weight;
    else if (item.category === 'credentials') bucketTotals.credentials += item.weight;
    else if (item.category === 'financial') bucketTotals.financial += item.weight;
    else if (item.category === 'correlation') bucketTotals.correlation += item.weight;
  }

  const labelMap: Record<RiskBreakdownCategory['key'], string> = {
    linguistic: 'Linguistic Manipulation',
    impersonation: 'Identity & Header Spoofing',
    url: 'URL Infrastructure Risk',
    credentials: 'Credential Harvesting',
    financial: 'Financial Fraud Signals',
    correlation: 'Cross-Channel Correlation',
  };

  // Normalize bucket scores to 0..100 for display and compute weighted impact
  const normalizedWeightsTotal =
    weights.linguistic + weights.impersonation + weights.url + weights.credentials + weights.financial + weights.correlation || 100;

  let weightedSum = 0;
  const breakdown: RiskBreakdownCategory[] = (Object.keys(bucketTotals) as RiskBreakdownCategory['key'][]).map((key) => {
    const rawCap = key === 'linguistic' ? 45 : key === 'url' ? 50 : key === 'impersonation' ? 45 : 40;
    const score = Math.max(0, Math.min(100, Math.round((bucketTotals[key] / rawCap) * 100)));
    const wNorm = (weights[key] / normalizedWeightsTotal) * 100;
    const weightedContribution = Math.round((score * wNorm) / 100);
    weightedSum += weightedContribution;
    return {
      key,
      label: labelMap[key],
      score,
      weight: weights[key],
      weightedContribution,
    };
  });

  // Blend base engine score with weighted adaptive breakdown so high single-channel threats
  // (e.g. an unmistakable OTP smishing message or direct homoglyph URL) stay accurately severe.
  const adaptiveScore = Math.max(0, Math.min(100, Math.round(baseSignalScore * 0.68 + weightedSum * 0.48)));

  return { breakdown, adaptiveScore };
}

export function generateDeceptionFingerprint(record: {
  channel: 'message' | 'email' | 'url';
  tactics: string[];
  impersonatedBrands: string[];
  urlFlags: string[];
  evidence: EvidenceItem[];
  rawText: string;
}): DeceptionFingerprint {
  const credentialPatterns = record.evidence
    .filter((e) => e.category === 'credentials' && e.weight > 0)
    .map((e) => e.title);
  const financialPatterns = record.evidence
    .filter((e) => e.category === 'financial' && e.weight > 0)
    .map((e) => e.title);
  const linguisticFeatures = record.evidence
    .filter((e) => e.category === 'linguistic' && e.weight > 0)
    .map((e) => e.title);

  const normalizedWords = Array.from(
    new Set(
      record.rawText
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 5 && !['https', 'please', 'their', 'about', 'would', 'could', 'should', 'these', 'there'].includes(w))
    )
  ).slice(0, 14);

  const signatureTokens = Array.from(
    new Set([
      ...record.tactics.map((t) => `tactic:${t.toLowerCase()}`),
      ...record.impersonatedBrands.map((b) => `brand:${b.toLowerCase()}`),
      ...record.urlFlags.map((f) => `url:${f.toLowerCase().slice(0, 28)}`),
      ...credentialPatterns.map((c) => `cred:${c.toLowerCase()}`),
      ...financialPatterns.map((f) => `fin:${f.toLowerCase()}`),
    ])
  );

  const hash = crypto
    .createHash('sha256')
    .update(`${record.channel}|${signatureTokens.sort().join('|')}|${normalizedWords.slice(0, 6).join(',')}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();

  return {
    id: `DDF-${hash}`,
    tactics: Array.from(new Set(record.tactics)),
    impersonatedBrands: Array.from(new Set(record.impersonatedBrands)),
    urlProfile: Array.from(new Set(record.urlFlags)).slice(0, 8),
    financialPatterns: Array.from(new Set(financialPatterns)),
    credentialPatterns: Array.from(new Set(credentialPatterns)),
    linguisticFeatures: Array.from(new Set(linguisticFeatures)),
    channelStructure: record.channel,
    signatureTokens,
  };
}

function jaccardSimilarity(a: string[], b: string[]): { score: number; shared: string[]; distinct: string[] } {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return { score: 0, shared: [], distinct: [] };
  const shared: string[] = [];
  const distinct: string[] = [];
  setA.forEach((item) => {
    if (setB.has(item)) shared.push(item);
    else distinct.push(item);
  });
  setB.forEach((item) => {
    if (!setA.has(item)) distinct.push(item);
  });
  const unionSize = setA.size + setB.size - shared.length;
  return {
    score: unionSize > 0 ? shared.length / unionSize : 0,
    shared,
    distinct,
  };
}

export function computeFingerprintMatches(
  target: InvestigationRecord,
  others: InvestigationRecord[]
): FingerprintMatch[] {
  if (target.insufficientEvidence || target.riskScore < 25) return [];

  const matches: FingerprintMatch[] = [];
  for (const other of others) {
    if (other.id === target.id || other.insufficientEvidence || other.riskScore < 25) continue;

    // Combine structural tokens (weighted higher than exact words so paraphrased attacks correlate)
    const tokenSim = jaccardSimilarity(target.fingerprint.signatureTokens, other.fingerprint.signatureTokens);
    const brandOverlap = target.impersonatedBrands.filter((b) => other.impersonatedBrands.includes(b));
    const domainOverlap = target.extractedDomains.filter((d) => other.extractedDomains.includes(d));
    const tacticOverlap = target.fingerprint.tactics.filter((t) => other.fingerprint.tactics.includes(t));

    // Only create meaningful similarity matches grounded in real shared indicators
    const hasMeaningfulOverlap = brandOverlap.length > 0 || domainOverlap.length > 0 || tacticOverlap.length >= 2;
    if (!hasMeaningfulOverlap) continue;

    const rawSim =
      tokenSim.score * 55 +
      (domainOverlap.length > 0 ? 30 : 0) +
      (brandOverlap.length > 0 ? 22 : 0) +
      Math.min(20, tacticOverlap.length * 8);
    const similarityScore = Math.min(98, Math.round(rawSim));

    if (similarityScore < 38) continue;

    const sharedIndicators: string[] = [];
    if (domainOverlap.length > 0) sharedIndicators.push(`Shared domain(s): ${domainOverlap.join(', ')}`);
    if (brandOverlap.length > 0) sharedIndicators.push(`Impersonated brand: ${brandOverlap.join(', ')}`);
    tacticOverlap.forEach((t) => sharedIndicators.push(`Tactic: ${t}`));

    const distinctIndicators: string[] = [];
    if (target.channel !== other.channel) {
      distinctIndicators.push(`Different channels (${target.channel.toUpperCase()} vs ${other.channel.toUpperCase()})`);
    }
    target.fingerprint.tactics
      .filter((t) => !other.fingerprint.tactics.includes(t))
      .slice(0, 2)
      .forEach((t) => distinctIndicators.push(`Only in source: ${t}`));
    other.fingerprint.tactics
      .filter((t) => !target.fingerprint.tactics.includes(t))
      .slice(0, 2)
      .forEach((t) => distinctIndicators.push(`Only in match: ${t}`));

    matches.push({
      targetInvestigationId: other.id,
      targetTitle: other.title,
      targetFingerprintId: other.fingerprint.id,
      similarityScore,
      sharedIndicators,
      distinctIndicators,
      explanation: `Deception fingerprints align at ${similarityScore}% based on ${sharedIndicators.length} shared behavioral/infrastructure indicator(s).`,
      attributionCaveat:
        'Fingerprint similarity indicates comparable social-engineering or infrastructure characteristics; it does not prove common ownership or attacker attribution.',
    });
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 8);
}
