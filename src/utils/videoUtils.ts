// Utility functions for video link conversion, numbers formatting, durations and time-ago.
import { isAndroidApkWebView } from './mediaDownloadShare';

export function shouldPauseMediaInBackground(): boolean {
  if (typeof document === 'undefined') return false;
  if (!isAndroidApkWebView()) return false;
  return Boolean(document.hidden || document.visibilityState === 'hidden');
}

export type VideoType = 'youtube' | 'drive' | 'direct' | 'unsupported';

export interface ParsedVideo {
  type: VideoType;
  embedUrl: string;
  youtubeId?: string;
}

export type PlaybackQuality = 'Auto' | '1080p' | '720p' | '480p' | '360p';

const failedCloudinaryPlaybackTransforms = new Set<string>();

export function markCloudinaryTransformFailed(url: string): void {
  if (url) failedCloudinaryPlaybackTransforms.add(url);
}

export function normalizePlaybackQuality(label?: string): PlaybackQuality {
  const s = (label || '').toLowerCase();
  if (s.includes('360')) return '360p';
  if (s.includes('480')) return '480p';
  if (s.includes('720')) return '720p';
  if (s.includes('1080') && !s.includes('auto')) return '1080p';
  return 'Auto';
}

export function getOptimizedVideoStreamUrl(
  rawUrl: string,
  options?: {
    quality?: string;
    isShort?: boolean;
    fileSizeBytes?: number;
    duration?: number;
  }
): string {
  if (!rawUrl || !rawUrl.includes('res.cloudinary.com') || !rawUrl.includes('/video/upload/')) {
    return rawUrl;
  }
  if (/\.m3u8(\?.*)?$/i.test(rawUrl) || /\.mpd(\?.*)?$/i.test(rawUrl)) {
    return rawUrl;
  }

  const uploadMarker = '/video/upload/';
  const markerIdx = rawUrl.indexOf(uploadMarker);
  if (markerIdx === -1) return rawUrl;

  const afterUpload = rawUrl.slice(markerIdx + uploadMarker.length);
  const firstSegment = afterUpload.split('/')[0] || '';
  const hasExistingTransform =
    !/^v\d+$/.test(firstSegment) &&
    afterUpload.includes('/') &&
    (firstSegment.includes(',') || /^(f_|q_|vc_|w_|h_|c_|so_|sp_)/.test(firstSegment));
  if (hasExistingTransform) {
    return rawUrl;
  }

  const quality = normalizePlaybackQuality(options?.quality);
  const sizeBytes = options?.fileSizeBytes || 0;
  const durationSec = options?.duration || 0;

  let transform = '';
  if (quality === '360p') {
    transform = 'f_mp4,vc_h264,q_auto:eco,c_limit,h_360';
  } else if (quality === '480p') {
    transform = 'f_mp4,vc_h264,q_auto:eco,c_limit,h_480';
  } else if (quality === '720p') {
    transform = 'f_mp4,vc_h264,q_auto:good,c_limit,h_720';
  } else if (quality === '1080p') {
    if (sizeBytes > 40 * 1024 * 1024 || durationSec > 240) {
      return rawUrl;
    }
    transform = 'f_mp4,vc_h264,q_auto:good,c_limit,h_1080';
  } else {
    // Auto mode: serve browser-native MP4/WebM streams directly from CDN edge for instant HTTP 206 byte-range start
    // (on-the-fly Cloudinary transforms stall/423 when not pre-generated). Only transcode non-web formats.
    const needsContainerConversion = /\.(mov|mkv|avi|flv|wmv)(\?.*)?$/i.test(rawUrl);
    if (!needsContainerConversion) {
      return rawUrl;
    }
    transform = options?.isShort
      ? 'f_mp4,vc_h264,q_auto:good,c_limit,w_720'
      : 'f_mp4,vc_h264,q_auto:good,c_limit,w_1280';
  }

  const optimizedUrl = `${rawUrl.slice(0, markerIdx + uploadMarker.length)}${transform}/${afterUpload}`.replace(
    /\.(mov|mkv|avi|webm|m4v|flv|wmv)(\?.*)?$/i,
    '.mp4$2'
  );
  if (failedCloudinaryPlaybackTransforms.has(optimizedUrl)) {
    return rawUrl;
  }
  return optimizedUrl;
}

const prewarmedVideoUrls = new Map<string, number>();

export function prewarmVideoPlayback(
  rawUrl?: string,
  options?: { isShort?: boolean; fileSizeBytes?: number; duration?: number }
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !rawUrl) return;
  const parsed = parseVideoUrl(rawUrl);
  if (parsed.type !== 'direct' || !parsed.embedUrl) return;

  const streamUrl = getOptimizedVideoStreamUrl(parsed.embedUrl, options);
  if (!streamUrl || streamUrl.startsWith('blob:')) return;

  const now = Date.now();
  const lastWarmed = prewarmedVideoUrls.get(streamUrl);
  if (lastWarmed && now - lastWarmed < 60_000) return;
  prewarmedVideoUrls.set(streamUrl, now);

  try {
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    probe.playsInline = true;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        probe.removeAttribute('src');
        probe.load();
      } catch {}
    };
    const timer = window.setTimeout(cleanup, 4000);
    probe.onloadedmetadata = () => {
      window.clearTimeout(timer);
      cleanup();
    };
    probe.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
    };
    probe.src = streamUrl;
  } catch {
    // Ignore prewarm failures
  }
}

function getVideoSourceDuration(source: File | string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const mediaUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
    let settled = false;
    let seekFallbackTimer: number | undefined;
    const timeout = window.setTimeout(() => {
      finish(new Error('Could not determine the video duration. Please try another video file.'));
    }, 120000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      if (seekFallbackTimer !== undefined) window.clearTimeout(seekFallbackTimer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (typeof source !== 'string') URL.revokeObjectURL(mediaUrl);
    };

    const finish = (error?: Error, duration?: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else if (duration && Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error('Could not determine the video duration. Please try another video file.'));
    };

    const readFiniteDuration = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(undefined, video.duration);
      }
    };

    const playToEnd = () => {
      if (settled || !video.paused) return;
      video.muted = true;
      video.play().catch(error => {
        finish(error instanceof Error ? error : new Error('Could not read the video duration.'));
      });
    };

    video.preload = 'auto';
    video.muted = true;
    video.onloadedmetadata = () => {
      readFiniteDuration();
      if (!settled && !Number.isFinite(video.duration)) {
        try {
          const lastSeekableRange = video.seekable.length - 1;
          const seekEnd = lastSeekableRange >= 0 ? video.seekable.end(lastSeekableRange) : NaN;
          video.currentTime = Number.isFinite(seekEnd) && seekEnd > 0 ? seekEnd : Number.MAX_SAFE_INTEGER;
          seekFallbackTimer = window.setTimeout(playToEnd, 1500);
        } catch {
          playToEnd();
        }
      }
    };
    video.ondurationchange = readFiniteDuration;
    video.onseeked = () => {
      readFiniteDuration();
      if (!settled && !Number.isFinite(video.duration)) {
        if (seekFallbackTimer !== undefined) window.clearTimeout(seekFallbackTimer);
        playToEnd();
      }
    };
    video.ontimeupdate = () => {
      readFiniteDuration();
      if (!settled && video.ended && Number.isFinite(video.currentTime) && video.currentTime > 0) {
        finish(undefined, video.currentTime);
      }
    };
    video.onended = () => {
      readFiniteDuration();
      if (!settled && Number.isFinite(video.currentTime) && video.currentTime > 0) {
        finish(undefined, video.currentTime);
      }
    };
    video.onerror = () => finish(new Error('Could not read the selected video file.'));
    video.src = mediaUrl;
  });
}

export function getVideoFileDuration(file: File): Promise<number> {
  return getVideoSourceDuration(file);
}

export function getVideoUrlDuration(url: string): Promise<number> {
  return getVideoSourceDuration(url);
}

export function parseVideoUrl(url: string): ParsedVideo {
  if (!url) return { type: 'unsupported', embedUrl: '' };

  const cleanUrl = url.trim();

  // YouTube Live matchers (e.g. https://www.youtube.com/live/XGym1ByjKHw?si=...)
  const liveRegExp = /\/live\/([a-zA-Z0-9\-_]{11})/;
  const liveMatch = cleanUrl.match(liveRegExp);
  if (liveMatch && liveMatch[1]) {
    const videoId = liveMatch[1];
    return {
      type: 'youtube',
      youtubeId: videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&controls=1&modestbranding=1&rel=0&showinfo=0&iv_load_policy=3&live=1`
    };
  }

  // YouTube matchers
  const ytRegExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|live\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = cleanUrl.match(ytRegExp);

  if (match && match[2].length === 11) {
    const videoId = match[2];
    return {
      type: 'youtube',
      youtubeId: videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&modestbranding=1&rel=0&showinfo=0&iv_load_policy=3&disablekb=1`
    };
  }

  // YouTube Shorts matchers
  const shortsRegExp = /\/shorts\/([a-zA-Z0-9\-_]{11})/;
  const shortsMatch = cleanUrl.match(shortsRegExp);
  if (shortsMatch && shortsMatch[1]) {
    const videoId = shortsMatch[1];
    return {
      type: 'youtube',
      youtubeId: videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&modestbranding=1&rel=0&showinfo=0&iv_load_policy=3&disablekb=1&loop=1&playlist=${videoId}`
    };
  }

  // Google Drive matchers
  if (cleanUrl.includes('drive.google.com')) {
    const driveRegExp = /\/file\/d\/([a-zA-Z0-9\-_]+)/;
    const driveMatch = cleanUrl.match(driveRegExp);
    if (driveMatch && driveMatch[1]) {
      return {
        type: 'drive',
        embedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`
      };
    }
  }

  // Direct MP4 / WebM / Cloudinary video files
  if (
    cleanUrl.includes('cloudinary.com') ||
    cleanUrl.includes('firebasestorage.googleapis.com') ||
    cleanUrl.match(/\.(mp4|webm|ogg|mov|m4v|m3u8)(\?.*)?$/i) || 
    cleanUrl.startsWith('https://assets.mixkit.co/') ||
    cleanUrl.startsWith('blob:')
  ) {
    return {
      type: 'direct',
      embedUrl: cleanUrl
    };
  }

  // Generic direct fallback if url is https and not matching embeds
  if (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) {
    return {
      type: 'direct',
      embedUrl: cleanUrl
    };
  }

  // Unsupported url format
  return {
    type: 'unsupported',
    embedUrl: ''
  };
}

// Automatically extract thumbnail scene from video URL
export function extractVideoThumbnail(url: string): string | null {
  if (!url) return null;
  
  // 1. Embedded video thumbnail
  const parsed = parseVideoUrl(url);
  if (parsed.type === 'youtube' && parsed.youtubeId) {
    return `https://img.youtube.com/vi/${parsed.youtubeId}/hqdefault.jpg`;
  }

  // 2. Cloud media native frame scene capture at 1.5 seconds
  if (url.includes('cloudinary.com')) {
    if (url.includes('/video/upload/')) {
      return url
        .replace('/video/upload/', '/video/upload/so_1.5,f_jpg/')
        .replace(/\.(mp4|webm|mov|m4v|ogg)(\?.*)?$/i, '.jpg');
    }
    return url.replace(/\.(mp4|webm|mov|m4v|ogg)(\?.*)?$/i, '.jpg');
  }

  return null;
}

// Helper to capture a real frame from a video file using HTML5 Canvas (fast mobile-safe downscale & decoder cleanup)
export function captureFrameFromVideoFile(file: File, seekTimeSeconds: number = 0.5): Promise<{ blob: Blob; dataUrl: string } | null> {
  return new Promise((resolve) => {
    let settled = false;
    let blobUrl = '';
    let video: HTMLVideoElement | null = null;
    let seekFallbackTimer: number | undefined;
    let hardTimeout: number | undefined;

    const cleanup = () => {
      if (seekFallbackTimer !== undefined) window.clearTimeout(seekFallbackTimer);
      if (hardTimeout !== undefined) window.clearTimeout(hardTimeout);
      if (video) {
        try {
          video.onloadedmetadata = null;
          video.onloadeddata = null;
          video.onseeked = null;
          video.onerror = null;
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          // ignore
        }
        video = null;
      }
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
        blobUrl = '';
      }
    };

    const finish = (result: { blob: Blob; dataUrl: string } | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const extractFromElement = (el: HTMLVideoElement) => {
      if (settled || el.readyState < 2 || !el.videoWidth || !el.videoHeight) return;
      try {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(el.videoWidth, el.videoHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(el.videoWidth * scale));
        canvas.height = Math.max(2, Math.round(el.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              finish({ blob, dataUrl });
            } else {
              finish(null);
            }
          },
          'image/jpeg',
          0.85
        );
      } catch (canvasErr) {
        console.error('Canvas frame extraction failed:', canvasErr);
        finish(null);
      }
    };

    try {
      video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      blobUrl = URL.createObjectURL(file);

      hardTimeout = window.setTimeout(() => {
        if (video && video.readyState >= 2) {
          extractFromElement(video);
        } else {
          finish(null);
        }
      }, 3500);

      video.onloadedmetadata = () => {
        if (!video || settled) return;
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3;
        const targetTime = Math.min(seekTimeSeconds, Math.max(0.15, duration * 0.12));
        try {
          video.currentTime = targetTime;
        } catch {
          // Wait for loadeddata fallback
        }
        seekFallbackTimer = window.setTimeout(() => {
          if (video && !settled && video.readyState >= 2) {
            extractFromElement(video);
          }
        }, 900);
      };

      video.onseeked = () => {
        if (video) extractFromElement(video);
      };

      video.onerror = () => finish(null);
      video.src = blobUrl;
    } catch (err) {
      console.error('Frame capture setup error:', err);
      finish(null);
    }
  });
}

// Convert numbers like 14200 into "14.2K"
export function formatViews(count: number): string {
  if (count === undefined || count === null) return '0 views';
  if (count >= 1000000) {
    return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M views';
  }
  if (count >= 1000) {
    return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'K views';
  }
  return `${count} ${count === 1 ? 'view' : 'views'}`;
}

export function formatSubscribers(count: number): string {
  if (count === undefined || count === null || count < 0) return '0 followers';
  if (count >= 1000000) {
    return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M followers';
  }
  if (count >= 1000) {
    return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'K followers';
  }
  return `${count} ${count === 1 ? 'follower' : 'followers'}`;
}

// Convert duration seconds into "mm:ss" or "hh:mm:ss"
export function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  const formattedSecs = secs < 10 ? `0${secs}` : secs;

  if (hrs > 0) {
    const formattedMins = mins < 10 ? `0${mins}` : mins;
    return `${hrs}:${formattedMins}:${formattedSecs}`;
  }
  return `${mins}:${formattedSecs}`;
}

export function parseDateMs(input: unknown): number {
  if (input === null || input === undefined || input === '') return 0;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return 0;
    return input < 1e12 ? input * 1000 : input;
  }
  if (input instanceof Date) {
    const ms = input.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof input === 'string') {
    const ms = Date.parse(input);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof input === 'object') {
    const obj = input as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
      _seconds?: number;
      _nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof obj.toDate === 'function') {
      const ms = obj.toDate().getTime();
      return Number.isFinite(ms) ? ms : 0;
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      const nanos = typeof obj.nanoseconds === 'number'
        ? obj.nanoseconds
        : (typeof obj._nanoseconds === 'number' ? obj._nanoseconds : 0);
      return secs * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return 0;
}

export function formatShortDate(input: unknown): string {
  const ms = parseDateMs(input);
  if (!ms) return 'Unknown';
  return new Date(ms).toLocaleDateString();
}

// Relative time format e.g. "2 hours ago"
export function formatTimeAgo(dateInput: unknown): string {
  const ms = parseDateMs(dateInput);
  if (!ms) return '';
  const seconds = Math.floor((Date.now() - ms) / 1000);

  if (seconds < 60) return 'Just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  const years = Math.floor(months / 12);
  return `${years}yr ago`;
}

// Get user profile initial letter (YouTube single-letter standard)
export function getInitials(name: string): string {
  if (!name) return 'S';
  const clean = name.replace(/^@/, '').trim();
  if (!clean) return 'S';
  const match = clean.match(/[a-zA-Z0-9\u0900-\u097F]/);
  return (match ? match[0] : clean[0]).toUpperCase();
}

export const STOP_ALL_MEDIA_EVENT = 'socialindia:stop-all-media';

export interface StopAllMediaDetail {
  unload?: boolean;
  skipOrigin?: string;
}

const managedAudioInstances = new Set<HTMLMediaElement>();
let globalMediaLifecycleInstalled = false;
let activePlaybackOwnerToken: symbol | null = null;

function extractMediaCanonicalKey(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const clean = rawUrl.trim();
  if (!clean) return '';
  if (clean.startsWith('blob:') || clean.startsWith('data:')) {
    return clean;
  }
  try {
    const parsed = new URL(clean, typeof window !== 'undefined' ? window.location.origin : 'https://socialindia.web.app');
    let pathname = parsed.pathname.replace(/\/+$/, '');
    // Strip on-the-fly Cloudinary delivery transform segment so raw & optimized match
    const uploadMarker = '/video/upload/';
    const uploadIdx = pathname.indexOf(uploadMarker);
    if (uploadIdx !== -1) {
      const afterUpload = pathname.slice(uploadIdx + uploadMarker.length);
      const parts = afterUpload.split('/');
      if (
        parts.length > 1 &&
        !/^v\d+$/.test(parts[0]) &&
        (parts[0].includes(',') || /^(f_|q_|vc_|w_|h_|c_|so_|sp_)/.test(parts[0]))
      ) {
        pathname = `${pathname.slice(0, uploadIdx + uploadMarker.length)}${parts.slice(1).join('/')}`;
      }
      pathname = pathname.replace(/\.(mov|mkv|avi|webm|m4v|flv|wmv|mp4)$/i, '');
    }
    return `${parsed.origin}${pathname}`.toLowerCase();
  } catch {
    return clean.split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase();
  }
}

export function areMediaUrlsEquivalent(a?: string, b?: string): boolean {
  const keyA = extractMediaCanonicalKey(a);
  const keyB = extractMediaCanonicalKey(b);
  return Boolean(keyA && keyB && keyA === keyB);
}

const ytApiReadyCallbacks = new Set<() => void>();
let ytApiHookInstalled = false;

export function ensureYouTubeIframeApi(onReady: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  if (window.YT && window.YT.Player) {
    onReady();
    return () => {};
  }

  ytApiReadyCallbacks.add(onReady);

  if (!ytApiHookInstalled) {
    ytApiHookInstalled = true;
    const prevReady = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {}
      }
      const pending = Array.from(ytApiReadyCallbacks);
      ytApiReadyCallbacks.clear();
      pending.forEach((cb) => {
        try {
          cb();
        } catch {}
      });
    };
  }

  if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    const firstScriptTag = document.getElementsByTagName('script')[0];
    if (firstScriptTag?.parentNode) {
      firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
    } else {
      document.head?.appendChild(tag);
    }
  }

  return () => {
    ytApiReadyCallbacks.delete(onReady);
  };
}

export function registerManagedAudio<T extends HTMLMediaElement>(media: T | null | undefined): T | null | undefined {
  if (!media) return media;
  managedAudioInstances.add(media);
  const cleanup = () => {
    managedAudioInstances.delete(media);
  };
  media.addEventListener('ended', cleanup, { once: true });
  return media;
}

export function unregisterManagedAudio(media: HTMLMediaElement | null | undefined): void {
  if (!media) return;
  managedAudioInstances.delete(media);
}

function silenceAndPauseMediaElement(media: HTMLMediaElement, unload = false): void {
  try {
    media.pause();
    media.muted = true;
    media.defaultMuted = true;
    media.volume = 0;
    if (unload) {
      try {
        media.currentTime = 0;
      } catch {}
      media.removeAttribute('src');
      media.load();
    }
  } catch {}
}

function isElementAllowed(
  el: Element,
  keepMedia?: {
    video?: HTMLMediaElement | null;
    audio?: HTMLMediaElement | null;
    ytHost?: HTMLElement | null;
    driveIframe?: HTMLElement | null;
    extraElements?: Array<HTMLMediaElement | null | undefined>;
  }
): boolean {
  if (!keepMedia) return false;
  if (el === keepMedia.video || el === keepMedia.audio || el === keepMedia.driveIframe) {
    return true;
  }
  if (keepMedia.extraElements?.some((extra) => extra === el)) {
    return true;
  }
  if (keepMedia.ytHost && keepMedia.ytHost.contains(el)) {
    return true;
  }
  return false;
}

function stopEmbeddedPlayerIframes(
  unload = false,
  keepMedia?: {
    ytHost?: HTMLElement | null;
    driveIframe?: HTMLElement | null;
  }
): void {
  if (typeof document === 'undefined') return;
  try {
    document.querySelectorAll('iframe').forEach((iframe) => {
      if (isElementAllowed(iframe, keepMedia)) return;
      const src = iframe.getAttribute('src') || '';
      const isYouTube = src.includes('youtube.com/embed') || src.includes('youtube-nocookie.com/embed');
      const isDrive = src.includes('drive.google.com/file');
      if (isYouTube) {
        try {
          iframe.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'mute', args: [] }),
            '*'
          );
          iframe.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
            '*'
          );
          iframe.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'stopVideo', args: [] }),
            '*'
          );
          iframe.contentWindow?.postMessage('{"event":"command","func":"mute","args":""}', '*');
          iframe.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
          iframe.contentWindow?.postMessage('{"event":"command","func":"stopVideo","args":""}', '*');
        } catch {}
      }
      if (unload && (isYouTube || isDrive) && src !== 'about:blank') {
        try {
          iframe.setAttribute('src', 'about:blank');
        } catch {}
      }
    });
  } catch {}
}

export function claimMediaPlaybackSession(
  ownerToken: symbol,
  keepMedia?: {
    video?: HTMLMediaElement | null;
    audio?: HTMLMediaElement | null;
    ytHost?: HTMLElement | null;
    driveIframe?: HTMLElement | null;
    extraElements?: Array<HTMLMediaElement | null | undefined>;
  }
): void {
  activePlaybackOwnerToken = ownerToken;
  if (typeof document === 'undefined') return;

  try {
    document.querySelectorAll('video, audio').forEach((el) => {
      if (isElementAllowed(el, keepMedia)) return;
      silenceAndPauseMediaElement(el as HTMLMediaElement, false);
    });
  } catch {}

  if (managedAudioInstances.size > 0) {
    managedAudioInstances.forEach((media) => {
      if (isElementAllowed(media, keepMedia)) return;
      silenceAndPauseMediaElement(media, false);
    });
  }

  stopEmbeddedPlayerIframes(false, keepMedia);
}

export function releaseMediaPlaybackSession(ownerToken: symbol): void {
  if (activePlaybackOwnerToken === ownerToken) {
    activePlaybackOwnerToken = null;
  }
}

export function isMediaPlaybackOwner(ownerToken: symbol): boolean {
  return activePlaybackOwnerToken === ownerToken;
}

export function stopAllMediaPlayback(options?: {
  unload?: boolean;
  excludeContainer?: HTMLElement | null;
  skipOrigin?: string;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const unload = options?.unload !== false;
  const excludeContainer = options?.excludeContainer || null;
  const skipOrigin = options?.skipOrigin;

  if (!skipOrigin) {
    activePlaybackOwnerToken = null;
  }

  try {
    window.dispatchEvent(
      new CustomEvent<StopAllMediaDetail>(STOP_ALL_MEDIA_EVENT, {
        detail: { unload, skipOrigin },
      })
    );
  } catch {}

  try {
    document.querySelectorAll('video, audio').forEach((el) => {
      if (excludeContainer && excludeContainer.contains(el)) return;
      silenceAndPauseMediaElement(el as HTMLMediaElement, unload);
    });
  } catch {}

  if (managedAudioInstances.size > 0) {
    managedAudioInstances.forEach((media) => {
      if (excludeContainer && excludeContainer.contains(media)) return;
      silenceAndPauseMediaElement(media, unload);
    });
  }

  stopEmbeddedPlayerIframes(unload, excludeContainer ? { ytHost: excludeContainer } : undefined);

  try {
    if ('mediaSession' in navigator && navigator.mediaSession) {
      navigator.mediaSession.playbackState = 'none';
    }
  } catch {}
}

export function installGlobalMediaLifecycleListeners(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || globalMediaLifecycleInstalled) {
    return;
  }
  globalMediaLifecycleInstalled = true;

  (window as any).__socialIndiaStopAllMedia = (unload = true) => {
    stopAllMediaPlayback({ unload: Boolean(unload) });
  };

  const handleBackgroundUnload = () => {
    stopAllMediaPlayback({ unload: true });
  };

  const handleVisibilityChange = () => {
    if (shouldPauseMediaInBackground()) {
      stopAllMediaPlayback({ unload: false });
    }
  };

  window.addEventListener('pagehide', handleBackgroundUnload);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  document.addEventListener('freeze', handleBackgroundUnload);
}
