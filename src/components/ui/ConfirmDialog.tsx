import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="safe-overlay fixed inset-0 z-[90] flex items-center justify-center bg-[#10243a]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-[14px] border border-[#e7edf1] bg-white p-5 shadow-[0_12px_34px_rgba(16,36,58,0.16)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-[10px] grid place-items-center shrink-0 ${
                tone === 'danger' ? 'bg-[#ffeded] text-[#d95b5b]' : 'bg-[#e9f8f2] text-[#0e805d]'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="confirm-dialog-title" className="m-0 text-sm font-bold text-[#10243a]">
                {title}
              </h3>
              <p className="mt-1 mb-0 text-xs leading-relaxed text-[#536577]">{message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="min-h-8 min-w-8 grid place-items-center rounded-lg border-0 bg-transparent text-[#718096] hover:bg-[#f4f7f8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-10 rounded-[9px] border border-[#e7edf1] bg-white px-4 text-xs font-bold text-[#435567] hover:bg-[#f4f7f8] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            autoFocus
            onClick={onConfirm}
            className={`min-h-10 rounded-[9px] border-0 px-4 text-xs font-bold text-white cursor-pointer ${
              tone === 'danger'
                ? 'bg-[#d95b5b] hover:bg-[#b34545]'
                : 'bg-[#16a477] hover:bg-[#0e805d]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
