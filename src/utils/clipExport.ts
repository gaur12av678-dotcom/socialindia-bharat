import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';

export const MAX_CLIP_DURATION_SECONDS = 180; // 3 minutes max Clip duration
export const RECORDER_DURATION_OPTIONS = [30, 60, 90] as const;

export interface ClipOverlayExportItem {
  id: string;
  text: string;
  color: string;
  bgColor: string;
  x: number; // 0-100%
  y: number; // 0-100%
  fontStyle?: 'sans' | 'display' | 'serif' | 'mono';
  size?: 'sm' | 'md' | 'lg';
}

export interface RenderEditedClipOptions {
  sourceUrl: string;
  originalFile: File;
  trimStart: number;
  trimEnd: number;
  videoDuration: number;
  cssFilter: string;
  playbackSpeed: number;
  videoVolume: number; // 0-100
  fitMode: 'contain' | 'cover';
  isSourcePortrait916?: boolean;
  mirrorHorizontally?: boolean;
  overlays: ClipOverlayExportItem[];
  onProgress?: (percent: number, stage: 'rendering') => void;
}

/**
 * Extracts evenly spaced thumbnail frames from a local video Blob URL
 * for the NLE timeline filmstrip. Always resolves safely within a short timeout.
 */
export async function extractFilmstripFrames(
  videoUrl: string,
  duration: number,
  frameCount = 8
): Promise<string[]> {
  if (!videoUrl || typeof document === 'undefined') return [];

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 1;
  const count = Math.max(4, Math.min(12, frameCount));

  return new Promise((resolve) => {
    const frames: string[] = [];
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = videoUrl;

    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    let settled = false;
    const cleanup = () => {
      try {
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(safetyTimer);
      cleanup();
      resolve(frames);
    };

    const safetyTimer = window.setTimeout(finish, 4500);

    if (!ctx) {
      finish();
      return;
    }

    let currentIdx = 0;

    const seekNext = () => {
      if (settled) return;
      if (currentIdx >= count) {
        finish();
        return;
      }
      const ratio = count === 1 ? 0.5 : currentIdx / Math.max(1, count - 1);
      const targetTime = Math.min(Math.max(0.05, safeDuration * ratio), Math.max(0.05, safeDuration - 0.05));
      try {
        video.currentTime = targetTime;
      } catch {
        finish();
      }
    };

    video.onloadeddata = () => {
      seekNext();
    };

    video.onerror = () => {
      finish();
    };

    video.onseeked = () => {
      if (settled) return;
      try {
        const vw = video.videoWidth || 720;
        const vh = video.videoHeight || 1280;
        const scale = Math.max(canvas.width / vw, canvas.height / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        const dx = (canvas.width - dw) / 2;
        const dy = (canvas.height - dh) / 2;
        ctx.fillStyle = '#090a0d';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(video, dx, dy, dw, dh);
        frames.push(canvas.toDataURL('image/jpeg', 0.55));
      } catch {
        // skip frame
      }
      currentIdx += 1;
      seekNext();
    };
  });
}

function getOverlayFontCss(fontStyle: ClipOverlayExportItem['fontStyle'], pxSize: number): string {
  switch (fontStyle) {
    case 'mono':
      return `700 ${pxSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    case 'serif':
      return `800 ${pxSize}px Georgia, Cambria, "Times New Roman", serif`;
    case 'display':
      return `900 ${Math.round(pxSize * 1.1)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    case 'sans':
    default:
      return `800 ${pxSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  }
}

function drawClipOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlays: ClipOverlayExportItem[]
) {
  for (const ov of overlays) {
    const pxX = (ov.x / 100) * width;
    const pxY = (ov.y / 100) * height;
    const baseSize = ov.size === 'sm' ? 28 : ov.size === 'lg' ? 46 : 36;

    ctx.save();
    ctx.font = getOverlayFontCss(ov.fontStyle, baseSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = (ov.text || '').split('\n');
    const lineHeight = baseSize * 1.24;
    const maxLineWidth = lines.reduce((maxW, line) => Math.max(maxW, ctx.measureText(line).width), 0);
    const padX = Math.round(baseSize * 0.55);
    const padY = Math.round(baseSize * 0.34);
    const boxW = Math.min(width * 0.9, maxLineWidth + padX * 2);
    const boxH = lines.length * lineHeight + padY * 2;

    if (ov.bgColor && ov.bgColor !== 'transparent') {
      ctx.fillStyle = ov.bgColor;
      const radius = 16;
      const bx = pxX - boxW / 2;
      const by = pxY - boxH / 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx, by, boxW, boxH, radius);
      } else {
        ctx.rect(bx, by, boxW, boxH);
      }
      ctx.fill();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }

    ctx.fillStyle = ov.color || '#FFFFFF';
    const startY = pxY - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, pxX, startY + idx * lineHeight, width * 0.88);
    });
    ctx.restore();
  }
}

export function hasTrimEdits(opts: {
  trimStart: number;
  trimEnd: number;
  videoDuration: number;
}): boolean {
  return (
    opts.trimStart > 0.2 ||
    (opts.videoDuration > 0 && opts.trimEnd < opts.videoDuration - 0.25)
  );
}

export function hasVisualOrAudioBakeEdits(opts: {
  cssFilter: string;
  playbackSpeed: number;
  videoVolume: number;
  mirrorHorizontally?: boolean;
  overlays: ClipOverlayExportItem[];
}): boolean {
  const hasFilter = Boolean(opts.cssFilter && opts.cssFilter !== 'none');
  const hasSpeed = Math.abs(opts.playbackSpeed - 1) > 0.05;
  const hasOverlays = opts.overlays.length > 0;
  const hasVolumeChange = opts.videoVolume < 98;
  const hasMirror = Boolean(opts.mirrorHorizontally);
  return hasFilter || hasSpeed || hasOverlays || hasVolumeChange || hasMirror;
}

/**
 * Checks whether the creator applied non-metadata visual/audio/trim edits
 * that benefit from baking into a final rendered 9:16 MP4/WebM clip.
 */
export function hasBakeableClipEdits(opts: {
  trimStart: number;
  trimEnd: number;
  videoDuration: number;
  cssFilter: string;
  playbackSpeed: number;
  videoVolume: number;
  fitMode: 'contain' | 'cover';
  isSourcePortrait916?: boolean;
  mirrorHorizontally?: boolean;
  overlays: ClipOverlayExportItem[];
}): boolean {
  return hasTrimEdits(opts) || hasVisualOrAudioBakeEdits(opts);
}

function sanitizeClipBaseName(name: string): string {
  const clean = (name || 'clip').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return clean || 'clip';
}

function getEvenClipDimensions(
  width: number,
  height: number,
  maxLongSide: number
): { width?: number; height?: number } {
  if (!width || !height) return {};
  const longSide = Math.max(width, height);
  if (longSide <= maxLongSide) return {};
  const scale = maxLongSide / longSide;
  return {
    width: Math.max(2, Math.floor((width * scale) / 2) * 2),
    height: Math.max(2, Math.floor((height * scale) / 2) * 2),
  };
}

/**
 * Fast real file trimmer using mediabunny (lossless stream-copy first, WebCodecs transcode fallback).
 * Cuts and discards anything outside [startSec, endSec] so long gallery videos become <= 3:00 before upload.
 */
export async function trimClipFileFast(opts: {
  file: File;
  startSec: number;
  endSec: number;
  sourceDuration?: number;
  onProgress?: (percent: number) => void;
}): Promise<{ file: File; trimmed: boolean }> {
  const safeStart = Math.max(0, Number.isFinite(opts.startSec) ? opts.startSec : 0);
  const rawMaxEnd =
    opts.sourceDuration && Number.isFinite(opts.sourceDuration) && opts.sourceDuration > 0
      ? opts.sourceDuration
      : opts.endSec;
  const safeEnd = Math.min(
    rawMaxEnd,
    Math.max(safeStart + 0.5, Number.isFinite(opts.endSec) ? opts.endSec : MAX_CLIP_DURATION_SECONDS)
  );
  const targetLen = safeEnd - safeStart;
  if (targetLen < 0.4) {
    return { file: opts.file, trimmed: false };
  }

  const baseName = sanitizeClipBaseName(opts.file.name);
  const input = new Input({
    source: new BlobSource(opts.file),
    formats: ALL_FORMATS,
  });

  try {
    // 1. Fast lossless stream-copy MP4 trim (~0.5–2s)
    try {
      const copyOutput = new Output({
        format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new BufferTarget(),
      });
      const copyConversion = await Conversion.init({
        input,
        output: copyOutput,
        trim: { start: safeStart, end: safeEnd },
      });
      if (copyConversion.isValid) {
        copyConversion.onProgress = (progress) => {
          opts.onProgress?.(Math.min(99, Math.max(1, Math.round(progress * 100))));
        };
        await copyConversion.execute();
        const buf = copyOutput.target.buffer;
        if (buf && buf.byteLength > 1024) {
          opts.onProgress?.(100);
          return {
            file: new File([buf], `${baseName}_clip.mp4`, { type: 'video/mp4' }),
            trimmed: true,
          };
        }
      }
    } catch {
      // Fall through to WebCodecs transcode if stream-copy isn't supported for this container/codec
    }

    // 2. WebCodecs MP4 transcode trim (handles WebM/MKV/incompatible codecs faster than realtime)
    if (typeof VideoEncoder !== 'undefined') {
      try {
        const videoTrack = await input.getPrimaryVideoTrack().catch(() => null);
        const displayWidth = videoTrack?.displayWidth || 720;
        const displayHeight = videoTrack?.displayHeight || 1280;
        const audioBitrate = 96_000;
        const maxSingleBytes = 85 * 1024 * 1024;
        const videoBitrate = Math.min(
          3_000_000,
          Math.max(500_000, Math.floor((maxSingleBytes * 8) / Math.max(1, targetLen)) - audioBitrate)
        );
        const maxLongSide = videoBitrate < 800_000 ? 854 : 1280;
        const dims = getEvenClipDimensions(displayWidth, displayHeight, maxLongSide);

        const encodeOutput = new Output({
          format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
          target: new BufferTarget(),
        });
        const encodeConversion = await Conversion.init({
          input,
          output: encodeOutput,
          trim: { start: safeStart, end: safeEnd },
          video: {
            codec: 'avc',
            bitrate: videoBitrate,
            forceTranscode: true,
            ...dims,
          },
          audio: {
            codec: 'aac',
            bitrate: audioBitrate,
          },
        });
        if (encodeConversion.isValid) {
          encodeConversion.onProgress = (progress) => {
            opts.onProgress?.(Math.min(99, Math.max(1, Math.round(progress * 100))));
          };
          await encodeConversion.execute();
          const buf = encodeOutput.target.buffer;
          if (buf && buf.byteLength > 1024) {
            opts.onProgress?.(100);
            return {
              file: new File([buf], `${baseName}_clip.mp4`, { type: 'video/mp4' }),
              trimmed: true,
            };
          }
        }
      } catch {
        // Ignore and let caller decide fallback
      }
    }

    return { file: opts.file, trimmed: false };
  } finally {
    try {
      input.dispose();
    } catch {
      // ignore
    }
  }
}

/**
 * Safety net: if client-side trimming was not supported on an older browser,
 * apply Cloudinary start/end offsets so excess minutes are never streamed.
 */
export function applyCloudinaryTrimTransform(
  rawUrl: string,
  startSec: number,
  endSec: number
): string {
  if (!rawUrl || !rawUrl.includes('res.cloudinary.com') || !rawUrl.includes('/video/upload/')) {
    return rawUrl;
  }
  const marker = '/video/upload/';
  const idx = rawUrl.indexOf(marker);
  if (idx === -1) return rawUrl;
  const afterUpload = rawUrl.slice(idx + marker.length);
  const firstSegment = afterUpload.split('/')[0] || '';
  if (!/^v\d+$/.test(firstSegment) && afterUpload.includes('/') && /(?:^|,)so_|(?:^|,)eo_/.test(firstSegment)) {
    return rawUrl;
  }
  const safeStart = Math.max(0, Number(startSec.toFixed(1)));
  const safeEnd = Math.max(safeStart + 0.5, Number(endSec.toFixed(1)));
  return `${rawUrl.slice(0, idx + marker.length)}so_${safeStart},eo_${safeEnd}/${afterUpload}`;
}

/**
 * Renders trimmed/filtered/overlayed 9:16 clip via Canvas + MediaRecorder.
 * Falls back cleanly to originalFile if the current WebView/browser lacks captureStream.
 */
export async function renderEditedClipFile(opts: RenderEditedClipOptions): Promise<File> {
  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    !hasBakeableClipEdits(opts)
  ) {
    return opts.originalFile;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof (canvas as any).captureStream !== 'function') {
    return opts.originalFile;
  }

  return new Promise<File>((resolve) => {
    const video = document.createElement('video');
    video.src = opts.sourceUrl;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    // We handle volume through Web Audio if available, or mute if volume === 0
    video.muted = opts.videoVolume === 0;
    video.volume = Math.max(0, Math.min(1, opts.videoVolume / 100));
    video.playbackRate = Math.max(0.5, Math.min(3, opts.playbackSpeed || 1));

    let recorder: MediaRecorder | null = null;
    let audioCtx: AudioContext | null = null;
    let rafId: number | null = null;
    let finished = false;
    const chunks: Blob[] = [];

    const startSec = Math.max(0, opts.trimStart);
    const endSec = Math.max(startSec + 0.25, opts.trimEnd || opts.videoDuration || 30);
    const expectedRealMs = Math.max(
      1500,
      ((endSec - startSec) / Math.max(0.5, opts.playbackSpeed || 1)) * 1000
    );

    const cleanup = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore
      }
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    };

    const failToOriginal = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(hardTimeout);
      cleanup();
      resolve(opts.originalFile);
    };

    const hardTimeout = window.setTimeout(failToOriginal, expectedRealMs + 15000);

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const selectedMime = mimeCandidates.find(
      (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
    );

    const beginRender = async () => {
      try {
        const canvasStream: MediaStream = (canvas as any).captureStream(30);
        const combinedStream = new MediaStream();
        canvasStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));

        // Capture source video audio if not muted
        if (opts.videoVolume > 0) {
          try {
            const Ctx = window.AudioContext || (window as any).webkitAudioContext;
            if (Ctx) {
              audioCtx = new Ctx();
              const source = audioCtx.createMediaElementSource(video);
              const gain = audioCtx.createGain();
              gain.gain.value = Math.max(0, Math.min(1, opts.videoVolume / 100));
              const dest = audioCtx.createMediaStreamDestination();
              source.connect(gain);
              gain.connect(dest);
              dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
              video.muted = false;
            }
          } catch {
            // Fallback to captureStream audio if available on element
            try {
              const elStream: MediaStream | undefined =
                typeof (video as any).captureStream === 'function'
                  ? (video as any).captureStream()
                  : typeof (video as any).mozCaptureStream === 'function'
                    ? (video as any).mozCaptureStream()
                    : undefined;
              elStream?.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
            } catch {
              // Video-only render fallback
            }
          }
        }

        recorder = new MediaRecorder(
          combinedStream,
          selectedMime ? { mimeType: selectedMime, videoBitsPerSecond: 2_600_000 } : undefined
        );

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        recorder.onstop = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(hardTimeout);
          cleanup();
          if (chunks.length === 0) {
            resolve(opts.originalFile);
            return;
          }
          const mime = selectedMime || 'video/webm';
          const renderedBlob = new Blob(chunks, { type: mime });
          if (renderedBlob.size < 1024) {
            resolve(opts.originalFile);
            return;
          }
          const ext = mime.includes('mp4') ? 'mp4' : 'webm';
          resolve(new File([renderedBlob], `clip_edited_${Date.now()}.${ext}`, { type: mime }));
        };

        recorder.onerror = () => failToOriginal();

        const drawFrame = () => {
          if (finished) return;
          const vw = video.videoWidth || 720;
          const vh = video.videoHeight || 1280;

          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          if (opts.cssFilter && opts.cssFilter !== 'none') {
            ctx.filter = opts.cssFilter;
          }

          if (opts.mirrorHorizontally) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }

          const scale =
            opts.fitMode === 'cover'
              ? Math.max(canvas.width / vw, canvas.height / vh)
              : Math.min(canvas.width / vw, canvas.height / vh);
          const dw = vw * scale;
          const dh = vh * scale;
          const dx = (canvas.width - dw) / 2;
          const dy = (canvas.height - dh) / 2;
          ctx.drawImage(video, dx, dy, dw, dh);
          ctx.restore();

          if (opts.overlays.length > 0) {
            drawClipOverlays(ctx, canvas.width, canvas.height, opts.overlays);
          }

          const progressRatio = Math.min(
            1,
            Math.max(0, (video.currentTime - startSec) / Math.max(0.1, endSec - startSec))
          );
          opts.onProgress?.(Math.round(progressRatio * 100), 'rendering');

          if (video.currentTime >= endSec || video.ended) {
            if (recorder && recorder.state === 'recording') {
              recorder.stop();
            }
            return;
          }
          rafId = requestAnimationFrame(drawFrame);
        };

        recorder.start(150);
        await video.play();
        rafId = requestAnimationFrame(drawFrame);
      } catch {
        failToOriginal();
      }
    };

    video.onerror = () => failToOriginal();
    video.onloadedmetadata = () => {
      try {
        video.currentTime = startSec;
      } catch {
        failToOriginal();
      }
    };
    let started = false;
    video.onseeked = () => {
      if (started || finished) return;
      started = true;
      void beginRender();
    };
  });
}
