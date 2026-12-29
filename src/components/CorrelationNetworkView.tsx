import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Layers, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  CorrelationGraph,
  CorrelationGraphNode,
  GraphNodeType,
  InvestigationRecord,
  RiskLevel,
} from '../types/sentinel';
import { RISK_META } from '../lib/formatters';
import { SeverityIndicator } from './ui/RiskPrimitives';

const NODE_STYLE: Record<GraphNodeType, { label: string; stroke: string; fill: string; shape: 'circle' | 'hex' | 'diamond' | 'rect' }> = {
  message: { label: 'Message', stroke: '#22D3EE', fill: '#0C202C', shape: 'circle' },
  email: { label: 'Email', stroke: '#38BDF8', fill: '#0D1E30', shape: 'circle' },
  url: { label: 'URL', stroke: '#F59E0B', fill: '#261B0A', shape: 'circle' },
  domain: { label: 'Domain', stroke: '#FB923C', fill: '#24160C', shape: 'diamond' },
  brand: { label: 'Brand', stroke: '#F43F5E', fill: '#2A0F18', shape: 'hex' },
  sender: { label: 'Sender', stroke: '#94A3B8', fill: '#151B26', shape: 'rect' },
  campaign: { label: 'Campaign', stroke: '#E11D48', fill: '#2E0B16', shape: 'hex' },
  ioc: { label: 'IOC', stroke: '#F43F5E', fill: '#2A0E17', shape: 'diamond' },
};

interface PositionedNode extends CorrelationGraphNode {
  x: number;
  y: number;
}

function computeLayout(nodes: CorrelationGraphNode[], edges: CorrelationGraph['edges']): Record<string, { x: number; y: number }> {
  const width = 980;
  const height = 600;
  const cx = width / 2;
  const cy = height / 2;
  const pos = new Map<string, { x: number; y: number; vx: number; vy: number }>();
  const ringOrder: GraphNodeType[] = ['campaign', 'brand', 'domain', 'message', 'email', 'url', 'sender', 'ioc'];

  nodes.forEach((n, idx) => {
    const ringIdx = ringOrder.indexOf(n.type);
    const radius = ringIdx === 0 ? 75 : ringIdx <= 2 ? 155 : ringIdx <= 5 ? 245 : 310;
    const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 + ringIdx * 0.55;
    pos.set(n.id, {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius * 0.72,
      vx: 0,
      vy: 0,
    });
  });

  const nodeIds = nodes.map((n) => n.id);
  for (let iter = 0; iter < 140; iter++) {
    for (let i = 0; i < nodeIds.length; i++) {
      const a = pos.get(nodeIds[i])!;
      for (let j = i + 1; j < nodeIds.length; j++) {
        const b = pos.get(nodeIds[j])!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = Math.max(950, dx * dx + dy * dy);
        const dist = Math.sqrt(distSq);
        const force = 5400 / distSq;
        a.vx -= (dx / dist) * force;
        a.vy -= (dy / dist) * force;
        b.vx += (dx / dist) * force;
        b.vy += (dy / dist) * force;
      }
    }

    for (const e of edges) {
      const a = pos.get(e.source);
      const b = pos.get(e.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const targetLen = e.type === 'same_campaign' ? 102 : e.type === 'shares_domain' ? 120 : 136;
      const f = (dist - targetLen) * 0.045 * (0.6 + e.strength * 0.6);
      a.vx += (dx / dist) * f;
      a.vy += (dy / dist) * f;
      b.vx -= (dx / dist) * f;
      b.vy -= (dy / dist) * f;
    }

    for (const id of nodeIds) {
      const p = pos.get(id)!;
      p.vx += (cx - p.x) * 0.008;
      p.vy += (cy - p.y) * 0.008;
      p.vx *= 0.82;
      p.vy *= 0.82;
      p.x = Math.max(72, Math.min(width - 72, p.x + p.vx));
      p.y = Math.max(58, Math.min(height - 58, p.y + p.vy));
    }
  }

  const out: Record<string, { x: number; y: number }> = {};
  pos.forEach((v, k) => (out[k] = { x: v.x, y: v.y }));
  return out;
}

export function CorrelationNetworkView({
  graph,
  investigations,
  onOpenReport,
  onOpenCampaign,
}: {
  graph: CorrelationGraph;
  investigations: InvestigationRecord[];
  onOpenReport: (inv: InvestigationRecord) => void;
  onOpenCampaign: (campaignId: string) => void;
}) {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'high_plus' | 'critical'>('all');
  const [enabledTypes, setEnabledTypes] = useState<Set<GraphNodeType>>(
    new Set(['message', 'email', 'url', 'domain', 'brand', 'sender', 'campaign', 'ioc'])
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [manualPositions, setManualPositions] = useState<Record<string, { x: number; y: number }>>({});
  const dragState = useRef<{ mode: 'pan' | 'node'; id?: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const visibleNodes = useMemo(
    () =>
      graph.nodes.filter((n) => {
        if (!enabledTypes.has(n.type)) return false;
        if (severityFilter === 'critical') return n.riskLevel === 'critical' || n.type === 'brand';
        if (severityFilter === 'high_plus') return n.riskLevel === 'critical' || n.riskLevel === 'high' || n.type === 'brand';
        return true;
      }),
    [graph.nodes, enabledTypes, severityFilter]
  );

  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => graph.edges.filter((e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)),
    [graph.edges, visibleNodeIds]
  );
  const autoLayout = useMemo(() => computeLayout(visibleNodes, visibleEdges), [visibleNodes, visibleEdges]);

  useEffect(() => {
    setManualPositions({});
    if (visibleNodes.length > 0 && (!selectedNodeId || !visibleNodeIds.has(selectedNodeId))) {
      const firstCmp = visibleNodes.find((n) => n.type === 'campaign') || visibleNodes[0];
      setSelectedNodeId(firstCmp.id);
    }
  }, [graph.nodes.length, visibleNodes.length]);

  const positionedNodes: PositionedNode[] = useMemo(
    () =>
      visibleNodes.map((n) => ({
        ...n,
        x: manualPositions[n.id]?.x ?? autoLayout[n.id]?.x ?? 490,
        y: manualPositions[n.id]?.y ?? autoLayout[n.id]?.y ?? 300,
      })),
    [visibleNodes, manualPositions, autoLayout]
  );

  const posLookup = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    positionedNodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [positionedNodes]);

  const selectedNode = selectedNodeId ? posLookup.get(selectedNodeId) || null : null;
  const connectedEdges = useMemo(
    () => (selectedNode ? visibleEdges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id) : []),
    [visibleEdges, selectedNode]
  );
  const neighborIds = useMemo(() => {
    const s = new Set<string>();
    if (!selectedNode) return s;
    s.add(selectedNode.id);
    connectedEdges.forEach((e) => {
      s.add(e.source);
      s.add(e.target);
    });
    return s;
  }, [selectedNode, connectedEdges]);

  const toggleType = (t: GraphNodeType) => {
    setEnabledTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t) && next.size > 1) next.delete(t);
      else next.add(t);
      return next;
    });
  };

  const relatedInv = selectedNode?.investigationId
    ? investigations.find((i) => i.id === selectedNode.investigationId)
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 hairline-b">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-100 tracking-tight">
            Correlation network
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Every connection is grounded in shared domains, senders, impersonated brands, or overlapping tactics.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono text-slate-500 tabular-nums shrink-0">
          <span>{graph.summary.totalNodes} nodes</span>
          <span>{graph.summary.totalEdges} links</span>
          <span className="text-cyan-300">{graph.summary.crossChannelLinks} cross-channel</span>
        </div>
      </div>

      {/* Minimal filter strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {(['campaign', 'brand', 'domain', 'message', 'email', 'url', 'sender'] as GraphNodeType[]).map((t) => {
            const active = enabledTypes.has(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => toggleType(t)}
                className={`inline-flex items-center gap-1.5 transition-opacity ${active ? 'text-slate-200' : 'text-slate-600 line-through'}`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: active ? NODE_STYLE[t].stroke : '#334155' }} />
                <span>{NODE_STYLE[t].label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-md">
          {([
            ['all', 'All'],
            ['high_plus', 'High+'],
            ['critical', 'Critical'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSeverityFilter(k)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                severityFilter === k ? 'bg-white/[0.1] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-0 hairline-t items-stretch">
        {/* Open edge-to-edge Canvas */}
        <div className="xl:col-span-8 relative min-h-[560px] bg-[#07090F] xl:hairline-r">
          <div className="absolute top-3 left-3 z-10 flex items-center gap-1 bg-[#090C12]/80 backdrop-blur-sm rounded-md p-1">
            <button type="button" onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))} title="Zoom in" className="p-1.5 text-slate-400 hover:text-white">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.55, z - 0.15))} title="Zoom out" className="p-1.5 text-slate-400 hover:text-white">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setManualPositions({});
              }}
              title="Reset view"
              className="p-1.5 text-slate-400 hover:text-white"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-slate-500 px-1 tabular-nums">{Math.round(zoom * 100)}%</span>
          </div>

          <svg
            viewBox="0 0 980 600"
            className="w-full h-[560px] cursor-grab active:cursor-grabbing select-none"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                dragState.current = { mode: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerMove={(e) => {
              const d = dragState.current;
              if (!d) return;
              if (d.mode === 'pan') setPan({ x: d.origX + (e.clientX - d.startX), y: d.origY + (e.clientY - d.startY) });
              else if (d.mode === 'node' && d.id) {
                setManualPositions((prev) => ({
                  ...prev,
                  [d.id!]: { x: d.origX + (e.clientX - d.startX) / zoom, y: d.origY + (e.clientY - d.startY) / zoom },
                }));
              }
            }}
            onPointerUp={() => (dragState.current = null)}
            onPointerLeave={() => (dragState.current = null)}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.55, Math.min(2.2, Math.round(z * (e.deltaY < 0 ? 1.1 : 0.9) * 100) / 100)));
            }}
          >
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {visibleEdges.map((edge) => {
                const a = posLookup.get(edge.source);
                const b = posLookup.get(edge.target);
                if (!a || !b) return null;
                const highlighted = selectedNode && (edge.source === selectedNode.id || edge.target === selectedNode.id);
                const dimmed = selectedNode && !highlighted;
                const color =
                  edge.type === 'same_campaign' ? '#F43F5E' : edge.type === 'shares_domain' ? '#FB923C' : '#38BDF8';
                return (
                  <g key={edge.id} opacity={dimmed ? 0.1 : highlighted ? 0.95 : 0.35}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={color}
                      strokeWidth={highlighted ? 1.8 : 1.1}
                      strokeDasharray={edge.type === 'similar_content' ? '4 4' : undefined}
                    />
                  </g>
                );
              })}

              {positionedNodes.map((node) => {
                const st = NODE_STYLE[node.type];
                const isSelected = selectedNode?.id === node.id;
                const dimmed = selectedNode && !neighborIds.has(node.id);
                const ring = node.type === 'campaign' || node.type === 'brand' ? st.stroke : RISK_META[node.riskLevel as RiskLevel]?.hex || st.stroke;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={dimmed ? 0.18 : 1}
                    className="cursor-pointer transition-opacity duration-150"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedNodeId(node.id);
                      dragState.current = { mode: 'node', id: node.id, startX: e.clientX, startY: e.clientY, origX: node.x, origY: node.y };
                    }}
                  >
                    {isSelected && <circle r={25} fill="none" stroke="#E2E8F0" strokeWidth={1.2} strokeOpacity={0.7} />}
                    {st.shape === 'diamond' ? (
                      <polygon points="0,-17 17,0 0,17 -17,0" fill={st.fill} stroke={ring} strokeWidth={isSelected ? 2.2 : 1.4} />
                    ) : st.shape === 'hex' ? (
                      <polygon points="0,-19 16,-9 16,9 0,19 -16,9 -16,-9" fill={st.fill} stroke={ring} strokeWidth={isSelected ? 2.2 : 1.5} />
                    ) : st.shape === 'rect' ? (
                      <rect x={-14} y={-12} width={28} height={24} rx={4} fill={st.fill} stroke={ring} strokeWidth={isSelected ? 2.2 : 1.4} />
                    ) : (
                      <circle r={15} fill={st.fill} stroke={ring} strokeWidth={isSelected ? 2.2 : 1.4} />
                    )}
                    <text y={3.5} fill="#F1F5F9" fontSize="8.5" fontWeight={600} fontFamily="JetBrains Mono, monospace" textAnchor="middle">
                      {node.type.slice(0, 3).toUpperCase()}
                    </text>
                    <text y={30} fill={isSelected ? '#FFFFFF' : '#94A3B8'} fontSize="10" fontFamily="Public Sans, sans-serif" textAnchor="middle">
                      {node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* Clean Borderless Right Inspector */}
        <div className="xl:col-span-4 p-6 space-y-5">
          {selectedNode ? (
            <>
              <div className="space-y-1.5 pb-4 hairline-b">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-500 uppercase">{selectedNode.type}</span>
                  <SeverityIndicator level={selectedNode.riskLevel} />
                </div>
                <h2 className="font-display text-lg font-semibold text-slate-100 break-all">{selectedNode.label}</h2>
                {selectedNode.subtitle && <p className="text-xs text-slate-400">{selectedNode.subtitle}</p>}
              </div>

              <div className="flex items-center gap-4 text-xs">
                {relatedInv && (
                  <button type="button" onClick={() => onOpenReport(relatedInv)} className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open report</span>
                  </button>
                )}
                {selectedNode.campaignId && (
                  <button type="button" onClick={() => onOpenCampaign(selectedNode.campaignId!)} className="inline-flex items-center gap-1.5 text-rose-300 hover:text-rose-200">
                    <Layers className="w-3.5 h-3.5" />
                    <span>View campaign</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-medium text-slate-400">
                  Connections ({connectedEdges.length})
                </h3>
                <div className="divide-y divide-white/[0.06] max-h-[340px] overflow-y-auto">
                  {connectedEdges.map((edge) => {
                    const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                    const other = posLookup.get(otherId);
                    return (
                      <div key={edge.id} className="py-3 space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <button type="button" onClick={() => other && setSelectedNodeId(other.id)} className="font-mono text-slate-200 hover:text-cyan-300 truncate text-left">
                            {other?.label || otherId}
                          </button>
                          <span className="text-[11px] text-slate-500 shrink-0">{edge.label}</span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{edge.explanation}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 py-8">Select a node to inspect its connections.</p>
          )}
        </div>
      </div>
    </div>
  );
}
