import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Mic, MicOff, AlertTriangle, Trash2, Send, Loader2 } from 'lucide-react';
import { ChatMessage } from '../../types';
import { STOP_ALL_MEDIA_EVENT, shouldPauseMediaInBackground } from '../../utils/videoUtils';

// Keep only one voice note playing at a time across the chat
let currentlyPlayingAudio: HTMLAudioElement | null = null;
const playingListeners = new Set<(activeEl: HTMLAudioElement | null) => void>();

function notifyPlayingAudio(el: HTMLAudioElement | null) {
  currentlyPlayingAudio = el;
  playingListeners.forEach((cb) => cb(el));
}

export function formatAudioSeconds(totalSec?: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSec) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const DEFAULT_WAVEFORM = [
  24, 42, 65, 38, 82, 54, 70, 90, 48, 60, 35, 76, 88, 52,
  40, 68, 84, 58, 32, 72, 64, 46, 80, 56, 38, 62, 44, 28,
];

interface VoiceMessageBubbleProps {
  message: ChatMessage;
  isMine: boolean;
}

export const VoiceMessageBubble: React.FC<VoiceMessageBubbleProps> = ({
  message,
  isMine,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(message.mediaDuration || 0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);

  const bars =
    Array.isArray(message.waveform) && message.waveform.length > 0
      ? message.waveform
      : DEFAULT_WAVEFORM;

  useEffect(() => {
    const onActiveChange = (activeEl: HTMLAudioElement | null) => {
      if (audioRef.current && activeEl !== audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    const stopThisVoiceNote = () => {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      if (currentlyPlayingAudio && currentlyPlayingAudio === audioRef.current) {
        notifyPlayingAudio(null);
      }
    };
    const handleVisibility = () => {
      if (shouldPauseMediaInBackground()) {
        stopThisVoiceNote();
      }
    };
    playingListeners.add(onActiveChange);
    window.addEventListener(STOP_ALL_MEDIA_EVENT, stopThisVoiceNote);
    window.addEventListener('pagehide', stopThisVoiceNote);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('freeze', stopThisVoiceNote);
    return () => {
      playingListeners.delete(onActiveChange);
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, stopThisVoiceNote);
      window.removeEventListener('pagehide', stopThisVoiceNote);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', stopThisVoiceNote);
      if (audioRef.current) {
        audioRef.current.pause();
        if (currentlyPlayingAudio === audioRef.current) {
          notifyPlayingAudio(null);
        }
      }
    };
  }, []);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !message.mediaUrl) return;

    if (audio.paused) {
      if (currentlyPlayingAudio && currentlyPlayingAudio !== audio) {
        currentlyPlayingAudio.pause();
      }
      audio.playbackRate = playbackRate;
      try {
        await audio.play();
        setIsPlaying(true);
        notifyPlayingAudio(audio);
      } catch (err) {
        console.warn('Voice note playback blocked or unsupported:', err);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
      if (currentlyPlayingAudio === audio) {
        notifyPlayingAudio(null);
      }
    }
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const handleScrub = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    const total = Number.isFinite(audio?.duration) && (audio?.duration || 0) > 0
      ? audio!.duration
      : duration;
    if (!audio || !total) return;
    const ratio = (idx + 0.5) / bars.length;
    audio.currentTime = Math.min(total, Math.max(0, ratio * total));
    setCurrentTime(audio.currentTime);
  };

  const effectiveDuration = duration > 0 ? duration : (message.mediaDuration || 0);
  const progressRatio =
    effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[220px] sm:min-w-[255px] py-0.5">
      {message.mediaUrl && (
        <audio
          ref={audioRef}
          src={message.mediaUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
            if (currentlyPlayingAudio === audioRef.current) {
              notifyPlayingAudio(null);
            }
          }}
          onPause={() => setIsPlaying(false)}
          className="hidden"
        />
      )}

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={(e) => void togglePlay(e)}
        disabled={message.deliveryStatus === 'uploading' || !message.mediaUrl}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 cursor-pointer ${
          isMine
            ? 'bg-white text-blue-600 hover:bg-blue-50 shadow-xs'
            : 'bg-blue-600 text-white hover:bg-blue-700 shadow-xs'
        } disabled:opacity-50`}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + Timer Row */}
      <div className="flex-1 min-w-0 space-y-1">
        <div
          className="flex items-center gap-[2px] h-7 cursor-pointer"
          aria-label="Audio waveform"
        >
          {bars.map((val, idx) => {
            const pct = (idx + 1) / bars.length;
            const active = pct <= progressRatio;
            const barHeight = Math.max(20, Math.min(100, val));
            return (
              <div
                key={idx}
                onClick={(e) => handleScrub(idx, e)}
                style={{ height: `${barHeight}%` }}
                className={`flex-1 min-w-[2.5px] max-w-[4px] rounded-full transition-colors ${
                  active
                    ? isMine
                      ? 'bg-white'
                      : 'bg-blue-600 dark:bg-blue-400'
                    : isMine
                    ? 'bg-white/35'
                    : 'bg-slate-300 dark:bg-white/25'
                }`}
              />
            );
          })}
        </div>

        <div className={`flex items-center justify-between text-[11px] font-medium leading-none tabular-nums ${
          isMine ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
        }`}>
          <span className="inline-flex items-center gap-1">
            <Mic className="w-3 h-3" />
            {isPlaying || currentTime > 0
              ? formatAudioSeconds(currentTime)
              : formatAudioSeconds(effectiveDuration)}
          </span>

          <button
            type="button"
            onClick={cycleSpeed}
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
              isPlaying
                ? isMine
                  ? 'bg-white/25 text-white'
                  : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300'
                : isMine
                ? 'bg-white/15 text-white hover:bg-white/25'
                : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200'
            }`}
            title="Playback speed"
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </div>
  );
};

interface VoiceRecorderBarProps {
  isHindi: boolean;
  onCancel: () => void;
  onSendVoiceNote: (blob: Blob, durationSec: number, waveform: number[]) => Promise<void>;
  onError?: (msg: string) => void;
}

function downsampleWaveform(samples: number[], targetCount = 28): number[] {
  if (samples.length === 0) {
    return Array.from({ length: targetCount }, (_, i) =>
      Math.round(28 + ((Math.sin(i * 0.9) + 1) * 0.5) * 45)
    );
  }
  const out: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor((i / targetCount) * samples.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / targetCount) * samples.length));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j] || 20;
    const avg = Math.round(sum / (end - start));
    out.push(Math.max(18, Math.min(96, avg)));
  }
  return out;
}

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

export const VoiceRecorderBar: React.FC<VoiceRecorderBarProps> = ({
  isHindi,
  onCancel,
  onSendVoiceNote,
  onError,
}) => {
  const [recState, setRecState] = useState<'initializing' | 'recording' | 'paused' | 'sending'>('initializing');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveBars, setLiveBars] = useState<number[]>(() => Array(24).fill(22));
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [micMutedWarning, setMicMutedWarning] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const samplesRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const elapsedMsRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const discardedRef = useRef(false);
  const sendOnStopRef = useRef(false);
  const hasDetectedAudioSignalRef = useRef(false);

  const cleanupHardware = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  };

  useEffect(() => {
    let active = true;

    const startRecording = async () => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        onError?.(
          isHindi
            ? 'माइक्रोफ़ोन का उपयोग करने के लिए सुरक्षित (HTTPS) कनेक्शन आवश्यक है।'
            : 'Microphone access requires a secure HTTPS connection.'
        );
        onCancel();
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        onError?.(
          isHindi
            ? 'आपके ब्राउज़र में वॉइस रिकॉर्डिंग समर्थित नहीं है।'
            : 'Audio recording is not supported in this browser.'
        );
        onCancel();
        return;
      }

      // Check if any microphone hardware is present before prompting
      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const hasAudioInput = devices.some((d) => d.kind === 'audioinput');
          if (!hasAudioInput) {
            onError?.(
              isHindi
                ? 'कोई माइक्रोफ़ोन नहीं मिला। कृपया डिवाइस पर माइक चालू करें या जोड़ें।'
                : 'No microphone found on your device. Please connect or turn on your microphone.'
            );
            onCancel();
            return;
          }
        } catch {
          // Proceed to getUserMedia if enumerateDevices is restricted
        }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const audioTrack = stream.getAudioTracks()[0];
        if (!audioTrack || audioTrack.readyState === 'ended') {
          stream.getTracks().forEach((t) => t.stop());
          onError?.(
            isHindi
              ? 'माइक्रोफ़ोन बंद है। कृपया सिस्टम या ब्राउज़र सेटिंग्स में माइक ऑन करें।'
              : 'Microphone is turned off. Please enable your microphone in browser or device settings.'
          );
          onCancel();
          return;
        }

        streamRef.current = stream;
        hasDetectedAudioSignalRef.current = false;

        if (audioTrack.muted || !audioTrack.enabled) {
          setMicMutedWarning(
            isHindi
              ? 'आपका माइक्रोफ़ोन म्यूट या बंद है — कृपया सिस्टम/हेडसेट माइक ऑन करें।'
              : 'Your microphone is muted or off — check your system or headset mic switch.'
          );
        }

        audioTrack.onmute = () => {
          setMicMutedWarning(
            isHindi
              ? 'माइक्रोफ़ोन म्यूट या बंद हो गया है — कोई आवाज़ रिकॉर्ड नहीं हो रही।'
              : 'Microphone was muted or turned off — no audio is being captured.'
          );
        };
        audioTrack.onunmute = () => {
          setMicMutedWarning(null);
        };
        audioTrack.onended = () => {
          if (!discardedRef.current && !sendOnStopRef.current) {
            cleanupHardware();
            onError?.(
              isHindi
                ? 'माइक्रोफ़ोन बंद या डिस्कनेक्ट हो गया।'
                : 'Microphone turned off or disconnected.'
            );
            onCancel();
          }
        };

        // Setup live waveform analyser
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') {
              await ctx.resume().catch(() => {});
            }
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            audioCtxRef.current = ctx;
            analyserRef.current = analyser;
          }
        } catch {
          // Live visualizer optional
        }

        const mimeType = pickSupportedAudioMime();
        const recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 32000,
        });
        recorderRef.current = recorder;
        chunksRef.current = [];
        samplesRef.current = [];
        elapsedMsRef.current = 0;
        lastTickRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = async () => {
          cleanupHardware();
          if (discardedRef.current) return;
          if (sendOnStopRef.current) {
            const blob = new Blob(chunksRef.current, {
              type: recorder.mimeType || mimeType || 'audio/webm',
            });
            const dur = Math.max(1, Math.round(elapsedMsRef.current / 1000));
            const wf = downsampleWaveform(samplesRef.current, 28);
            try {
              await onSendVoiceNote(blob, dur, wf);
            } catch {
              onError?.(
                isHindi ? 'वॉइस मैसेज भेजने में त्रुटि हुई।' : 'Failed to send voice message.'
              );
            }
          }
        };

        recorder.start(200);
        setRecState('recording');

        const dataArray = new Uint8Array(32);
        timerRef.current = window.setInterval(() => {
          const r = recorderRef.current;
          if (!r || r.state !== 'recording') return;

          const now = Date.now();
          elapsedMsRef.current += now - lastTickRef.current;
          lastTickRef.current = now;
          setElapsedSec(Math.floor(elapsedMsRef.current / 1000));

          const track = streamRef.current?.getAudioTracks()[0];
          if (track && (track.muted || !track.enabled)) {
            setMicMutedWarning(
              isHindi
                ? 'आपका माइक्रोफ़ोन म्यूट या बंद है — कोई आवाज़ नहीं आ रही।'
                : 'Your microphone is muted or turned off — no audio detected.'
            );
          }

          let level = 26;
          if (analyserRef.current) {
            analyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            const avg = sum / dataArray.length;
            if (avg > 2.2) {
              hasDetectedAudioSignalRef.current = true;
              if (!track?.muted && track?.enabled !== false) {
                setMicMutedWarning((prev) => (prev ? null : prev));
              }
            } else if (elapsedMsRef.current >= 2500 && !hasDetectedAudioSignalRef.current) {
              setMicMutedWarning(
                isHindi
                  ? 'आवाज़ नहीं मिल रही — जांचें कि आपका माइक्रोफ़ोन ऑन और अनम्यूट है।'
                  : 'No sound detected — check that your microphone is turned on and unmuted.'
              );
            }
            level = Math.max(18, Math.min(96, Math.round((avg / 140) * 100)));
          } else {
            level = Math.round(25 + Math.random() * 45);
          }
          samplesRef.current.push(level);
          setLiveBars((prev) => [...prev.slice(1), level]);
        }, 140);
      } catch (err: any) {
        console.warn('Microphone access error:', err);
        cleanupHardware();
        const errName = err?.name || '';
        let message: string;
        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'SecurityError'
        ) {
          message = isHindi
            ? 'माइक्रोफ़ोन बंद या ब्लॉक है। ब्राउज़र के एड्रेस बार में लॉक/माइक आइकन से माइक्रोफ़ोन ऑन करें।'
            : 'Microphone is off or blocked. Allow mic permission in your browser address bar to record.';
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          message = isHindi
            ? 'कोई माइक्रोफ़ोन नहीं मिला। कृपया अपने डिवाइस का माइक कनेक्ट या ऑन करें।'
            : 'No microphone found. Please connect or turn on your microphone.';
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          message = isHindi
            ? 'माइक्रोफ़ोन सिस्टम सेटिंग्स में बंद है या किसी दूसरे ऐप द्वारा उपयोग हो रहा है।'
            : 'Microphone is turned off in system settings or being used by another app.';
        } else {
          message = isHindi
            ? 'माइक्रोफ़ोन शुरू नहीं हो सका। कृपया जांचें कि आपका माइक चालू है।'
            : 'Could not start microphone. Please verify your microphone is turned on.';
        }
        onError?.(message);
        onCancel();
      }
    };

    void startRecording();

    return () => {
      active = false;
      discardedRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {}
      }
      cleanupHardware();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const handleDiscard = () => {
    discardedRef.current = true;
    sendOnStopRef.current = false;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {}
    }
    cleanupHardware();
    onCancel();
  };

  const handlePauseOrResume = () => {
    const r = recorderRef.current;
    if (!r) return;
    if (r.state === 'recording') {
      try {
        r.requestData();
        r.pause();
        const now = Date.now();
        elapsedMsRef.current += now - lastTickRef.current;
        setElapsedSec(Math.floor(elapsedMsRef.current / 1000));
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        const tempBlob = new Blob(chunksRef.current, {
          type: r.mimeType || 'audio/webm',
        });
        setPreviewUrl(URL.createObjectURL(tempBlob));
        setRecState('paused');
      } catch {
        // Ignore if browser doesn't support pause
      }
    } else if (r.state === 'paused') {
      try {
        if (previewAudioRef.current) {
          previewAudioRef.current.pause();
          setIsPreviewPlaying(false);
        }
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
          setPreviewUrl(null);
        }
        lastTickRef.current = Date.now();
        r.resume();
        setRecState('recording');
      } catch {}
    }
  };

  const handleSend = () => {
    const r = recorderRef.current;
    if (!r || recState === 'sending') return;
    setRecState('sending');
    discardedRef.current = false;
    sendOnStopRef.current = true;
    if (r.state === 'recording') {
      elapsedMsRef.current += Date.now() - lastTickRef.current;
    }
    if (r.state !== 'inactive') {
      try {
        r.stop();
      } catch {
        handleDiscard();
      }
    } else {
      handleDiscard();
    }
  };

  const togglePreviewPlay = async () => {
    const el = previewAudioRef.current;
    if (!el || !previewUrl) return;
    if (el.paused) {
      try {
        await el.play();
        setIsPreviewPlaying(true);
      } catch {}
    } else {
      el.pause();
      setIsPreviewPlaying(false);
    }
  };

  return (
    <div className="space-y-1.5 animate-in fade-in duration-150">
      {micMutedWarning && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
          <MicOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="flex-1 min-w-0 truncate">{micMutedWarning}</span>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 opacity-75" />
        </div>
      )}

      <div className="flex items-center gap-2">
        {previewUrl && (
          <audio
            ref={previewAudioRef}
            src={previewUrl}
            onEnded={() => setIsPreviewPlaying(false)}
            onPause={() => setIsPreviewPlaying(false)}
            className="hidden"
          />
        )}

      <div className="flex-1 min-w-0 flex items-center gap-2 rounded-2xl bg-slate-100 dark:bg-[#171a21] border border-blue-500/40 px-2.5 py-1.5">
        {/* Discard / Delete Recording */}
        <button
          type="button"
          onClick={handleDiscard}
          disabled={recState === 'sending'}
          className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          title={isHindi ? 'रिकॉर्डिंग हटाएं' : 'Delete recording'}
          aria-label={isHindi ? 'रिकॉर्डिंग हटाएं' : 'Delete recording'}
        >
          <Trash2 className="w-4 h-4" />
        </button>

        {/* Live Rec Indicator & Timer */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              recState === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-slate-400'
            }`}
          />
          <span className="text-xs font-semibold text-slate-900 dark:text-white tabular-nums min-w-[36px]">
            {formatAudioSeconds(elapsedSec)}
          </span>
        </div>

        {/* Live Waveform or Paused Preview */}
        {recState === 'paused' && previewUrl ? (
          <div className="flex-1 min-w-0 flex items-center gap-2 px-1">
            <button
              type="button"
              onClick={() => void togglePreviewPlay()}
              className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
              aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPreviewPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-300 truncate">
              {isHindi ? 'सुनें या भेजें' : 'Preview paused'}
            </span>
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex items-center gap-[2.5px] h-7 overflow-hidden px-1">
            {liveBars.map((bar, idx) => (
              <div
                key={idx}
                style={{ height: `${bar}%` }}
                className="flex-1 min-w-[2.5px] max-w-[4px] rounded-full bg-blue-600 dark:bg-blue-400 transition-[height] duration-100"
              />
            ))}
          </div>
        )}

        {/* Pause / Resume Toggle */}
        <button
          type="button"
          onClick={handlePauseOrResume}
          disabled={recState === 'initializing' || recState === 'sending'}
          className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
            recState === 'paused'
              ? 'bg-rose-500/15 text-rose-500'
              : 'text-slate-600 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10'
          }`}
          title={
            recState === 'paused'
              ? isHindi
                ? 'रिकॉर्डिंग जारी रखें'
                : 'Resume recording'
              : isHindi
              ? 'रिकॉर्डिंग रोकें'
              : 'Pause recording'
          }
          aria-label={recState === 'paused' ? 'Resume recording' : 'Pause recording'}
        >
          {recState === 'paused' ? <Mic className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>
      </div>

      {/* Circular Brand Blue Send Button */}
      <button
        type="button"
        onClick={handleSend}
        disabled={recState === 'initializing' || recState === 'sending'}
        className="w-11 h-11 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
        title={isHindi ? 'वॉइस मैसेज भेजें' : 'Send voice message'}
        aria-label="Send voice message"
      >
        {recState === 'sending' ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <Send className="w-5 h-5" />
        )}
      </button>
      </div>
    </div>
  );
};
