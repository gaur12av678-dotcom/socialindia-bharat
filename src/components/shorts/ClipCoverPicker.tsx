import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  Check,
  Loader2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Image as ImageIcon,
} from 'lucide-react';

interface ClipCoverPickerProps {
  isOpen: boolean;
  videoUrl: string;
  trimStart: number;
  trimEnd: number;
  initialTime: number;
  initialPreviewUrl: string;
  initialFrames?: string[];
  fitMode: 'contain' | 'cover';
  filterCss: string;
  mirror: boolean;
  isHindi: boolean;
  onClose: () => void;
  onSave: (result: { blob: Blob | null; previewUrl: string; timeSec: number }) => void;
  onUploadCustom: () => void;
}

const formatScrubTime = (sec: number): string => {
  const safe = Number.isFinite(sec) && sec >= 0 ? sec : 0;
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
};

const extractTrimmedFrames = (
  url: string,
  startSec: number,
  endSec: number,
  count: number,
  filterCss: string,
  mirror: boolean,
  onFrame: (frames: string[]) => void,
  signal: { cancelled: boolean }
): Promise<string[]> => {
  return new Promise((resolve) => {
    const safeStart = Math.max(0, startSec);
    const span = Math.max(0.2, endSec - safeStart);
    const frames: string[] = [];

    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.src = url;

    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 170;
    const ctx = canvas.getContext('2d');

    let settled = false;
    let index = 0;

    const cleanup = () => {
      try {
        vid.onloadeddata = null;
        vid.onseeked = null;
        vid.onerror = null;
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // ignore cleanup errors
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(frames);
    };

    const timer = window.setTimeout(finish, 7500);

    const seekNext = () => {
      if (signal.cancelled || settled) {
        finish();
        return;
      }
      if (index >= count) {
        finish();
        return;
      }
      const ratio = count === 1 ? 0.5 : index / (count - 1);
      const target = Math.min(endSec - 0.05, safeStart + ratio * span);
      try {
        vid.currentTime = Math.max(0, target);
      } catch {
        index += 1;
        seekNext();
      }
    };

    vid.onloadeddata = () => {
      if (signal.cancelled || settled) {
        finish();
        return;
      }
      seekNext();
    };

    vid.onseeked = () => {
      if (signal.cancelled || settled) {
        finish();
        return;
      }
      if (ctx && vid.videoWidth > 0 && vid.videoHeight > 0) {
        try {
          ctx.save();
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (filterCss && filterCss !== 'none') {
            ctx.filter = filterCss;
          }
          if (mirror) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }
          // Center-crop to 9:16 inside the filmstrip thumbnail
          const srcRatio = vid.videoWidth / vid.videoHeight;
          const dstRatio = canvas.width / canvas.height;
          let sx = 0;
          let sy = 0;
          let sw = vid.videoWidth;
          let sh = vid.videoHeight;
          if (srcRatio > dstRatio) {
            sw = vid.videoHeight * dstRatio;
            sx = (vid.videoWidth - sw) / 2;
          } else {
            sh = vid.videoWidth / dstRatio;
            sy = (vid.videoHeight - sh) / 2;
          }
          ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          ctx.restore();
          frames.push(canvas.toDataURL('image/jpeg', 0.65));
          if (!signal.cancelled) {
            onFrame([...frames]);
          }
        } catch {
          ctx.restore();
        }
      }
      index += 1;
      seekNext();
    };

    vid.onerror = () => finish();
  });
};

export const ClipCoverPicker: React.FC<ClipCoverPickerProps> = ({
  isOpen,
  videoUrl,
  trimStart,
  trimEnd,
  initialTime,
  initialPreviewUrl,
  initialFrames = [],
  fitMode,
  filterCss,
  mirror,
  isHindi,
  onClose,
  onSave,
  onUploadCustom,
}) => {
  const safeStart = Math.max(0, Number.isFinite(trimStart) ? trimStart : 0);
  const safeEnd = Math.max(safeStart + 0.2, Number.isFinite(trimEnd) ? trimEnd : safeStart + 1);
  const clipSpan = safeEnd - safeStart;

  const clampTime = useCallback(
    (t: number) => Math.max(safeStart, Math.min(safeEnd, t)),
    [safeStart, safeEnd]
  );

  const [draftTime, setDraftTime] = useState<number>(() => clampTime(initialTime));
  const [draftPreviewUrl, setDraftPreviewUrl] = useState<string>(initialPreviewUrl);
  const [draftBlob, setDraftBlob] = useState<Blob | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [stripFrames, setStripFrames] = useState<string[]>(initialFrames);
  const [isGeneratingStrip, setIsGeneratingStrip] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stripTrackRef = useRef<HTMLDivElement | null>(null);
  const seekingRef = useRef(false);
  const pendingTimeRef = useRef<number | null>(null);
  const draftBlobRef = useRef<Blob | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset local draft state cleanly each time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const clamped = clampTime(initialTime);
    setDraftTime(clamped);
    setDraftPreviewUrl(initialPreviewUrl);
    setDraftBlob(null);
    draftBlobRef.current = null;
    setHasChanges(false);
    setIsCapturing(false);
    setStripFrames(initialFrames.length > 0 ? initialFrames : []);
  }, [isOpen, initialTime, initialPreviewUrl, initialFrames, clampTime]);

  // Manage single offscreen decoder strictly while modal is open
  useEffect(() => {
    if (!isOpen || !videoUrl) return;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = videoUrl;
    videoRef.current = v;
    seekingRef.current = false;
    pendingTimeRef.current = null;

    const signal = { cancelled: false };
    const frameCount = clipSpan >= 45 ? 10 : clipSpan >= 10 ? 9 : 8;
    setIsGeneratingStrip(true);
    void extractTrimmedFrames(
      videoUrl,
      safeStart,
      safeEnd,
      frameCount,
      filterCss,
      mirror,
      (partial) => {
        if (!signal.cancelled && partial.length >= 2) {
          setStripFrames(partial);
        }
      },
      signal
    ).then((finalFrames) => {
      if (!signal.cancelled) {
        if (finalFrames.length > 0) {
          setStripFrames(finalFrames);
        }
        setIsGeneratingStrip(false);
      }
    });

    return () => {
      signal.cancelled = true;
      seekingRef.current = false;
      pendingTimeRef.current = null;
      try {
        v.onseeked = null;
        v.onloadeddata = null;
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        // ignore
      }
      videoRef.current = null;
    };
  }, [isOpen, videoUrl, safeStart, safeEnd, clipSpan, filterCss, mirror]);

  const drawCurrentFrame = useCallback(
    (v: HTMLVideoElement) => {
      if (!mountedRef.current || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
      try {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(v.videoWidth * scale));
        canvas.height = Math.max(2, Math.round(v.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        if (filterCss && filterCss !== 'none') {
          ctx.filter = filterCss;
        }
        if (mirror) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        setDraftPreviewUrl(dataUrl);
        setHasChanges(true);
        canvas.toBlob(
          (blob) => {
            if (blob && mountedRef.current) {
              draftBlobRef.current = blob;
              setDraftBlob(blob);
            }
          },
          'image/jpeg',
          0.88
        );
      } catch {
        // ignore canvas taint or capture error
      }
    },
    [filterCss, mirror]
  );

  // Coalesced seek: never piles up concurrent seeks while dragging rapidly
  const requestSeek = useCallback(
    (rawTime: number) => {
      const target = clampTime(rawTime);
      setDraftTime(target);
      const v = videoRef.current;
      if (!v) return;

      if (seekingRef.current) {
        pendingTimeRef.current = target;
        return;
      }

      const executeSeek = (timeSec: number) => {
        seekingRef.current = true;
        setIsCapturing(true);
        v.onseeked = () => {
          drawCurrentFrame(v);
          const queued = pendingTimeRef.current;
          pendingTimeRef.current = null;
          if (queued !== null && Math.abs(queued - v.currentTime) > 0.03) {
            executeSeek(queued);
          } else {
            seekingRef.current = false;
            if (mountedRef.current) setIsCapturing(false);
          }
        };
        try {
          v.currentTime = Math.min(Math.max(0, timeSec), Math.max(0, safeEnd - 0.01));
        } catch {
          seekingRef.current = false;
          setIsCapturing(false);
        }
      };

      if (v.readyState >= 1) {
        executeSeek(target);
      } else {
        pendingTimeRef.current = target;
        v.onloadeddata = () => {
          const t = pendingTimeRef.current ?? target;
          pendingTimeRef.current = null;
          executeSeek(t);
        };
      }
    },
    [clampTime, drawCurrentFrame, safeEnd]
  );

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const track = stripTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      requestSeek(safeStart + ratio * clipSpan);
    },
    [clipSpan, requestSeek, safeStart]
  );

  const handleReset = () => {
    const startClamped = clampTime(initialTime);
    setDraftTime(startClamped);
    setDraftPreviewUrl(initialPreviewUrl);
    setDraftBlob(null);
    draftBlobRef.current = null;
    setHasChanges(false);
  };

  const handleSave = () => {
    onSave({
      blob: hasChanges ? (draftBlobRef.current ?? draftBlob) : null,
      previewUrl: hasChanges ? draftPreviewUrl : initialPreviewUrl,
      timeSec: draftTime,
    });
  };

  const progressRatio = Math.max(0, Math.min(1, (draftTime - safeStart) / Math.max(0.1, clipSpan)));
  const relTime = Math.max(0, draftTime - safeStart);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-60 bg-[#08090c] text-white flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? 'कवर फ्रेम चुनें' : 'Select cover frame'}
    >
      {/* Top Bar (compact 56px, safe-area aware) */}
      <div className="shrink-0 pt-safe px-3 sm:px-6 border-b border-white/10 bg-[#0d0f14]/95">
        <div className="max-w-3xl mx-auto h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -ml-1 rounded-full hover:bg-white/10 active:bg-white/15 flex items-center justify-center text-white/90 transition-colors cursor-pointer"
            aria-label={isHindi ? 'बंद करें' : 'Cancel'}
          >
            <X className="w-5 h-5" />
          </button>

          <div className="text-center min-w-0">
            <h4 className="text-[15px] font-semibold tracking-tight truncate">
              {isHindi ? 'कवर थंबनेल चुनें' : 'Select Cover Frame'}
            </h4>
          </div>

          <button
            type="button"
            onClick={handleReset}
            disabled={!hasChanges}
            className="min-w-[44px] min-h-[44px] -mr-1 px-2 rounded-xl hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center gap-1 text-xs font-medium text-white/85 transition-colors cursor-pointer"
            aria-label={isHindi ? 'रीसेट करें' : 'Reset'}
            title={isHindi ? 'रीसेट करें' : 'Reset'}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Darkroom Preview Stage */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-4 sm:py-6 overflow-hidden">
        <div className="relative h-full max-h-[54dvh] aspect-[9/16] max-w-full rounded-2xl overflow-hidden bg-black ring-1 ring-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          {draftPreviewUrl ? (
            <img
              src={draftPreviewUrl}
              alt={isHindi ? 'चुना गया कवर फ्रेम' : 'Selected cover frame preview'}
              className={`w-full h-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-white/40 gap-2">
              <ImageIcon className="w-8 h-8" />
              <span className="text-xs">{isHindi ? 'फ्रेम लोड हो रहा है...' : 'Loading frame...'}</span>
            </div>
          )}

          {/* Subtle feed-style bottom scrim with live timestamp */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-end justify-between px-3 pb-2.5">
            <span className="text-[11px] font-medium text-white/90">
              {isHindi ? 'कवर प्रीव्यू · 9:16' : 'Cover preview · 9:16'}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-white/90">
              {formatScrubTime(relTime)}
            </span>
          </div>

          {isCapturing && (
            <div className="pointer-events-none absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center">
              <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Studio Control Dock (Thumb-Zone Ergonomics) */}
      <div className="shrink-0 pb-safe bg-[#0f1117] border-t border-white/10">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-4 space-y-4">
          {/* Timeline Header + Precision Frame Nudge */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">
                {isHindi ? 'फिल्मस्ट्रिप पर स्लाइड करें' : 'Drag across the timeline'}
              </p>
              <p className="text-[11px] text-white/50 font-mono tabular-nums">
                {formatScrubTime(relTime)} / {formatScrubTime(clipSpan)}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => requestSeek(draftTime - 0.15)}
                disabled={draftTime <= safeStart + 0.01}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/15 active:bg-white/20 disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer"
                aria-label={isHindi ? 'पिछला फ्रेम' : 'Previous frame'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => requestSeek(draftTime + 0.15)}
                disabled={draftTime >= safeEnd - 0.01}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/15 active:bg-white/20 disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer"
                aria-label={isHindi ? 'अगला फ्रेम' : 'Next frame'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Visual Filmstrip Scrubber */}
          <div className="relative py-2">
            <div
              ref={stripTrackRef}
              role="slider"
              tabIndex={0}
              aria-label={isHindi ? 'थंबनेल टाइमलाइन स्क्रबर' : 'Thumbnail timeline scrubber'}
              aria-valuemin={0}
              aria-valuemax={Number(clipSpan.toFixed(1))}
              aria-valuenow={Number(relTime.toFixed(1))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  requestSeek(draftTime - 0.25);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  requestSeek(draftTime + 0.25);
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  requestSeek(safeStart);
                } else if (e.key === 'End') {
                  e.preventDefault();
                  requestSeek(safeEnd);
                }
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setIsScrubbing(true);
                scrubFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!isScrubbing) return;
                scrubFromClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                if (isScrubbing) {
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  setIsScrubbing(false);
                }
              }}
              onPointerCancel={() => setIsScrubbing(false)}
              className="relative h-[68px] sm:h-[76px] w-full rounded-xl bg-white/[0.06] ring-1 ring-white/10 cursor-ew-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {/* Extracted Frames Row */}
              <div className="absolute inset-0 flex overflow-hidden rounded-xl">
                {stripFrames.length > 0 ? (
                  stripFrames.map((src, idx) => (
                    <div key={`${idx}-${src.length}`} className="flex-1 h-full overflow-hidden bg-black/50">
                      <img
                        src={src}
                        alt=""
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none select-none opacity-85"
                      />
                    </div>
                  ))
                ) : (
                  <div className="w-full h-full flex items-center justify-center gap-2 text-xs text-white/45">
                    {isGeneratingStrip && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isHindi ? 'वीडियो फ्रेम्स तैयार हो रहे हैं...' : 'Generating frame previews...'}</span>
                  </div>
                )}
              </div>

              {/* Subtle dim outside the active playhead lens */}
              <div className="pointer-events-none absolute inset-0 rounded-xl bg-black/25" />

              {/* Draggable 9:16 Active Cover Lens Handle */}
              <div
                className="pointer-events-none absolute -top-1.5 -bottom-1.5 w-[44px] sm:w-[48px] rounded-lg overflow-hidden bg-black ring-[2.5px] ring-white shadow-[0_8px_24px_rgba(0,0,0,0.8)] transition-transform duration-75"
                style={{
                  left: `clamp(22px, ${progressRatio * 100}%, calc(100% - 22px))`,
                  transform: `translateX(-50%) scale(${isScrubbing ? 1.06 : 1})`,
                }}
              >
                {draftPreviewUrl ? (
                  <img
                    src={draftPreviewUrl}
                    alt=""
                    draggable={false}
                    className={`w-full h-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
                  />
                ) : null}
                <div className="absolute inset-0 ring-1 ring-inset ring-black/25 rounded-lg" />
              </div>
            </div>
          </div>

          {/* Primary Actions Row */}
          <div className="grid grid-cols-[auto_1fr] gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={onUploadCustom}
              className="min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/15 active:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'फोटो अपलोड' : 'Upload Photo'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="min-h-[46px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'कवर सेव करें' : 'Save Cover'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
