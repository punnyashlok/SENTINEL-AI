import type { EvidenceItem, HighlightSpan, MessageAnalysisResult } from '../../src/types/sentinel.ts';
import { analyzeUrl, extractUrlsFromText, KNOWN_BRANDS } from './urlEngine.ts';

interface PatternRule {
  id: string;
  regex: RegExp;
  category: HighlightSpan['category'];
  severity: HighlightSpan['severity'];
  tactic: string;
  weight: number;
  reason: string;
}

const MESSAGE_PATTERN_RULES: PatternRule[] = [
  {
    id: 'msg-otp-request',
    regex: /\b(share|send|reply with|enter|confirm|verify|provide|read back)\s+(?:your\s+|the\s+)?(?:6[- ]digit\s+)?(otp|one[- ]time\s+(?:password|passcode|code)|verification\s+code|pin|cvv|password|passcode|mpin|security\s+code)\b/gi,
    category: 'credentials',
    severity: 'critical',
    tactic: 'Credential Harvesting',
    weight: 34,
    reason: 'Direct request to disclose an authentication code, OTP, or password.',
  },
  {
    id: 'msg-otp-mention',
    regex: /\b(otp|cvv|pin\s+number|password|seed\s+phrase|recovery\s+phrase|banking\s+pin)\b/gi,
    category: 'credentials',
    severity: 'high',
    tactic: 'Credential Exposure Risk',
    weight: 14,
    reason: 'References sensitive authentication secrets in an unsolicited messaging context.',
  },
  {
    id: 'msg-coercion-suspend',
    regex: /\b(account\s+(?:will\s+be|has\s+been|is)\s+(?:suspended|blocked|frozen|locked|deactivated|closed|terminated)|permanently\s+(?:suspended|blocked|deleted)|legal\s+action|arrest\s+warrant|final\s+notice)\b/gi,
    category: 'coercion',
    severity: 'high',
    tactic: 'Fear & Coercion',
    weight: 22,
    reason: 'Threatens punitive consequences (suspension, freeze, or legal action) to pressure immediate compliance.',
  },
  {
    id: 'msg-artificial-urgency',
    regex: /\b(immediately|within\s+\d+\s+(?:minutes?|hours?|hrs?)|act\s+now|last\s+chance|expires?\s+today|respond\s+urgently|urgent\s+action\s+required)\b/gi,
    category: 'urgency',
    severity: 'moderate',
    tactic: 'Artificial Urgency',
    weight: 12,
    reason: 'Imposes compressed time pressure to discourage careful verification.',
  },
  {
    id: 'msg-financial-lure',
    regex: /\b(transfer|wire|send\s+\$?\d+|pay\s+(?:a\s+)?(?:fee|fine|customs|penalty)|gift\s+cards?|crypto(?:currency)?|bitcoin|upi\s+pin|refund\s+pending|unclaimed\s+funds|claim\s+your\s+refund)\b/gi,
    category: 'financial',
    severity: 'high',
    tactic: 'Fraudulent Financial Request',
    weight: 20,
    reason: 'Contains payment, transfer, fee, or refund language commonly used in financial scams.',
  },
  {
    id: 'msg-fake-reward',
    regex: /\b(you\s+(?:have\s+)?won|congratulations[!,.]?\s+you|lottery|jackpot|free\s+(?:gift|iphone|voucher|reward|cash)|prize\s+winner|selected\s+for\s+a\s+reward)\b/gi,
    category: 'reward',
    severity: 'high',
    tactic: 'Reward / Lottery Bait',
    weight: 26,
    reason: 'Unverified prize, giveaway, or lottery claim used to lure users into phishing flows.',
  },
  {
    id: 'msg-account-verify',
    regex: /\b(kyc\s+(?:update|expired|pending|verification)|verify\s+your\s+(?:identity|account|card|details)|re-?activate\s+your\s+account|update\s+billing\s+info)\b/gi,
    category: 'credentials',
    severity: 'high',
    tactic: 'Deceptive Account Verification',
    weight: 20,
    reason: 'Prompts account re-verification or KYC renewal outside an authenticated portal.',
  },
];

// Protective context indicators that help differentiate legitimate urgency from malicious coercion
const LEGITIMATE_CONTEXT_RULES: { regex: RegExp; label: string }[] = [
  { regex: /\b(we\s+will\s+never\s+ask|never\s+share\s+(?:your\s+)?(?:otp|password|pin|code)|do\s+not\s+share)\b/gi, label: 'Explicit anti-phishing safety warning present' },
  { regex: /\b(no\s+action\s+(?:is\s+)?required|if\s+this\s+was\s+you,?\s*(?:you\s+can\s+)?ignore)\b/gi, label: 'No forced action requested from recipient' },
  { regex: /\b(log\s+in\s+(?:to|via)\s+(?:our|your)\s+official\s+(?:app|website)|call\s+the\s+number\s+on\s+the\s+back\s+of\s+your\s+card)\b/gi, label: 'Directs user to official app/card rather than embedded link' },
  { regex: /\b(reply\s+STOP\s+to\s+unsubscribe|statement\s+is\s+ready|scheduled\s+maintenance|appointment\s+reminder)\b/gi, label: 'Standard transactional notification wording' },
];

export function analyzeMessage(
  content: string,
  senderInfo?: string | null
): { result: MessageAnalysisResult; evidence: EvidenceItem[]; detectedBrands: string[] } {
  const text = (content || '').trim();
  const evidence: EvidenceItem[] = [];
  const highlights: HighlightSpan[] = [];
  const tactics = new Set<string>();
  const detectedBrands = new Set<string>();
  const legitimateUrgencySignals: string[] = [];

  if (!text) {
    return {
      result: {
        classification: 'Insufficient Evidence',
        threatCategory: 'Unclassified',
        senderInfo: senderInfo || null,
        content: '',
        extractedUrls: [],
        tactics: [],
        highlights: [],
        legitimateUrgencySignals: [],
        riskScore: 0,
        confidence: 12,
        recommendedAction: 'Submit the full message text for threat assessment.',
      },
      evidence,
      detectedBrands: [],
    };
  }

  let rawScore = 0;
  let hasCredRequest = false;
  let hasCoercion = false;
  let hasUrgency = false;
  let hasFinancial = false;
  let hasReward = false;

  // Apply pattern rules and record highlight spans
  for (const rule of MESSAGE_PATTERN_RULES) {
    rule.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    let hitCount = 0;
    while ((match = rule.regex.exec(text)) !== null) {
      hitCount++;
      const matchedText = match[0];
      highlights.push({
        start: match.index,
        end: match.index + matchedText.length,
        text: matchedText,
        reason: rule.reason,
        category: rule.category,
        severity: rule.severity,
      });
      if (hitCount >= 3) break;
    }
    if (hitCount > 0) {
      // Avoid double-counting OTP mention if direct OTP request already matched
      if (rule.id === 'msg-otp-mention' && hasCredRequest) continue;
      if (rule.id === 'msg-otp-request') hasCredRequest = true;
      if (rule.id === 'msg-coercion-suspend') hasCoercion = true;
      if (rule.id === 'msg-artificial-urgency') hasUrgency = true;
      if (rule.id === 'msg-financial-lure') hasFinancial = true;
      if (rule.id === 'msg-fake-reward') hasReward = true;

      rawScore += rule.weight;
      tactics.add(rule.tactic);
      evidence.push({
        id: rule.id,
        title: rule.tactic,
        category:
          rule.category === 'credentials'
            ? 'credentials'
            : rule.category === 'financial'
            ? 'financial'
            : 'linguistic',
        severity: rule.severity === 'critical' ? 'critical' : rule.severity === 'high' ? 'high' : 'moderate',
        weight: rule.weight,
        detected: highlights.find((h) => h.reason === rule.reason)?.text || rule.tactic,
        location: 'Message body',
        whyItMatters: rule.reason,
        impact: `Contributed +${rule.weight} raw risk signal toward ${rule.tactic.toLowerCase()}.`,
      });
    }
  }

  // Brand mentions in message body or sender
  const combinedForBrand = `${senderInfo || ''} ${text}`.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    if (brand.keywords.some((kw) => kw.length >= 3 && new RegExp(`\\b${kw}\\b`, 'i').test(combinedForBrand))) {
      detectedBrands.add(brand.name);
    }
  }

  // Sender anomalies (e.g., personal number impersonating a bank)
  const senderStr = (senderInfo || '').trim();
  const isPersonalPhone = /^\+?\d[\d\s-]{8,}$/.test(senderStr);
  if (senderStr && isPersonalPhone && detectedBrands.size > 0) {
    rawScore += 14;
    tactics.add('Sender Identity Impersonation');
    evidence.push({
      id: 'msg-sender-mismatch',
      title: 'Personal phone number claiming brand identity',
      category: 'impersonation',
      severity: 'high',
      weight: 14,
      detected: senderStr,
      location: 'Sender metadata',
      whyItMatters: `Message references ${Array.from(detectedBrands).join(', ')} but originates from an unverified numeric sender rather than a registered sender ID.`,
      impact: 'Raised identity impersonation risk.',
    });
  }

  // Extract & inspect embedded URLs
  const rawUrls = extractUrlsFromText(text);
  const extractedUrls = rawUrls.map((u) => {
    const { result, evidence: urlEv } = analyzeUrl(u);
    if (result.brandMatch) detectedBrands.add(result.brandMatch.brand);
    if (result.riskScore >= 40) {
      rawScore += Math.round(result.riskScore * 0.45);
      tactics.add('Malicious / Suspicious Link');
      const idx = text.indexOf(u);
      if (idx >= 0) {
        highlights.push({
          start: idx,
          end: idx + u.length,
          text: u,
          reason: result.flags.join('; ') || 'Suspicious URL characteristics detected.',
          category: 'url',
          severity: result.riskScore >= 75 ? 'critical' : 'high',
        });
      }
      evidence.push({
        id: `msg-url-${result.registeredDomain || 'link'}`,
        title: `Suspicious embedded URL (${result.hostname || u})`,
        category: 'url',
        severity: result.riskScore >= 75 ? 'critical' : 'high',
        weight: Math.round(result.riskScore * 0.45),
        detected: u,
        location: 'Embedded link in message',
        whyItMatters: urlEv[0]?.whyItMatters || 'URL structure exhibits phishing indicators.',
        impact: `Embedded URL scored ${result.riskScore}/100 and elevated message risk.`,
      });
    } else if (result.isShortener) {
      rawScore += 14;
      tactics.add('Obfuscated Redirect Link');
    }
    return result;
  });

  // Legitimate urgency / defensive context detection
  for (const ctxRule of LEGITIMATE_CONTEXT_RULES) {
    ctxRule.regex.lastIndex = 0;
    const match = ctxRule.regex.exec(text);
    if (match) {
      legitimateUrgencySignals.push(ctxRule.label);
      highlights.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        reason: ctxRule.label,
        category: 'legitimate_context',
        severity: 'low',
      });
    }
  }

  // CRITICAL: Distinguish legitimate urgency from malicious manipulation
  const hasHighRiskUrl = extractedUrls.some((u) => u.riskScore >= 50);
  if (legitimateUrgencySignals.length > 0 && !hasCredRequest && !hasHighRiskUrl && !hasReward) {
    const mitigation = Math.min(28, legitimateUrgencySignals.length * 14);
    rawScore = Math.max(4, rawScore - mitigation);
    evidence.push({
      id: 'msg-legitimate-context',
      title: 'Legitimate transactional context detected',
      category: 'benign_context',
      severity: 'info',
      weight: -mitigation,
      detected: legitimateUrgencySignals.join('; '),
      location: 'Message body',
      whyItMatters:
        'Messages containing words like "urgent" or "account" are not automatically malicious when they omit credential requests, avoid deceptive links, and instruct users to use official channels.',
      impact: `Applied -${mitigation} false-positive mitigation adjustment.`,
    });
  } else if (hasUrgency && !hasCredRequest && !hasCoercion && !hasFinancial && !hasHighRiskUrl && !hasReward) {
    // Plain urgency alone (e.g., "Urgent: team meeting moved to 3pm")
    rawScore = Math.min(rawScore, 18);
  }

  // Deduplicate overlapping highlights by keeping highest severity / earliest
  highlights.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping: HighlightSpan[] = [];
  for (const span of highlights) {
    const last = nonOverlapping[nonOverlapping.length - 1];
    if (!last || span.start >= last.end) {
      nonOverlapping.push(span);
    }
  }

  // Synergy boost when impersonation + coercion + credential/URL converge
  if (detectedBrands.size > 0 && (hasCredRequest || hasCoercion) && (hasUrgency || hasHighRiskUrl)) {
    rawScore += 12;
  }

  // Strip OTP mention weight confusion if mitigation wiped it
  if (legitimateUrgencySignals.some((s) => s.includes('anti-phishing')) && !hasHighRiskUrl && !hasCredRequest) {
    rawScore = Math.min(rawScore, 19);
    tactics.clear();
  }

  const riskScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const signalDiversity =
    (hasCredRequest ? 1 : 0) +
    (hasCoercion ? 1 : 0) +
    (hasUrgency ? 1 : 0) +
    (hasFinancial ? 1 : 0) +
    (hasHighRiskUrl ? 1 : 0) +
    (legitimateUrgencySignals.length > 0 ? 1 : 0);
  const confidence = Math.min(95, Math.max(42, 48 + signalDiversity * 9 + (text.length > 60 ? 6 : 0)));

  let classification = 'Low-Risk / Likely Benign';
  let threatCategory = 'Benign Notification';
  if (riskScore >= 75) {
    classification = hasReward ? 'Critical Lottery / Reward Scam' : 'Critical Smishing / Phishing';
    threatCategory = hasCredRequest ? 'Smishing — Credential Theft' : 'Social Engineering — Smishing';
  } else if (riskScore >= 50) {
    classification = 'High-Risk Suspicious Message';
    threatCategory = hasFinancial ? 'Financial Fraud Attempt' : 'Smishing / Manipulation';
  } else if (riskScore >= 25) {
    classification = 'Moderate Suspicion — Verify Source';
    threatCategory = 'Unverified Solicitation';
  } else if (legitimateUrgencySignals.length > 0) {
    classification = 'Legitimate Urgent Notification';
    threatCategory = 'Benign Transactional Alert';
  }

  const recommendedAction =
    riskScore >= 75
      ? 'Do not reply, share OTPs, or click any embedded links. Block the sender and contact the organization using an official phone number.'
      : riskScore >= 50
      ? 'Pause before taking action. Verify the request independently through the official app or website.'
      : riskScore >= 25
      ? 'Confirm the sender identity before responding or opening attachments/links.'
      : 'Appears benign. Continue following standard hygiene by never sharing one-time codes.';

  return {
    result: {
      classification,
      threatCategory,
      senderInfo: senderInfo || null,
      content: text,
      extractedUrls,
      tactics: Array.from(tactics),
      highlights: nonOverlapping,
      legitimateUrgencySignals,
      riskScore,
      confidence,
      recommendedAction,
    },
    evidence,
    detectedBrands: Array.from(detectedBrands),
  };
}
