import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, ArrowDownToLine, RefreshCw, WifiOff } from 'lucide-react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const CHUNK_RELOAD_GUARD_KEY = 'socialindia_chunk_reload_at';

function isChunkLoadError(error: Error | null): boolean {
  const msg = error?.message || '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Loading chunk') ||
    msg.includes('ChunkLoadError')
  );
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error across SocialIndia boundary:', error, errorInfo);

    if (typeof window !== 'undefined' && navigator.onLine && isChunkLoadError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
        const now = Date.now();
        if (!lastReload || now - lastReload > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
          void this.handleHardReload();
        }
      } catch {
        // Ignore storage errors
      }
    }
  }

  private handleHardReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch {
      // Ignore cache clear failures
    }
    window.location.reload();
  };

  private handleOpenDownloads = () => {
    try {
      window.history.pushState(null, '', '/downloads');
      window.dispatchEvent(new Event('socialindia:routechange'));
    } catch {
      window.location.hash = '#/downloads';
    }
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      const isChunkError = isChunkLoadError(this.state.error);
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      let isHindi = false;
      try {
        isHindi = localStorage.getItem('socialindia_lang') === 'hi';
      } catch {
        // Ignore storage errors
      }
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#0f0f0f] flex flex-col items-center justify-center p-6 text-center select-none">
          <div className={`p-4 rounded-3xl mb-4 border ${isOffline ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-500 border-rose-100 dark:border-rose-900/30 animate-pulse'}`}>
            {isOffline ? <WifiOff className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
          </div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">
            {isOffline
              ? (isHindi ? 'आप ऑफ़लाइन हैं' : "You're offline")
              : isChunkError
                ? (isHindi ? 'ऐप अपडेट आवश्यक है' : 'App Update Required')
                : (isHindi ? 'कार्यस्थान में रुकावट' : 'Workspace Interrupted')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
            {isOffline
              ? (isHindi
                  ? 'यह पेज ऑफ़लाइन उपलब्ध नहीं है। अपने डाउनलोड किए गए वीडियो और क्लिप्स देखने के लिए डाउनलोड्स खोलें।'
                  : 'This page is not available offline. Open Downloads to watch your saved videos and clips.')
              : isChunkError
                ? (isHindi
                    ? 'सोशलइंडिया का नया संस्करण उपलब्ध है या पेज लोड करते समय कनेक्शन बाधित हुआ। रीलोड करने से यह तुरंत ठीक हो जाएगा।'
                    : 'A newer version of SocialIndia was published or your connection blipped while loading this page. Reloading fixes it immediately.')
                : (isHindi
                    ? 'सोशलइंडिया में एक अस्थायी समस्या आई है। चिंता न करें, आपका वॉलेट और फ़ाइलें पूरी तरह सुरक्षित हैं।'
                    : "SocialIndia encountered a momentary runtime render issue. Don't worry, your personal wallet and workspace files are safe.")}
          </p>
          {!isOffline && (
            <pre className="mt-4 p-3 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-[10px] text-left max-w-md w-full whitespace-pre-wrap break-all font-mono text-slate-600 dark:text-rose-400">
              {this.state.error?.message || (isHindi ? 'अज्ञात रेंडर त्रुटि' : 'Unknown render exception')}
            </pre>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {(isOffline || isChunkError) && (
              <button
                onClick={this.handleOpenDownloads}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-full cursor-pointer flex items-center gap-2 shadow-md shadow-blue-500/15 active:scale-95 transition-all"
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span>{isHindi ? 'डाउनलोड्स खोलें' : 'Go to Downloads'}</span>
              </button>
            )}
            <button
              onClick={() => void this.handleHardReload()}
              className={`px-6 py-2.5 font-extrabold text-xs uppercase tracking-wider rounded-full cursor-pointer flex items-center gap-2 active:scale-95 transition-all ${
                isOffline
                  ? 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/10'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
              <span>{isOffline ? (isHindi ? 'पुनः प्रयास करें' : 'Retry') : (isHindi ? 'प्लेटफ़ॉर्म रीलोड करें' : 'Reload Platform')}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
