import type {
  CampaignRecord,
  ChannelType,
  CorrelationGraph,
  CorrelationGraphEdge,
  CorrelationGraphNode,
  InvestigationRecord,
} from '../../src/types/sentinel.ts';
import { computeFingerprintMatches, riskScoreToLevel } from './riskAndFingerprint.ts';

function slug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

/**
 * Recomputes all cross-channel correlations, fingerprint matches, suspected campaigns,
 * and the interactive intelligence graph strictly from actual investigation evidence.
 * No relationship is ever fabricated.
 */
export function buildIntelligenceNetwork(investigations: InvestigationRecord[]): {
  updatedInvestigations: InvestigationRecord[];
  campaigns: CampaignRecord[];
  graph: CorrelationGraph;
} {
  // Clone minimally so we can update correlation refs cleanly
  const recs = investigations.map((inv) => ({
    ...inv,
    correlatedInvestigationIds: [] as string[],
    campaignId: null as string | null,
    fingerprintMatches: [] as InvestigationRecord['fingerprintMatches'],
  }));

  // 1. Pairwise correlation scoring grounded strictly in real evidence
  interface PairLink {
    a: InvestigationRecord;
    b: InvestigationRecord;
    reasons: string[];
    edgeTypes: CorrelationGraphEdge['type'][];
    strength: number;
  }

  const pairLinks: PairLink[] = [];
  const adj = new Map<string, Set<string>>();
  for (const r of recs) adj.set(r.id, new Set());

  for (let i = 0; i < recs.length; i++) {
    for (let j = i + 1; j < recs.length; j++) {
      const a = recs[i];
      const b = recs[j];
      const reasons: string[] = [];
      const edgeTypes: CorrelationGraphEdge['type'][] = [];
      let strength = 0;

      const sharedDomains = a.extractedDomains.filter((d) => b.extractedDomains.includes(d));
      const sharedBrands = a.impersonatedBrands.filter((br) => b.impersonatedBrands.includes(br));
      const sharedSenders = a.senderIdentities.filter((s) => s.length > 3 && b.senderIdentities.includes(s));
      const sharedTactics = a.fingerprint.tactics.filter((t) => b.fingerprint.tactics.includes(t));

      // Only link low-risk items if they literally share a suspicious domain (e.g. standalone URL analysis)
      const eitherThreat = a.riskScore >= 25 || b.riskScore >= 25;

      if (sharedDomains.length > 0 && eitherThreat) {
        strength += 0.55;
        reasons.push(`Shared domain: ${sharedDomains.join(', ')}`);
        edgeTypes.push('shares_domain');
      }
      if (sharedSenders.length > 0 && eitherThreat) {
        strength += 0.45;
        reasons.push(`Shared sender identity: ${sharedSenders.join(', ')}`);
        edgeTypes.push('related_sender');
      }
      if (sharedBrands.length > 0 && a.riskScore >= 35 && b.riskScore >= 35) {
        strength += 0.3;
        reasons.push(`Both exhibit suspicious impersonation indicators targeting ${sharedBrands.join(', ')}`);
        edgeTypes.push('impersonates_brand');
      }
      if (sharedTactics.length >= 2 && a.riskScore >= 40 && b.riskScore >= 40) {
        strength += Math.min(0.28, sharedTactics.length * 0.1);
        reasons.push(`Recurring social engineering tactics: ${sharedTactics.join(', ')}`);
        edgeTypes.push('common_pattern');
      }

      if (reasons.length > 0 && strength >= 0.3) {
        pairLinks.push({
          a,
          b,
          reasons,
          edgeTypes,
          strength: Math.min(1, Math.round(strength * 100) / 100),
        });
        a.correlatedInvestigationIds.push(b.id);
        b.correlatedInvestigationIds.push(a.id);

        // Strong campaign clustering threshold: shared domain, shared sender, or same impersonated brand + shared tactics
        const campaignWorthy =
          sharedDomains.length > 0 ||
          sharedSenders.length > 0 ||
          (sharedBrands.length > 0 && sharedTactics.length >= 1 && a.riskScore >= 45 && b.riskScore >= 45);
        if (campaignWorthy) {
          adj.get(a.id)?.add(b.id);
          adj.get(b.id)?.add(a.id);
        }
      }
    }
  }

  // 2. Compute Digital Deception Fingerprint matches
  for (const r of recs) {
    r.fingerprintMatches = computeFingerprintMatches(r, recs);
  }

  // 3. Connected-component Campaign Clustering
  const visited = new Set<string>();
  const campaigns: CampaignRecord[] = [];
  let campaignIdx = 1;

  for (const r of recs) {
    if (visited.has(r.id) || r.riskScore < 35) continue;
    const neighbors = adj.get(r.id);
    if (!neighbors || neighbors.size === 0) continue;

    // BFS to form cluster
    const queue = [r.id];
    const clusterIds: string[] = [];
    visited.add(r.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      clusterIds.push(curr);
      const currRec = recs.find((x) => x.id === curr);
      if (!currRec) continue;
      for (const nxt of adj.get(curr) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    if (clusterIds.length < 2) continue;

    const clusterRecs = clusterIds
      .map((id) => recs.find((x) => x.id === id)!)
      .filter(Boolean)
      .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());

    const domainCounts = new Map<string, number>();
    const brandCounts = new Map<string, number>();
    const tacticCounts = new Map<string, number>();
    const channels = new Set<ChannelType>();

    for (const cr of clusterRecs) {
      channels.add(cr.channel);
      cr.extractedDomains.forEach((d) => domainCounts.set(d, (domainCounts.get(d) || 0) + 1));
      cr.impersonatedBrands.forEach((b) => brandCounts.set(b, (brandCounts.get(b) || 0) + 1));
      cr.fingerprint.tactics.forEach((t) => tacticCounts.set(t, (tacticCounts.get(t) || 0) + 1));
    }

    const sharedDomains = Array.from(domainCounts.entries())
      .filter(([, c]) => c >= 2)
      .map(([d]) => d);
    const sharedBrands = Array.from(brandCounts.entries())
      .filter(([, c]) => c >= 2)
      .map(([b]) => b);
    const topTactics = Array.from(tacticCounts.entries())
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t);

    const avgRisk = Math.round(clusterRecs.reduce((s, x) => s + x.riskScore, 0) / clusterRecs.length);
    const maxRisk = Math.max(...clusterRecs.map((x) => x.riskScore));
    const campaignScore = Math.min(100, Math.round(avgRisk * 0.6 + maxRisk * 0.4));

    const campaignId = `CMP-${String(campaignIdx).padStart(3, '0')}`;
    campaignIdx++;

    const primaryBrand = sharedBrands[0];
    const primaryDomain = sharedDomains[0];
    const name = primaryBrand
      ? `Suspected ${primaryBrand} Multi-Channel Campaign`
      : primaryDomain
      ? `Coordinated Cluster — ${primaryDomain}`
      : `Related Deception Pattern #${campaignIdx - 1}`;

    const commonIndicators: string[] = [
      ...sharedDomains.map((d) => `Shared domain: ${d}`),
      ...sharedBrands.map((b) => `Targeted brand: ${b}`),
      ...topTactics.slice(0, 3).map((t) => `Recurring tactic: ${t}`),
    ];

    const assocConfidence = Math.min(
      95,
      Math.max(
        52,
        45 +
          sharedDomains.length * 22 +
          sharedBrands.length * 14 +
          topTactics.length * 7 +
          (channels.size >= 2 ? 8 : 0)
      )
    );

    const reasonsList: string[] = [];
    if (sharedDomains.length > 0) reasonsList.push(`shared domain infrastructure (${sharedDomains.join(', ')})`);
    if (sharedBrands.length > 0) reasonsList.push(`impersonation of ${sharedBrands.join(', ')}`);
    if (topTactics.length > 0) reasonsList.push(`overlapping tactics (${topTactics.slice(0, 2).join(', ')})`);

    const campaign: CampaignRecord = {
      id: campaignId,
      name,
      threatCategory: clusterRecs[0].threatCategory,
      riskLevel: riskScoreToLevel(campaignScore),
      riskScore: campaignScore,
      associationConfidence: assocConfidence,
      investigationIds: clusterRecs.map((x) => x.id),
      channels: Array.from(channels),
      commonIndicators: commonIndicators.length > 0 ? commonIndicators : ['Correlated behavioral indicators'],
      sharedDomains,
      impersonatedBrands: sharedBrands,
      firstObserved: clusterRecs[0].submittedAt,
      lastObserved: clusterRecs[clusterRecs.length - 1].submittedAt,
      groupingExplanation: `Grouped ${clusterRecs.length} investigation(s) across ${channels.size} channel(s) based on ${reasonsList.join(' and ')}.`,
      attributionNote:
        'Clustering reflects observed indicator overlap only. SENTINEL AI does not attribute real-world threat actors without external corroborated intelligence.',
      isDemo: clusterRecs.every((x) => x.isDemo),
    };

    campaigns.push(campaign);
    clusterRecs.forEach((cr) => {
      cr.campaignId = campaignId;
    });
  }

  // 4. Construct Interactive Intelligence Graph
  const nodesMap = new Map<string, CorrelationGraphNode>();
  const edges: CorrelationGraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addNode = (node: CorrelationGraphNode) => {
    if (!nodesMap.has(node.id)) nodesMap.set(node.id, node);
  };

  const addEdge = (edge: CorrelationGraphEdge) => {
    const key = `${edge.source}->${edge.target}:${edge.type}`;
    const revKey = `${edge.target}->${edge.source}:${edge.type}`;
    if (edgeKeys.has(key) || (edge.type === 'similar_content' && edgeKeys.has(revKey))) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  // Investigation nodes + derived entity nodes
  for (const r of recs) {
    const invNodeId = `inv:${r.id}`;
    addNode({
      id: invNodeId,
      type: r.channel,
      label: r.id,
      subtitle: r.title.slice(0, 34),
      riskLevel: r.riskLevel,
      riskScore: r.riskScore,
      investigationId: r.id,
      campaignId: r.campaignId || undefined,
      isDemo: r.isDemo,
      metadata: {
        channel: r.channel,
        classification: r.classification,
        riskScore: r.riskScore,
        confidence: r.confidence,
        submittedAt: r.submittedAt,
        isDemo: r.isDemo,
      },
    });

    // Domain nodes
    for (const domain of r.extractedDomains) {
      if (!domain) continue;
      const domId = `domain:${slug(domain)}`;
      const existingDom = nodesMap.get(domId);
      if (!existingDom) {
        addNode({
          id: domId,
          type: 'domain',
          label: domain,
          subtitle: 'Observed domain',
          riskLevel: r.riskLevel,
          riskScore: r.riskScore,
          metadata: { domain, observedInCount: 1 },
        });
      } else {
        existingDom.metadata.observedInCount = Number(existingDom.metadata.observedInCount || 1) + 1;
        if ((r.riskScore || 0) > (existingDom.riskScore || 0)) {
          existingDom.riskScore = r.riskScore;
          existingDom.riskLevel = r.riskLevel;
        }
      }
      addEdge({
        id: `e:${invNodeId}-${domId}`,
        source: invNodeId,
        target: domId,
        type: r.channel === 'url' ? 'shares_domain' : 'contains_url',
        label: r.channel === 'url' ? 'Resolves domain' : 'Contains URL domain',
        strength: 0.9,
        evidence: domain,
        explanation: `${r.id} (${r.channel.toUpperCase()}) references the domain "${domain}".`,
      });
    }

    // Impersonated Brand nodes (only attach if investigation has meaningful risk >= 25)
    if (r.riskScore >= 25) {
      for (const brand of r.impersonatedBrands) {
        const brandId = `brand:${slug(brand)}`;
        addNode({
          id: brandId,
          type: 'brand',
          label: brand,
          subtitle: 'Targeted brand',
          riskLevel: 'high',
          metadata: { brand },
        });
        addEdge({
          id: `e:${invNodeId}-${brandId}`,
          source: invNodeId,
          target: brandId,
          type: 'impersonates_brand',
          label: 'Impersonates brand',
          strength: 0.85,
          evidence: `Brand entity matched in ${r.channel} indicators`,
          explanation: `${r.id} exhibits suspicious signals referencing ${brand} without verified official origin.`,
        });
      }
    }

    // Sender identity nodes
    for (const sender of r.senderIdentities) {
      if (!sender || sender.length < 3) continue;
      const senderId = `sender:${slug(sender)}`;
      addNode({
        id: senderId,
        type: 'sender',
        label: sender.length > 26 ? `${sender.slice(0, 24)}…` : sender,
        subtitle: 'Sender identity',
        riskLevel: r.riskLevel,
        riskScore: r.riskScore,
        metadata: { sender },
      });
      addEdge({
        id: `e:${invNodeId}-${senderId}`,
        source: invNodeId,
        target: senderId,
        type: 'related_sender',
        label: 'Observed sender',
        strength: 0.8,
        evidence: sender,
        explanation: `${r.id} originated from sender identity "${sender}".`,
      });
    }

    // Campaign link
    if (r.campaignId) {
      const cmp = campaigns.find((c) => c.id === r.campaignId);
      const cmpNodeId = `campaign:${r.campaignId}`;
      if (cmp) {
        addNode({
          id: cmpNodeId,
          type: 'campaign',
          label: cmp.id,
          subtitle: cmp.name.slice(0, 28),
          riskLevel: cmp.riskLevel,
          riskScore: cmp.riskScore,
          campaignId: cmp.id,
          isDemo: cmp.isDemo,
          metadata: {
            name: cmp.name,
            investigations: cmp.investigationIds.length,
            confidence: cmp.associationConfidence,
          },
        });
        addEdge({
          id: `e:${cmpNodeId}-${invNodeId}`,
          source: cmpNodeId,
          target: invNodeId,
          type: 'same_campaign',
          label: 'Clustered member',
          strength: cmp.associationConfidence / 100,
          evidence: cmp.commonIndicators.join(' · '),
          explanation: cmp.groupingExplanation,
        });
      }
    }
  }

  // Pairwise similarity / cross-channel edges directly between investigations
  let crossChannelLinks = 0;
  for (const link of pairLinks) {
    if (link.a.channel !== link.b.channel) crossChannelLinks++;
    // Add direct link when fingerprint/tactic similarity or shared domain links two investigations
    if (link.edgeTypes.includes('shares_domain') || link.edgeTypes.includes('common_pattern')) {
      addEdge({
        id: `e:sim-${link.a.id}-${link.b.id}`,
        source: `inv:${link.a.id}`,
        target: `inv:${link.b.id}`,
        type: link.edgeTypes.includes('shares_domain') ? 'shares_domain' : 'similar_content',
        label: link.edgeTypes.includes('shares_domain') ? 'Shared domain' : 'Similar tactic pattern',
        strength: link.strength,
        evidence: link.reasons.join(' · '),
        explanation: `${link.a.id} (${link.a.channel.toUpperCase()}) and ${link.b.id} (${link.b.channel.toUpperCase()}) are linked by: ${link.reasons.join('; ')}.`,
      });
    }
  }

  const connectedInvestigations = recs.filter((r) => r.correlatedInvestigationIds.length > 0).length;

  return {
    updatedInvestigations: recs,
    campaigns,
    graph: {
      nodes: Array.from(nodesMap.values()),
      edges,
      summary: {
        totalNodes: nodesMap.size,
        totalEdges: edges.length,
        connectedInvestigations,
        crossChannelLinks,
      },
    },
  };
}
