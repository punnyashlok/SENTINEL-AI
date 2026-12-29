import type { EmailAnalysisResult, EvidenceItem, HeaderAuthCheck, HighlightSpan } from '../../src/types/sentinel.ts';
import { analyzeUrl, extractUrlsFromText, KNOWN_BRANDS } from './urlEngine.ts';

function parseEmailAddress(raw: string): { displayName: string; email: string; domain: string } {
  const trimmed = (raw || '').trim();
  const angleMatch = trimmed.match(/^(.*?)\s*<([^>]+)>$/);
  if (angleMatch) {
    const displayName = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim().toLowerCase();
    const domain = email.split('@')[1] || '';
    return { displayName, email, domain };
  }
  const email = trimmed.toLowerCase();
  const domain = email.includes('@') ? email.split('@')[1].replace(/[>\s]/g, '') : '';
  return { displayName: '', email, domain };
}

function parseRawHeaders(rawHeaders: string, senderDomain: string): HeaderAuthCheck {
  const cleaned = (rawHeaders || '').trim();
  if (!cleaned) {
    return {
      spf: 'unavailable',
      dkim: 'unavailable',
      dmarc: 'unavailable',
      replyToMismatch: null,
      returnPathMismatch: null,
      headersProvided: false,
      summary: 'No raw email headers were supplied; SPF, DKIM, DMARC, Reply-To, and Return-Path checks are unavailable and not assumed.',
    };
  }

  const lower = cleaned.toLowerCase();
  let spf: HeaderAuthCheck['spf'] = 'unavailable';
  if (/spf\s*=\s*fail/.test(lower) || /received-spf:\s*fail/.test(lower)) spf = 'fail';
  else if (/spf\s*=\s*softfail/.test(lower) || /received-spf:\s*softfail/.test(lower)) spf = 'softfail';
  else if (/spf\s*=\s*pass/.test(lower) || /received-spf:\s*pass/.test(lower)) spf = 'pass';
  else if (/spf\s*=\s*neutral/.test(lower)) spf = 'neutral';

  let dkim: HeaderAuthCheck['dkim'] = 'unavailable';
  if (/dkim\s*=\s*fail/.test(lower)) dkim = 'fail';
  else if (/dkim\s*=\s*pass/.test(lower)) dkim = 'pass';
  else if (/dkim\s*=\s*none/.test(lower)) dkim = 'none';

  let dmarc: HeaderAuthCheck['dmarc'] = 'unavailable';
  if (/dmarc\s*=\s*fail/.test(lower)) dmarc = 'fail';
  else if (/dmarc\s*=\s*reject/.test(lower)) dmarc = 'reject';
  else if (/dmarc\s*=\s*quarantine/.test(lower)) dmarc = 'quarantine';
  else if (/dmarc\s*=\s*pass/.test(lower)) dmarc = 'pass';
  else if (/dmarc\s*=\s*none/.test(lower)) dmarc = 'none';

  const replyToMatch = cleaned.match(/^Reply-To:\s*(.+)$/im);
  const returnPathMatch = cleaned.match(/^Return-Path:\s*(.+)$/im);

  let replyToMismatch: boolean | null = null;
  if (replyToMatch && senderDomain) {
    const rt = parseEmailAddress(replyToMatch[1]);
    if (rt.domain) replyToMismatch = rt.domain !== senderDomain;
  }

  let returnPathMismatch: boolean | null = null;
  if (returnPathMatch && senderDomain) {
    const rp = parseEmailAddress(returnPathMatch[1]);
    if (rp.domain) returnPathMismatch = !rp.domain.endsWith(senderDomain) && !senderDomain.endsWith(rp.domain);
  }

  const issues: string[] = [];
  if (spf === 'fail' || spf === 'softfail') issues.push(`SPF ${spf}`);
  if (dkim === 'fail') issues.push('DKIM fail');
  if (dmarc === 'fail' || dmarc === 'reject' || dmarc === 'quarantine') issues.push(`DMARC ${dmarc}`);
  if (replyToMismatch) issues.push('Reply-To domain mismatch');
  if (returnPathMismatch) issues.push('Return-Path domain mismatch');

  const summary =
    issues.length > 0
      ? `Header forensics flagged: ${issues.join(', ')}.`
      : spf === 'unavailable' && dkim === 'unavailable' && dmarc === 'unavailable'
      ? 'Raw headers supplied, but authentication result fields (SPF/DKIM/DMARC) were not present.'
      : 'Supplied authentication headers show no explicit failure flags.';

  return {
    spf,
    dkim,
    dmarc,
    replyToMismatch,
    returnPathMismatch,
    headersProvided: true,
    summary,
  };
}

interface EmailRule {
  id: string;
  regex: RegExp;
  category: HighlightSpan['category'];
  severity: HighlightSpan['severity'];
  tactic: string;
  weight: number;
  reason: string;
  bec?: boolean;
}

const EMAIL_RULES: EmailRule[] = [
  {
    id: 'email-cred-harvest',
    regex: /\b(verify\s+your\s+(?:password|account|credentials|mailbox|sso|mfa)|keep\s+(?:your\s+)?same\s+password|re-?authenticate|sign\s+in\s+to\s+(?:avoid|confirm|review|prevent)|confirm\s+your\s+login|reset\s+required\s+immediately)\b/gi,
    category: 'credentials',
    severity: 'critical',
    tactic: 'Credential Harvesting',
    weight: 30,
    reason: 'Directs recipient to verify or re-enter corporate or personal login credentials.',
  },
  {
    id: 'email-bec-wire',
    regex: /\b(updated\s+(?:bank|wire|ach|routing)\s+(?:details|account|instructions)|urgent\s+wire\s+transfer|new\s+beneficiary|change\s+of\s+bank\s+account|process\s+this\s+invoice\s+today|do\s+not\s+call|keep\s+this\s+confidential|gift\s+cards?\s+for\s+(?:clients|employees))\b/gi,
    category: 'financial',
    severity: 'critical',
    tactic: 'Business Email Compromise (BEC)',
    weight: 34,
    reason: 'Matches executive/vendor payment-diversion or confidentiality patterns typical of BEC fraud.',
    bec: true,
  },
  {
    id: 'email-coercion',
    regex: /\b(account\s+(?:will\s+be|has\s+been)\s+(?:suspended|disabled|locked|terminated|deactivated)|mailbox\s+(?:quota|full|will\s+expire)|access\s+revoked|final\s+warning|mandatory\s+security\s+update)\b/gi,
    category: 'coercion',
    severity: 'high',
    tactic: 'Fear & Access Threat',
    weight: 20,
    reason: 'Threatens loss of account or mailbox access to induce unverified action.',
  },
  {
    id: 'email-urgency',
    regex: /\b(within\s+\d+\s+hours?|by\s+end\s+of\s+day|immediate\s+attention|action\s+required|urgent|expires?\s+in\s+\d+)\b/gi,
    category: 'urgency',
    severity: 'moderate',
    tactic: 'Artificial Urgency',
    weight: 10,
    reason: 'Applies time pressure to reduce analyst or employee verification.',
  },
  {
    id: 'email-template-lure',
    regex: /\b(dear\s+(?:valued\s+)?(?:customer|user|member|employee)|kindly\s+(?:verify|click|review|remit)|attached\s+(?:remittance|invoice|document)\s+requires\s+sign[- ]?in)\b/gi,
    category: 'impersonation',
    severity: 'moderate',
    tactic: 'Generic Phishing Template Pattern',
    weight: 14,
    reason: 'Uses generic mass-phishing salutations or credential-gated document wording.',
  },
];

const FREE_EMAIL_PROVIDERS = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'proton.me', 'aol.com', 'mail.com']);

export function analyzeEmail(input: {
  subject?: string;
  sender?: string;
  displayName?: string;
  recipient?: string;
  body: string;
  rawHeaders?: string;
}): { result: EmailAnalysisResult; evidence: EvidenceItem[]; detectedBrands: string[] } {
  const subject = (input.subject || '').trim();
  const parsedFrom = parseEmailAddress(input.sender || '');
  const displayName = (input.displayName || parsedFrom.displayName || '').trim();
  const senderAddress = parsedFrom.email || (input.sender || '').trim();
  const senderDomain = parsedFrom.domain || '';
  const recipient = (input.recipient || '').trim();
  const body = (input.body || '').trim();
  const rawHeaders = (input.rawHeaders || '').trim();

  const evidence: EvidenceItem[] = [];
  const highlights: HighlightSpan[] = [];
  const tactics = new Set<string>();
  const detectedBrands = new Set<string>();
  const becIndicators: string[] = [];
  const legitimateUrgencySignals: string[] = [];

  const headerAuth = parseRawHeaders(rawHeaders, senderDomain);

  let rawScore = 0;
  let templateHits = 0;
  let hasCredRequest = false;

  const fullText = `${subject}\n${body}`;

  // Analyze header authenticity results strictly from supplied headers
  if (headerAuth.headersProvided) {
    if (headerAuth.spf === 'fail' || headerAuth.spf === 'softfail') {
      const w = headerAuth.spf === 'fail' ? 22 : 12;
      rawScore += w;
      tactics.add('Email Authentication Failure');
      evidence.push({
        id: 'email-spf-fail',
        title: `SPF check ${headerAuth.spf.toUpperCase()}`,
        category: 'headers',
        severity: headerAuth.spf === 'fail' ? 'high' : 'moderate',
        weight: w,
        detected: `spf=${headerAuth.spf}`,
        location: 'Supplied email headers',
        whyItMatters: 'The sending server IP was not authorized by the claimed domain’s SPF policy.',
        impact: 'Increases spoofing likelihood.',
      });
    }
    if (headerAuth.dkim === 'fail') {
      rawScore += 20;
      tactics.add('Email Authentication Failure');
      evidence.push({
        id: 'email-dkim-fail',
        title: 'DKIM cryptographic signature failed',
        category: 'headers',
        severity: 'high',
        weight: 20,
        detected: 'dkim=fail',
        location: 'Supplied email headers',
        whyItMatters: 'Indicates message tampering or unauthorized signing domain.',
        impact: 'High spoofing signal.',
      });
    }
    if (headerAuth.dmarc === 'fail' || headerAuth.dmarc === 'reject' || headerAuth.dmarc === 'quarantine') {
      rawScore += 20;
      tactics.add('Email Authentication Failure');
      evidence.push({
        id: 'email-dmarc-fail',
        title: `DMARC policy verdict: ${headerAuth.dmarc.toUpperCase()}`,
        category: 'headers',
        severity: 'high',
        weight: 20,
        detected: `dmarc=${headerAuth.dmarc}`,
        location: 'Supplied email headers',
        whyItMatters: 'Domain alignment checks failed between the sender header and authenticated mail origin.',
        impact: 'Strong sender forgery signal.',
      });
    }
    if (headerAuth.replyToMismatch) {
      rawScore += 18;
      tactics.add('Reply-To Redirection');
      evidence.push({
        id: 'email-replyto-mismatch',
        title: 'Reply-To domain mismatches From domain',
        category: 'headers',
        severity: 'high',
        weight: 18,
        detected: `From domain: ${senderDomain}`,
        location: 'Reply-To header',
        whyItMatters: 'Replies are routed to a different organization or domain than the claimed sender.',
        impact: 'Commonly used in BEC and credential interception.',
      });
    }
    if (headerAuth.returnPathMismatch) {
      rawScore += 14;
      evidence.push({
        id: 'email-returnpath-mismatch',
        title: 'Return-Path domain mismatches From domain',
        category: 'headers',
        severity: 'moderate',
        weight: 14,
        detected: `From domain: ${senderDomain}`,
        location: 'Return-Path header',
        whyItMatters: 'Envelope sender does not match visible From address domain.',
        impact: 'Moderate spoofing indicator.',
      });
    }
  } else {
    evidence.push({
      id: 'email-headers-missing',
      title: 'Raw authentication headers unavailable',
      category: 'headers',
      severity: 'info',
      weight: 0,
      detected: 'No raw headers submitted',
      location: 'Header section',
      whyItMatters: 'SPF, DKIM, and DMARC cannot be verified without raw headers. Sentinel AI does not guess authentication outcomes.',
      impact: 'Confidence adjusted to reflect missing header telemetry.',
    });
  }

  // Brand & display-name mismatch check
  let claimedBrand: string | null = null;
  let senderBrandMismatch = {
    detected: false,
    claimedBrand: null as string | null,
    senderDomain,
    explanation: 'No sender-brand domain conflict detected.',
  };

  const identityContext = `${displayName} ${subject} ${body.slice(0, 320)}`.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    const matchedBrand = brand.keywords.some((kw) => kw.length >= 3 && identityContext.includes(kw));
    if (matchedBrand) {
      detectedBrands.add(brand.name);
      const isOfficialSender =
        senderDomain &&
        brand.officialDomains.some((d) => senderDomain === d || senderDomain.endsWith(`.${d}`));
      if (senderDomain && !isOfficialSender) {
        claimedBrand = brand.name;
        const isFreeProvider = FREE_EMAIL_PROVIDERS.has(senderDomain);
        const w = isFreeProvider ? 28 : 26;
        senderBrandMismatch = {
          detected: true,
          claimedBrand: brand.name,
          senderDomain,
          explanation: isFreeProvider
            ? `Email claims ${brand.name} context but originates from consumer webmail provider "${senderDomain}".`
            : `Email references ${brand.name} but sender domain "${senderDomain}" does not match official domain(s) (${brand.officialDomains.join(', ')}).`,
        };
        rawScore += w;
        tactics.add('Sender / Brand Impersonation');
        evidence.push({
          id: 'email-brand-mismatch',
          title: `Sender domain mismatches ${brand.name}`,
          category: 'impersonation',
          severity: 'critical',
          weight: w,
          detected: senderAddress || senderDomain,
          location: 'From / Display Name',
          whyItMatters: senderBrandMismatch.explanation,
          impact: 'Strong indicator of identity impersonation.',
        });
        break;
      }
    }
  }

  // Display name impersonation (e.g. "IT Helpdesk <alerts@apex-support-portal.xyz>")
  if (!senderBrandMismatch.detected && displayName && /(it\s+helpdesk|security\s+team|cfo|ceo|payroll|hr\s+department|billing\s+team)/i.test(displayName) && FREE_EMAIL_PROVIDERS.has(senderDomain)) {
    senderBrandMismatch = {
      detected: true,
      claimedBrand: displayName,
      senderDomain,
      explanation: `Display name claims internal corporate role ("${displayName}") from a free email provider (${senderDomain}).`,
    };
    rawScore += 24;
    becIndicators.push('Corporate role display name sent from consumer email domain');
    tactics.add('Executive / Internal Impersonation');
    evidence.push({
      id: 'email-role-spoof',
      title: 'Corporate role spoofed via consumer email domain',
      category: 'impersonation',
      severity: 'high',
      weight: 24,
      detected: `${displayName} <${senderAddress}>`,
      location: 'From header',
      whyItMatters: senderBrandMismatch.explanation,
      impact: 'Commonly used in BEC impersonation campaigns.',
    });
  }

  // Linguistic rules on body
  for (const rule of EMAIL_RULES) {
    rule.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = rule.regex.exec(body)) !== null) {
      count++;
      highlights.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        reason: rule.reason,
        category: rule.category,
        severity: rule.severity,
      });
      if (count >= 3) break;
    }
    const subjectHit = rule.regex.test(subject);
    if (count > 0 || subjectHit) {
      if (rule.id === 'email-cred-harvest') hasCredRequest = true;
      if (rule.id === 'email-template-lure') templateHits++;
      if (rule.bec) becIndicators.push(rule.reason);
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
        detected: highlights.find((h) => h.reason === rule.reason)?.text || subject.slice(0, 80),
        location: count > 0 ? 'Email body' : 'Email subject',
        whyItMatters: rule.reason,
        impact: `Added +${rule.weight} raw risk signal toward ${rule.tactic}.`,
      });
    }
  }

  // Extract & analyze embedded URLs
  const rawUrls = extractUrlsFromText(fullText);
  const extractedUrls = rawUrls.map((u) => {
    const { result, evidence: urlEv } = analyzeUrl(u);
    if (result.brandMatch) detectedBrands.add(result.brandMatch.brand);
    if (result.riskScore >= 40) {
      rawScore += Math.round(result.riskScore * 0.45);
      tactics.add('Suspicious Embedded URL');
      const idx = body.indexOf(u);
      if (idx >= 0) {
        highlights.push({
          start: idx,
          end: idx + u.length,
          text: u,
          reason: result.flags.join('; ') || 'Suspicious URL characteristics.',
          category: 'url',
          severity: result.riskScore >= 75 ? 'critical' : 'high',
        });
      }
      evidence.push({
        id: `email-url-${result.registeredDomain || 'link'}`,
        title: `Suspicious embedded link (${result.hostname || u})`,
        category: 'url',
        severity: result.riskScore >= 75 ? 'critical' : 'high',
        weight: Math.round(result.riskScore * 0.45),
        detected: u,
        location: 'Embedded URL in body',
        whyItMatters: urlEv[0]?.whyItMatters || 'URL structure resembles phishing infrastructure.',
        impact: `Embedded URL scored ${result.riskScore}/100 and elevated email risk.`,
      });
    }
    return result;
  });

  // Legitimate email safety check
  if (/\b(never\s+ask\s+for\s+your\s+password|do\s+not\s+share|no\s+action\s+is\s+needed|unsubscribe|official\s+portal)\b/i.test(body)) {
    legitimateUrgencySignals.push('Contains standard transactional or anti-phishing guidance');
  }
  const hasHighRiskUrl = extractedUrls.some((u) => u.riskScore >= 50);
  const officialSender = Array.from(KNOWN_BRANDS).some((b) =>
    b.officialDomains.some((d) => senderDomain && (senderDomain === d || senderDomain.endsWith(`.${d}`)))
  );
  if (officialSender && !senderBrandMismatch.detected && !hasHighRiskUrl && !hasCredRequest && becIndicators.length === 0) {
    rawScore = Math.max(4, rawScore - 20);
    evidence.push({
      id: 'email-official-sender-aligned',
      title: 'Sender domain aligns with known brand',
      category: 'benign_context',
      severity: 'info',
      weight: -20,
      detected: senderDomain,
      location: 'From address',
      whyItMatters: 'Sender domain matches a known official domain and no malicious links or credential requests were found. Verify headers if raw headers were omitted.',
      impact: 'Reduced risk assessment.',
    });
  }

  // Deduplicate highlights
  highlights.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping: HighlightSpan[] = [];
  for (const span of highlights) {
    const last = nonOverlapping[nonOverlapping.length - 1];
    if (!last || span.start >= last.end) {
      nonOverlapping.push(span);
    }
  }

  const templateSimilarityScore = Math.min(
    96,
    Math.round(
      templateHits * 25 +
        (hasCredRequest ? 22 : 0) +
        (senderBrandMismatch.detected ? 24 : 0) +
        (hasHighRiskUrl ? 20 : 0)
    )
  );

  const riskScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const confidenceBase = headerAuth.headersProvided ? 64 : 52;
  const confidence = Math.min(
    96,
    Math.max(
      40,
      confidenceBase +
        (senderBrandMismatch.detected ? 12 : 0) +
        (hasHighRiskUrl ? 10 : 0) +
        (hasCredRequest ? 8 : 0) +
        (becIndicators.length > 0 ? 8 : 0)
    )
  );

  let classification = 'Low-Risk / Appears Legitimate';
  let threatCategory = 'Benign Email';
  let authenticityAssessment = headerAuth.headersProvided
    ? 'Headers inspected with no critical forgery indicators.'
    : 'Unverified — raw authentication headers not supplied.';

  if (riskScore >= 75) {
    classification = becIndicators.length > 0 ? 'Critical Business Email Compromise' : 'Critical Phishing Email';
    threatCategory = becIndicators.length > 0 ? 'BEC / Financial Diversion' : 'Spearphishing — Credential Theft';
    authenticityAssessment = 'High deception risk — sender identity and/or destination strongly conflict with claimed organization.';
  } else if (riskScore >= 50) {
    classification = 'High-Risk Suspicious Email';
    threatCategory = hasCredRequest ? 'Phishing Attempt' : 'Suspicious Solicitation';
    authenticityAssessment = 'Suspicious authenticity — independent out-of-band confirmation required.';
  } else if (riskScore >= 25) {
    classification = 'Moderate Suspicion — Manual Review';
    threatCategory = 'Potential Spoofing';
    authenticityAssessment = 'Mixed indicators — confirm sender domain and embedded links before interacting.';
  }

  const recommendedAction =
    riskScore >= 75
      ? 'Quarantine immediately. Do not click links, download attachments, or authorize financial transfers. Report to Security Operations.'
      : riskScore >= 50
      ? 'Verify the request directly with the purported sender via a known internal channel or phone number.'
      : riskScore >= 25
      ? 'Review sender headers and hover/inspect destination links manually before replying.'
      : 'No strong phishing indicators detected. Remain cautious if raw authentication headers were not provided.';

  return {
    result: {
      classification,
      threatCategory,
      authenticityAssessment,
      subject,
      senderAddress,
      displayName,
      recipient,
      body,
      rawHeaders,
      headerAuth,
      senderBrandMismatch,
      becIndicators,
      templateSimilarityScore,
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
