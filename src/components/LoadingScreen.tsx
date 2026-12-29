import { motion } from 'framer-motion';
import { Shield } from 'lucide-react';

export function LoadingScreen({
  message = 'Initializing workspace',
  progress = 68,
}: {
  message?: string;
  progress?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090C12] px-6 select-none"
      role="status"
      aria-live="polite"
    >
      {/* Subtle ambient top vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(600px circle at 50% 42%, rgba(34, 211, 238, 0.06), transparent 70%)',
        }}
      />

      <div className="relative flex flex-col items-center text-center space-y-8 w-full max-w-xs">
        {/* Emblem & Wordmark */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-4"
        >
          <div className="w-12 h-12 rounded-xl border border-white/[0.1] bg-white/[0.025] flex items-center justify-center">
            <Shield className="w-5 h-5 text-cyan-300 stroke-[1.75]" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-semibold tracking-tight text-slate-100">
              SENTINEL AI
            </h1>
            <p className="text-xs text-slate-500">Digital Threat Intelligence</p>
          </div>
        </motion.div>

        {/* Sleek hairline progress bar */}
        <div className="w-full space-y-3">
          <div className="h-[2px] w-full bg-white/[0.07] rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-cyan-400 rounded-full"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.max(8, Math.min(100, progress))}%` }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <p className="text-[11px] font-mono text-slate-500 tracking-wide">
            {message}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
