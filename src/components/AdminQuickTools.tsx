import React from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  safeLocalKeys,
  safeLocalRemove,
  safeSessionClear,
  safeSessionRemove,
} from '../utils/safeStorage';

interface Props {
  addToast: (msg: string, type?: any) => void;
}

export const AdminQuickTools: React.FC<Props> = ({ addToast }) => {
  const clearBrowserCache = () => {
    const cacheKeys = safeLocalKeys().filter(key =>
      key.startsWith('socialindia_') &&
      !key.includes('watched_ids') &&
      !key.includes('recent_searches')
    );
    cacheKeys.forEach(key => safeLocalRemove(key));
    safeSessionClear();
    addToast(`Browser cache cleared (${cacheKeys.length} keys).`, 'success');
  };

  const resetAdSession = () => {
    safeSessionRemove('socialindia_ad_session');
    addToast('Ad rotation reset for this browser session.', 'success');
  };

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
            <Trash2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Clear browser cache</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Clear this browser&apos;s cached app data. Watch history and recent searches are preserved.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={clearBrowserCache}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear browser cache</span>
        </button>
      </section>

      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <RefreshCw className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Reset ad rotation</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Reset the per-session ad frequency cap for testing in this browser.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={resetAdSession}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Reset ad session</span>
        </button>
      </section>
    </div>
  );
};
