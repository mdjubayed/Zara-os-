import React from 'react';
import { ShieldAlert, Check, X } from 'lucide-react';
import type { LanguageCode, PendingConfirmation } from '../types/maya';

interface ConfirmActionModalProps {
  confirmation: PendingConfirmation | null;
  lang: LanguageCode;
  loading?: boolean;
  onDecision: (approved: boolean) => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  confirmation,
  lang,
  loading = false,
  onDecision,
}) => {
  if (!confirmation) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-sky-500/30 bg-[#0A101F] p-6 space-y-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-sky-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">
              {lang === 'bn' ? 'গুরুত্বপূর্ণ কাজের অনুমতি দিন' : confirmation.title}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">{confirmation.description}</p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#050811] p-3 text-xs font-mono text-slate-300 max-h-40 overflow-y-auto">
          <div className="text-slate-400 mb-1">Action · {confirmation.toolName}</div>
          <pre className="whitespace-pre-wrap break-words">
            {JSON.stringify(confirmation.args, null, 2)}
          </pre>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => onDecision(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-medium transition-colors min-h-[42px]"
          >
            <X className="w-4 h-4" />
            {lang === 'bn' ? 'বাতিল করুন' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onDecision(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors disabled:opacity-50 min-h-[42px]"
          >
            <Check className="w-4 h-4" />
            {loading
              ? lang === 'bn'
                ? 'সম্পন্ন হচ্ছে...'
                : 'Executing...'
              : lang === 'bn'
                ? 'অনুমোদন করুন'
                : 'Approve & Execute'}
          </button>
        </div>
      </div>
    </div>
  );
};
