import type { EvidenceItem, UrlAnalysisResult, UrlBrandMatch, UrlTokenHighlight } from '../../src/types/sentinel.ts';

export interface BrandDefinition {
  name: string;
  officialDomains: string[];
  keywords: string[];
  sector: string;
}

export const KNOWN_BRANDS: BrandDefinition[] = [
  {
    name: 'Northstar Bank',
    officialDomains: ['northstarbank.com', 'northstar-online.com'],
    keywords: ['northstar', 'northstarbank', 'nsbank'],
    sector: 'Banking',
  },
  {
    name: 'ApexCorp IT',
    officialDomains: ['apexcorp.com', 'apex-corp.io'],
    keywords: ['apexcorp', 'apex-it', 'apexportal'],
    sector: 'Enterprise',
  },
  {
    name: 'PayPal',
    officialDomains: ['paypal.com'],
    keywords: ['paypal', 'paypa1', 'pypal'],
    sector: 'Payments',
  },
  {
    name: 'Microsoft',
    officialDomains: ['microsoft.com', 'office.com', 'live.com', 'microsoftonline.com'],
    keywords: ['microsoft', 'office365', 'outlook', 'onedrive', 'sharepoint', 'msft'],
    sector: 'Cloud / Enterprise',
  },
  {
    name: 'Google',
    officialDomains: ['google.com', 'accounts.google.com'],
    keywords: ['google', 'gmail', 'gsuite', 'googledrive'],
    sector: 'Cloud / Identity',
  },
  {
    name: 'Apple',
    officialDomains: ['apple.com', 'icloud.com'],
    keywords: ['apple', 'icloud', 'appleid'],
    sector: 'Consumer Tech',
  },
  {
    name: 'Amazon',
    officialDomains: ['amazon.com', 'aws.amazon.com'],
    keywords: ['amazon', 'prime', 'amzn'],
    sector: 'E-Commerce / Cloud',
  },
  {
    name: 'DHL Express',
    officialDomains: ['dhl.com'],
    keywords: ['dhl', 'dhlexpress'],
    sector: 'Logistics',
  },
  {
    name: 'FedEx',
    officialDomains: ['fedex.com'],
    keywords: ['fedex'],
    sector: 'Logistics',
  },
  {
    name: 'Chase Bank',
    officialDomains: ['chase.com'],
    keywords: ['chase', 'chasebank'],
    sector: 'Banking',
  },
  {
    name: 'HDFC Bank',
    officialDomains: ['hdfcbank.com'],
    keywords: ['hdfc', 'hdfcbank'],
    sector: 'Banking',
  },
  {
    name: 'IRS / Tax Portal',
    officialDomains: ['irs.gov'],
    keywords: ['irs', 'taxrefund', 'taxportal'],
    sector: 'Government',
  },
  {
    name: 'DocuSign',
    officialDomains: ['docusign.com', 'docusign.net'],
    keywords: ['docusign', 'docusgn'],
    sector: 'Enterprise',
  },
];

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly',
  'rb.gy',
  'shorturl.at',
  'tiny.cc',
  'cutt.ly',
  's.id',
]);

const HIGH_RISK_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'link',
  'zip',
  'mov',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'rest',
  'support',
  'info',
  'online',
  'site',
  'security',
  'verify',
  'account',
  'live',
  'icu',
  'buzz',
  'work',
  'monster',
]);

const SUSPICIOUS_PATH_OR_QUERY_TERMS = [
  'login',
  'signin',
  'verify',
  'verification',
  'secure',
  'account',
  'update',
  'password',
  'passwd',
  'otp',
  'token',
  'auth',
  'confirm',
  'banking',
  'kyc',
  'suspend',
  'unlock',
  'session',
  'redirect',
  'next',
  'return_url',
  'sso',
  'mfa',
  'wallet',
  'invoice',
  'payment',
];

const CONFUSABLE_MAP: Record<string, string> = {
  '\u0430': 'a', // Cyrillic a
  '\u0435': 'e', // Cyrillic e
  '\u043E': 'o', // Cyrillic o
  '\u0440': 'p', // Cyrillic p
  '\u0441': 'c', // Cyrillic c
  '\u0443': 'y', // Cyrillic y
  '\u0445': 'x', // Cyrillic x
  '\u0456': 'i', // Cyrillic i
  '\u03B1': 'a', // Greek alpha
  '\u03BF': 'o', // Greek omicron
  '\u03C1': 'p', // Greek rho
  '\u03BD': 'v', // Greek nu
};

function normalizeHomoglyphs(input: string): { normalized: string; found: string[] } {
  const found = new Set<string>();
  let normalized = '';
  for (const ch of input) {
    if (CONFUSABLE_MAP[ch]) {
      found.add(ch);
      normalized += CONFUSABLE_MAP[ch];
    } else if (ch.charCodeAt(0) > 127) {
      found.add(ch);
      normalized += ch;
    } else {
      normalized += ch;
    }
  }
  return { normalized, found: Array.from(found) };
}

function normalizeLeet(input: string): string {
  return input
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function similarityRatio(a: string, b: string): number {
  if (!a || !b) return 0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

export function extractRegisteredDomain(hostname: string): { registered: string; subdomains: string[]; tld: string } {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  if (!clean) return { registered: '', subdomains: [], tld: '' };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(':')) {
    return { registered: clean, subdomains: [], tld: '' };
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) {
    return { registered: clean, subdomains: [], tld: parts[parts.length - 1] || '' };
  }
  const multiPartTlds = new Set(['co.uk', 'gov.uk', 'ac.uk', 'co.in', 'com.au', 'co.jp', 'com.br', 'org.uk']);
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return {
      registered: parts.slice(-3).join('.'),
      subdomains: parts.slice(0, -3),
      tld: lastTwo,
    };
  }
  return {
    registered: parts.slice(-2).join('.'),
    subdomains: parts.slice(0, -2),
    tld: parts[parts.length - 1],
  };
}

export function detectBrandImpersonation(hostname: string, registeredDomain: string, path: string): UrlBrandMatch | null {
  const cleanHost = hostname.toLowerCase();
  const cleanReg = registeredDomain.toLowerCase();

  // Check if it's genuinely an official domain first
  for (const brand of KNOWN_BRANDS) {
    for (const official of brand.officialDomains) {
      if (cleanReg === official || cleanHost === official || cleanHost.endsWith(`.${official}`)) {
        return null;
      }
    }
  }

  const regBase = cleanReg.split('.')[0] || '';
  const { normalized: homoglyphFree } = normalizeHomoglyphs(cleanHost);
  const leetHost = normalizeLeet(homoglyphFree);
  const leetBase = normalizeLeet(regBase.replace(/-/g, ''));
  const combinedPath = path.toLowerCase();

  let best: UrlBrandMatch | null = null;

  for (const brand of KNOWN_BRANDS) {
    for (const official of brand.officialDomains) {
      const officialBase = official.split('.')[0];
      const rawSim = similarityRatio(regBase.replace(/-/g, ''), officialBase);
      const leetSim = similarityRatio(leetBase, officialBase);
      const bestSim = Math.max(rawSim, leetSim);

      // Subdomain/domain keyword spoofing (e.g., northstarbank.com.verify-login.xyz or northstar-secure-alerts.info)
      const hasBrandInSubdomain =
        cleanHost.includes(officialBase) && cleanReg !== official;
      const hasBrandKeyword = brand.keywords.some((kw) => leetHost.includes(kw));
      const hasBrandInPath = brand.keywords.some((kw) => kw.length >= 5 && combinedPath.includes(kw));

      if (bestSim >= 0.72 && regBase !== officialBase) {
        const candidate: UrlBrandMatch = {
          brand: brand.name,
          officialDomain: official,
          similarity: Math.round(bestSim * 100) / 100,
          method: leetSim > rawSim ? 'homoglyph/character-substitution similarity' : 'Levenshtein domain similarity',
          reason: `Domain root "${regBase}" closely resembles official "${official}" (${Math.round(bestSim * 100)}% similarity).`,
        };
        if (!best || candidate.similarity > best.similarity) best = candidate;
      } else if (hasBrandInSubdomain || hasBrandKeyword) {
        const sim = hasBrandInSubdomain ? 0.91 : 0.82;
        const candidate: UrlBrandMatch = {
          brand: brand.name,
          officialDomain: official,
          similarity: sim,
          method: 'brand keyword placement analysis',
          reason: hasBrandInSubdomain
            ? `Hostname embeds "${officialBase}" outside official registered domain "${official}" (registered domain is "${cleanReg}").`
            : `Domain contains brand keyword associated with ${brand.name} while registered under unofficial "${cleanReg}".`,
        };
        if (!best || candidate.similarity > best.similarity) best = candidate;
      } else if (hasBrandInPath && (cleanHost.includes('login') || cleanHost.includes('secure') || cleanHost.includes('verify') || cleanHost.includes('auth'))) {
        const candidate: UrlBrandMatch = {
          brand: brand.name,
          officialDomain: official,
          similarity: 0.68,
          method: 'path-brand credential lure correlation',
          reason: `Path references ${brand.name} on an unrelated domain "${cleanReg}" using authentication terminology.`,
        };
        if (!best || candidate.similarity > best.similarity) best = candidate;
      }
    }
  }

  return best;
}

export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const regex = /(?:https?:\/\/|www\.)[^\s<>"')\]}]+|(?:[a-zA-Z0-9-]+\.)+(?:com|net|org|io|xyz|top|click|info|site|online|link|tk|ml|ga|cf|gq|co|gov|edu|support|live|icu|biz|me|ly|at|cc|ru|cn|uk|in)(?:\/[^\s<>"')\]}]*)?/gi;
  const matches = text.match(regex) || [];
  const cleaned = matches
    .map((m) => m.replace(/[.,;:!?]+$/, ''))
    .filter((m) => {
      // Avoid matching plain email addresses as URLs
      const idx = text.indexOf(m);
      if (idx > 0 && text[idx - 1] === '@') return false;
      if (m.includes('@') && !m.startsWith('http')) return false;
      return m.length >= 6 && m.includes('.');
    });
  return Array.from(new Set(cleaned)).slice(0, 12);
}

export function analyzeUrl(rawInput: string): { result: UrlAnalysisResult; evidence: EvidenceItem[] } {
  const trimmed = (rawInput || '').trim();
  const evidence: EvidenceItem[] = [];
  const flags: string[] = [];
  const tokenHighlights: UrlTokenHighlight[] = [];

  if (!trimmed) {
    return {
      result: {
        rawUrl: '',
        normalizedUrl: '',
        parsedValid: false,
        protocol: '',
        hostname: '',
        registeredDomain: '',
        subdomains: [],
        subdomainDepth: 0,
        tld: '',
        port: null,
        path: '',
        query: '',
        hasIpAddress: false,
        hasPunycode: false,
        hasHomoglyphs: false,
        homoglyphChars: [],
        isShortener: false,
        hasEmbeddedCredentials: false,
        hasUnusualEncoding: false,
        usesSuspiciousPort: false,
        usesHttps: false,
        suspiciousQueryKeys: [],
        brandMatch: null,
        riskScore: 0,
        confidence: 10,
        tokenHighlights: [],
        flags: ['Empty URL input'],
        reputationStatus: 'unavailable_external_feed',
        reputationNote: 'External reputation feeds are not configured in this local environment.',
        recommendedAction: 'Provide a valid URL to inspect its structure safely.',
      },
      evidence,
    };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `http://${candidate}`;
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(candidate);
  } catch {
    parsed = null;
  }

  if (!parsed || !parsed.hostname) {
    evidence.push({
      id: 'url-malformed',
      title: 'Malformed URL syntax',
      category: 'url',
      severity: 'moderate',
      weight: 18,
      detected: trimmed.slice(0, 120),
      location: 'Raw URL input',
      whyItMatters: 'Attackers sometimes craft malformed URLs to confuse parsers or mask destination hosts.',
      impact: 'Added moderate structural uncertainty to assessment.',
    });
    return {
      result: {
        rawUrl: trimmed,
        normalizedUrl: candidate,
        parsedValid: false,
        protocol: 'unknown',
        hostname: '',
        registeredDomain: '',
        subdomains: [],
        subdomainDepth: 0,
        tld: '',
        port: null,
        path: '',
        query: '',
        hasIpAddress: false,
        hasPunycode: false,
        hasHomoglyphs: false,
        homoglyphChars: [],
        isShortener: false,
        hasEmbeddedCredentials: false,
        hasUnusualEncoding: false,
        usesSuspiciousPort: false,
        usesHttps: false,
        suspiciousQueryKeys: [],
        brandMatch: null,
        riskScore: 32,
        confidence: 35,
        tokenHighlights: [{ segment: trimmed, role: 'domain', suspicious: true, note: 'Unparseable URL syntax' }],
        flags: ['Malformed URL structure'],
        reputationStatus: 'unavailable_external_feed',
        reputationNote: 'External threat reputation feeds are not connected; analysis is strictly structural.',
        recommendedAction: 'Do not visit this link. Verify the source through an official channel.',
      },
      evidence,
    };
  }

  // Safely decode hostname check without executing or fetching anything
  const rawHost = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '').split('/')[0].split('?')[0].split('#')[0];
  const hostAfterAt = rawHost.includes('@') ? rawHost.split('@').pop() || parsed.hostname : rawHost;
  const hostOnlyRaw = hostAfterAt.split(':')[0];

  const hostname = parsed.hostname.toLowerCase();
  const protocol = parsed.protocol;
  const usesHttps = protocol === 'https:';
  const port = parsed.port || null;
  const path = parsed.pathname || '/';
  const query = parsed.search || '';
  const { registered, subdomains, tld } = extractRegisteredDomain(hostname);
  const subdomainDepth = subdomains.length;

  const hasIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || (hostname.startsWith('[') && hostname.endsWith(']'));
  const hasPunycode = hostname.includes('xn--') || hostOnlyRaw.toLowerCase().includes('xn--');
  const homoglyphCheck = normalizeHomoglyphs(hostOnlyRaw);
  const hasHomoglyphs = homoglyphCheck.found.length > 0;
  const isShortener = URL_SHORTENERS.has(hostname) || URL_SHORTENERS.has(registered);
  const hasEmbeddedCredentials = Boolean(parsed.username || parsed.password || rawHost.includes('@'));
  const percentMatches = trimmed.match(/%[0-9A-Fa-f]{2}/g) || [];
  const hasUnusualEncoding = percentMatches.length >= 3 || /%25[0-9A-Fa-f]{2}/i.test(trimmed);
  const usesSuspiciousPort = Boolean(port && !['80', '443'].includes(port));

  const suspiciousQueryKeys: string[] = [];
  parsed.searchParams.forEach((_val, key) => {
    const lk = key.toLowerCase();
    if (SUSPICIOUS_PATH_OR_QUERY_TERMS.some((t) => lk.includes(t))) {
      suspiciousQueryKeys.push(key);
    }
  });
  const pathLower = path.toLowerCase();
  const suspiciousPathHits = SUSPICIOUS_PATH_OR_QUERY_TERMS.filter((t) => pathLower.includes(t));

  const brandMatch = detectBrandImpersonation(hostname, registered, path);

  // Build structural token highlights
  tokenHighlights.push({
    segment: `${protocol}//`,
    role: 'protocol',
    suspicious: !usesHttps,
    note: !usesHttps ? 'Unencrypted HTTP transport' : 'HTTPS encrypts transit only; it does not verify site legitimacy.',
  });
  if (hasEmbeddedCredentials) {
    tokenHighlights.push({
      segment: `${parsed.username || 'user'}${parsed.password ? `:${parsed.password}` : ''}@`,
      role: 'credentials',
      suspicious: true,
      note: 'Embedded @ credential syntax often masks the real destination host.',
    });
  }
  if (subdomains.length > 0) {
    tokenHighlights.push({
      segment: `${subdomains.join('.')}.`,
      role: 'subdomain',
      suspicious: subdomainDepth >= 3 || Boolean(brandMatch && subdomains.some((s) => s.length >= 4)),
      note: subdomainDepth >= 3 ? `Excessive subdomain depth (${subdomainDepth} levels).` : undefined,
    });
  }
  const domainWithoutTld = tld && registered.endsWith(`.${tld}`) ? registered.slice(0, -(tld.length + 1)) : registered;
  tokenHighlights.push({
    segment: domainWithoutTld,
    role: 'domain',
    suspicious: Boolean(brandMatch || hasIpAddress || hasPunycode || hasHomoglyphs),
    note: brandMatch ? brandMatch.reason : hasIpAddress ? 'Direct IP address used instead of registered domain.' : undefined,
  });
  if (tld) {
    tokenHighlights.push({
      segment: `.${tld}`,
      role: 'tld',
      suspicious: HIGH_RISK_TLDS.has(tld),
      note: HIGH_RISK_TLDS.has(tld) ? `Top-level domain .${tld} is frequently abused in transient phishing infrastructure.` : undefined,
    });
  }
  if (port) {
    tokenHighlights.push({
      segment: `:${port}`,
      role: 'port',
      suspicious: usesSuspiciousPort,
      note: usesSuspiciousPort ? `Non-standard HTTP port ${port}.` : undefined,
    });
  }
  if (path && path !== '/') {
    tokenHighlights.push({
      segment: path,
      role: 'path',
      suspicious: suspiciousPathHits.length > 0,
      note: suspiciousPathHits.length > 0 ? `Sensitive action keywords in path: ${suspiciousPathHits.join(', ')}.` : undefined,
    });
  }
  if (query) {
    tokenHighlights.push({
      segment: query,
      role: 'query',
      suspicious: suspiciousQueryKeys.length > 0 || hasUnusualEncoding,
      note: suspiciousQueryKeys.length > 0 ? `Suspicious query parameters: ${suspiciousQueryKeys.join(', ')}.` : undefined,
    });
  }

  let score = 0;
  let signalCount = 0;

  if (protocol !== 'http:' && protocol !== 'https:') {
    score += 35;
    signalCount++;
    flags.push(`Non-web URL scheme (${protocol})`);
    evidence.push({
      id: 'url-nonstandard-scheme',
      title: 'Non-standard URL scheme',
      category: 'url',
      severity: 'high',
      weight: 35,
      detected: protocol,
      location: 'URL protocol',
      whyItMatters: 'Schemes such as javascript:, data:, or custom handlers can trigger unexpected local actions.',
      impact: 'Substantially elevated risk score.',
    });
  }

  if (hasEmbeddedCredentials) {
    score += 34;
    signalCount++;
    flags.push('Embedded credentials (@ obfuscation)');
    evidence.push({
      id: 'url-embedded-creds',
      title: 'Embedded credential authority trick (@)',
      category: 'url',
      severity: 'critical',
      weight: 34,
      detected: rawHost.slice(0, 80),
      location: 'URL authority segment',
      whyItMatters: 'Everything before "@" is treated as a username; attackers use it to make fake links look like trusted brands.',
      impact: 'Strongly indicates deliberate destination deception.',
    });
  }

  if (brandMatch) {
    const brandWeight = brandMatch.similarity >= 0.85 ? 36 : 26;
    score += brandWeight;
    signalCount++;
    flags.push(`Potential impersonation of ${brandMatch.brand}`);
    evidence.push({
      id: 'url-brand-spoof',
      title: `Possible ${brandMatch.brand} brand impersonation`,
      category: 'impersonation',
      severity: brandMatch.similarity >= 0.85 ? 'critical' : 'high',
      weight: brandWeight,
      detected: registered,
      location: 'Hostname / registered domain',
      whyItMatters: `${brandMatch.reason} Detected via ${brandMatch.method}.`,
      impact: 'Major indicator of phishing or lookalike spoofing.',
    });
  }

  if (hasPunycode || hasHomoglyphs) {
    score += 32;
    signalCount++;
    flags.push(hasPunycode ? 'Punycode (IDN) encoded domain' : 'Unicode homoglyph characters detected');
    evidence.push({
      id: 'url-homoglyph',
      title: hasPunycode ? 'Punycode internationalized domain' : 'Homoglyph / confusable characters',
      category: 'impersonation',
      severity: 'critical',
      weight: 32,
      detected: hostname,
      location: 'Hostname',
      whyItMatters: 'Lookalike characters from non-Latin scripts allow domains to visually mimic trusted organizations.',
      impact: 'Flagged as high-confidence spoofing technique.',
    });
  }

  if (hasIpAddress) {
    score += 28;
    signalCount++;
    flags.push('Raw IP address host');
    evidence.push({
      id: 'url-ip-host',
      title: 'Direct IP address instead of domain name',
      category: 'url',
      severity: 'high',
      weight: 28,
      detected: hostname,
      location: 'Hostname',
      whyItMatters: 'Legitimate consumer portals rarely direct users to raw IP addresses; phishing kits commonly use transient IPs.',
      impact: 'Increased structural risk score.',
    });
  }

  if (subdomainDepth >= 3) {
    score += 18;
    signalCount++;
    flags.push(`Excessive subdomain depth (${subdomainDepth})`);
    evidence.push({
      id: 'url-subdomain-depth',
      title: 'Deep subdomain nesting',
      category: 'url',
      severity: 'moderate',
      weight: 18,
      detected: subdomains.join('.'),
      location: 'Subdomain prefix',
      whyItMatters: 'Deep subdomains push the actual registered domain off-screen on mobile devices.',
      impact: 'Raised deceptive-structure risk.',
    });
  } else if (subdomainDepth === 2 && brandMatch) {
    score += 10;
    flags.push('Multi-level subdomain paired with brand terms');
  }

  if (isShortener) {
    score += 16;
    signalCount++;
    flags.push(`URL shortener (${registered})`);
    evidence.push({
      id: 'url-shortener',
      title: 'Shortened redirect URL obscures destination',
      category: 'url',
      severity: 'moderate',
      weight: 16,
      detected: registered,
      location: 'Registered domain',
      whyItMatters: 'Shorteners hide the final landing domain until followed. Sentinel AI does not automatically expand or visit shortened links.',
      impact: 'Added moderate risk due to unverified destination.',
    });
  }

  if (HIGH_RISK_TLDS.has(tld)) {
    score += 12;
    signalCount++;
    flags.push(`High-abuse TLD (.${tld})`);
    evidence.push({
      id: 'url-tld',
      title: `Elevated-risk top-level domain (.${tld})`,
      category: 'url',
      severity: 'low',
      weight: 12,
      detected: `.${tld}`,
      location: 'Domain suffix',
      whyItMatters: 'Low-cost, loosely policed TLDs are disproportionately used in short-lived phishing campaigns.',
      impact: 'Contributed minor risk weight; not conclusive on its own.',
    });
  }

  if (usesSuspiciousPort) {
    score += 18;
    signalCount++;
    flags.push(`Non-standard port (:${port})`);
    evidence.push({
      id: 'url-port',
      title: `Non-standard network port (:${port})`,
      category: 'url',
      severity: 'moderate',
      weight: 18,
      detected: `:${port}`,
      location: 'URL port',
      whyItMatters: 'Standard web portals operate on ports 80 or 443. Custom ports may indicate ad-hoc hosting or phishing servers.',
      impact: 'Added moderate structural anomaly score.',
    });
  }

  if (suspiciousPathHits.length > 0 && (brandMatch || HIGH_RISK_TLDS.has(tld) || hasIpAddress || subdomainDepth >= 2 || isShortener)) {
    score += 16;
    signalCount++;
    flags.push(`Credential/action path keywords (${suspiciousPathHits.slice(0, 3).join(', ')})`);
    evidence.push({
      id: 'url-path-keywords',
      title: 'Sensitive authentication keywords in URL path',
      category: 'credentials',
      severity: 'moderate',
      weight: 16,
      detected: path,
      location: 'URL path',
      whyItMatters: 'Authentication or verification terms paired with suspicious domain traits indicate a likely credential-harvesting lure.',
      impact: 'Corroborated suspicious domain structure.',
    });
  }

  if (suspiciousQueryKeys.length > 0) {
    score += 10;
    signalCount++;
    flags.push(`Sensitive query parameters (${suspiciousQueryKeys.slice(0, 3).join(', ')})`);
    evidence.push({
      id: 'url-query-keys',
      title: 'Suspicious query parameters',
      category: 'url',
      severity: 'low',
      weight: 10,
      detected: suspiciousQueryKeys.join(', '),
      location: 'URL query string',
      whyItMatters: 'Parameters referencing redirect targets, tokens, or logins can facilitate phishing redirects or session lures.',
      impact: 'Minor increase in structural risk.',
    });
  }

  if (hasUnusualEncoding) {
    score += 15;
    signalCount++;
    flags.push('Heavy/nested URL percent-encoding');
    evidence.push({
      id: 'url-encoding',
      title: 'Unusual URL encoding density',
      category: 'url',
      severity: 'moderate',
      weight: 15,
      detected: percentMatches.slice(0, 6).join(' '),
      location: 'URL path/query',
      whyItMatters: 'Excessive or double encoding is often used to evade simple keyword filters and disguise redirects.',
      impact: 'Added obfuscation risk weight.',
    });
  }

  if (!usesHttps && protocol === 'http:') {
    score += 8;
    signalCount++;
    flags.push('Unencrypted HTTP protocol');
    evidence.push({
      id: 'url-http',
      title: 'Unencrypted HTTP connection',
      category: 'url',
      severity: 'low',
      weight: 8,
      detected: 'http://',
      location: 'Protocol',
      whyItMatters: 'HTTP lacks transport encryption; credentials entered over HTTP can be intercepted.',
      impact: 'Minor risk contribution. Note: HTTPS alone never proves legitimacy.',
    });
  }

  // Note legitimate official domain match cleanly
  const isOfficialBrand = KNOWN_BRANDS.some((b) =>
    b.officialDomains.some((d) => registered === d || hostname === d || hostname.endsWith(`.${d}`))
  );
  if (isOfficialBrand && !hasEmbeddedCredentials && !hasUnusualEncoding && !usesSuspiciousPort) {
    evidence.push({
      id: 'url-official-domain',
      title: 'Matches known official brand domain',
      category: 'benign_context',
      severity: 'info',
      weight: -15,
      detected: registered,
      location: 'Registered domain',
      whyItMatters: 'Registered domain matches a curated official organization domain with no authority obfuscation.',
      impact: 'Reduced overall URL risk score.',
    });
    score = Math.max(4, score - 15);
  }

  // Hyphen density inside domain root
  const hyphens = (domainWithoutTld.match(/-/g) || []).length;
  if (hyphens >= 2 && !isOfficialBrand) {
    score += 10;
    flags.push(`Multiple hyphens in registered domain (${hyphens})`);
  }

  const finalRisk = Math.max(0, Math.min(100, Math.round(score)));
  const confidence = Math.min(
    94,
    Math.max(45, 56 + signalCount * 8 + (brandMatch ? 10 : 0) + (isOfficialBrand ? 12 : 0))
  );

  const recommendedAction =
    finalRisk >= 75
      ? 'Do NOT open or enter credentials. Block the domain at secure web gateways and notify affected users.'
      : finalRisk >= 50
      ? 'Treat as suspicious. Verify the target domain independently via bookmarks or official support channels.'
      : finalRisk >= 25
      ? 'Exercise caution before clicking; confirm the sender identity and avoid submitting sensitive data.'
      : 'No strong structural deception indicators found. Note that live external reputation checks are not connected.';

  return {
    result: {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      parsedValid: true,
      protocol,
      hostname,
      registeredDomain: registered,
      subdomains,
      subdomainDepth,
      tld,
      port,
      path,
      query,
      hasIpAddress,
      hasPunycode,
      hasHomoglyphs,
      homoglyphChars: homoglyphCheck.found,
      isShortener,
      hasEmbeddedCredentials,
      hasUnusualEncoding,
      usesSuspiciousPort,
      usesHttps,
      suspiciousQueryKeys,
      brandMatch,
      riskScore: finalRisk,
      confidence,
      tokenHighlights,
      flags,
      reputationStatus: 'unavailable_external_feed',
      reputationNote:
        'External threat reputation lookups (e.g., VirusTotal, PhishTank API) are not configured. Score reflects local static structural analysis only.',
      recommendedAction,
    },
    evidence,
  };
}
