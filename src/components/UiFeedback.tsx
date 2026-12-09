import React, { Component, createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface UiFeedbackContextValue {
  notify: (title: string, variant?: ToastVariant, description?: string) => void;
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
}

const UiFeedbackContext = createContext<UiFeedbackContextValue>({
  notify: () => {},
  confirmAction: async () => false,
});

export const useUiFeedback = () => useContext(UiFeedbackContext);

export const UiFeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const recentToastMapRef = useRef<Map<string, number>>(new Map());
  const [pendingConfirm, setPendingConfirm] = useState<{
    options: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, variant: ToastVariant = 'info', description?: string) => {
      const dedupeKey = `${variant}|${title}|${description || ''}`;
      const now = Date.now();
      const lastFired = recentToastMapRef.current.get(dedupeKey) || 0;
      if (now - lastFired < 1500) {
        return;
      }
      recentToastMapRef.current.set(dedupeKey, now);
      if (recentToastMapRef.current.size > 40) {
        for (const [k, ts] of recentToastMapRef.current.entries()) {
          if (now - ts > 5000) recentToastMapRef.current.delete(k);
        }
      }

      const id = `tst-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => {
        const filtered = prev.filter(
          (t) => !(t.variant === variant && t.title === title && (t.description || '') === (description || ''))
        );
        return [...filtered.slice(-4), { id, title, description, variant }];
      });
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  const confirmAction = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const handleConfirmClose = (result: boolean) => {
    if (pendingConfirm) {
      pendingConfirm.resolve(result);
      setPendingConfirm(null);
    }
  };

  return (
    <UiFeedbackContext.Provider value={{ notify, confirmAction }}>
      {children}

      {/* Non-blocking Toast Stack */}
      <div
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0 no-print"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const styles =
            t.variant === 'success'
              ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
              : t.variant === 'error'
              ? 'bg-rose-50 text-rose-950 border-rose-300'
              : t.variant === 'warning'
              ? 'bg-amber-50 text-amber-950 border-amber-300'
              : 'bg-white text-slate-900 border-[#d4af37]';
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'error'
              ? XCircle
              : t.variant === 'warning'
              ? AlertTriangle
              : Info;
          return (
            <div
              key={t.id}
              className={`animate-toast-enter pointer-events-auto rounded-lg border shadow-xl px-4 py-3 flex items-start gap-3 transition-all duration-200 ${styles}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold leading-snug">{t.title}</div>
                {t.description && (
                  <div className="text-[11px] opacity-85 mt-0.5 leading-relaxed">{t.description}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-70 hover:opacity-100 p-0.5 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Styled Async Confirm Modal (replaces window.confirm cleanly) */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    pendingConfirm.options.danger
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-[#f5d061]'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.options.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {pendingConfirm.options.message}
            </div>
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {pendingConfirm.options.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer ${
                  pendingConfirm.options.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0f2145] hover:bg-[#091326]'
                }`}
              >
                {pendingConfirm.options.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </UiFeedbackContext.Provider>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 dark:border-rose-900 rounded-xl shadow-lg p-6">
            <div className="flex items-center gap-3 text-rose-700 dark:text-rose-400 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-base font-bold">Application Recovery Screen</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              A component error was safely isolated without losing your persisted compliance state.
            </p>
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] font-mono text-rose-900 dark:text-slate-300 mb-4 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-4 py-2 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer"
            >
              Recover Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
