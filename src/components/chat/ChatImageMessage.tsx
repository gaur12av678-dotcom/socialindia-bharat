import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ImageOff, Loader2, Maximize2, RotateCw } from 'lucide-react';
import {
  appendImageRetryParam,
  getOptimizedChatImageUrl,
  normalizeRemoteImageUrl,
} from '../../utils/imageUtils';

interface ChatImageMessageProps {
  mediaUrl: string;
  isUploading?: boolean;
  uploadProgress?: number;
  isHindi: boolean;
  onOpenLightbox: () => void;
  onDownload: () => void;
  onImageLoaded?: () => void;
}

export const ChatImageMessage: React.FC<ChatImageMessageProps> = ({
  mediaUrl,
  isUploading = false,
  uploadProgress = 0,
  isHindi,
  onOpenLightbox,
  onDownload,
  onImageLoaded,
}) => {
  const rawUrl = useMemo(() => normalizeRemoteImageUrl(mediaUrl), [mediaUrl]);
  const optimizedUrl = useMemo(() => getOptimizedChatImageUrl(rawUrl, 900), [rawUrl]);
  const hasDistinctOptimized = Boolean(optimizedUrl && optimizedUrl !== rawUrl);

  const [useRawFallback, setUseRawFallback] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    rawUrl.startsWith('blob:') || rawUrl.startsWith('data:') ? 'loaded' : 'loading'
  );
  const imgRef = useRef<HTMLImageElement | null>(null);
  const lastReportedUrlRef = useRef<string>('');

  const activeSrc = useMemo(() => {
    const base = useRawFallback || !hasDistinctOptimized ? rawUrl : optimizedUrl;
    return appendImageRetryParam(base, retryCount);
  }, [hasDistinctOptimized, optimizedUrl, rawUrl, retryCount, useRawFallback]);

  // Reset state cleanly whenever the underlying message URL changes
  useEffect(() => {
    setUseRawFallback(false);
    setRetryCount(0);
    if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
      setStatus('loaded');
    } else {
      setStatus('loading');
    }
  }, [rawUrl]);

  // Handle cached images that may complete synchronously before React attaches onLoad
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !activeSrc) return;
    if (el.complete && el.naturalWidth > 0) {
      setStatus('loaded');
      if (lastReportedUrlRef.current !== activeSrc) {
        lastReportedUrlRef.current = activeSrc;
        onImageLoaded?.();
      }
    }
  }, [activeSrc, onImageLoaded]);

  const handleImgLoad = () => {
    setStatus('loaded');
    if (lastReportedUrlRef.current !== activeSrc) {
      lastReportedUrlRef.current = activeSrc;
      onImageLoaded?.();
    }
  };

  const handleImgError = () => {
    // First fallback: if optimized Cloudinary transform URL failed, try raw URL once
    if (!useRawFallback && hasDistinctOptimized) {
      setUseRawFallback(true);
      setStatus('loading');
      return;
    }
    setStatus('error');
  };

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setUseRawFallback(false);
    setStatus('loading');
    setRetryCount((prev) => prev + 1);
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`mb-2 relative group overflow-hidden rounded-xl bg-slate-200/70 dark:bg-black/35 ${
        status !== 'loaded' && !isUploading
          ? 'min-w-[210px] sm:min-w-[240px] min-h-[168px]'
          : ''
      }`}
    >
      {status !== 'error' ? (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={isHindi ? 'शेयर की गई फ़ोटो' : 'Shared photo'}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onLoad={handleImgLoad}
          onError={handleImgError}
          onClick={() => !isUploading && status === 'loaded' && onOpenLightbox()}
          className={`max-h-80 w-auto max-w-full mx-auto block object-contain rounded-xl transition-all duration-200 ${
            status === 'loaded'
              ? 'opacity-100 cursor-pointer group-hover:scale-102'
              : 'opacity-0 min-h-[168px]'
          }`}
        />
      ) : (
        <div className="min-w-[210px] sm:min-w-[240px] min-h-[152px] px-4 py-5 flex flex-col items-center justify-center gap-2.5 text-center">
          <div className="w-10 h-10 rounded-full bg-slate-300/70 dark:bg-white/10 text-slate-600 dark:text-slate-300 flex items-center justify-center">
            <ImageOff className="w-5 h-5" />
          </div>
          <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
            {isHindi ? 'फ़ोटो लोड नहीं हो सकी' : 'Could not load photo'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              {isHindi ? 'फिर लोड करें' : 'Retry'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDownload();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
              title={isHindi ? 'डाउनलोड करें' : 'Download'}
              aria-label={isHindi ? 'डाउनलोड करें' : 'Download'}
            >
              <Download className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Loading skeleton placeholder for incoming photos */}
      {status === 'loading' && !isUploading && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-200/80 dark:bg-[#182229]/90 animate-pulse pointer-events-none"
          aria-label={isHindi ? 'फ़ोटो लोड हो रही है' : 'Loading photo'}
        >
          <div className="w-9 h-9 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-slate-700 dark:text-slate-200" />
          </div>
          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
            {isHindi ? 'फ़ोटो लोड हो रही है...' : 'Loading photo...'}
          </span>
        </div>
      )}

      {/* Action buttons when loaded */}
      {!isUploading && status === 'loaded' && (
        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload();
            }}
            className="p-1.5 bg-black/65 hover:bg-black/85 text-white rounded-lg backdrop-blur-xs cursor-pointer"
            title={isHindi ? 'डाउनलोड करें' : 'Download'}
            aria-label={isHindi ? 'डाउनलोड करें' : 'Download'}
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenLightbox();
            }}
            className="p-1.5 bg-black/65 hover:bg-black/85 text-white rounded-lg backdrop-blur-xs cursor-pointer"
            title={isHindi ? 'फ़ुलस्क्रीन देखें' : 'View Fullscreen'}
            aria-label={isHindi ? 'फ़ुलस्क्रीन देखें' : 'View Fullscreen'}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload overlay for sender */}
      {isUploading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 text-white">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="text-[11px] font-bold">
            {isHindi ? `भेजा जा रहा है ${uploadProgress}%` : `Sending ${uploadProgress}%`}
          </span>
          <div className="h-1 w-2/3 overflow-hidden rounded-full bg-white/30">
            <div className="h-full bg-white transition-[width]" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}
    </div>
  );
};
