export type ChannelType = 'message' | 'email' | 'url';

export type RiskLevel = 'low' | 'moderate' | 'high' | 'critical' | 'insufficient';

export interface HighlightSpan {
  start: number;
  end: number;
  text: string;
  reason: string;
  category:
    | 'urgency'
    | 'credentials'
    | 'financial'
    | 'impersonation'
    | 'url'
    | 'coercion'
    | 'reward'
    | 'legitimate_context';
  severity: 'low' | 'moderate' | 'high' | 'critical';
}

export interface EvidenceItem {
  id: string;
  title: string;
  category:
    | 'linguistic'
    | 'impersonation'
    | 'url'
    | 'credentials'
    | 'financial'
    | 'correlation'
    | 'headers'
    | 'benign_context';
  severity: 'info' | 'low' | 'moderate' | 'high' | 'critical';
  weight: number; // Contribution toward risk (-20 to +40)
  detected: string;
  location: string;
  whyItMatters: string;
  impact: string;
}

export interface UrlTokenHighlight {
  segment: string;
  role: 'protocol' | 'credentials' | 'subdomain' | 'domain' | 'tld' | 'port' | 'path' | 'query' | 'fragment';
  suspicious: boolean;
  note?: string;
}

export interface UrlBrandMatch {
  brand: string;
  officialDomain: string;
  similarity: number; // 0..1
  method: string;
  reason: string;
}

export interface UrlAnalysisResult {
  rawUrl: string;
  normalizedUrl: string;
  parsedValid: boolean;
  protocol: string;
  hostname: string;
  registeredDomain: string;
  subdomains: string[];
  subdomainDepth: number;
  tld: string;
  port: string | null;
  path: string;
  query: string;
  hasIpAddress: boolean;
  hasPunycode: boolean;
  hasHomoglyphs: boolean;
  homoglyphChars: string[];
  isShortener: boolean;
  hasEmbeddedCredentials: boolean;
  hasUnusualEncoding: boolean;
  usesSuspiciousPort: boolean;
  usesHttps: boolean;
  suspiciousQueryKeys: string[];
  brandMatch: UrlBrandMatch | null;
  riskScore: number;
  confidence: number;
  tokenHighlights: UrlTokenHighlight[];
  flags: string[];
  reputationStatus: 'unavailable_external_feed';
  reputationNote: string;
  recommendedAction: string;
}

export interface HeaderAuthCheck {
  spf: 'pass' | 'fail' | 'softfail' | 'neutral' | 'unavailable';
  dkim: 'pass' | 'fail' | 'none' | 'unavailable';
  dmarc: 'pass' | 'fail' | 'quarantine' | 'reject' | 'none' | 'unavailable';
  replyToMismatch: boolean | null;
  returnPathMismatch: boolean | null;
  headersProvided: boolean;
  summary: string;
}

export interface MessageAnalysisResult {
  classification: string;
  threatCategory: string;
  senderInfo: string | null;
  content: string;
  extractedUrls: UrlAnalysisResult[];
  tactics: string[];
  highlights: HighlightSpan[];
  legitimateUrgencySignals: string[];
  riskScore: number;
  confidence: number;
  recommendedAction: string;
}

export interface EmailAnalysisResult {
  classification: string;
  threatCategory: string;
  authenticityAssessment: string;
  subject: string;
  senderAddress: string;
  displayName: string;
  recipient: string;
  body: string;
  rawHeaders: string;
  headerAuth: HeaderAuthCheck;
  senderBrandMismatch: {
    detected: boolean;
    claimedBrand: string | null;
    senderDomain: string;
    explanation: string;
  };
  becIndicators: string[];
  templateSimilarityScore: number;
  extractedUrls: UrlAnalysisResult[];
  tactics: string[];
  highlights: HighlightSpan[];
  legitimateUrgencySignals: string[];
  riskScore: number;
  confidence: number;
  recommendedAction: string;
}

export interface RiskBreakdownCategory {
  key: 'linguistic' | 'impersonation' | 'url' | 'credentials' | 'financial' | 'correlation';
  label: string;
  score: number; // 0..100 raw category score
  weight: number; // configured weight %
  weightedContribution: number;
}

export interface DeceptionFingerprint {
  id: string;
  tactics: string[];
  impersonatedBrands: string[];
  urlProfile: string[];
  financialPatterns: string[];
  credentialPatterns: string[];
  linguisticFeatures: string[];
  channelStructure: string;
  signatureTokens: string[];
}

export interface FingerprintMatch {
  targetInvestigationId: string;
  targetTitle: string;
  targetFingerprintId: string;
  similarityScore: number; // 0..100
  sharedIndicators: string[];
  distinctIndicators: string[];
  explanation: string;
  attributionCaveat: string;
}

export interface GeminiEnrichment {
  status: 'completed' | 'unavailable' | 'disabled' | 'error';
  model?: string;
  executiveSummary?: string;
  groundedAssessment?: string;
  defensiveSteps?: string[];
  errorMessage?: string;
}

export interface PipelineStage {
  key:
    | 'normalization'
    | 'feature_extraction'
    | 'pattern_identification'
    | 'classification'
    | 'evidence_generation'
    | 'correlation'
    | 'final_assessment';
  label: string;
  status: 'completed' | 'warning' | 'skipped';
  durationMs: number;
  detail: string;
}

export interface InvestigationRecord {
  id: string;
  caseGroupId?: string;
  title: string;
  channel: ChannelType;
  submittedAt: string;
  updatedAt: string;
  isDemo: boolean;
  demoScenarioLabel?: string;
  detectionEngine: string;
  classification: string;
  threatCategory: string;
  riskScore: number;
  riskLevel: RiskLevel;
  confidence: number;
  insufficientEvidence: boolean;
  insufficientReason?: string;
  summary: string;
  recommendedActions: string[];
  originalPayload: {
    text?: string;
    sender?: string;
    subject?: string;
    recipient?: string;
    displayName?: string;
    rawHeaders?: string;
    url?: string;
  };
  messageAnalysis?: MessageAnalysisResult;
  emailAnalysis?: EmailAnalysisResult;
  urlAnalysis?: UrlAnalysisResult;
  evidence: EvidenceItem[];
  riskBreakdown: RiskBreakdownCategory[];
  fingerprint: DeceptionFingerprint;
  fingerprintMatches: FingerprintMatch[];
  extractedDomains: string[];
  impersonatedBrands: string[];
  senderIdentities: string[];
  correlatedInvestigationIds: string[];
  campaignId: string | null;
  pipelineStages: PipelineStage[];
  geminiEnrichment: GeminiEnrichment;
}

export type GraphNodeType =
  | 'message'
  | 'email'
  | 'url'
  | 'domain'
  | 'brand'
  | 'sender'
  | 'campaign'
  | 'ioc';

export type GraphEdgeType =
  | 'contains_url'
  | 'impersonates_brand'
  | 'shares_domain'
  | 'similar_content'
  | 'same_campaign'
  | 'related_sender'
  | 'common_pattern';

export interface CorrelationGraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  subtitle?: string;
  riskLevel: RiskLevel;
  riskScore?: number;
  investigationId?: string;
  campaignId?: string;
  isDemo?: boolean;
  metadata: Record<string, string | number | boolean | null>;
}

export interface CorrelationGraphEdge {
  id: string;
  source: string;
  target: string;
  type: GraphEdgeType;
  label: string;
  strength: number; // 0..1
  evidence: string;
  explanation: string;
}

export interface CorrelationGraph {
  nodes: CorrelationGraphNode[];
  edges: CorrelationGraphEdge[];
  summary: {
    totalNodes: number;
    totalEdges: number;
    connectedInvestigations: number;
    crossChannelLinks: number;
  };
}

export interface CampaignRecord {
  id: string;
  name: string;
  threatCategory: string;
  riskLevel: RiskLevel;
  riskScore: number;
  associationConfidence: number;
  investigationIds: string[];
  channels: ChannelType[];
  commonIndicators: string[];
  sharedDomains: string[];
  impersonatedBrands: string[];
  firstObserved: string;
  lastObserved: string;
  groupingExplanation: string;
  attributionNote: string;
  isDemo: boolean;
}

export interface RiskWeights {
  linguistic: number;
  impersonation: number;
  url: number;
  credentials: number;
  financial: number;
  correlation: number;
}

export interface SentinelSettings {
  riskWeights: RiskWeights;
  enableGeminiEnrichment: boolean;
  autoCorrelate: boolean;
  redactSensitiveTokensInReports: boolean;
  insufficientEvidenceMinChars: number;
  analystName: string;
  analystRole: string;
  organization: string;
}

export interface EvaluationSample {
  id: string;
  channel: ChannelType;
  content: string;
  sender?: string;
  subject?: string;
  label: 'malicious' | 'benign';
  category: string;
}

export interface RobustnessResult {
  testType: 'paraphrasing' | 'character_substitution' | 'url_obfuscation' | 'format_variation' | 'noisy_incomplete';
  label: string;
  sampleCount: number;
  preservedCount: number;
  retentionRate: number;
  avgScoreDelta: number;
  examples: {
    original: string;
    perturbed: string;
    originalScore: number;
    perturbedScore: number;
    preserved: boolean;
  }[];
}

export interface EvaluationMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  fpr: number;
  fnr: number;
}

export interface EvaluationRun {
  id: string;
  name: string;
  datasetSource: 'synthetic_demo' | 'user_uploaded';
  timestamp: string;
  sampleCount: number;
  trainCount: number;
  testCount: number;
  threshold: number;
  overall: EvaluationMetrics;
  byChannel: Record<ChannelType, EvaluationMetrics & { count: number }>;
  distribution: {
    channel: ChannelType;
    malicious: number;
    benign: number;
  }[];
  robustness: RobustnessResult[];
  misclassified: {
    id: string;
    channel: ChannelType;
    snippet: string;
    trueLabel: 'malicious' | 'benign';
    predictedLabel: 'malicious' | 'benign';
    riskScore: number;
  }[];
  notes: string;
}

export interface SystemStatus {
  localHeuristics: 'operational';
  geminiStatus: 'configured' | 'unconfigured' | 'error';
  geminiModel: string;
  externalThreatFeeds: 'disconnected';
  persistenceMode: 'local_file_store';
  totalInvestigations: number;
  totalCampaigns: number;
}

export interface DashboardStats {
  totalAnalyzed: number;
  threatsDetected: number;
  criticalThreats: number;
  suspiciousDomains: number;
  potentialCampaigns: number;
  avgRiskScore: number;
  channelDistribution: { channel: string; total: number; threats: number; benign: number }[];
  severityDistribution: { level: string; count: number; color: string }[];
  activityTimeline: { date: string; analyzed: number; threats: number; critical: number }[];
  emergingPatterns: { pattern: string; count: number; channels: ChannelType[]; avgRisk: number }[];
  latestIndicators: { value: string; type: 'domain' | 'brand' | 'sender' | 'tactic'; count: number; maxRisk: number }[];
  recentInvestigations: InvestigationRecord[];
}
