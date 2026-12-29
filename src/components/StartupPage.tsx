import { motion } from 'framer-motion';
import { ArrowRight, Shield } from 'lucide-react';
import type { DashboardStats, SystemStatus } from '../types/sentinel';

export function StartupPage({
  stats,
  systemStatus,
  onLaunchWorkspace,
  onStartInvestigation,
}: {
  stats: DashboardStats | null;
  systemStatus: SystemStatus | null;
  onLaunchWorkspace: () => void;
  onStartInvestigation: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="relative min-h-screen bg-[#090C12] text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Restrained ambient lighting */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(880px circle at 72% 40%, rgba(34, 211, 238, 0.055), transparent 65%), radial-gradient(640px circle at 18% 85%, rgba(244, 63, 94, 0.03), transparent 60%)',
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 h-16 px-6 sm:px-10 lg:px-14 flex items-center justify-between gap-8 hairline-b">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <Shield className="w-4 h-4 text-cyan-400" />
          <span className="font-display font-semibold tracking-tight text-sm text-slate-100">
            SENTINEL AI
          </span>
        </div>

        <button
          type="button"
          onClick={onLaunchWorkspace}
          className="text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
        >
          <span>Open workspace</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      {/* Main Centered Split */}
      <main className="relative z-10 flex-1 flex flex-col justify-center px-6 sm:px-10 lg:px-14 py-12 lg:py-16">
        <div className="max-w-6xl w-full mx-auto space-y-16 lg:space-y-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
            {/* Left Copy */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 space-y-7"
            >
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2.5">
                <span>Messages</span>
                <span aria-hidden="true">·</span>
                <span>Emails</span>
                <span aria-hidden="true">·</span>
                <span>URLs</span>
                <span aria-hidden="true">·</span>
                <span>Cross-channel intelligence</span>
              </div>

              <h1
                className="font-display font-semibold text-slate-50 tracking-tight leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Digital threat intelligence, unified.
              </h1>

              <p className="text-base text-slate-400 leading-relaxed max-w-xl">
                Detect phishing, smishing, impersonation, and deceptive links with explainable evidence—then correlate indicators across channels to uncover coordinated campaigns.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <button
                  type="button"
                  onClick={onLaunchWorkspace}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-white text-[#090C12] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Launch workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onStartInvestigation}
                  className="text-sm font-medium text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap"
                >
                  Start new investigation
                </button>
              </div>
            </motion.div>

            {/* Right Minimal Abstract Network Visual */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 hidden sm:flex items-center justify-center"
              aria-hidden="true"
            >
              <svg viewBox="0 0 420 320" className="w-full max-w-[400px] h-auto">
                {/* Connecting hairlines */}
                <g stroke="rgba(148,163,184,0.22)" strokeWidth="1">
                  <line x1="210" y1="158" x2="108" y2="96" />
                  <line x1="210" y1="158" x2="316" y2="102" />
                  <line x1="210" y1="158" x2="118" y2="232" />
                  <line x1="210" y1="158" x2="308" y2="224" />
                  <line x1="108" y1="96" x2="316" y2="102" strokeDasharray="3 4" />
                  <line x1="118" y1="232" x2="210" y2="274" stroke="rgba(244,63,94,0.38)" />
                  <line x1="308" y1="224" x2="210" y2="274" stroke="rgba(244,63,94,0.38)" />
                  <line x1="316" y1="102" x2="356" y2="164" />
                </g>

                {/* Central campaign anchor */}
                <g transform="translate(210, 158)">
                  <circle r="48" fill="none" stroke="rgba(34,211,238,0.12)" strokeWidth="1" />
                  <circle r="30" fill="#0D141F" stroke="rgba(34,211,238,0.55)" strokeWidth="1.25" />
                  <text y="3.5" textAnchor="middle" fill="#67E8F9" fontSize="9" fontFamily="JetBrains Mono, monospace">
                    CORE
                  </text>
                </g>

                {/* Surrounding channel & indicator nodes */}
                <g transform="translate(108, 96)">
                  <circle r="18" fill="#0D141F" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
                  <text y="3.5" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontFamily="JetBrains Mono, monospace">
                    SMS
                  </text>
                </g>
                <g transform="translate(316, 102)">
                  <circle r="18" fill="#0D141F" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
                  <text y="3.5" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontFamily="JetBrains Mono, monospace">
                    MAIL
                  </text>
                </g>
                <g transform="translate(118, 232)">
                  <circle r="18" fill="#0D141F" stroke="rgba(245,158,11,0.55)" strokeWidth="1" />
                  <text y="3.5" textAnchor="middle" fill="#FCD34D" fontSize="8" fontFamily="JetBrains Mono, monospace">
                    URL
                  </text>
                </g>
                <g transform="translate(308, 224)">
                  <circle r="18" fill="#0D141F" stroke="rgba(245,158,11,0.55)" strokeWidth="1" />
                  <text y="3.5" textAnchor="middle" fill="#FCD34D" fontSize="8" fontFamily="JetBrains Mono, monospace">
                    DOM
                  </text>
                </g>
                <g transform="translate(210, 274)">
                  <circle r="14" fill="#230E15" stroke="rgba(244,63,94,0.7)" strokeWidth="1.1" />
                  <text y="3" textAnchor="middle" fill="#FDA4AF" fontSize="7" fontFamily="JetBrains Mono, monospace">
                    CMP
                  </text>
                </g>
                <g transform="translate(356, 164)">
                  <circle r="11" fill="#0D141F" stroke="rgba(148,163,184,0.35)" strokeWidth="1" />
                </g>
              </svg>
            </motion.div>
          </div>

          {/* 3 Quiet Unboxed Pillars */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-10 hairline-t">
            <div className="space-y-1.5">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Explainable evidence
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Every classification separates risk severity from model confidence and highlights exact indicators behind the score.
              </p>
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Cross-channel correlation
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Automatically connects shared domains, impersonated brands, senders, and tactics across separate investigations.
              </p>
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Deception fingerprinting
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Groups related phishing attempts even when exact wording changes, with safe PDF and JSON incident reports.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer Status */}
      <footer className="relative z-10 px-6 sm:px-10 lg:px-14 py-5 hairline-t flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span>{stats ? `${stats.totalAnalyzed} records loaded` : 'Ready'}</span>
          {stats && stats.potentialCampaigns > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{stats.potentialCampaigns} active clusters</span>
            </>
          )}
        </div>
        <div>
          {systemStatus?.geminiStatus === 'configured'
            ? 'Local pipeline + Gemini synthesis ready'
            : 'Local detection pipeline operational'}
        </div>
      </footer>
    </motion.div>
  );
}
