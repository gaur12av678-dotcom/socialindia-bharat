import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  RotateCcw,
  Sparkles,
  Music,
  Clock,
  Gauge,
  Image as ImageIcon,
  Check,
  ArrowLeft,
  Sliders,
  Type,
  Smile,
  Volume2,
  VolumeX,
  Upload,
  Loader2,
  AlertCircle,
  Play,
  Pause,
  Trash2,
  Undo2,
  Zap,
  Globe,
  Lock,
  EyeOff,
  ChevronRight,
  Plus,
  Search,
  Mic,
  MicOff,
  LayoutGrid,
  Maximize,
  Minimize,
  Pencil,
  Scissors,
  Film,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRouter } from '../../hooks/useRouter';
import { videoService, getCloudinaryConfigAsync, MAX_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_LABEL } from '../../services/videoService';
import { soundService } from '../../services/soundService';
import { SoundTrack } from '../../types';
import { useTranslation } from '../../i18n';
import { categoriesList } from '../../pages/Home';
import { markCreatorHasUploaded, rewardVideoUploadPoints } from '../../utils/creatorEncouragement';
import {
  MAX_CLIP_DURATION_SECONDS,
  RECORDER_DURATION_OPTIONS,
  extractFilmstripFrames,
  hasBakeableClipEdits,
  hasTrimEdits,
  hasVisualOrAudioBakeEdits,
  renderEditedClipFile,
  trimClipFileFast,
  applyCloudinaryTrimTransform,
  ClipOverlayExportItem,
} from '../../utils/clipExport';
import { STOP_ALL_MEDIA_EVENT, formatDuration, registerManagedAudio, unregisterManagedAudio } from '../../utils/videoUtils';
import { ClipCoverPicker } from './ClipCoverPicker';

interface MobileShortsStudioProps {
  isOpen: boolean;
  onClose: () => void;
  initialSound?: SoundTrack | null;
}

interface OverlayText extends ClipOverlayExportItem {
  fontStyle: 'sans' | 'display' | 'serif' | 'mono';
  size: 'sm' | 'md' | 'lg';
}

const FILTER_PRESETS = [
  { id: 'normal', name: 'Normal', filter: 'none' },
  { id: 'vivid', name: 'Vivid', filter: 'saturate(1.4) contrast(1.08)' },
  { id: 'cinematic', name: 'Cinema', filter: 'contrast(1.22) brightness(0.95) saturate(1.12)' },
  { id: 'warm', name: 'Warm', filter: 'sepia(0.28) saturate(1.25) hue-rotate(-8deg)' },
  { id: 'vintage', name: 'Vintage', filter: 'sepia(0.45) contrast(1.12) brightness(0.92)' },
  { id: 'mono', name: 'B&W', filter: 'grayscale(1) contrast(1.22)' },
  { id: 'sunset', name: 'Sunset', filter: 'saturate(1.45) hue-rotate(-18deg) brightness(1.04)' },
  { id: 'cool', name: 'Crisp', filter: 'contrast(1.15) saturate(1.1) hue-rotate(8deg)' },
];

const QUICK_HASHTAGS = [
  '#Clips',
  '#Trending',
  '#Bharat',
  '#Viral',
  '#Desi',
  '#Comedy',
  '#India',
  '#SocialIndia',
];

const QUICK_EMOJIS = ['🔥', '🇮🇳', '❤️', '😂', '⚡', '👏', '🎉', '🚀', '💯', '🤩', '✨', '🙌'];

const STICKER_SHEET_ITEMS = [
  '🔥', '🇮🇳', '❤️', '😂', '⚡', '👏', '🎉', '🚀', '💯',
  '🤩', '✨', '🙌', '🚩', '🎬', '🍿', '👑', '💥', '🎵',
];

const TEXT_COLORS = [
  { hex: '#FFFFFF', name: 'White' },
  { hex: '#FFDD00', name: 'Yellow' },
  { hex: '#FF3B30', name: 'Red' },
  { hex: '#00E5FF', name: 'Cyan' },
  { hex: '#34C759', name: 'Green' },
  { hex: '#FF007A', name: 'Pink' },
  { hex: '#AF52DE', name: 'Purple' },
  { hex: '#000000', name: 'Black' },
];

function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MobileShortsStudio: React.FC<MobileShortsStudioProps> = ({
  isOpen,
  onClose,
  initialSound,
}) => {
  const { currentUser, currentUserProfile, addToast, refreshProfile, updateUserProfileState } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  // Studio Phase: 'record' -> 'edit' -> 'details'
  const [phase, setPhase] = useState<'record' | 'edit' | 'details'>('record');

  // Camera & Recorder States
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [permissionState, setPermissionState] = useState<'prompt' | 'granted' | 'denied' | 'unsupported' | 'error'>('prompt');
  const [permissionError, setPermissionError] = useState<string>('');
  const [maxDuration, setMaxDuration] = useState<(typeof RECORDER_DURATION_OPTIONS)[number]>(30);
  const [recordingSpeed, setRecordingSpeed] = useState<number>(1);
  const [countdownTimer, setCountdownTimer] = useState<0 | 3 | 10>(0);
  const [activeCountdown, setActiveCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [activeFilterId, setActiveFilterId] = useState('normal');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorchSupport, setHasTorchSupport] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [showRuleOfThirds, setShowRuleOfThirds] = useState(false);
  const [showRecordFilters, setShowRecordFilters] = useState(false);

  const [cameraFeedReady, setCameraFeedReady] = useState(false);
  const [isSourcePortrait916, setIsSourcePortrait916] = useState(true);
  const [recordedNeedsMirror, setRecordedNeedsMirror] = useState(false);

  // Sound States
  const [selectedSound, setSelectedSound] = useState<SoundTrack | null>(initialSound || null);
  const [soundModalOpen, setSoundModalOpen] = useState(false);
  const [librarySounds, setLibrarySounds] = useState<SoundTrack[]>([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [playingPreviewSoundId, setPlayingPreviewSoundId] = useState<string | null>(null);
  const [soundCategory, setSoundCategory] = useState<string>('All');
  const [soundSearchQuery, setSoundSearchQuery] = useState<string>('');
  const soundAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!soundModalOpen) return;
    let cancelled = false;
    setLoadingSounds(true);
    soundService
      .getSounds()
      .then((tracks) => {
        if (!cancelled) {
          setLibrarySounds(tracks);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLibrarySounds([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSounds(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [soundModalOpen]);

  // DOM & Blob Lifecycle Refs
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const recordCanvasStreamRef = useRef<MediaStream | null>(null);
  const recordRafRef = useRef<number | null>(null);
  const cameraRequestIdRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const customThumbInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string>('');
  const thumbnailUrlRef = useRef<string>('');

  // Editor States
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [videoDuration, setVideoDuration] = useState<number>(15);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(15);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('cover');
  const [videoVolume, setVideoVolume] = useState<number>(100);
  const [soundVolume, setSoundVolume] = useState<number>(100);
  const [editTab, setEditTab] = useState<'none' | 'trim' | 'sound' | 'text' | 'filter' | 'stickers' | 'speed'>('trim');
  const [filmstripFrames, setFilmstripFrames] = useState<string[]>([]);
  const [overlays, setOverlays] = useState<OverlayText[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [draggingOverlayId, setDraggingOverlayId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [inputTextModalOpen, setInputTextModalOpen] = useState(false);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [newTextValue, setNewTextValue] = useState('');
  const [newTextColor, setNewTextColor] = useState('#FFFFFF');
  const [newTextBgMode, setNewTextBgMode] = useState<'transparent' | 'boxed' | 'solid'>('boxed');
  const [newTextFont, setNewTextFont] = useState<'sans' | 'display' | 'serif' | 'mono'>('sans');
  const [newTextSize, setNewTextSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [autoMutedFallback, setAutoMutedFallback] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState<number>(0);
  const editVideoRef = useRef<HTMLVideoElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const scrubberVideoRef = useRef<HTMLVideoElement | null>(null);
  const customThumbSelectedRef = useRef(false);
  const activeClipMetaAppliedRef = useRef('');
  const filmstripStartedForUrlRef = useRef('');
  const filmstripTimerRef = useRef<number | null>(null);
  const isFromGalleryClipRef = useRef(false);
  const recordedDurationHintRef = useRef<number | undefined>(undefined);
  const coverCaptureStateRef = useRef<{ url: string; initialCaptured: boolean; upgraded: boolean }>({
    url: '',
    initialCaptured: false,
    upgraded: false,
  });

  // Publish & Cover States
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState<string>('');
  const [framePickerOpen, setFramePickerOpen] = useState(false);
  const [scrubberTime, setScrubberTime] = useState<number>(0);
  const [coverSource, setCoverSource] = useState<'auto' | 'frame' | 'custom'>('auto');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('All');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [commentsMode, setCommentsMode] = useState<'allow' | 'hold' | 'disabled'>(() =>
    currentUserProfile?.allowComments === false ? 'disabled' : 'allow'
  );
  const commentsModeTouchedRef = useRef(false);
  const [madeForKids, setMadeForKids] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState<number>(10);

  const isCreatorMonetized = Boolean(
    currentUserProfile?.isMonetized ||
    currentUserProfile?.monetizationStatus === 'approved' ||
    currentUserProfile?.role === 'admin'
  );

  // Publishing Progress
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishError, setPublishError] = useState<string | null>(null);

  const setManagedPreviewUrl = useCallback((nextUrl: string) => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:') && previewUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }, []);

  const setManagedThumbnailUrl = useCallback((nextUrl: string) => {
    if (thumbnailUrlRef.current && thumbnailUrlRef.current.startsWith('blob:') && thumbnailUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(thumbnailUrlRef.current);
    }
    thumbnailUrlRef.current = nextUrl;
    setThumbnailPreviewUrl(nextUrl);
  }, []);

  // Stop & release camera & any canvas recording stream
  const stopCamera = useCallback(() => {
    cameraRequestIdRef.current += 1;
    if (recordRafRef.current !== null) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = null;
    }
    recordCanvasStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordCanvasStreamRef.current = null;
    cameraStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraFeedReady(false);
    setTorchOn(false);
  }, []);

  const stopStudioMedia = useCallback((unloadSrc = false) => {
    if (filmstripTimerRef.current !== null) {
      window.clearTimeout(filmstripTimerRef.current);
      filmstripTimerRef.current = null;
    }
    if (soundAudioRef.current) {
      unregisterManagedAudio(soundAudioRef.current);
      try {
        soundAudioRef.current.pause();
        soundAudioRef.current.muted = true;
        soundAudioRef.current.volume = 0;
        if (unloadSrc) {
          soundAudioRef.current.currentTime = 0;
          soundAudioRef.current.removeAttribute('src');
          soundAudioRef.current.load();
        }
      } catch {}
    }
    if (editVideoRef.current) {
      try {
        editVideoRef.current.pause();
        if (unloadSrc) {
          editVideoRef.current.muted = true;
          editVideoRef.current.volume = 0;
          editVideoRef.current.removeAttribute('src');
          editVideoRef.current.load();
        }
      } catch {}
    }
    if (unloadSrc && scrubberVideoRef.current) {
      try {
        scrubberVideoRef.current.onseeked = null;
        scrubberVideoRef.current.pause();
        scrubberVideoRef.current.removeAttribute('src');
        scrubberVideoRef.current.load();
      } catch {}
      scrubberVideoRef.current = null;
    }
    setIsVideoPlaying(false);
    setPlayingPreviewSoundId(null);
  }, []);

  const handleCloseStudio = useCallback(() => {
    stopStudioMedia(true);
    stopCamera();
    onClose();
  }, [onClose, stopCamera, stopStudioMedia]);

  // Stop all studio audio on global media stop, freeze, visibilitychange, pagehide, or unmount
  useEffect(() => {
    const handleGlobalStop = () => stopStudioMedia(false);
    const handleVisibility = () => {
      if (document.hidden || document.visibilityState === 'hidden') {
        stopStudioMedia(false);
      }
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, handleGlobalStop);
    window.addEventListener('pagehide', handleGlobalStop);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('freeze', handleGlobalStop);
    return () => {
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, handleGlobalStop);
      window.removeEventListener('pagehide', handleGlobalStop);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', handleGlobalStop);
      stopStudioMedia(true);
    };
  }, [stopStudioMedia]);

  // Reset all studio state cleanly on close
  useEffect(() => {
    if (!isOpen) {
      commentsModeTouchedRef.current = false;
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
        recordingIntervalRef.current = null;
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      stopStudioMedia(true);
      stopCamera();
      setManagedPreviewUrl('');
      setManagedThumbnailUrl('');
      setPhase('record');
      setIsRecording(false);
      setRecordedSeconds(0);
      setActiveCountdown(null);
      setRecordedBlob(null);
      setVideoFile(null);
      setActiveFilterId('normal');
      setRecordingSpeed(1);
      setPlaybackSpeed(1);
      setFitMode('cover');
      setIsSourcePortrait916(true);
      setRecordedNeedsMirror(false);
      setVideoVolume(100);
      setSoundVolume(100);
      setOverlays([]);
      setSelectedOverlayId(null);
      setFilmstripFrames([]);
      setThumbnailBlob(null);
      customThumbSelectedRef.current = false;
      activeClipMetaAppliedRef.current = '';
      filmstripStartedForUrlRef.current = '';
      isFromGalleryClipRef.current = false;
      recordedDurationHintRef.current = undefined;
      coverCaptureStateRef.current = { url: '', initialCaptured: false, upgraded: false };
      setAutoMutedFallback(false);
      setTitle('');
      setDescription('');
      setIsPaid(false);
      setPrice(10);
      setPublishError(null);
      setIsPublishing(false);
      setUploadProgress(0);
      setFramePickerOpen(false);
      setInputTextModalOpen(false);
      setSoundModalOpen(false);
      setPlayingPreviewSoundId(null);
      setSelectedSound(initialSound || null);
      return;
    }

    void getCloudinaryConfigAsync();
    if (!commentsModeTouchedRef.current) {
      setCommentsMode(currentUserProfile?.allowComments === false ? 'disabled' : 'allow');
    }
  }, [isOpen, initialSound, currentUserProfile?.allowComments, stopCamera, setManagedPreviewUrl, setManagedThumbnailUrl]);

  // Camera setup with natural unzoomed sensor FOV & progressive fallbacks
  const startCamera = useCallback(async (targetFacing: 'user' | 'environment' = facingMode) => {
    const requestId = ++cameraRequestIdRef.current;
    setCameraFeedReady(false);
    cameraStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    cameraStreamRef.current = null;
    setCameraStream(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionState('unsupported');
      setPermissionError(
        isHindi
          ? 'इस ब्राउज़र या डिवाइस पर लाइव कैमरा समर्थित नहीं है।'
          : 'Camera is not supported on this browser/device.'
      );
      return;
    }

    try {
      setPermissionState('prompt');
      setPermissionError('');

      let stream: MediaStream | null = null;
      let lastError: any = null;
      const audioConstraint: MediaTrackConstraints | boolean = selectedSound
        ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : true;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
          },
          audio: audioConstraint,
        });
      } catch (err1) {
        lastError = err1;
      }

      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: targetFacing },
            audio: true,
          });
        } catch (err2) {
          lastError = err2;
        }
      }

      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: targetFacing },
            audio: false,
          });
        } catch (err3) {
          lastError = err3;
        }
      }

      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      if (!stream) {
        throw lastError || new Error('Unable to access camera');
      }

      if (requestId !== cameraRequestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = micEnabled;
      });

      cameraStreamRef.current = stream;
      setCameraStream(stream);
      setPermissionState('granted');
      setPermissionError('');

      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.muted = true;
        liveVideoRef.current.defaultMuted = true;
        liveVideoRef.current.setAttribute('playsinline', 'true');
        liveVideoRef.current.setAttribute('webkit-playsinline', 'true');
        liveVideoRef.current.play().catch(() => {});
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (cameraStreamRef.current !== stream) return;
          cameraStreamRef.current = null;
          setCameraStream(null);
          setCameraFeedReady(false);
          setPermissionState('error');
          setPermissionError(
            isHindi
              ? 'कैमरा कनेक्शन टूट गया। फिर से प्रयास करें।'
              : 'Camera connection was interrupted. Try again.'
          );
        };
        const capabilities = (videoTrack.getCapabilities && videoTrack.getCapabilities()) as any;
        setHasTorchSupport(Boolean(capabilities && capabilities.torch));
        if (capabilities && capabilities.zoom && typeof capabilities.zoom.min === 'number') {
          try {
            await (videoTrack as any).applyConstraints({
              advanced: [{ zoom: capabilities.zoom.min }],
            });
          } catch {
            // Ignore devices that reject zoom constraint
          }
        }
      }
    } catch (err: any) {
      if (requestId !== cameraRequestIdRef.current) return;
      setPermissionState(
        err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' ? 'denied' : 'error'
      );
      setPermissionError(
        err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
          ? (isHindi
              ? 'कैमरा या माइक्रोफ़ोन की अनुमति अस्वीकृत है। कृपया अनुमति दें या गैलरी से वीडियो चुनें।'
              : 'Camera/Microphone permission was denied. Allow access or choose a video from your gallery.')
          : err.message || (isHindi ? 'कैमरा शुरू करने में समस्या आई।' : 'Unable to access camera.')
      );
    }
  }, [facingMode, isHindi, micEnabled, selectedSound]);

  const toggleFacingMode = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  const toggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    cameraStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = next;
    });
  };

  const toggleTorch = async () => {
    if (!cameraStream) return;
    const videoTrack = cameraStream.getVideoTracks()[0];
    if (videoTrack && hasTorchSupport) {
      try {
        const nextState = !torchOn;
        await (videoTrack as any).applyConstraints({
          advanced: [{ torch: nextState }],
        });
        setTorchOn(nextState);
      } catch {
        // ignore
      }
    }
  };

  // Attach cameraStream to live preview
  useEffect(() => {
    const video = liveVideoRef.current;
    if (!video) return;

    if (cameraStream && phase === 'record') {
      if (video.srcObject !== cameraStream) {
        video.srcObject = cameraStream;
      }
      video.muted = true;
      video.defaultMuted = true;
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.play().catch(() => {});
    } else if (!cameraStream) {
      video.srcObject = null;
    }
  }, [cameraStream, phase, permissionState]);

  // Start camera only while recording phase is active
  useEffect(() => {
    if (isOpen && phase === 'record') {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, phase]);

  const ensureSoundElement = useCallback(() => {
    if (!soundAudioRef.current) {
      const el = document.createElement('audio');
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.preload = 'auto';
      soundAudioRef.current = el;
    }
    return soundAudioRef.current;
  }, []);

  // Preload selected sound immediately when chosen so recording starts music with zero lag
  useEffect(() => {
    if (!isOpen || !selectedSound?.audioUrl) return;
    const audio = ensureSoundElement();
    if (audio.src !== selectedSound.audioUrl) {
      audio.src = selectedSound.audioUrl;
      audio.preload = 'auto';
      audio.load();
    }
  }, [isOpen, selectedSound?.audioUrl, ensureSoundElement]);

  // Sync background sound playback in Record & Edit modes
  useEffect(() => {
    const audio = ensureSoundElement();

    if (!isOpen) {
      audio.pause();
      return;
    }

    if (phase === 'record') {
      if (selectedSound && isRecording) {
        if (audio.src !== selectedSound.audioUrl) {
          audio.src = selectedSound.audioUrl;
        }
        audio.muted = false;
        audio.volume = 1;
        audio.loop = true;
        audio.playbackRate = recordingSpeed;
        if (audio.paused) {
          audio.currentTime = 0;
          audio.play().catch(() => {
            addToast(
              isHindi ? 'संगीत चलाने के लिए स्क्रीन पर टैप करें' : 'Tap anywhere to enable track audio',
              'info'
            );
          });
        }
      } else if (!playingPreviewSoundId) {
        audio.pause();
      }
      return;
    }

    if (phase === 'edit') {
      if (selectedSound && isVideoPlaying && soundVolume > 0 && !playingPreviewSoundId) {
        if (audio.src !== selectedSound.audioUrl) {
          audio.src = selectedSound.audioUrl;
        }
        audio.muted = false;
        audio.volume = Math.max(0, Math.min(1, soundVolume / 100));
        audio.playbackRate = playbackSpeed;
        audio.loop = true;
        const v = editVideoRef.current;
        if (v) {
          const offset = Math.max(0, (v.currentTime || 0) - trimStart);
          const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
          const target = dur > 0 ? (offset % dur) : offset;
          if (Math.abs(audio.currentTime - target) > 0.08) {
            try {
              audio.currentTime = target;
            } catch (_) {}
          }
        }
        if (audio.paused && (!editVideoRef.current || (!editVideoRef.current.paused && !editVideoRef.current.seeking))) {
          audio.play().catch(() => {});
        }
      } else if (!playingPreviewSoundId) {
        audio.pause();
      }
      return;
    }

    if (!playingPreviewSoundId) {
      audio.pause();
    }
  }, [
    isOpen,
    phase,
    isRecording,
    selectedSound,
    recordingSpeed,
    isVideoPlaying,
    soundVolume,
    playbackSpeed,
    playingPreviewSoundId,
    ensureSoundElement,
    addToast,
    isHindi,
  ]);

  // Instant synchronous cover frame capture directly from an already-decoded <video>
  const captureCoverFromVideoElement = useCallback(
    (
      videoEl: HTMLVideoElement,
      options?: { mirror?: boolean; filterCss?: string; markCustom?: boolean }
    ): boolean => {
      if (videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) return false;
      try {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(videoEl.videoWidth, videoEl.videoHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(videoEl.videoWidth * scale));
        canvas.height = Math.max(2, Math.round(videoEl.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        if (options?.filterCss && options.filterCss !== 'none') {
          ctx.filter = options.filterCss;
        }
        if (options?.mirror) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setManagedThumbnailUrl(dataUrl);
        if (options?.markCustom) {
          customThumbSelectedRef.current = true;
        }
        canvas.toBlob(
          (b) => {
            if (b) {
              setThumbnailBlob(b);
            }
          },
          'image/jpeg',
          0.85
        );
        return true;
      } catch {
        return false;
      }
    },
    [setManagedThumbnailUrl]
  );

  // Defer filmstrip frame extraction strictly until primary editor video starts rendering frames
  const scheduleBackgroundFilmstrip = useCallback((url: string, durationSec: number) => {
    if (!url || !Number.isFinite(durationSec) || durationSec <= 0) return;
    if (filmstripStartedForUrlRef.current === url) return;
    filmstripStartedForUrlRef.current = url;
    if (filmstripTimerRef.current !== null) {
      window.clearTimeout(filmstripTimerRef.current);
    }
    filmstripTimerRef.current = window.setTimeout(() => {
      filmstripTimerRef.current = null;
      if (previewUrlRef.current !== url) return;
      void extractFilmstripFrames(url, durationSec, 6).then((frames) => {
        if (previewUrlRef.current === url && frames.length > 0) {
          setFilmstripFrames(frames);
        }
      });
    }, 180);
  }, []);

  // Attempt fast autoplay in Editor (falls back to muted autoplay seamlessly if mobile WebView blocks unmuted)
  const attemptEditVideoPlay = useCallback(
    (v: HTMLVideoElement) => {
      if (!isOpen || phase !== 'edit' || !isVideoPlaying) return;
      if (!v.paused) return;
      v.playbackRate = Math.max(0.5, Math.min(2, playbackSpeed));
      const wantMuted = videoVolume === 0;
      v.muted = wantMuted;
      v.volume = Math.max(0, Math.min(1, videoVolume / 100));
      v.play()
        .then(() => {
          if (!wantMuted) setAutoMutedFallback(false);
        })
        .catch(() => {
          if (!wantMuted) {
            v.muted = true;
            setAutoMutedFallback(true);
            v.play().catch(() => {
              setIsVideoPlaying(false);
            });
          } else {
            setIsVideoPlaying(false);
          }
        });
    },
    [isOpen, phase, isVideoPlaying, playbackSpeed, videoVolume]
  );

  // Apply clip duration & 9:16 fit once loaded on the single active editor video decoder
  const applyEditorClipMetadata = useCallback(
    (v: HTMLVideoElement, url: string) => {
      if (!url || activeClipMetaAppliedRef.current === url) return;
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        const isPortrait916 = v.videoWidth / v.videoHeight <= 0.68;
        setIsSourcePortrait916(isPortrait916);
        setFitMode(isPortrait916 && !isFromGalleryClipRef.current ? 'cover' : 'contain');
      }

      const hintedDuration = recordedDurationHintRef.current;
      const rawDuration =
        Number.isFinite(v.duration) && v.duration > 0
          ? v.duration
          : hintedDuration && Number.isFinite(hintedDuration) && hintedDuration > 0
            ? hintedDuration
            : 0;

      if (rawDuration <= 0) return;

      activeClipMetaAppliedRef.current = url;
      const realDuration = Math.max(0.5, rawDuration);
      const cappedTrimEnd = Math.min(MAX_CLIP_DURATION_SECONDS, realDuration);
      setVideoDuration(realDuration);
      setTrimStart(0);
      setTrimEnd(cappedTrimEnd);
      setScrubberTime(Math.min(1, cappedTrimEnd * 0.2));

      if (isFromGalleryClipRef.current && realDuration > MAX_CLIP_DURATION_SECONDS + 0.5) {
        setEditTab('trim');
        addToast(
          isHindi
            ? 'क्लिप सीमा 3:00 मिनट है — पहले 3:00 मिनट रखे गए हैं, बाकी हिस्सा हट जाएगा।'
            : 'Clip limit is 3:00 — only up to 3:00 is kept and the rest will be removed.',
          'info'
        );
      }
    },
    [addToast, isHindi]
  );

  // Load selected/recorded video into Editor (zero competing decoders so playback & thumbnail are instant)
  const handleLoadedVideo = (blob: Blob, _file: File, recordedDuration?: number, isFromGallery = false) => {
    setPublishError(null);
    if (filmstripTimerRef.current !== null) {
      window.clearTimeout(filmstripTimerRef.current);
      filmstripTimerRef.current = null;
    }

    const url = URL.createObjectURL(blob);
    isFromGalleryClipRef.current = isFromGallery;
    recordedDurationHintRef.current = recordedDuration;
    activeClipMetaAppliedRef.current = '';
    filmstripStartedForUrlRef.current = '';
    customThumbSelectedRef.current = false;
    coverCaptureStateRef.current = { url, initialCaptured: false, upgraded: false };

    setManagedThumbnailUrl('');
    setThumbnailBlob(null);
    setCoverSource('auto');
    setFilmstripFrames([]);
    setAutoMutedFallback(false);

    if (recordedDuration && Number.isFinite(recordedDuration) && recordedDuration > 0) {
      const realDuration = Math.max(0.5, recordedDuration);
      const cappedTrimEnd = Math.min(MAX_CLIP_DURATION_SECONDS, realDuration);
      setVideoDuration(realDuration);
      setTrimStart(0);
      setTrimEnd(cappedTrimEnd);
      setScrubberTime(Math.min(1, cappedTrimEnd * 0.2));
    }

    setManagedPreviewUrl(url);
    stopCamera();

    setPlaybackSpeed(recordingSpeed === 3 ? 2 : recordingSpeed);
    setFitMode(isFromGallery ? 'contain' : 'cover');
    setEditTab(typeof window !== 'undefined' && window.innerWidth >= 768 ? 'trim' : 'none');
    setIsVideoPlaying(true);
    setPhase('edit');
  };

  // Start / Stop Recording (always records 720x1280 vertical 9:16 matching preview 1:1)
  const stopRecording = () => {
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    if (recordRafRef.current !== null) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (soundAudioRef.current && !playingPreviewSoundId) {
      soundAudioRef.current.pause();
    }
    if (recordingStartedAtRef.current !== null) {
      setRecordedSeconds(Math.min(maxDuration, (Date.now() - recordingStartedAtRef.current) / 1000));
    }
    setIsRecording(false);
  };

  const playSelectedSoundForRecord = () => {
    if (!selectedSound?.audioUrl) return;
    const audio = ensureSoundElement();
    if (audio.src !== selectedSound.audioUrl) {
      audio.src = selectedSound.audioUrl;
    }
    audio.muted = false;
    audio.volume = 1;
    audio.loop = true;
    audio.currentTime = 0;
    audio.playbackRate = recordingSpeed;
    audio.play().catch(() => {});
  };

  const startRecording = () => {
    const stream = cameraStreamRef.current || cameraStream;
    if (!stream) {
      addToast(
        isHindi ? 'कैमरा सक्रिय नहीं है। कृपया कैमरा अनुमति दें।' : 'Camera stream is not active. Please grant camera permission.',
        'error'
      );
      return;
    }

    recordedChunksRef.current = [];
    setRecordedSeconds(0);
    playSelectedSoundForRecord();

    let recordingStream: MediaStream = stream;
    let usingPortraitCanvas = false;
    const liveVid = liveVideoRef.current;

    if (
      liveVid &&
      liveVid.readyState >= 2 &&
      typeof document !== 'undefined'
    ) {
      try {
        const recordCanvas = document.createElement('canvas');
        recordCanvas.width = 720;
        recordCanvas.height = 1280;
        const rCtx = recordCanvas.getContext('2d');
        if (rCtx && typeof (recordCanvas as any).captureStream === 'function') {
          const mirrorSelfie = facingMode === 'user';
          const drawCameraFrame = () => {
            if (!liveVideoRef.current || !cameraStreamRef.current) return;
            const vw = liveVideoRef.current.videoWidth || 720;
            const vh = liveVideoRef.current.videoHeight || 1280;
            rCtx.save();
            rCtx.fillStyle = '#000000';
            rCtx.fillRect(0, 0, 720, 1280);
            if (mirrorSelfie) {
              rCtx.translate(720, 0);
              rCtx.scale(-1, 1);
            }
            const scale = Math.max(720 / vw, 1280 / vh);
            const dw = vw * scale;
            const dh = vh * scale;
            const dx = (720 - dw) / 2;
            const dy = (1280 - dh) / 2;
            rCtx.drawImage(liveVideoRef.current, dx, dy, dw, dh);
            rCtx.restore();
            recordRafRef.current = requestAnimationFrame(drawCameraFrame);
          };

          // Draw first frame immediately before capturing stream
          drawCameraFrame();
          const canvasStream: MediaStream = (recordCanvas as any).captureStream(30);
          const combined = new MediaStream();
          canvasStream.getVideoTracks().forEach((t) => combined.addTrack(t));
          if (micEnabled) {
            stream.getAudioTracks().forEach((t) => combined.addTrack(t));
          }
          recordCanvasStreamRef.current = combined;
          recordingStream = combined;
          usingPortraitCanvas = true;
        }
      } catch {
        usingPortraitCanvas = false;
      }
    }

    setIsSourcePortrait916(usingPortraitCanvas);
    setRecordedNeedsMirror(!usingPortraitCanvas && facingMode === 'user');

    const mimeTypes = [
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
      'video/quicktime',
    ];
    const selectedMime = mimeTypes.find(
      (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
    ) || '';

    try {
      const options: MediaRecorderOptions = selectedMime
        ? { mimeType: selectedMime, videoBitsPerSecond: 2_600_000 }
        : {};
      const recorder = new MediaRecorder(recordingStream, options);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordRafRef.current !== null) {
          cancelAnimationFrame(recordRafRef.current);
          recordRafRef.current = null;
        }
        recordCanvasStreamRef.current?.getTracks().forEach((t) => {
          if (t.kind === 'video') t.stop();
        });
        recordCanvasStreamRef.current = null;

        const mime = selectedMime || 'video/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        setRecordedBlob(blob);
        const file = new File(
          [blob],
          `short_camera_${Date.now()}.${mime.includes('mp4') ? 'mp4' : 'webm'}`,
          { type: mime }
        );
        setVideoFile(file);
        const startedAt = recordingStartedAtRef.current;
        const elapsed = startedAt === null ? recordedSeconds : (Date.now() - startedAt) / 1000;
        const recordedDuration = Math.min(maxDuration, Math.max(0.2, elapsed));
        setRecordedSeconds(recordedDuration);
        recordingStartedAtRef.current = null;
        handleLoadedVideo(blob, file, recordedDuration);
      };

      recorder.start(100);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      const startTime = Date.now();
      recordingStartedAtRef.current = startTime;
      recordingIntervalRef.current = setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000;
        setRecordedSeconds(Math.min(maxDuration, elapsed));
        if (elapsed >= maxDuration) {
          stopRecording();
        }
      }, 100);
    } catch (e: any) {
      addToast('Failed to start video recording: ' + (e?.message || 'Error'), 'error');
    }
  };

  const runCountdown = (seconds: number) => {
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    setActiveCountdown(seconds);
    let count = seconds;
    countdownIntervalRef.current = setInterval(() => {
      count -= 1;
      if (count > 0) {
        setActiveCountdown(count);
      } else {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
        setActiveCountdown(null);
        startRecording();
      }
    }, 1000);
  };

  const handleRecordButtonClick = () => {
    if (activeCountdown !== null) {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
      setActiveCountdown(null);
      return;
    }
    if (isRecording) {
      stopRecording();
      return;
    }

    // Unlock selected sound synchronously inside user tap gesture (handles mobile autoplay locks)
    if (selectedSound?.audioUrl) {
      const audio = ensureSoundElement();
      if (audio.src !== selectedSound.audioUrl) {
        audio.src = selectedSound.audioUrl;
      }
      if (countdownTimer > 0) {
        audio.muted = true;
        audio.play().then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        }).catch(() => {
          audio.muted = false;
        });
      }
    }

    if (countdownTimer > 0) {
      runCountdown(countdownTimer);
    } else {
      startRecording();
    }
  };

  const handleDiscardTake = () => {
    setRecordedBlob(null);
    setVideoFile(null);
    setRecordedSeconds(0);
    setManagedPreviewUrl('');
    setFilmstripFrames([]);
    setIsSourcePortrait916(true);
    setRecordedNeedsMirror(false);
  };

  const handleGallerySelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideoMime = file.type.startsWith('video/');
    const isVideoExt = /\.(mp4|mov|webm|mkv|m4v|3gp|avi)$/i.test(file.name || '');
    if (!isVideoMime && !isVideoExt) {
      addToast(
        isHindi ? 'कृपया गैलरी से एक मान्य वीडियो फ़ाइल चुनें।' : 'Please select a valid video file from your gallery.',
        'error'
      );
      return;
    }
    setIsSourcePortrait916(false);
    setRecordedNeedsMirror(false);
    setVideoFile(file);
    setRecordedBlob(file);
    handleLoadedVideo(file, file, undefined, true);
    e.target.value = '';
  };

  // Edit phase playback loop, speed, & volume sync
  useEffect(() => {
    const v = editVideoRef.current;
    if (!v || phase !== 'edit') return;

    const alignEditSound = (forceSnap = false) => {
      const aud = soundAudioRef.current;
      if (!aud || !selectedSound || playingPreviewSoundId || soundVolume <= 0) return;
      const offset = Math.max(0, (v.currentTime || 0) - trimStart);
      const dur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 0;
      const target = dur > 0 ? (offset % dur) : offset;
      const threshold = forceSnap ? 0.08 : 0.22;
      if (Math.abs(aud.currentTime - target) > threshold) {
        try {
          aud.currentTime = target;
        } catch (_) {}
      }
    };

    const handleTimeUpdate = () => {
      const cur = v.currentTime || 0;
      setVideoCurrentTime(cur);
      if (
        !customThumbSelectedRef.current &&
        coverCaptureStateRef.current.url === previewUrl &&
        !coverCaptureStateRef.current.upgraded &&
        cur >= 0.25 &&
        cur <= 2.5
      ) {
        const activeCssFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
        if (captureCoverFromVideoElement(v, { mirror: recordedNeedsMirror, filterCss: activeCssFilter })) {
          coverCaptureStateRef.current.initialCaptured = true;
          coverCaptureStateRef.current.upgraded = true;
        }
      }
      if (cur >= trimEnd) {
        v.currentTime = trimStart;
        if (soundAudioRef.current && selectedSound && !playingPreviewSoundId) {
          soundAudioRef.current.currentTime = 0;
        }
        v.play().catch(() => {});
      } else if (cur < trimStart) {
        v.currentTime = trimStart;
      } else {
        alignEditSound(false);
      }
    };

    const handlePauseOrStall = () => {
      if (soundAudioRef.current && !playingPreviewSoundId) {
        soundAudioRef.current.pause();
      }
    };

    const handlePlayOrSeeked = () => {
      if (!isOpen || document.hidden || document.visibilityState === 'hidden') {
        v.pause();
        soundAudioRef.current?.pause();
        return;
      }
      if (soundAudioRef.current && selectedSound && !playingPreviewSoundId && soundVolume > 0 && !v.paused) {
        alignEditSound(true);
        soundAudioRef.current.play().catch(() => {});
      }
    };

    v.addEventListener('timeupdate', handleTimeUpdate);
    v.addEventListener('waiting', handlePauseOrStall);
    v.addEventListener('seeking', handlePauseOrStall);
    v.addEventListener('pause', handlePauseOrStall);
    v.addEventListener('playing', handlePlayOrSeeked);
    v.addEventListener('seeked', handlePlayOrSeeked);
    return () => {
      v.removeEventListener('timeupdate', handleTimeUpdate);
      v.removeEventListener('waiting', handlePauseOrStall);
      v.removeEventListener('seeking', handlePauseOrStall);
      v.removeEventListener('pause', handlePauseOrStall);
      v.removeEventListener('playing', handlePlayOrSeeked);
      v.removeEventListener('seeked', handlePlayOrSeeked);
    };
  }, [trimStart, trimEnd, phase, selectedSound, playingPreviewSoundId, soundVolume, previewUrl, activeFilterId, recordedNeedsMirror, captureCoverFromVideoElement]);

  useEffect(() => {
    if (editVideoRef.current) {
      editVideoRef.current.volume = Math.max(0, Math.min(1, videoVolume / 100));
      if (!autoMutedFallback) {
        editVideoRef.current.muted = videoVolume === 0;
      }
    }
  }, [videoVolume, phase, autoMutedFallback]);

  useEffect(() => {
    if (editVideoRef.current) {
      editVideoRef.current.playbackRate = Math.max(0.5, Math.min(2, playbackSpeed));
    }
  }, [playbackSpeed, phase]);

  // Unified mouse + touch dragging for text & emoji overlays with center snap guides
  const handleOverlayMove = useCallback((id: string, clientX: number, clientY: number) => {
    const container = previewContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    let xPct = Math.max(8, Math.min(92, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    let yPct = Math.max(8, Math.min(92, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));

    const snapX = Math.abs(xPct - 50) < 3;
    const snapY = Math.abs(yPct - 50) < 3;
    if (snapX) xPct = 50;
    if (snapY) yPct = 50;
    setSnapGuides({ x: snapX, y: snapY });

    setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, x: xPct, y: yPct } : o)));
  }, []);

  useEffect(() => {
    if (!draggingOverlayId) return;
    const handlePointerMove = (e: PointerEvent) => {
      e.preventDefault();
      handleOverlayMove(draggingOverlayId, e.clientX, e.clientY);
    };
    const handlePointerUp = () => {
      setDraggingOverlayId(null);
      setSnapGuides({ x: false, y: false });
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [draggingOverlayId, handleOverlayMove]);

  // Quick single-frame capture from the inline cover strip (coalesced single offscreen decoder)
  const captureFrameAtTime = (timestamp: number) => {
    if (!previewUrl) return;
    const clamped = Math.max(trimStart, Math.min(trimEnd, timestamp));
    setScrubberTime(clamped);
    let v = scrubberVideoRef.current;
    if (!v) {
      v = document.createElement('video');
      v.preload = 'auto';
      v.muted = true;
      v.playsInline = true;
      scrubberVideoRef.current = v;
    }
    if (v.src !== previewUrl) {
      v.src = previewUrl;
    }
    const activeCssFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
    const captureNow = () => {
      if (!v) return;
      if (
        captureCoverFromVideoElement(v, {
          mirror: recordedNeedsMirror,
          filterCss: activeCssFilter,
          markCustom: true,
        })
      ) {
        setCoverSource('frame');
      }
    };
    v.onseeked = captureNow;
    const seek = () => {
      if (!v) return;
      try {
        v.currentTime = Math.min(Math.max(0, clamped), Math.max(0, trimEnd - 0.01));
      } catch {
        // wait for seekable metadata
      }
    };
    if (v.readyState >= 1) {
      seek();
    } else {
      v.onloadeddata = seek;
    }
  };

  const handleCustomThumbFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    customThumbSelectedRef.current = true;
    setCoverSource('custom');
    setThumbnailBlob(file);
    setManagedThumbnailUrl(URL.createObjectURL(file));
    setFramePickerOpen(false);
    addToast(isHindi ? 'कस्टम थंबनेल चुना गया!' : 'Custom thumbnail selected!', 'success');
    e.target.value = '';
  };

  // Text Overlay Open / Add / Edit
  const openTextEditorForNew = () => {
    setEditingOverlayId(null);
    setNewTextValue('');
    setNewTextColor('#FFFFFF');
    setNewTextBgMode('boxed');
    setNewTextFont('sans');
    setNewTextSize('md');
    setInputTextModalOpen(true);
  };

  const openTextEditorForExisting = (ov: OverlayText) => {
    setEditingOverlayId(ov.id);
    setNewTextValue(ov.text);
    setNewTextFont(ov.fontStyle || 'sans');
    setNewTextSize(ov.size || 'md');
    if (ov.bgColor === 'transparent') {
      setNewTextBgMode('transparent');
      setNewTextColor(ov.color || '#FFFFFF');
    } else if (ov.bgColor === 'rgba(0,0,0,0.72)') {
      setNewTextBgMode('boxed');
      setNewTextColor(ov.color || '#FFFFFF');
    } else {
      setNewTextBgMode('solid');
      setNewTextColor(ov.bgColor || '#FFFFFF');
    }
    setInputTextModalOpen(true);
  };

  const handleSaveOverlayText = () => {
    if (!newTextValue.trim()) return;

    let bgColor = 'transparent';
    let textColor = newTextColor;

    if (newTextBgMode === 'boxed') {
      bgColor = 'rgba(0,0,0,0.72)';
      textColor = newTextColor;
    } else if (newTextBgMode === 'solid') {
      bgColor = newTextColor;
      textColor = ['#FFFFFF', '#FFDD00', '#34C759', '#00E5FF'].includes(newTextColor) ? '#000000' : '#FFFFFF';
    }

    if (editingOverlayId) {
      setOverlays((prev) =>
        prev.map((o) =>
          o.id === editingOverlayId
            ? {
                ...o,
                text: newTextValue.trim(),
                color: textColor,
                bgColor,
                fontStyle: newTextFont,
                size: newTextSize,
              }
            : o
        )
      );
      setSelectedOverlayId(editingOverlayId);
    } else {
      const created: OverlayText = {
        id: Math.random().toString(36).substring(2, 9),
        text: newTextValue.trim(),
        color: textColor,
        bgColor,
        x: 50,
        y: 38 + ((overlays.length % 5) * 8),
        fontStyle: newTextFont,
        size: newTextSize,
      };
      setOverlays((prev) => [...prev, created]);
      setSelectedOverlayId(created.id);
    }

    setNewTextValue('');
    setEditingOverlayId(null);
    setInputTextModalOpen(false);
  };

  const handleAddEmoji = (emoji: string) => {
    const newOverlay: OverlayText = {
      id: Math.random().toString(36).substring(2, 9),
      text: emoji,
      color: '#FFFFFF',
      bgColor: 'transparent',
      x: 50,
      y: 48 + ((overlays.length % 5) * 7),
      fontStyle: 'sans',
      size: 'lg',
    };
    setOverlays((prev) => [...prev, newOverlay]);
    setSelectedOverlayId(newOverlay.id);
  };

  const handleDeleteOverlay = (id: string) => {
    setOverlays((prev) => prev.filter((o) => o.id !== id));
    if (selectedOverlayId === id) setSelectedOverlayId(null);
  };

  const handleUndoOverlay = () => {
    setOverlays((prev) => prev.slice(0, -1));
    setSelectedOverlayId(null);
  };

  // Interactive Filmstrip & Timeline Scrubber Seek
  const seekFilmstripFromElement = (
    clientX: number,
    trackEl: HTMLElement | null,
    rangeStart: number = 0,
    rangeEnd: number = videoDuration
  ) => {
    const vid = editVideoRef.current;
    if (!trackEl || !vid) return;
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const span = Math.max(0.1, rangeEnd - rangeStart);
    const targetTime = Math.max(trimStart, Math.min(trimEnd, rangeStart + ratio * span));
    vid.currentTime = targetTime;
    setVideoCurrentTime(targetTime);
    if (soundAudioRef.current && selectedSound && !playingPreviewSoundId) {
      soundAudioRef.current.currentTime = Math.max(0, targetTime - trimStart);
    }
  };

  const handleProceedToDetails = () => {
    const vid = editVideoRef.current;
    if (vid) {
      if (!customThumbSelectedRef.current && vid.readyState >= 2) {
        const activeCssFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
        captureCoverFromVideoElement(vid, {
          mirror: recordedNeedsMirror,
          filterCss: activeCssFilter,
        });
      }
      vid.pause();
    }
    if (soundAudioRef.current && !playingPreviewSoundId) {
      soundAudioRef.current.pause();
    }
    setIsVideoPlaying(false);
    setPhase('details');
  };

  const toggleEditPlayback = () => {
    const vid = editVideoRef.current;
    if (!vid) return;
    if (autoMutedFallback && !vid.paused) {
      vid.muted = videoVolume === 0;
      vid.volume = Math.max(0, Math.min(1, videoVolume / 100));
      setAutoMutedFallback(false);
      return;
    }
    if (vid.paused) {
      vid.muted = videoVolume === 0;
      vid.volume = Math.max(0, Math.min(1, videoVolume / 100));
      setAutoMutedFallback(false);
      vid.play().catch(() => {});
      if (selectedSound && soundVolume > 0 && !playingPreviewSoundId) {
        const audio = ensureSoundElement();
        if (audio.src !== selectedSound.audioUrl) audio.src = selectedSound.audioUrl;
        audio.muted = false;
        audio.volume = Math.max(0, Math.min(1, soundVolume / 100));
        audio.playbackRate = playbackSpeed;
        audio.play().catch(() => {});
      }
      setIsVideoPlaying(true);
    } else {
      vid.pause();
      if (soundAudioRef.current && !playingPreviewSoundId) {
        soundAudioRef.current.pause();
      }
      setIsVideoPlaying(false);
    }
  };

  // Publish Clip (with real render baking when edits exist + full sound metadata)
  const handlePublishShort = async () => {
    setPublishError(null);
    if (!currentUser || !currentUserProfile) {
      addToast('Please sign in to publish Clips.', 'error');
      navigate('login');
      return;
    }

    if (!videoFile) {
      const msg = isHindi ? 'प्रकाशित करने के लिए कोई वीडियो फ़ाइल नहीं है।' : 'No video file to publish.';
      setPublishError(msg);
      addToast(msg, 'error');
      return;
    }

    const activeCssFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
    const safeTrimEnd = Math.min(trimEnd, trimStart + MAX_CLIP_DURATION_SECONDS);
    const needsTrim = hasTrimEdits({
      trimStart,
      trimEnd: safeTrimEnd,
      videoDuration,
    });
    const needsVisualBake = hasVisualOrAudioBakeEdits({
      cssFilter: activeCssFilter,
      playbackSpeed,
      videoVolume,
      mirrorHorizontally: recordedNeedsMirror,
      overlays,
    });
    const needsBake = hasBakeableClipEdits({
      trimStart,
      trimEnd: safeTrimEnd,
      videoDuration,
      cssFilter: activeCssFilter,
      playbackSpeed,
      videoVolume,
      fitMode,
      isSourcePortrait916,
      mirrorHorizontally: recordedNeedsMirror,
      overlays,
    });

    const finalTitle =
      title.trim() ||
      `Clip by ${currentUserProfile.displayName || currentUserProfile.username} #${category}`;

    setIsPublishing(true);
    setUploadProgress(0);

    try {
      // Upload thumbnail cover in parallel immediately to eliminate sequential wait
      const thumbUploadPromise = thumbnailBlob
        ? videoService.uploadThumbnail(thumbnailBlob).catch(() => '')
        : Promise.resolve('');

      let fileToUpload = videoFile;
      let clientTrimApplied = false;

      if (needsVisualBake && previewUrl) {
        fileToUpload = await renderEditedClipFile({
          sourceUrl: previewUrl,
          originalFile: videoFile,
          trimStart,
          trimEnd: safeTrimEnd,
          videoDuration,
          cssFilter: activeCssFilter,
          playbackSpeed,
          videoVolume,
          fitMode,
          isSourcePortrait916,
          mirrorHorizontally: recordedNeedsMirror,
          overlays,
          onProgress: (pct) => {
            const mapped = Math.min(35, Math.max(0, Math.round(pct * 0.35)));
            setUploadProgress((prev) => Math.max(prev, mapped));
          },
        });
        clientTrimApplied = fileToUpload !== videoFile;
      } else if (needsTrim) {
        const trimRes = await trimClipFileFast({
          file: videoFile,
          startSec: trimStart,
          endSec: safeTrimEnd,
          sourceDuration: videoDuration,
          onProgress: (pct) => {
            const mapped = Math.min(35, Math.max(0, Math.round(pct * 0.35)));
            setUploadProgress((prev) => Math.max(prev, mapped));
          },
        });
        if (trimRes.trimmed) {
          fileToUpload = trimRes.file;
          clientTrimApplied = true;
        } else if (previewUrl && safeTrimEnd - trimStart <= 120) {
          fileToUpload = await renderEditedClipFile({
            sourceUrl: previewUrl,
            originalFile: videoFile,
            trimStart,
            trimEnd: safeTrimEnd,
            videoDuration,
            cssFilter: activeCssFilter,
            playbackSpeed,
            videoVolume,
            fitMode,
            isSourcePortrait916,
            mirrorHorizontally: recordedNeedsMirror,
            overlays,
            onProgress: (pct) => {
              const mapped = Math.min(35, Math.max(0, Math.round(pct * 0.35)));
              setUploadProgress((prev) => Math.max(prev, mapped));
            },
          });
          clientTrimApplied = fileToUpload !== videoFile;
        }
      }

      if (fileToUpload.size > MAX_VIDEO_SIZE_BYTES) {
        const msg = isHindi
          ? `कृपया ${MAX_VIDEO_SIZE_LABEL} से कम साइज का वीडियो अपलोड करें।`
          : `Please upload a video smaller than ${MAX_VIDEO_SIZE_LABEL}.`;
        setPublishError(msg);
        addToast(msg, 'error');
        setIsPublishing(false);
        return;
      }

      const willPreprocess = needsBake && (clientTrimApplied || needsVisualBake);
      const uploadStartPct = willPreprocess ? 35 : 0;
      const uploadSpanPct = willPreprocess ? 64 : 99;

      const [videoResult, finalThumbUrl] = await Promise.all([
        videoService.uploadVideo(
          fileToUpload,
          (pct) => {
            const mapped = Math.min(
              99,
              Math.max(uploadStartPct, uploadStartPct + Math.round((pct / 100) * uploadSpanPct))
            );
            setUploadProgress((prev) => Math.max(prev, mapped));
          },
          { allowMultiPart: false }
        ),
        thumbUploadPromise,
      ]);

      const finalVideoUrl =
        needsTrim && !clientTrimApplied
          ? applyCloudinaryTrimTransform(videoResult.videoUrl, trimStart, safeTrimEnd)
          : videoResult.videoUrl;

      const effectiveDuration = Math.min(
        MAX_CLIP_DURATION_SECONDS,
        Math.max(0.5, (safeTrimEnd - trimStart) / Math.max(0.5, playbackSpeed))
      );

      const createdVideo = await videoService.publishVideo({
        title: finalTitle,
        description: description.trim(),
        videoUrl: finalVideoUrl,
        thumbnailUrl: finalThumbUrl || finalVideoUrl,
        duration: effectiveDuration,
        ...(videoResult.bytes ? { fileSizeBytes: videoResult.bytes } : {}),
        category,
        tags: [category, 'Clips', 'Bharat', ...finalTitle.split(' ').filter((w) => w.startsWith('#'))],
        visibility,
        commentsMode,
        isShort: true,
        commentsCount: 0,
        likesCount: 0,
        viewsCount: 0,
        sharesCount: 0,
        creatorId: currentUser.uid,
        creatorUsername: currentUserProfile.username,
        creatorDisplayName: currentUserProfile.displayName,
        creatorPhotoURL: currentUserProfile.photoURL || '',
        soundId: selectedSound?.soundId,
        soundTitle: selectedSound?.title,
        soundArtist: selectedSound?.artist,
        soundCoverUrl: selectedSound?.coverUrl,
        soundAudioUrl: selectedSound?.audioUrl,
        isPaid: isCreatorMonetized && isPaid,
        price: isCreatorMonetized && isPaid ? Math.max(1, Math.min(10000, Number(price || 10))) : 0,
      });

      const previousVideosCount = currentUserProfile?.videosCount ?? 0;
      markCreatorHasUploaded(currentUser.uid);
      updateUserProfileState({
        videosCount: Math.max(1, previousVideosCount + 1),
      });

      setUploadProgress(100);
      addToast(isHindi ? 'क्लिप सफलतापूर्वक प्रकाशित हुई!' : 'Clip published successfully!', 'success');

      setTimeout(() => {
        onClose();
        navigate('shorts', createdVideo.videoId);
      }, 300);

      rewardVideoUploadPoints({
        uid: currentUser.uid,
        currentVideosCount: previousVideosCount,
        isShort: true,
        videoId: createdVideo.videoId,
        videoTitle: createdVideo.title,
        isHindi,
      })
        .then((reward) => {
          updateUserProfileState({
            videosCount: Math.max(1, previousVideosCount + 1),
            points: (currentUserProfile?.points ?? 0) + reward.pointsAwarded,
          });
        })
        .catch(() => {});

      refreshProfile().catch(() => {});
    } catch (err: any) {
      const msg =
        err?.message ||
        (isHindi ? 'क्लिप प्रकाशित करने में विफल। पुनः प्रयास करें।' : 'Failed to publish Clip. Please try again.');
      setPublishError(msg);
      addToast(msg, 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  if (!isOpen) return null;

  const activeFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
  const trimmedDuration = Math.max(0.5, trimEnd - trimStart);
  const editedExportDuration = trimmedDuration / Math.max(0.5, playbackSpeed);

  const getOverlayFontClass = (fontStyle?: OverlayText['fontStyle']) => {
    switch (fontStyle) {
      case 'mono':
        return 'font-mono tracking-tight';
      case 'serif':
        return 'font-serif';
      case 'display':
        return 'font-black tracking-tight uppercase';
      case 'sans':
      default:
        return 'font-extrabold';
    }
  };

  const getOverlaySizeClass = (size?: OverlayText['size']) => {
    switch (size) {
      case 'sm':
        return 'text-sm sm:text-base';
      case 'lg':
        return 'text-2xl sm:text-3xl';
      case 'md':
      default:
        return 'text-lg sm:text-xl';
    }
  };

  // Shared Inspector Controls for both Desktop Side Panel & Mobile Bottom Drawer
  const defaultCappedEnd = Math.min(MAX_CLIP_DURATION_SECONDS, videoDuration);
  const isTrimModified =
    trimStart > 0.1 || Math.abs(trimEnd - defaultCappedEnd) > 0.1;

  const renderTrimControls = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-semibold text-slate-300">
          {isHindi ? 'चयनित अवधि (अधिकतम 3:00)' : 'Selected Range (Max 3:00)'}
        </span>
        <span className="font-mono tabular-nums font-bold text-blue-400">
          {formatDuration(Math.round(trimmedDuration))} / {formatDuration(Math.round(videoDuration))}
        </span>
      </div>

      {videoDuration > MAX_CLIP_DURATION_SECONDS + 0.5 && (
        <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5 leading-snug">
          {isHindi
            ? 'क्लिप अधिकतम 3:00 मिनट तक ही रहेगी — डिम्ड हिस्सा अपने आप हट जाएगा।'
            : 'Clips allow up to 3:00 max — dimmed extra footage will be removed.'}
        </p>
      )}

      {/* Filmstrip Scrubber Track */}
      <div
        onPointerDown={(e) => {
          seekFilmstripFromElement(e.clientX, e.currentTarget, 0, videoDuration);
        }}
        className="relative h-14 bg-[#0b0d11] rounded-xl overflow-hidden border border-white/15 flex items-center cursor-pointer select-none"
      >
        {/* Real Extracted Thumbnail Strip */}
        <div className="absolute inset-0 flex">
          {filmstripFrames.length > 0 ? (
            filmstripFrames.map((src, idx) => (
              <img
                key={idx}
                src={src}
                alt=""
                draggable={false}
                className="flex-1 h-full object-cover opacity-85 pointer-events-none select-none"
              />
            ))
          ) : (
            <div className="flex-1 flex justify-between px-2 opacity-25 pointer-events-none">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="w-px h-full bg-white/50" />
              ))}
            </div>
          )}
        </div>

        {/* Left & Right Trimmed-Out Dimming Masks */}
        <div
          className="absolute top-0 bottom-0 left-0 bg-black/75 pointer-events-none"
          style={{ width: `${(trimStart / Math.max(0.1, videoDuration)) * 100}%` }}
        />
        <div
          className="absolute top-0 bottom-0 right-0 bg-black/75 pointer-events-none"
          style={{ width: `${Math.max(0, 100 - (trimEnd / Math.max(0.1, videoDuration)) * 100)}%` }}
        />

        {/* Active Trim Window Frame */}
        <div
          className="absolute top-0 bottom-0 border-y-2 border-x-4 border-blue-500 pointer-events-none"
          style={{
            left: `${(trimStart / Math.max(0.1, videoDuration)) * 100}%`,
            right: `${Math.max(0, 100 - (trimEnd / Math.max(0.1, videoDuration)) * 100)}%`,
          }}
        />

        {/* Playhead Scrubber Needle */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] z-10 pointer-events-none"
          style={{
            left: `${Math.min(100, Math.max(0, (videoCurrentTime / Math.max(0.1, videoDuration)) * 100))}%`,
          }}
        />
      </div>

      {/* Start & End Precision Sliders (Enforces <= 180s Clip Window) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-semibold">
            <span className="text-slate-400">{isHindi ? 'शुरुआत' : 'In Point'}</span>
            <span className="text-white font-mono tabular-nums">{formatDuration(Math.round(trimStart))}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, videoDuration - 0.5)}
            step={0.1}
            value={trimStart}
            onChange={(e) => {
              const raw = parseFloat(e.target.value);
              const nextStart = Math.max(0, Math.min(raw, Math.max(0, videoDuration - 0.5)));
              setTrimStart(nextStart);
              if (trimEnd - nextStart > MAX_CLIP_DURATION_SECONDS) {
                setTrimEnd(Math.min(videoDuration, nextStart + MAX_CLIP_DURATION_SECONDS));
              } else if (trimEnd < nextStart + 0.5) {
                setTrimEnd(Math.min(videoDuration, nextStart + 0.5));
              }
              if (editVideoRef.current) editVideoRef.current.currentTime = nextStart;
            }}
            className="w-full accent-blue-500 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-semibold">
            <span className="text-slate-400">{isHindi ? 'समाप्ति' : 'Out Point'}</span>
            <span className="text-white font-mono tabular-nums">{formatDuration(Math.round(trimEnd))}</span>
          </div>
          <input
            type="range"
            min={Math.min(videoDuration, 0.5)}
            max={videoDuration}
            step={0.1}
            value={trimEnd}
            onChange={(e) => {
              const raw = parseFloat(e.target.value);
              const nextEnd = Math.min(videoDuration, Math.max(raw, 0.5));
              setTrimEnd(nextEnd);
              if (nextEnd - trimStart > MAX_CLIP_DURATION_SECONDS) {
                setTrimStart(Math.max(0, nextEnd - MAX_CLIP_DURATION_SECONDS));
              } else if (nextEnd < trimStart + 0.5) {
                setTrimStart(Math.max(0, nextEnd - 0.5));
              }
              if (editVideoRef.current) editVideoRef.current.currentTime = Math.max(trimStart, nextEnd - 0.5);
            }}
            className="w-full accent-blue-500 cursor-pointer"
          />
        </div>
      </div>

      {isTrimModified && (
        <button
          type="button"
          onClick={() => {
            setTrimStart(0);
            setTrimEnd(defaultCappedEnd);
          }}
          className="si-studio-btn-surface min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isHindi ? 'ट्रिम रीसेट करें' : 'Reset trim range'}</span>
        </button>
      )}
    </div>
  );

  const renderAudioControls = () => (
    <div className="space-y-3">
      <div className="p-3 bg-[#171b24] rounded-xl border border-white/12 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-slate-200">{isHindi ? 'मूल वीडियो ऑडियो' : 'Original Clip Audio'}</span>
          <span className="text-white font-mono tabular-nums">{videoVolume}%</span>
        </div>
        <div className="flex items-center gap-3">
          {videoVolume === 0 ? (
            <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <Volume2 className="w-4 h-4 text-blue-400 shrink-0" />
          )}
          <input
            type="range"
            min={0}
            max={100}
            value={videoVolume}
            onChange={(e) => setVideoVolume(parseInt(e.target.value, 10))}
            className="flex-1 accent-blue-500 cursor-pointer h-6"
          />
          <button
            type="button"
            onClick={() => setVideoVolume((v) => (v === 0 ? 100 : 0))}
            className="si-studio-btn-surface min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            {videoVolume === 0 ? (isHindi ? 'अनम्यूट' : 'Unmute') : (isHindi ? 'म्यूट' : 'Mute')}
          </button>
        </div>
      </div>

      {selectedSound ? (
        <div className="p-3 bg-[#171b24] rounded-xl border border-rose-500/35 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold gap-2">
            <span className="text-rose-200 truncate">{selectedSound.title}</span>
            <span className="text-rose-300 font-mono tabular-nums shrink-0">{soundVolume}%</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Music className="w-4 h-4 text-rose-400 shrink-0" />
            <input
              type="range"
              min={0}
              max={100}
              value={soundVolume}
              onChange={(e) => setSoundVolume(parseInt(e.target.value, 10))}
              className="flex-1 accent-rose-500 cursor-pointer h-6"
            />
            <button
              type="button"
              onClick={() => setSoundModalOpen(true)}
              className="si-studio-btn-surface min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {isHindi ? 'बदलें' : 'Swap'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedSound(null)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#3b121c] hover:bg-[#4c1724] border border-rose-500/40 text-xs font-semibold text-rose-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isHindi ? 'हटाएं' : 'Remove'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setSoundModalOpen(true)}
          className="si-studio-btn-surface w-full min-h-[44px] py-3 px-4 rounded-xl border border-dashed text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4 text-rose-400" />
          <span>{isHindi ? 'म्यूज़िक लाइब्रेरी से साउंड जोड़ें' : 'Add Track from Sound Library'}</span>
        </button>
      )}
    </div>
  );

  const renderFilterControls = () => (
    <div className="flex md:grid md:grid-cols-4 items-center gap-2.5 overflow-x-auto md:overflow-visible scrollbar-none py-1">
      {FILTER_PRESETS.map((f) => {
        const isSelected = activeFilterId === f.id;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => setActiveFilterId(f.id)}
            className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-transform"
          >
            <div
              className={`w-14 h-16 md:w-full md:h-16 rounded-xl overflow-hidden border transition-all relative bg-slate-800 ${
                isSelected ? 'border-blue-500 ring-2 ring-blue-500/70' : 'border-white/15 opacity-85 hover:opacity-100'
              }`}
            >
              {thumbnailPreviewUrl ? (
                <img
                  src={thumbnailPreviewUrl}
                  alt={f.name}
                  style={{ filter: f.filter }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  style={{ filter: f.filter }}
                  className="w-full h-full bg-gradient-to-br from-blue-600 via-indigo-500 to-amber-500"
                />
              )}
              {isSelected && (
                <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                  <Check className="w-4 h-4 text-white stroke-[3]" />
                </div>
              )}
            </div>
            <span className={`text-[11px] font-semibold ${isSelected ? 'text-white' : 'text-slate-400'}`}>
              {f.name}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderSpeedAndFrameControls = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-300">{isHindi ? 'प्लेबैक गति' : 'Playback Speed'}</span>
          <span className="font-mono tabular-nums font-bold text-blue-400">{playbackSpeed}x</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[0.5, 1, 1.5, 2].map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setPlaybackSpeed(spd)}
              className={`min-h-[44px] py-2 rounded-xl text-xs font-mono font-bold border transition-colors cursor-pointer ${
                playbackSpeed === spd ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-300 block">
          {isHindi ? 'फ्रेमिंग मोड (9:16)' : 'Canvas Framing (9:16)'}
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFitMode('contain')}
            className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
              fitMode === 'contain' ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
            }`}
          >
            <Minimize className="w-3.5 h-3.5" />
            <span>{isHindi ? 'फ़िट (पूर्ण फ्रेम)' : 'Fit Frame'}</span>
          </button>
          <button
            type="button"
            onClick={() => setFitMode('cover')}
            className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
              fitMode === 'cover' ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
            }`}
          >
            <Maximize className="w-3.5 h-3.5" />
            <span>{isHindi ? 'फिल (क्रॉप 9:16)' : 'Fill 9:16'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  const renderStickersControls = () => (
    <div className="grid grid-cols-6 gap-2 max-h-44 overflow-y-auto scrollbar-none p-0.5">
      {STICKER_SHEET_ITEMS.map((sticker) => (
        <button
          key={sticker}
          type="button"
          onClick={() => {
            handleAddEmoji(sticker);
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              setEditTab('none');
            }
          }}
          className="si-studio-btn-surface h-12 rounded-xl border text-xl flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
        >
          {sticker}
        </button>
      ))}
    </div>
  );

  const renderTextLayersList = () => (
    <div className="space-y-3">
      <button
        type="button"
        onClick={openTextEditorForNew}
        className="si-studio-btn-primary w-full min-h-[44px] py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
      >
        <Type className="w-4 h-4" />
        <span>{isHindi ? 'नया टेक्स्ट जोड़ें' : 'Add New Text Overlay'}</span>
      </button>

      {overlays.length > 0 ? (
        <div className="space-y-2 max-h-52 overflow-y-auto scrollbar-none">
          {overlays.map((ov) => (
            <div
              key={ov.id}
              onClick={() => setSelectedOverlayId(ov.id)}
              className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                selectedOverlayId === ov.id
                  ? 'bg-blue-600/20 border-blue-500/60'
                  : 'bg-[#171b24] border-white/12 hover:bg-[#1e232f]'
              }`}
            >
              <span className="text-xs font-semibold text-white truncate flex-1">{ov.text}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openTextEditorForExisting(ov);
                  }}
                  className="si-studio-btn-surface min-w-[36px] min-h-[36px] rounded-lg border flex items-center justify-center cursor-pointer"
                  title="Edit"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteOverlay(ov.id);
                  }}
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-[#3b121c] hover:bg-[#4c1724] border border-rose-500/40 text-rose-200 flex items-center justify-center cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400 text-center py-4">
          {isHindi ? 'कोई टेक्स्ट या स्टिकर लेयर नहीं जोड़ी गई है।' : 'No text or sticker layers yet.'}
        </p>
      )}
    </div>
  );

  return (
    <div
      className={`fixed inset-0 h-[100dvh] max-h-[100dvh] z-50 flex flex-col font-sans select-none overflow-hidden ${
        phase === 'details'
          ? 'bg-slate-50 dark:bg-[#0b0d11] text-slate-900 dark:text-[#f1f1f1]'
          : 'si-shorts-studio bg-[#090a0d] text-white'
      }`}
    >
      {/* ======================================================== */}
      {/* PHASE 1: PRO CLIP RECORDER STUDIO                        */}
      {/* ======================================================== */}
      {phase === 'record' && (
        <div className="relative w-full h-full flex flex-col justify-between overflow-hidden bg-[#090a0d]">
          {/* TOP STUDIO BAR */}
          <div className="shrink-0 relative z-20 px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex flex-col gap-2">
            {/* Segmented Recording Progress Track */}
            <div className="w-full max-w-4xl mx-auto h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-red-500 transition-all duration-100 ease-linear"
                style={{ width: `${Math.min(100, (recordedSeconds / maxDuration) * 100)}%` }}
              />
            </div>

            <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCloseStudio}
                className="min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform border border-white/15 shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>

              <button
                type="button"
                disabled={isRecording}
                onClick={() => setSoundModalOpen(true)}
                className="min-h-[40px] px-3.5 py-1.5 bg-black/65 hover:bg-black/80 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors border border-white/15 min-w-0 max-w-[148px] sm:max-w-[220px] whitespace-nowrap"
              >
                <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">
                  {selectedSound ? selectedSound.title : (isHindi ? 'साउंड जोड़ें' : 'Add sound')}
                </span>
                {selectedSound && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedSound(null);
                    }}
                    className="ml-1 text-white/60 hover:text-white shrink-0"
                  >
                    ×
                  </span>
                )}
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-medium mr-2">
                  <span className="text-white font-bold">1. {isHindi ? 'रिकॉर्ड' : 'Record'}</span>
                  <span aria-hidden="true">·</span>
                  <span>2. {isHindi ? 'एडिट' : 'Edit'}</span>
                  <span aria-hidden="true">·</span>
                  <span>3. {isHindi ? 'प्रकाशित' : 'Publish'}</span>
                </div>

                <div
                  role="group"
                  aria-label={isHindi ? 'रिकॉर्डर अवधि चुनें' : 'Recorder duration'}
                  className="inline-flex items-center gap-1 p-1 bg-black/75 rounded-full border border-white/15 shrink-0"
                >
                  {RECORDER_DURATION_OPTIONS.map((sec) => {
                    const active = maxDuration === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={isRecording}
                        aria-pressed={active}
                        onClick={() => setMaxDuration(sec)}
                        className={`min-h-[40px] px-3 py-1 rounded-full border text-xs font-mono font-bold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                          active
                            ? 'si-studio-btn-light si-chip-active shadow-xs'
                            : 'si-studio-btn-surface opacity-85 hover:opacity-100'
                        }`}
                      >
                        <span>{sec}s</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {isRecording && (
              <div className="flex items-center justify-center gap-2 text-xs font-mono font-bold tabular-nums text-white drop-shadow">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span>
                  {formatTimecode(recordedSeconds)} / {formatTimecode(maxDuration)}
                </span>
              </div>
            )}
          </div>

          {/* STAGE VIEWPORT (Crisp 9:16 portrait frame matching Editor 1:1) */}
          <div className="relative flex-1 flex items-center justify-center overflow-hidden px-0 md:px-6 min-h-0">
            <div className="relative w-full h-full md:w-auto md:h-[min(100%,760px)] md:aspect-[9/16] md:rounded-2xl md:border md:border-white/15 bg-black overflow-hidden flex items-center justify-center shadow-2xl">
              <video
                ref={liveVideoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => liveVideoRef.current?.play().catch(() => {})}
                onLoadedData={() => setCameraFeedReady(true)}
                onPlaying={() => setCameraFeedReady(true)}
                onCanPlay={() => {
                  liveVideoRef.current?.play().catch(() => {});
                  setCameraFeedReady(true);
                }}
                style={{ filter: activeFilter }}
                className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-150 ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                } ${permissionState === 'granted' && cameraFeedReady ? 'opacity-100 visible' : 'opacity-0 invisible'}`}
              />

              {/* Rule of Thirds Alignment Grid */}
              {showRuleOfThirds && permissionState === 'granted' && (
                <div className="absolute inset-0 z-10 pointer-events-none grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} className="border border-white/20" />
                  ))}
                </div>
              )}

              {/* Active Filter Label Indicator */}
              {activeFilterId !== 'normal' && permissionState === 'granted' && (
                <div className="absolute bottom-3 left-3 z-15 px-2.5 py-1 rounded-md bg-black/65 border border-white/15 text-[11px] font-semibold text-white pointer-events-none">
                  {FILTER_PRESETS.find((f) => f.id === activeFilterId)?.name}
                </div>
              )}

              {/* Active Music Status During Recording */}
              {isRecording && selectedSound && (
                <div className="absolute top-3 left-3 z-15 max-w-[75%] px-2.5 py-1 rounded-full bg-black/65 border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5 pointer-events-none">
                  <Music className="w-3 h-3 text-rose-400 animate-pulse shrink-0" />
                  <span className="truncate">{selectedSound.title}</span>
                </div>
              )}

              {/* Camera Permissions / Fallback */}
              {(permissionState === 'denied' || permissionState === 'error' || permissionState === 'unsupported') && (
                <div className="relative z-10 w-full max-w-[320px] max-h-[75vh] overflow-y-auto scrollbar-none p-5 text-center space-y-3 bg-[#14161b] rounded-2xl border border-white/15 mx-4 shadow-2xl">
                  <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm sm:text-base font-bold text-white">
                      {permissionState === 'denied'
                        ? (isHindi ? 'कैमरा अनुमति आवश्यक है' : 'Camera Permission Required')
                        : (isHindi ? 'कैमरा उपलब्ध नहीं है' : 'Camera Unavailable')}
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {permissionError}
                    </p>
                  </div>
                  <div className="space-y-2 pt-1">
                    {permissionState !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => startCamera(facingMode)}
                        className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
                      >
                        {isHindi ? 'पुनः प्रयास करें' : 'Try Again'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="si-studio-btn-surface w-full min-h-[44px] py-2.5 px-4 border text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center gap-2 transition-colors"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>{isHindi ? 'गैलरी से वीडियो चुनें' : 'Choose from Gallery'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Active Countdown Overlay */}
              {activeCountdown !== null && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 pointer-events-none">
                  <span className="text-8xl font-black font-mono tabular-nums text-white drop-shadow-2xl">
                    {activeCountdown}
                  </span>
                </div>
              )}
            </div>

            {/* RIGHT PRO CAMERA RAIL */}
            <div className="absolute right-3 md:right-8 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2.5 bg-black/65 sm:backdrop-blur-md p-2 rounded-2xl border border-white/15">
              <button
                type="button"
                disabled={isRecording}
                onClick={toggleFacingMode}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform disabled:opacity-40"
                title="Flip Camera"
              >
                <RotateCcw className="w-5 h-5 text-white" />
                <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap">
                  {isHindi ? 'पलटें' : 'Flip'}
                </span>
              </button>

              <button
                type="button"
                disabled={isRecording}
                onClick={toggleMic}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform disabled:opacity-40"
                title={micEnabled ? 'Mute Mic' : 'Unmute Mic'}
              >
                {micEnabled ? (
                  <Mic className="w-5 h-5 text-white" />
                ) : (
                  <MicOff className="w-5 h-5 text-rose-400" />
                )}
                <span className={`text-[10px] font-semibold whitespace-nowrap ${micEnabled ? 'text-white/85' : 'text-rose-300'}`}>
                  {micEnabled ? (isHindi ? 'माइक' : 'Mic') : (isHindi ? 'म्यूट' : 'Muted')}
                </span>
              </button>

              <button
                type="button"
                disabled={isRecording}
                onClick={() => {
                  const speeds = [0.5, 1, 1.5, 2];
                  const nextIdx = (speeds.indexOf(recordingSpeed) + 1) % speeds.length;
                  setRecordingSpeed(speeds[nextIdx]);
                }}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform disabled:opacity-40"
                title="Speed"
              >
                <Gauge className={`w-5 h-5 ${recordingSpeed !== 1 ? 'text-blue-400' : 'text-white'}`} />
                <span className="text-[10px] font-mono font-bold text-white/85 whitespace-nowrap">
                  {recordingSpeed}x
                </span>
              </button>

              <button
                type="button"
                disabled={isRecording}
                onClick={() => {
                  const timers: (0 | 3 | 10)[] = [0, 3, 10];
                  const nextIdx = (timers.indexOf(countdownTimer) + 1) % timers.length;
                  setCountdownTimer(timers[nextIdx]);
                }}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform disabled:opacity-40"
                title="Timer"
              >
                <Clock className={`w-5 h-5 ${countdownTimer > 0 ? 'text-amber-400' : 'text-white'}`} />
                <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap">
                  {countdownTimer === 0 ? (isHindi ? 'टाइमर' : 'Timer') : `${countdownTimer}s`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowRuleOfThirds((prev) => !prev)}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                title="Grid Overlay"
              >
                <LayoutGrid className={`w-5 h-5 ${showRuleOfThirds ? 'text-blue-400' : 'text-white'}`} />
                <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap">
                  {isHindi ? 'ग्रिड' : 'Grid'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowRecordFilters((prev) => !prev)}
                className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                title="Filters"
              >
                <Sparkles className={`w-5 h-5 ${activeFilterId !== 'normal' || showRecordFilters ? 'text-amber-400' : 'text-white'}`} />
                <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap">
                  {isHindi ? 'फ़िल्टर' : 'Filter'}
                </span>
              </button>

              {hasTorchSupport && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                  title="Flash"
                >
                  <Zap className={`w-5 h-5 ${torchOn ? 'text-amber-400 fill-amber-400' : 'text-white'}`} />
                  <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap">
                    {torchOn ? 'On' : 'Flash'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* INLINE RECORD FILTER STRIP */}
          {showRecordFilters && !isRecording && (
            <div className="relative z-20 max-w-md mx-auto w-full px-4 pb-2">
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none bg-black/75 border border-white/15 rounded-2xl p-2">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFilterId(f.id)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      activeFilterId === f.id ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
                    }`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* BOTTOM SHUTTER & MEDIA CONTROLS */}
          <div className="shrink-0 relative z-30 px-5 sm:px-6 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/95 via-black/65 to-transparent">
            <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
              <input
                type="file"
                ref={galleryInputRef}
                onChange={handleGallerySelect}
                accept="video/*"
                className="hidden"
              />
              {recordedBlob && !isRecording ? (
                <button
                  type="button"
                  onClick={handleDiscardTake}
                  className="shrink-0 min-w-[58px] min-h-[52px] px-3 py-1.5 rounded-2xl bg-slate-900/95 hover:bg-rose-700 border border-white/30 flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-colors text-white shadow-lg"
                  title="Discard & Retake"
                >
                  <Trash2 className="w-5 h-5 text-white shrink-0" />
                  <span className="text-[10px] font-bold text-white mt-0.5 whitespace-nowrap">
                    {isHindi ? 'रीटेक' : 'Retake'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => galleryInputRef.current?.click()}
                  className="shrink-0 min-w-[58px] min-h-[52px] px-3 py-1.5 rounded-2xl bg-slate-900/95 hover:bg-slate-800 border border-white/35 flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-colors text-white shadow-lg disabled:opacity-40"
                  title="Choose from Gallery"
                  aria-label={isHindi ? 'गैलरी से चुनें' : 'Choose from Gallery'}
                >
                  <ImageIcon className="w-5 h-5 text-white shrink-0" />
                  <span className="text-[10px] font-bold text-white mt-0.5 whitespace-nowrap">
                    {isHindi ? 'गैलरी' : 'Gallery'}
                  </span>
                </button>
              )}

              {/* Big Red Shutter Button */}
              <button
                type="button"
                onClick={handleRecordButtonClick}
                className={`relative rounded-full flex items-center justify-center cursor-pointer transition-transform duration-150 select-none ${
                  isRecording
                    ? 'w-20 h-20 bg-rose-600/30 ring-4 ring-rose-500 scale-105'
                    : activeCountdown !== null
                      ? 'w-20 h-20 bg-amber-500/30 ring-4 ring-amber-400'
                      : 'w-20 h-20 bg-white/20 ring-4 ring-white/75 active:scale-95'
                }`}
                aria-label={isRecording ? 'Stop Recording' : 'Start Recording'}
              >
                <div
                  className={`transition-all duration-150 ${
                    isRecording
                      ? 'w-7 h-7 bg-red-600 rounded-md'
                      : activeCountdown !== null
                        ? 'w-7 h-7 bg-amber-400 rounded-md'
                        : 'w-14 h-14 bg-red-600 rounded-full shadow-lg shadow-red-600/50'
                  }`}
                />
              </button>

              <div className="min-w-[48px] min-h-[48px] flex items-center justify-center">
                {recordedBlob && !isRecording ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsVideoPlaying(true);
                      setPhase('edit');
                    }}
                    className="min-w-[48px] min-h-[48px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg cursor-pointer active:scale-95 transition-transform"
                    title={isHindi ? 'एडिट करें' : 'Edit Clip'}
                  >
                    <Check className="w-6 h-6 stroke-[3]" />
                  </button>
                ) : (
                  <div className="w-12 h-12" />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PHASE 2: PRO NLE CLIP STUDIO EDITOR                      */}
      {/* ======================================================== */}
      {phase === 'edit' && (
        <div className="relative w-full h-full flex flex-col bg-[#090a0d] text-white overflow-hidden select-none">
          {/* TOP EDITOR HEADER BAR */}
          <div className="relative z-30 pt-[max(0.625rem,env(safe-area-inset-top))] px-3 sm:px-5 pb-2.5 bg-[#0f1117] border-b border-white/10 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPhase('record');
                  startCamera(facingMode);
                }}
                className="si-studio-btn-surface min-w-[44px] min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform shrink-0"
                title={isHindi ? 'वापस जाएं' : 'Back'}
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
                  {isHindi ? 'पीछे' : 'Back'}
                </span>
              </button>

              <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400">
                <Film className="w-4 h-4 text-blue-400" />
                <span className="font-semibold text-white">
                  {isHindi ? 'क्लिप स्टूडियो एडिटर' : 'Clip Studio Editor'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {formatDuration(Math.round(editedExportDuration))}
                </span>
              </div>
            </div>

            {/* Central Sound Selector Group (No nested clickable span inside button) */}
            <div className="flex items-center justify-center min-w-0 flex-1 max-w-[210px] sm:max-w-[270px] gap-1">
              <button
                type="button"
                onClick={() => setSoundModalOpen(true)}
                className="si-studio-btn-surface min-h-[40px] px-3.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors min-w-0 max-w-full"
              >
                <Music className={`w-3.5 h-3.5 shrink-0 ${selectedSound ? 'text-rose-400' : 'text-slate-300'}`} />
                <span className="truncate">
                  {selectedSound ? selectedSound.title : (isHindi ? 'साउंड जोड़ें' : 'Add sound')}
                </span>
              </button>
              {selectedSound && (
                <button
                  type="button"
                  onClick={() => setSelectedSound(null)}
                  className="si-studio-btn-surface w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer shrink-0"
                  title={isHindi ? 'साउंड हटाएं' : 'Remove sound'}
                  aria-label={isHindi ? 'साउंड हटाएं' : 'Remove sound'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {overlays.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoOverlay}
                  className="si-studio-btn-surface min-w-[40px] min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                  title={isHindi ? 'अंतिम ओवरले हटाएं' : 'Undo Overlay'}
                  aria-label={isHindi ? 'अंतिम ओवरले हटाएं' : 'Undo Overlay'}
                >
                  <Undo2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleProceedToDetails}
                className="si-studio-btn-light min-h-[40px] px-3.5 sm:px-5 py-2 rounded-xl border font-bold text-xs sm:text-sm flex items-center gap-1 cursor-pointer active:scale-95 transition-transform whitespace-nowrap shrink-0 shadow-sm"
              >
                <span>{isHindi ? 'आगे बढ़ें' : 'Next'}</span>
                <ChevronRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </div>

          {/* MAIN EDITOR WORKSPACE: STAGE + DESKTOP RIGHT INSPECTOR */}
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden relative">
            {/* STAGE CANVAS AREA */}
            <div className="relative flex-1 flex flex-col items-center justify-center bg-[#090a0d] md:p-4 overflow-hidden min-h-0">
              <div
                ref={previewContainerRef}
                onClick={() => {
                  if (selectedOverlayId) {
                    setSelectedOverlayId(null);
                    return;
                  }
                  toggleEditPlayback();
                }}
                className="relative w-full h-full md:w-auto md:h-full md:max-h-[640px] md:aspect-[9/16] md:rounded-2xl md:border md:border-white/15 bg-black flex items-center justify-center overflow-hidden cursor-pointer shadow-2xl"
              >
                <video
                  ref={editVideoRef}
                  src={previewUrl}
                  preload="auto"
                  autoPlay
                  loop
                  playsInline
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    applyEditorClipMetadata(v, previewUrl);
                  }}
                  onDurationChange={(e) => {
                    const v = e.currentTarget;
                    applyEditorClipMetadata(v, previewUrl);
                  }}
                  onLoadedData={(e) => {
                    const v = e.currentTarget;
                    applyEditorClipMetadata(v, previewUrl);
                    if (!customThumbSelectedRef.current && !coverCaptureStateRef.current.initialCaptured) {
                      const activeCssFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none';
                      if (captureCoverFromVideoElement(v, { mirror: recordedNeedsMirror, filterCss: activeCssFilter })) {
                        coverCaptureStateRef.current.url = previewUrl;
                        coverCaptureStateRef.current.initialCaptured = true;
                      }
                    }
                    attemptEditVideoPlay(v);
                  }}
                  onCanPlay={(e) => {
                    attemptEditVideoPlay(e.currentTarget);
                  }}
                  onPlaying={(e) => {
                    const v = e.currentTarget;
                    const dur =
                      Number.isFinite(v.duration) && v.duration > 0
                        ? v.duration
                        : videoDuration;
                    scheduleBackgroundFilmstrip(previewUrl, dur);
                  }}
                  style={{ filter: activeFilter }}
                  className={`w-full h-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'} ${
                    recordedNeedsMirror ? 'scale-x-[-1]' : ''
                  }`}
                />

                {/* Tap-to-unmute chip shown only if mobile browser forced muted autoplay fallback */}
                {autoMutedFallback && videoVolume > 0 && isVideoPlaying && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const v = editVideoRef.current;
                      if (v) {
                        v.muted = false;
                        v.volume = Math.max(0, Math.min(1, videoVolume / 100));
                      }
                      setAutoMutedFallback(false);
                    }}
                    className="si-studio-btn-surface absolute top-3 left-3 z-20 min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isHindi ? 'आवाज़ चालू करें' : 'Tap for sound'}</span>
                  </button>
                )}

                {/* Center Alignment Snap Crosshairs while dragging */}
                {snapGuides.x && (
                  <div className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-blue-400/90 z-15 pointer-events-none" />
                )}
                {snapGuides.y && (
                  <div className="absolute inset-x-0 top-1/2 h-px border-t border-dashed border-blue-400/90 z-15 pointer-events-none" />
                )}

                {/* Play Overlay when Paused */}
                {!isVideoPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
                    <div className="w-14 h-14 rounded-full bg-black/75 text-white flex items-center justify-center border border-white/25 shadow-lg">
                      <Play className="w-6 h-6 ml-0.5 fill-current" />
                    </div>
                  </div>
                )}

                {/* Quick Fit / Fill 9:16 Framing Button for Gallery & Camera Clips */}
                {editTab === 'none' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFitMode((prev) => (prev === 'contain' ? 'cover' : 'contain'));
                    }}
                    className="si-studio-btn-surface md:hidden absolute bottom-3 left-3 z-20 min-h-[36px] px-3 py-1.5 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg active:scale-95 transition-transform"
                    title={isHindi ? 'फ्रेमिंग बदलें' : 'Toggle 9:16 Fit / Fill'}
                  >
                    {fitMode === 'contain' ? (
                      <>
                        <Maximize className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'फ़िल 9:16' : 'Fill 9:16'}</span>
                      </>
                    ) : (
                      <>
                        <Minimize className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'फ़िट फ्रेम' : 'Fit Frame'}</span>
                      </>
                    )}
                  </button>
                )}

                {/* Unified Pointer-Draggable Text & Sticker Overlays */}
                {overlays.map((ov) => {
                  const isSelected = selectedOverlayId === ov.id;
                  return (
                    <div
                      key={ov.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedOverlayId(ov.id);
                        setDraggingOverlayId(ov.id);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOverlayId(ov.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openTextEditorForExisting(ov);
                      }}
                      style={{
                        top: `${ov.y}%`,
                        left: `${ov.x}%`,
                        transform: 'translate(-50%, -50%)',
                        color: ov.color,
                        backgroundColor: ov.bgColor,
                      }}
                      className={`absolute px-3.5 py-1.5 rounded-xl drop-shadow-lg z-20 cursor-move touch-none select-none max-w-[85%] text-center whitespace-pre-wrap ${getOverlayFontClass(
                        ov.fontStyle
                      )} ${getOverlaySizeClass(ov.size)} ${
                        isSelected ? 'ring-2 ring-blue-500 shadow-2xl' : ''
                      }`}
                    >
                      <span>{ov.text}</span>
                      {isSelected && (
                        <div className="absolute -top-4 right-0 flex items-center gap-1.5">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              openTextEditorForExisting(ov);
                            }}
                            className="si-studio-btn-primary w-7 h-7 rounded-full border flex items-center justify-center shadow-md cursor-pointer"
                            title="Edit text"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteOverlay(ov.id);
                            }}
                            className="si-studio-btn-accent w-7 h-7 rounded-full border flex items-center justify-center shadow-md cursor-pointer"
                            title="Delete overlay"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DESKTOP NLE INSPECTOR SIDEBAR (Hidden on Mobile) */}
            <aside className="hidden md:flex w-[360px] lg:w-[400px] shrink-0 border-l border-white/10 bg-[#111319] flex-col">
              {/* Segmented Tool Selector Tabs */}
              <div className="p-3 border-b border-white/10 grid grid-cols-3 gap-1.5 bg-[#0d0f14]">
                {[
                  { id: 'trim' as const, label: isHindi ? 'ट्रिम' : 'Trim', icon: Scissors },
                  { id: 'sound' as const, label: isHindi ? 'ऑडियो' : 'Audio', icon: Volume2 },
                  { id: 'filter' as const, label: isHindi ? 'फ़िल्टर' : 'Filters', icon: Sparkles },
                  { id: 'text' as const, label: isHindi ? 'टेक्स्ट' : 'Text', icon: Type },
                  { id: 'speed' as const, label: isHindi ? 'गति / फ्रेम' : 'Speed', icon: Gauge },
                  { id: 'stickers' as const, label: isHindi ? 'स्टिकर' : 'Stickers', icon: Smile },
                ].map((tab) => {
                  const IconComp = tab.icon;
                  const active = editTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setEditTab(tab.id)}
                      className={`min-h-[40px] py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        active ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
                      }`}
                    >
                      <IconComp className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Inspector Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {editTab === 'trim' && renderTrimControls()}
                {editTab === 'sound' && renderAudioControls()}
                {editTab === 'filter' && renderFilterControls()}
                {editTab === 'text' && renderTextLayersList()}
                {editTab === 'speed' && renderSpeedAndFrameControls()}
                {editTab === 'stickers' && renderStickersControls()}
              </div>

              {/* Desktop Transport & Quick Fit Status */}
              <div className="p-4 border-t border-white/10 bg-[#0d0f14] flex items-center justify-between text-xs text-slate-400">
                <button
                  type="button"
                  onClick={toggleEditPlayback}
                  className="si-studio-btn-surface min-h-[38px] px-3.5 py-2 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {isVideoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isVideoPlaying ? (isHindi ? 'रोकें' : 'Pause') : (isHindi ? 'चलाएं' : 'Play')}</span>
                </button>
                <span className="font-mono tabular-nums text-slate-300">
                  {formatTimecode(videoCurrentTime)} / {formatTimecode(videoDuration)}
                </span>
              </div>
            </aside>
          </div>

          {/* MOBILE BOTTOM PRO STUDIO DOCK (Never Clipped, Always Visible) */}
          <div className="md:hidden relative z-30 shrink-0 bg-[#111319] border-t border-white/10 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Active Tool Drawer Panel */}
            {editTab !== 'none' && (
              <div className="border-b border-white/10 bg-[#13161e]">
                <div className="px-4 py-2.5 flex items-center justify-between border-b border-white/8">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Sliders className="w-3.5 h-3.5 text-blue-400" />
                    <span>
                      {editTab === 'trim'
                        ? (isHindi ? 'क्लिप ट्रिम करें' : 'Trim Timeline')
                        : editTab === 'sound'
                          ? (isHindi ? 'ऑडियो मिक्स' : 'Audio Mix')
                          : editTab === 'filter'
                            ? (isHindi ? 'फ़िल्टर चुनें' : 'Filters')
                            : editTab === 'text'
                              ? (isHindi ? 'टेक्स्ट लेयर्स' : 'Text Layers')
                              : editTab === 'speed'
                                ? (isHindi ? 'गति और फ्रेमिंग' : 'Speed & Frame')
                                : (isHindi ? 'स्टिकर जोड़ें' : 'Stickers')}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditTab('none')}
                    className="si-studio-btn-primary min-h-[34px] px-3.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{isHindi ? 'पूर्ण' : 'Done'}</span>
                  </button>
                </div>

                <div className="p-4 max-h-[35vh] overflow-y-auto">
                  {editTab === 'trim' && renderTrimControls()}
                  {editTab === 'sound' && renderAudioControls()}
                  {editTab === 'filter' && renderFilterControls()}
                  {editTab === 'text' && renderTextLayersList()}
                  {editTab === 'speed' && renderSpeedAndFrameControls()}
                  {editTab === 'stickers' && renderStickersControls()}
                </div>
              </div>
            )}

            {/* Compact Transport Scrubber (Visible when drawer is collapsed) */}
            {editTab === 'none' && (
              <div className="px-3.5 pt-2.5 pb-1.5 flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-300">
                <button
                  type="button"
                  onClick={toggleEditPlayback}
                  className="si-studio-btn-surface w-10 h-10 rounded-full border flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform"
                  aria-label={isVideoPlaying ? 'Pause' : 'Play'}
                >
                  {isVideoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <span className="min-w-[38px] text-right">{formatDuration(Math.round(videoCurrentTime))}</span>
                <div
                  onPointerDown={(e) =>
                    seekFilmstripFromElement(e.clientX, e.currentTarget, trimStart, trimEnd)
                  }
                  className="flex-1 h-7 flex items-center cursor-pointer"
                >
                  <div className="w-full h-2 bg-[#232834] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(0, ((videoCurrentTime - trimStart) / Math.max(0.1, trimmedDuration)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                <span className="min-w-[38px] text-slate-400">{formatDuration(Math.round(trimEnd))}</span>
              </div>
            )}

            {/* Persistent Bottom Editor Tool Strip (All 6 Tools Always Accessible) */}
            <div className="px-2.5 pt-1.5">
              <div className="grid grid-cols-6 gap-1.5">
                {[
                  { id: 'trim' as const, icon: Scissors, label: isHindi ? 'ट्रिम' : 'Trim', active: editTab === 'trim' },
                  { id: 'sound' as const, icon: Volume2, label: isHindi ? 'ऑडियो' : 'Audio', active: editTab === 'sound', highlight: Boolean(selectedSound) || videoVolume === 0 },
                  {
                    id: 'text' as const,
                    icon: Type,
                    label: isHindi ? 'टेक्स्ट' : 'Text',
                    active: editTab === 'text',
                    highlight: overlays.length > 0,
                    onTap: () => {
                      if (editTab === 'text') {
                        setEditTab('none');
                      } else if (overlays.length > 0) {
                        setEditTab('text');
                      } else {
                        openTextEditorForNew();
                      }
                    },
                  },
                  { id: 'filter' as const, icon: Sparkles, label: isHindi ? 'फ़िल्टर' : 'Filter', active: editTab === 'filter', highlight: activeFilterId !== 'normal' },
                  { id: 'speed' as const, icon: Gauge, label: playbackSpeed !== 1 ? `${playbackSpeed}x` : (isHindi ? 'गति' : 'Speed'), active: editTab === 'speed', highlight: playbackSpeed !== 1 },
                  { id: 'stickers' as const, icon: Smile, label: isHindi ? 'स्टिकर' : 'Sticker', active: editTab === 'stickers' },
                ].map((tool) => {
                  const IconComp = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        if (tool.onTap) {
                          tool.onTap();
                        } else {
                          setEditTab((prev) => (prev === tool.id ? 'none' : tool.id));
                        }
                      }}
                      className={`min-h-[54px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 transition-transform ${
                        tool.active ? 'si-studio-btn-primary' : 'si-studio-btn-surface'
                      }`}
                    >
                      <div className="relative">
                        <IconComp className="w-[18px] h-[18px]" />
                        {!tool.active && tool.highlight && (
                          <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-blue-400" />
                        )}
                      </div>
                      <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                        {tool.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PHASE 3: PRO PUBLISH & COVER WORKSPACE                   */}
      {/* ======================================================== */}
      {phase === 'details' && (
        <div className="relative w-full h-full flex flex-col justify-between overflow-y-auto bg-slate-50 dark:bg-[#0b0d11] text-slate-900 dark:text-slate-100">
          {/* Header */}
          <div className="sticky top-0 z-20 pt-safe px-4 sm:px-6 py-3 bg-white/95 dark:bg-[#111318]/95 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isPublishing}
                onClick={() => {
                  setIsVideoPlaying(true);
                  setPhase('edit');
                }}
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-white flex items-center justify-center cursor-pointer"
                title={isHindi ? 'एडिटर पर लौटें' : 'Back to Editor'}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isHindi ? 'क्लिप विवरण और प्रकाशन' : 'Clip Details & Publish'}
              </h3>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-2">
              <span>{formatDuration(Math.round(editedExportDuration))}</span>
              <span aria-hidden="true">·</span>
              <span>9:16</span>
              {videoFile && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(videoFile.size)}</span>
                </>
              )}
            </div>
          </div>

          {/* 2-Column Responsive Desktop / 1-Column Mobile Form */}
          <div className="p-4 sm:p-6 max-w-5xl mx-auto w-full pb-36">
            <div className="grid grid-cols-1 lg:grid-cols-[316px_1fr] gap-6 items-start">
              {/* LEFT: Polished Cover Studio Card */}
              <div className="p-4 sm:p-5 bg-white dark:bg-[#14171f] rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
                <input
                  type="file"
                  ref={customThumbInputRef}
                  onChange={handleCustomThumbFile}
                  accept="image/*"
                  className="hidden"
                />

                {/* Mobile: Horizontal Split | Desktop: Vertical Showcase */}
                <div className="flex flex-row lg:flex-col gap-4 items-stretch lg:items-center">
                  {/* Clickable 9:16 Cover Preview */}
                  <button
                    type="button"
                    disabled={isPublishing}
                    onClick={() => setFramePickerOpen(true)}
                    className="group relative w-[112px] sm:w-[124px] lg:w-full lg:max-w-[232px] shrink-0 aspect-[9/16] rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-white/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    aria-label={isHindi ? 'वीडियो से कवर फ्रेम बदलें' : 'Edit cover frame from video'}
                  >
                    {thumbnailPreviewUrl ? (
                      <img
                        src={thumbnailPreviewUrl}
                        alt={isHindi ? 'क्लिप कवर थंबनेल' : 'Clip cover thumbnail preview'}
                        className={`w-full h-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'} transition-transform duration-200 group-hover:scale-[1.03]`}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1.5">
                        <ImageIcon className="w-6 h-6" />
                        <span className="text-[11px]">{isHindi ? 'कोई कवर नहीं' : 'No Cover'}</span>
                      </div>
                    )}

                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-end justify-center pb-2 px-2">
                      <span className="text-[11px] font-semibold text-white tracking-tight whitespace-nowrap">
                        {isHindi ? 'कवर बदलें' : 'Edit cover'}
                      </span>
                    </div>
                  </button>

                  {/* Title, Unboxed Meta & Action Buttons */}
                  <div className="flex-1 min-w-0 lg:w-full flex flex-col justify-between gap-3.5">
                    <div className="space-y-1 lg:text-center">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight">
                        {isHindi ? 'क्लिप कवर थंबनेल' : 'Clip Cover'}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {coverSource === 'custom'
                          ? (isHindi ? 'कस्टम फोटो · 9:16' : 'Custom photo · 9:16')
                          : coverSource === 'frame'
                            ? `${isHindi ? 'वीडियो फ्रेम' : 'Video frame'} · ${formatDuration(Math.round(Math.max(0, scrubberTime - trimStart)))}`
                            : (isHindi ? 'ऑटो फ्रेम · 9:16' : 'Auto frame · 9:16')}
                      </p>
                      {activeFilterId !== 'normal' && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {isHindi ? 'फ़िल्टर:' : 'Filter:'}{' '}
                          {FILTER_PRESETS.find((f) => f.id === activeFilterId)?.name}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => setFramePickerOpen(true)}
                        className="min-h-[44px] w-full py-2.5 px-3.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap transition-all"
                      >
                        <Film className="w-4 h-4 shrink-0" />
                        <span>{isHindi ? 'वीडियो से चुनें' : 'Choose from Video'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => customThumbInputRef.current?.click()}
                        className="min-h-[44px] w-full py-2.5 px-3.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] disabled:opacity-50 text-slate-800 dark:text-white border border-slate-200 dark:border-white/10 text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>{isHindi ? 'फोटो अपलोड करें' : 'Upload Photo'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Inline Quick-Pick Filmstrip (1-tap frame change without opening modal) */}
                {filmstripFrames.length > 0 && (
                  <div className="pt-3.5 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-medium">
                        {isHindi ? 'तेज़ फ्रेम चुनें' : 'Quick frames'}
                      </span>
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => setFramePickerOpen(true)}
                        className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {isHindi ? 'पूरा स्क्रबर' : 'Full scrubber'}
                      </button>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {filmstripFrames.slice(0, 6).map((frameSrc, idx) => {
                        const count = Math.min(6, filmstripFrames.length);
                        const ratio = count === 1 ? 0 : idx / (count - 1);
                        const targetTime = trimStart + ratio * Math.max(0.2, trimEnd - trimStart);
                        const isNearSelected =
                          coverSource === 'frame' && Math.abs(scrubberTime - targetTime) <= Math.max(0.6, (trimEnd - trimStart) / (count * 2));
                        return (
                          <button
                            key={`${idx}-${frameSrc.length}`}
                            type="button"
                            disabled={isPublishing}
                            onClick={() => captureFrameAtTime(targetTime)}
                            className={`relative aspect-[9/16] rounded-lg overflow-hidden bg-slate-900 cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                              isNearSelected
                                ? 'ring-2 ring-blue-600 dark:ring-blue-400'
                                : 'ring-1 ring-slate-200 dark:ring-white/10 hover:ring-blue-400'
                            }`}
                            aria-label={`${isHindi ? 'फ्रेम' : 'Frame'} ${idx + 1}`}
                          >
                            <img
                              src={frameSrc}
                              alt=""
                              draggable={false}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedSound && (
                  <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Music className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span className="truncate font-medium">
                      {selectedSound.title} · {selectedSound.artist}
                    </span>
                  </div>
                )}
              </div>

              {/* RIGHT: Caption, Category, Visibility & Audience */}
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>{isHindi ? 'कैप्शन / शीर्षक *' : 'Caption / Title *'}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {title.length}/100
                    </span>
                  </label>

                  <textarea
                    value={title}
                    onChange={(e) => setTitle(e.target.value.slice(0, 100))}
                    disabled={isPublishing}
                    placeholder={isHindi ? 'अपनी क्लिप का शीर्षक लिखें... #Clips' : 'Caption your clip... #Clips'}
                    rows={2}
                    className="w-full px-4 py-3 bg-white dark:bg-[#14171f] border border-slate-200 dark:border-white/10 focus:border-blue-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-none"
                  />

                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
                    {QUICK_HASHTAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        disabled={isPublishing}
                        onClick={() => {
                          if (!title.includes(tag)) {
                            setTitle((prev) => (prev ? `${prev} ${tag}`.slice(0, 100) : tag));
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#14171f] border border-slate-200 dark:border-white/10 hover:border-blue-500 text-blue-600 dark:text-blue-400 text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isHindi ? 'विवरण (वैकल्पिक)' : 'Description (Optional)'}
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={isPublishing}
                    placeholder={isHindi ? 'वीडियो के बारे में कुछ और बताएं...' : 'Tell viewers about your Clip...'}
                    rows={2}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#14171f] border border-slate-200 dark:border-white/10 focus:border-blue-500 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isHindi ? 'श्रेणी' : 'Category'}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      disabled={isPublishing}
                      className="w-full px-3.5 py-2.5 bg-white dark:bg-[#14171f] border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                    >
                      {categoriesList.map((cat) => (
                        <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isHindi ? 'दृश्यता' : 'Visibility'}
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'public', label: isHindi ? 'पब्लिक' : 'Public', icon: Globe },
                        { id: 'unlisted', label: isHindi ? 'अनलिस्टेड' : 'Unlisted', icon: EyeOff },
                        { id: 'private', label: isHindi ? 'प्राइवेट' : 'Private', icon: Lock },
                      ].map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={isPublishing}
                          onClick={() => setVisibility(id as any)}
                          className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                            visibility === id
                              ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 text-blue-600 dark:text-blue-400 font-bold'
                              : 'bg-white dark:bg-[#14171f] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span className="text-[11px]">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Comments & Audience */}
                <div className="p-4 bg-white dark:bg-[#14171f] rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {isHindi ? 'कमेंट्स और कम्युनिटी' : 'Comments & Community'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'दर्शक कमेंट्स के लिए नियम चुनें' : 'Choose how viewer comments are handled'}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'allow', label: isHindi ? 'अनुमति दें' : 'Allow All' },
                      { id: 'hold', label: isHindi ? 'समीक्षा' : 'Hold Review' },
                      { id: 'disabled', label: isHindi ? 'बंद' : 'Disabled' },
                    ].map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        disabled={isPublishing}
                        onClick={() => {
                          commentsModeTouchedRef.current = true;
                          setCommentsMode(option.id as typeof commentsMode);
                        }}
                        className={`py-2 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          commentsMode === option.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center justify-between pt-2.5 border-t border-slate-200 dark:border-white/10 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {isHindi ? 'बच्चों के लिए उपयुक्त (Made for Kids)' : 'Made for Kids'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isHindi ? 'आयु-प्रतिबंधित सामग्री नहीं है' : 'Content is suitable for all ages'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={madeForKids}
                      onChange={(e) => setMadeForKids(e.target.checked)}
                      disabled={isPublishing}
                      className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                    />
                  </label>
                </div>

                {/* Paid Clip Toggle (Only for Monetized Creators) */}
                {isCreatorMonetized ? (
                  <div className="p-4 bg-white dark:bg-[#14171f] rounded-2xl border border-emerald-300 dark:border-emerald-800/70 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              {isHindi ? 'इस क्लिप को पेड (Paid) बनाएं' : 'Make Clip Paid'}
                            </p>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              {isHindi ? 'मोनेटाइज्ड' : 'Monetized'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {isHindi
                              ? 'दर्शकों से अनलॉक शुल्क लें। 100% आय सीधे आपके वॉलेट में जुड़ती है।'
                              : 'Require a one-time unlock payment to watch this Clip.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => setIsPaid((prev) => !prev)}
                        aria-label={isHindi ? 'क्लिप को पेड बनाएं' : 'Make Clip Paid'}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                          isPaid ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            isPaid ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {isPaid && (
                      <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                            {isHindi ? 'क्लिप एक्सेस मूल्य (₹ INR) *' : 'Set Clip Access Price (₹ INR) *'}
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={10000}
                              disabled={isPublishing}
                              value={price}
                              onChange={(e) => setPrice(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))}
                              className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-emerald-400 dark:border-emerald-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none tabular-nums"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {[5, 10, 20, 50, 100].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={isPublishing}
                              onClick={() => setPrice(preset)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors tabular-nums ${
                                price === preset
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              ₹{preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3.5 bg-slate-50 dark:bg-[#14171f] rounded-2xl border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {isHindi
                          ? 'पेड क्लिप फीचर अनलॉक करने के लिए मोनेटाइजेशन स्वीकृति आवश्यक है।'
                          : 'Paid Clips unlock once your channel is approved for the SocialIndia Creator Monetization Program.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* PUBLISH BOTTOM BAR */}
          <div className="fixed bottom-0 left-0 right-0 z-30 pb-safe px-4 py-3.5 bg-white/95 dark:bg-[#111318]/95 border-t border-slate-200 dark:border-white/10">
            {publishError && !isPublishing && (
              <div
                role="alert"
                className="max-w-5xl mx-auto mb-2.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{publishError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPublishError(null)}
                  className="p-0.5 rounded cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {isPublishing ? (
              <div
                className="max-w-5xl mx-auto flex items-center gap-3 py-1.5"
                role="progressbar"
                aria-valuenow={uploadProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="flex-1 h-2 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#065fd4] dark:bg-blue-500 rounded-full transition-[width] duration-150 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums min-w-[3.25rem] text-right">
                  {uploadProgress}%
                </span>
              </div>
            ) : (
              <div className="max-w-5xl mx-auto flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsVideoPlaying(true);
                    setPhase('edit');
                  }}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-white border border-slate-200 dark:border-white/10 font-semibold text-xs rounded-xl cursor-pointer"
                >
                  {isHindi ? 'पीछे' : 'Back'}
                </button>

                <button
                  type="button"
                  onClick={handlePublishShort}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer active:scale-98 transition-transform"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isHindi ? 'क्लिप प्रकाशित करें' : 'Publish Clip'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: PRO THUMBNAIL FRAME SCRUBBER                      */}
      {/* ======================================================== */}
      <ClipCoverPicker
        isOpen={framePickerOpen}
        videoUrl={previewUrl}
        trimStart={trimStart}
        trimEnd={trimEnd}
        initialTime={scrubberTime}
        initialPreviewUrl={thumbnailPreviewUrl}
        initialFrames={filmstripFrames}
        fitMode={fitMode}
        filterCss={FILTER_PRESETS.find((f) => f.id === activeFilterId)?.filter || 'none'}
        mirror={recordedNeedsMirror}
        isHindi={isHindi}
        onClose={() => setFramePickerOpen(false)}
        onUploadCustom={() => customThumbInputRef.current?.click()}
        onSave={({ blob, previewUrl: savedUrl, timeSec }) => {
          setScrubberTime(timeSec);
          if (blob && savedUrl) {
            customThumbSelectedRef.current = true;
            setCoverSource('frame');
            setThumbnailBlob(blob);
            setManagedThumbnailUrl(savedUrl);
            addToast(isHindi ? 'कवर थंबनेल सेट हो गया!' : 'Cover thumbnail updated!', 'success');
          } else if (savedUrl && savedUrl !== thumbnailPreviewUrl) {
            customThumbSelectedRef.current = true;
            setCoverSource('frame');
            setManagedThumbnailUrl(savedUrl);
          }
          setFramePickerOpen(false);
        }}
      />

      {/* ======================================================== */}
      {/* MODAL: TEXT OVERLAY TYPOGRAPHY STUDIO                    */}
      {/* ======================================================== */}
      {inputTextModalOpen && (
        <div className="fixed inset-0 z-60 si-shorts-studio bg-black/90 text-white flex flex-col justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-2 max-w-2xl mx-auto w-full pt-1">
            <button
              type="button"
              onClick={() => {
                setNewTextValue('');
                setEditingOverlayId(null);
                setInputTextModalOpen(false);
              }}
              className="si-studio-btn-surface w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer"
              title="Cancel"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Style Mode Segmented Buttons */}
            <div className="flex items-center gap-1 bg-[#141720] p-1 rounded-xl border border-white/15">
              {[
                { id: 'transparent', label: 'Classic' },
                { id: 'boxed', label: 'Boxed' },
                { id: 'solid', label: 'Solid' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setNewTextBgMode(m.id as any)}
                  className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    newTextBgMode === m.id ? 'si-studio-btn-light' : 'si-studio-btn-surface'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSaveOverlayText}
              disabled={!newTextValue.trim()}
              className="si-studio-btn-primary px-4 py-2 rounded-xl border disabled:opacity-40 font-bold text-xs sm:text-sm cursor-pointer"
            >
              {isHindi ? 'पूर्ण' : 'Done'}
            </button>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center px-4 max-w-lg mx-auto w-full">
            <div
              style={{
                color:
                  newTextBgMode === 'solid' && ['#FFFFFF', '#FFDD00', '#34C759', '#00E5FF'].includes(newTextColor)
                    ? '#000000'
                    : newTextColor,
                backgroundColor:
                  newTextBgMode === 'boxed'
                    ? 'rgba(0,0,0,0.72)'
                    : newTextBgMode === 'solid'
                      ? newTextColor
                      : 'transparent',
              }}
              className="w-full rounded-2xl p-4"
            >
              <textarea
                autoFocus
                rows={3}
                value={newTextValue}
                onChange={(e) => setNewTextValue(e.target.value)}
                placeholder={isHindi ? 'यहाँ टेक्स्ट टाइप करें...' : 'Type your overlay text...'}
                className={`w-full bg-transparent text-center placeholder-white/40 focus:outline-none resize-none leading-tight ${getOverlayFontClass(
                  newTextFont
                )} ${getOverlaySizeClass(newTextSize)}`}
              />
            </div>
            <p className="text-[11px] text-white/60 mt-3 text-center">
              {isHindi
                ? 'जोड़ने के बाद आप इसे स्क्रीन पर खींचकर कहीं भी रख सकते हैं'
                : 'Drag overlays anywhere on the stage or double-click to edit'}
            </p>
          </div>

          {/* Font, Size & Color Bar */}
          <div className="max-w-lg mx-auto w-full space-y-3 pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[#141720] p-1 rounded-xl border border-white/10">
                {[
                  { id: 'sans', label: 'Sans' },
                  { id: 'display', label: 'Bold' },
                  { id: 'serif', label: 'Serif' },
                  { id: 'mono', label: 'Mono' },
                ].map((fn) => (
                  <button
                    key={fn.id}
                    type="button"
                    onClick={() => setNewTextFont(fn.id as any)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                      newTextFont === fn.id ? 'si-studio-btn-light' : 'si-studio-btn-surface'
                    }`}
                  >
                    {fn.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-[#141720] p-1 rounded-xl border border-white/10">
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setNewTextSize(sz)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold uppercase cursor-pointer ${
                      newTextSize === sz ? 'si-studio-btn-light' : 'si-studio-btn-surface'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 overflow-x-auto py-1 scrollbar-none">
              {TEXT_COLORS.map(({ hex }) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewTextColor(hex)}
                  style={{ backgroundColor: hex }}
                  className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer shrink-0 ${
                    newTextColor === hex ? 'scale-120 border-white ring-2 ring-blue-500' : 'border-white/30'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: MUSIC & SOUND TRACK SELECTOR                      */}
      {/* ======================================================== */}
      {soundModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[150] bg-black/50 dark:bg-black/75 backdrop-blur-[2px] flex flex-col justify-end md:justify-center md:p-4"
          onClick={() => {
            if (soundAudioRef.current) {
              soundAudioRef.current.pause();
              soundAudioRef.current.currentTime = 0;
            }
            setPlayingPreviewSoundId(null);
            setSoundModalOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg mx-auto bg-white dark:bg-[#14171f] text-slate-900 dark:text-white rounded-t-[24px] md:rounded-2xl border border-slate-200 dark:border-[#2a303d] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.6)] p-4 sm:p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-5 space-y-3.5 max-h-[82dvh] flex flex-col"
          >
            {/* Mobile grab handle */}
            <div className="md:hidden -mt-1.5 mb-0.5 flex justify-center shrink-0">
              <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-[#3a4252]" />
            </div>

            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#252b37] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400 flex items-center justify-center">
                  <Music className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-[15px] font-bold text-slate-900 dark:text-white leading-tight">
                    {isHindi ? 'साउंड ट्रैक चुनें' : 'Sound Library'}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {isHindi ? 'प्रीव्यू सुनें और अपनी क्लिप के लिए चुनें' : 'Preview and pick a track for your clip'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (soundAudioRef.current) {
                    soundAudioRef.current.pause();
                    soundAudioRef.current.currentTime = 0;
                  }
                  setPlayingPreviewSoundId(null);
                  setSoundModalOpen(false);
                }}
                aria-label={isHindi ? 'बंद करें' : 'Close'}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:bg-[#1b1f29] dark:hover:bg-[#252b38] dark:border-white/15 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative shrink-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={soundSearchQuery}
                onChange={(e) => setSoundSearchQuery(e.target.value)}
                placeholder={isHindi ? 'म्यूजिक, फनी मीम, वायरल बीट्स खोजें...' : 'Search tracks, artists, or moods...'}
                className="w-full h-11 pl-10 pr-9 bg-slate-100 border border-slate-200 text-slate-900 placeholder:text-slate-500 dark:bg-[#1d222d] dark:border-[#2d3444] dark:text-white dark:placeholder:text-slate-400 rounded-xl text-[13px] font-medium focus:outline-none focus:border-rose-500 transition-colors"
              />
              {soundSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSoundSearchQuery('')}
                  aria-label={isHindi ? 'खोज साफ़ करें' : 'Clear search'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 shrink-0">
              {[
                { key: 'All', label: isHindi ? 'सभी' : 'All' },
                { key: 'Popular', label: isHindi ? 'पॉपुलर' : 'Popular' },
                { key: 'Funny', label: isHindi ? 'फनी' : 'Funny' },
                { key: 'Latest', label: isHindi ? 'लेटेस्ट' : 'Latest' },
                { key: 'Lo-Fi', label: isHindi ? 'लो-फ़ाई' : 'Lo-Fi' },
                { key: 'Punjabi & Bollywood', label: isHindi ? 'पंजाबी व बॉलीवुड' : 'Punjabi & Bollywood' },
                { key: 'Romantic', label: isHindi ? 'रोमांटिक' : 'Romantic' },
                { key: 'Gaming & Tech', label: isHindi ? 'गेमिंग' : 'Gaming' },
              ].map((cat) => {
                const isActive = soundCategory === cat.key && !soundSearchQuery;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setSoundCategory(cat.key);
                      setSoundSearchQuery('');
                    }}
                    className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      isActive
                        ? 'si-music-chip-active'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 dark:bg-[#1b1f29] dark:hover:bg-[#252b38] dark:border-white/15 dark:text-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="overflow-y-auto overscroll-contain space-y-2 flex-1 pr-0.5">
              {(() => {
                const filteredSounds = librarySounds.filter((sound) => {
                  if (soundSearchQuery.trim()) {
                    const q = soundSearchQuery.toLowerCase();
                    const matchText =
                      sound.title.toLowerCase().includes(q) ||
                      sound.artist.toLowerCase().includes(q) ||
                      (sound.category || '').toLowerCase().includes(q);
                    if (!matchText) return false;
                  }
                  if (soundCategory !== 'All') {
                    const catLower = soundCategory.toLowerCase().trim();
                    const sCat = (sound.category || '').toLowerCase();
                    if (catLower === 'popular') return sCat.includes('popular') || sCat.includes('trending') || sCat.includes('viral');
                    if (catLower === 'funny') return sCat.includes('funny') || sCat.includes('comedy') || sCat.includes('meme');
                    if (catLower === 'latest') return sCat.includes('latest') || sCat.includes('new');
                    if (catLower === 'lo-fi' || catLower === 'lofi') return sCat.includes('lo-fi') || sCat.includes('lofi') || sCat.includes('chill');
                    if (catLower === 'romantic') return sCat.includes('romantic') || sCat.includes('acoustic');
                    return sCat.includes(catLower);
                  }
                  return true;
                });

                if (loadingSounds) {
                  return (
                    <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
                      <span className="text-xs font-medium">
                        {isHindi ? 'साउंड लोड हो रहे हैं...' : 'Loading sounds...'}
                      </span>
                    </div>
                  );
                }

                if (filteredSounds.length === 0) {
                  return (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-center text-slate-500 dark:text-slate-400 px-4">
                      <Music className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {soundSearchQuery.trim()
                          ? (isHindi ? `"${soundSearchQuery}" से कोई साउंड नहीं मिला` : `No sounds matching "${soundSearchQuery}"`)
                          : (isHindi ? 'अभी कोई म्यूज़िक उपलब्ध नहीं है' : 'No music tracks available yet')}
                      </p>
                    </div>
                  );
                }

                return filteredSounds.map((sound) => {
                  const isSelected = selectedSound?.soundId === sound.soundId;
                  const isPreviewPlaying = playingPreviewSoundId === sound.soundId;

                  return (
                    <div
                      key={sound.soundId}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-rose-50 border-rose-300 dark:bg-[#2a1920] dark:border-rose-500/60'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100 dark:bg-[#1b1f29] dark:border-[#29303f] dark:hover:bg-[#222734]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-slate-200 dark:bg-[#262c3a]">
                          <img src={sound.coverUrl} alt="" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
                            onClick={() => {
                              if (isPreviewPlaying) {
                                soundAudioRef.current?.pause();
                                setPlayingPreviewSoundId(null);
                              } else {
                                if (!soundAudioRef.current) {
                                  soundAudioRef.current = new Audio();
                                }
                                registerManagedAudio(soundAudioRef.current);
                                soundAudioRef.current.muted = false;
                                soundAudioRef.current.src = sound.audioUrl;
                                soundAudioRef.current.volume = 1;
                                soundAudioRef.current.play().catch(() => {});
                                setPlayingPreviewSoundId(sound.soundId);
                              }
                            }}
                            className="absolute inset-0 bg-black/45 flex items-center justify-center text-white cursor-pointer"
                          >
                            {isPreviewPlaying ? (
                              <Pause className="w-4 h-4 fill-white" />
                            ) : (
                              <Play className="w-4 h-4 fill-white ml-0.5" />
                            )}
                          </button>
                        </div>

                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{sound.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums mt-0.5">
                            {sound.artist} · {sound.duration}s
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const audio = ensureSoundElement();
                          audio.pause();
                          audio.src = sound.audioUrl;
                          audio.preload = 'auto';
                          audio.load();
                          setSelectedSound(sound);
                          setPlayingPreviewSoundId(null);
                          setSoundModalOpen(false);
                          addToast(`Selected: ${sound.title}`, 'success');
                        }}
                        className={`min-h-[38px] min-w-[74px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                          isSelected ? 'si-music-btn-selected' : 'si-music-btn-use'
                        }`}
                      >
                        {isSelected ? (isHindi ? 'चुना गया' : 'Selected') : (isHindi ? 'चुनें' : 'Use')}
                      </button>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
