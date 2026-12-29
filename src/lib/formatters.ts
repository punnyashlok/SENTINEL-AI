import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ChannelType, InvestigationRecord, RiskLevel, SentinelSettings } from '../types/sentinel';

export const RISK_META: Record<
  RiskLevel,
  { label: string; textClass: string; barClass: string; hex: string; borderClass: string }
> = {
  critical: {
    label: 'Critical',
    textClass: 'text-rose-400',
    barClass: 'bg-rose-500',
    hex: '#F43F5E',
    borderClass: 'border-rose-500/35',
  },
  high: {
    label: 'High',
    textClass: 'text-orange-400',
    barClass: 'bg-orange-400',
    hex: '#FB923C',
    borderClass: 'border-orange-400/35',
  },
  moderate: {
    label: 'Moderate',
    textClass: 'text-amber-400',
    barClass: 'bg-amber-400',
    hex: '#F59E0B',
    borderClass: 'border-amber-400/35',
  },
  low: {
    label: 'Low',
    textClass: 'text-emerald-400',
    barClass: 'bg-emerald-400',
    hex: '#10B981',
    borderClass: 'border-emerald-400/35',
  },
  insufficient: {
    label: 'Insufficient Evidence',
    textClass: 'text-slate-400',
    barClass: 'bg-slate-500',
    hex: '#64748B',
    borderClass: 'border-slate-500/35',
  },
};

export function channelLabel(channel: ChannelType): string {
  if (channel === 'message') return 'Message';
  if (channel === 'email') return 'Email';
  return 'URL';
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function redactSensitiveContent(text: string, redact: boolean): string {
  if (!redact || !text) return text;
  return text
    .replace(/\b\d{6}\b/g, '[REDACTED-OTP]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-CARD]');
}

export function defangUrl(url: string): string {
  return (url || '')
    .replace(/^https:\/\//i, 'hxxps://')
    .replace(/^http:\/\//i, 'hxxp://')
    .replace(/\./g, '[.]');
}

export function exportInvestigationJson(record: InvestigationRecord, settings: SentinelSettings) {
  const safePayload = {
    ...record,
    originalPayload: {
      ...record.originalPayload,
      text: record.originalPayload.text
        ? redactSensitiveContent(record.originalPayload.text, settings.redactSensitiveTokensInReports)
        : undefined,
    },
    exportedAt: new Date().toISOString(),
    exportedBy: `${settings.analystName} (${settings.organization})`,
    externalReputationStatus: 'External threat reputation feeds were not connected during local analysis.',
  };

  const blob = new Blob([JSON.stringify(safePayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SENTINEL-${record.id}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportInvestigationPdf(
  record: InvestigationRecord,
  relatedRecords: InvestigationRecord[],
  settings: SentinelSettings
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 42;

  // Header band
  doc.setFillColor(8, 11, 18);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(34, 211, 238);
  doc.rect(0, 86, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('SENTINEL AI — THREAT INTELLIGENCE REPORT', margin, 40);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Investigation ID: ${record.id}   |   Channel: ${channelLabel(record.channel).toUpperCase()}   |   Generated: ${formatDateTime(new Date().toISOString())}`,
    margin,
    62
  );
  if (record.isDemo) {
    doc.setTextColor(245, 158, 11);
    doc.text('SIMULATED DEMONSTRATION RECORD', pageWidth - margin, 40, { align: 'right' });
  }

  let y = 114;

  // Executive Assessment Box
  const riskColor =
    record.riskLevel === 'critical'
      ? [244, 63, 94]
      : record.riskLevel === 'high'
      ? [251, 146, 60]
      : record.riskLevel === 'moderate'
      ? [245, 158, 11]
      : [16, 185, 129];

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 74, 4, 4, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(record.classification, margin + 14, y + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Category: ${record.threatCategory}`, margin + 14, y + 40);
  doc.text(`Fingerprint: ${record.fingerprint.id}   |   Engine: ${record.detectionEngine}`, margin + 14, y + 56);

  // Risk & Confidence figures on right
  doc.setTextColor(riskColor[0], riskColor[1], riskColor[2]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(`${record.riskScore}/100`, pageWidth - margin - 14, y + 32, { align: 'right' });
  doc.setTextColor(51, 65, 85);
  doc.setFontSize(9);
  doc.text(`Risk: ${RISK_META[record.riskLevel].label}  ·  Confidence: ${record.confidence}%`, pageWidth - margin - 14, y + 52, {
    align: 'right',
  });

  y += 96;

  // Summary
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Detection Summary', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(record.summary, pageWidth - margin * 2);
  doc.text(summaryLines, margin, y);
  y += summaryLines.length * 13 + 14;

  // Original Payload (Defanged / Redacted)
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Submitted Content (Safe Redacted Representation)', margin, y);
  y += 14;
  const rawDisplay =
    record.channel === 'url'
      ? `Defanged URL: ${defangUrl(record.originalPayload.url || '')}`
      : record.channel === 'email'
      ? `Subject: ${record.originalPayload.subject || '—'}\nFrom: ${record.originalPayload.sender || '—'}\n\n${redactSensitiveContent(record.originalPayload.text || '', settings.redactSensitiveTokensInReports)}`
      : `Sender: ${record.originalPayload.sender || 'Unspecified'}\n\n${redactSensitiveContent(record.originalPayload.text || '', settings.redactSensitiveTokensInReports)}`;
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const contentLines = doc.splitTextToSize(rawDisplay.slice(0, 1200), pageWidth - margin * 2 - 16);
  const boxH = Math.min(140, contentLines.length * 11 + 16);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y - 4, pageWidth - margin * 2, boxH, 'FD');
  doc.text(contentLines.slice(0, 11), margin + 8, y + 10);
  y += boxH + 18;

  // Evidence table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Supporting Evidence & Indicators', margin, y);
  y += 6;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Indicator', 'Severity', 'Weight', 'Location', 'Why It Matters']],
    body: record.evidence.map((e) => [
      e.title,
      e.severity.toUpperCase(),
      e.weight > 0 ? `+${e.weight}` : String(e.weight),
      e.location,
      e.whyItMatters,
    ]),
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [16, 24, 39], textColor: [255, 255, 255] },
    columnStyles: { 4: { cellWidth: 190 } },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable?.finalY + 18 || y + 120;

  if (y > 680) {
    doc.addPage();
    y = 48;
  }

  // Correlation & Related Investigations
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Cross-Channel Correlation & Related Investigations', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  if (relatedRecords.length === 0) {
    doc.text('No cross-channel correlations identified within current stored investigations.', margin, y);
    y += 18;
  } else {
    doc.text(
      `Campaign Cluster: ${record.campaignId || 'Standalone'}  ·  Linked records: ${relatedRecords.map((r) => `${r.id} (${channelLabel(r.channel)})`).join(', ')}`,
      margin,
      y
    );
    y += 16;
  }

  // Recommended Actions
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('5. Recommended Security Actions', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  record.recommendedActions.forEach((act, idx) => {
    const lines = doc.splitTextToSize(`${idx + 1}. ${act}`, pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 12 + 4;
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Prepared by ${settings.analystName}, ${settings.organization} · Local structural/heuristic analysis (external threat feeds not connected) · Page ${i} of ${pageCount}`,
      margin,
      doc.internal.pageSize.getHeight() - 24
    );
  }

  doc.save(`SENTINEL-${record.id}.pdf`);
}

export interface ParsedImportedInput {
  channel: ChannelType | 'auto';
  title?: string;
  subject?: string;
  sender?: string;
  rawHeaders?: string;
  text?: string;
  url?: string;
}

export function parseUploadedFile(filename: string, rawContent: string): ParsedImportedInput[] {
  const lower = filename.toLowerCase();
  const content = rawContent.slice(0, 200_000);

  if (lower.endsWith('.eml')) {
    const splitIdx = content.search(/\r?\n\r?\n/);
    const headerBlock = splitIdx >= 0 ? content.slice(0, splitIdx) : '';
    const bodyBlock = splitIdx >= 0 ? content.slice(splitIdx).trim() : content.trim();
    const subject = headerBlock.match(/^Subject:\s*(.+)$/im)?.[1]?.trim() || filename;
    const from = headerBlock.match(/^From:\s*(.+)$/im)?.[1]?.trim() || '';
    return [
      {
        channel: 'email',
        title: subject.slice(0, 120),
        subject,
        sender: from,
        rawHeaders: headerBlock,
        text: bodyBlock.slice(0, 18000),
      },
    ];
  }

  if (lower.endsWith('.csv')) {
    const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
    const results: ParsedImportedInput[] = [];
    for (let i = 1; i < Math.min(lines.length, 6); i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] || '';
      });
      const ch = (row.channel || row.type || 'auto').toLowerCase();
      results.push({
        channel: ch === 'email' || ch === 'url' || ch === 'message' ? ch : 'auto',
        title: row.title || row.subject || `Imported Row ${i}`,
        sender: row.sender || row.from || undefined,
        subject: row.subject || undefined,
        text: row.content || row.body || row.message || row.text || cols[0] || '',
        url: row.url || undefined,
      });
    }
    return results;
  }

  // .txt fallback
  const trimmed = content.trim();
  const isOnlyUrl = /^https?:\/\/\S+$/i.test(trimmed);
  return [
    {
      channel: isOnlyUrl ? 'url' : 'auto',
      title: filename.replace(/\.[^.]+$/, ''),
      url: isOnlyUrl ? trimmed : undefined,
      text: isOnlyUrl ? undefined : trimmed.slice(0, 18000),
    },
  ];
}
