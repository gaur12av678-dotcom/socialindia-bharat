import React, { useState } from 'react';
import { 
  Subtitles, 
  Clock, 
  Plus, 
  Trash2, 
  Save, 
  X, 
  Sparkles, 
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  Check
} from 'lucide-react';
import { Video, CaptionCue } from '../types';
import { videoService } from '../services/videoService';
import { formatDuration } from '../utils/videoUtils';
import { useTranslation } from '../i18n';

interface CaptionEditorModalProps {
  video: Video;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (updatedCaptions: CaptionCue[], markedDone?: boolean) => void;
  showMarkDoneAction?: boolean;
}

// Convert seconds (e.g. 75.5) to MM:SS or MM:SS.s string
function secondsToTimeString(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const rounded = Math.round(safe * 10) / 10;
  const mins = Math.floor(rounded / 60);
  const rem = Math.round((rounded - mins * 60) * 10) / 10;
  const wholeSecs = Math.floor(rem);
  const tenths = Math.round((rem - wholeSecs) * 10);
  const secStr = wholeSecs.toString().padStart(2, '0');
  return tenths > 0 ? `${mins.toString().padStart(2, '0')}:${secStr}.${tenths}` : `${mins.toString().padStart(2, '0')}:${secStr}`;
}

// Convert MM:SS, HH:MM:SS, MM:SS.s, or 00:00:01,500 string to seconds number
function timeStringToSeconds(str: string): number {
  if (!str) return 0;
  const normalized = str.trim().replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length === 3) {
    const hrs = parseFloat(parts[0]) || 0;
    const mins = parseFloat(parts[1]) || 0;
    const secs = parseFloat(parts[2]) || 0;
    return Math.max(0, hrs * 3600 + mins * 60 + secs);
  }
  if (parts.length === 2) {
    const mins = parseFloat(parts[0]) || 0;
    const secs = parseFloat(parts[1]) || 0;
    return Math.max(0, mins * 60 + secs);
  }
  return Math.max(0, parseFloat(normalized) || 0);
}

// Parse lines like "00:01.1 - 00:02.8 प्रणाम महात्मन्।" or standard SRT blocks
function parseBulkSubtitleText(raw: string): CaptionCue[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Check for SRT-style arrow blocks (00:00:01,000 --> 00:00:03,000)
  if (trimmed.includes('-->')) {
    const blocks = trimmed.split(/\r?\n\s*\r?\n/);
    const parsed: CaptionCue[] = [];
    blocks.forEach((block, i) => {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeLineIdx === -1) return;
      const [rawStart, rawEnd] = lines[timeLineIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
      const text = lines.slice(timeLineIdx + 1).join(' ').trim();
      if (!text) return;
      const start = timeStringToSeconds(rawStart);
      const end = Math.max(start + 0.5, timeStringToSeconds(rawEnd));
      parsed.push({
        id: `cue-${Date.now()}-${i}`,
        start,
        end,
        text,
      });
    });
    if (parsed.length > 0) return parsed;
  }

  // Parse single-line timestamped cues: "00:01 - 00:03 Text" or "[00:01 - 00:03] Text"
  const lineRegex = /^\[?(\d+(?::\d+)*(?:[.,]\d+)?)\s*(?:-|to|–|—)\s*(\d+(?::\d+)*(?:[.,]\d+)?)\]?\s*[:|\-]?\s*(.+)$/i;
  const parsedLines: CaptionCue[] = [];
  trimmed.split(/\r?\n/).forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    const match = line.match(lineRegex);
    if (!match) return;
    const start = timeStringToSeconds(match[1]);
    const end = Math.max(start + 0.5, timeStringToSeconds(match[2]));
    const text = match[3].trim();
    if (!text) return;
    parsedLines.push({
      id: `cue-${Date.now()}-${idx}`,
      start,
      end,
      text,
    });
  });

  return parsedLines;
}

export const CaptionEditorModal: React.FC<CaptionEditorModalProps> = ({
  video,
  isOpen,
  onClose,
  onSaved,
  showMarkDoneAction = false,
}) => {
  const { isHindi } = useTranslation();
  const [cues, setCues] = useState<CaptionCue[]>(() => {
    if (video.captions && Array.isArray(video.captions) && video.captions.length > 0) {
      return [...video.captions].sort((a, b) => a.start - b.start);
    }
    return [
      { id: 'cue-1', start: 0, end: Math.min(5, Math.floor(video.duration || 10)), text: '' }
    ];
  });

  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleAddCue = () => {
    const lastCue = cues[cues.length - 1];
    const newStart = lastCue ? Math.min(Math.floor(video.duration || 60), Math.round((lastCue.end + 0.2) * 10) / 10) : 0;
    const newEnd = Math.min(Math.floor(video.duration || 60), Math.round((newStart + 3) * 10) / 10);
    
    setCues(prev => [
      ...prev,
      {
        id: `cue-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        start: newStart,
        end: newEnd,
        text: ''
      }
    ]);
  };

  const handleRemoveCue = (id: string) => {
    setCues(prev => prev.filter(c => c.id !== id));
  };

  const handleUpdateCue = (id: string, field: 'start' | 'end' | 'text', value: any) => {
    setCues(prev => prev.map(c => {
      if (c.id === id) {
        return { ...c, [field]: value };
      }
      return c;
    }));
  };

  const handleApplyBulkPaste = () => {
    setErrorMsg('');
    const parsed = parseBulkSubtitleText(bulkText);
    if (parsed.length === 0) {
      setErrorMsg('No valid timestamped lines found. Use format: 00:01 - 00:03 Subtitle text (or SRT format).');
      return;
    }
    setCues(parsed.sort((a, b) => a.start - b.start));
    setShowBulkImport(false);
    setBulkText('');
  };

  const handleAutoGenerateTemplate = () => {
    const duration = Math.max(10, Math.floor(video.duration || 60));
    const step = 8;
    const autoList: CaptionCue[] = [];
    let cur = 0;
    let idx = 1;
    while (cur < duration) {
      const next = Math.min(duration, cur + step);
      autoList.push({
        id: `auto-${idx}`,
        start: cur,
        end: next,
        text: idx === 1 
          ? (isHindi ? `स्वागत है: ${video.title}` : `Welcome: ${video.title}`)
          : idx === 2 
          ? (isHindi ? 'सोशलइंडिया पर देखने का आनंद लें!' : 'Enjoy watching on SocialIndia!')
          : (isHindi ? `समय अंतराल ${secondsToTimeString(cur)} - ${secondsToTimeString(next)}` : `Timestamp cue ${secondsToTimeString(cur)} - ${secondsToTimeString(next)}`)
      });
      cur = next;
      idx++;
    }
    setCues(autoList);
  };

  const handleSave = async (markDone = false) => {
    setErrorMsg('');
    const sorted = [...cues]
      .filter(c => c.text.trim().length > 0)
      .sort((a, b) => a.start - b.start);

    if (sorted.length === 0) {
      setErrorMsg(isHindi ? 'कृपया कम से कम एक सबटाइटल लाइन जोड़ें।' : 'Please add at least one caption line with text.');
      return;
    }

    setIsSaving(true);
    try {
      const updates: Partial<Video> = markDone
        ? { captions: sorted, subtitleDone: true, subtitleDoneAt: new Date().toISOString() }
        : { captions: sorted };
      await videoService.editVideo(video.videoId, updates);
      setSavedSuccess(true);
      if (onSaved) {
        onSaved(sorted, markDone);
      }
      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 900);
    } catch (err: any) {
      console.error('Failed to save captions:', err);
      setErrorMsg(err.message || (isHindi ? 'सबटाइटल सहेजने में विफल।' : 'Failed to save subtitles.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
      <div 
        className="w-full max-w-2xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between bg-slate-50/50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Subtitles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                {isHindi ? 'सबटाइटल और कैप्शन संपादक' : 'Subtitles & Captions Editor'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {video.title} • {formatDuration(video.duration || 0)}
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Subheader Banner */}
        <div className="px-4 py-2.5 bg-blue-50/80 dark:bg-blue-950/30 border-b border-blue-100 dark:border-blue-900/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-medium">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{isHindi ? 'हिंदी, अंग्रेजी या किसी भी भाषा में टाइमस्टैम्प के साथ सबटाइटल जोड़ें।' : 'Add timestamped subtitle cues in Hindi, English, or any language.'}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setShowBulkImport((prev) => !prev)}
              type="button"
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer flex items-center gap-1"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>{showBulkImport ? 'Close Paste' : 'Bulk Paste / SRT'}</span>
            </button>
            <button
              onClick={handleAutoGenerateTemplate}
              type="button"
              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
            >
              {isHindi ? 'ऑटो-टेम्पलेट' : 'Auto-Template'}
            </button>
          </div>
        </div>

        {/* Optional Bulk Paste Drawer */}
        {showBulkImport && (
          <div className="p-4 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Paste timestamped lines (`00:01.1 - 00:02.8 Subtitle text`) or `.srt` text
              </p>
            </div>
            <textarea
              rows={5}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'00:01.1 - 00:02.8 प्रणाम महात्मन्।\n00:02.8 - 00:06.1 बहुत भूख लगी है। भोजन मिलेगा?'}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#111318] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkImport(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyBulkPaste}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Load Into Editor
              </button>
            </div>
          </div>
        )}

        {/* Caption Cues List (Scrollable) */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 divide-y divide-slate-100 dark:divide-white/5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {cues.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <Subtitles className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-slate-500">
                {isHindi ? 'अभी तक कोई सबटाइटल नहीं जोड़ा गया है।' : 'No subtitle cues added yet.'}
              </p>
              <button
                type="button"
                onClick={handleAddCue}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> {isHindi ? 'पहली कैप्शन लाइन जोड़ें' : 'Add First Caption Line'}
              </button>
            </div>
          ) : (
            cues.map((cue, index) => (
              <div key={cue.id} className="pt-3 first:pt-0 flex flex-col sm:flex-row sm:items-center gap-2.5">
                {/* Index & Timestamps */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono font-bold text-slate-400 w-5">
                    #{index + 1}
                  </span>
                  
                  {/* Start time */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-mono">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <input
                      type="text"
                      defaultValue={secondsToTimeString(cue.start)}
                      onBlur={(e) => handleUpdateCue(cue.id, 'start', timeStringToSeconds(e.target.value))}
                      placeholder="00:00"
                      className="w-14 bg-transparent text-center font-bold text-slate-800 dark:text-slate-200 outline-none"
                    />
                  </div>

                  <span className="text-slate-400 text-xs font-bold">{isHindi ? 'से' : 'to'}</span>

                  {/* End time */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-mono">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <input
                      type="text"
                      defaultValue={secondsToTimeString(cue.end)}
                      onBlur={(e) => handleUpdateCue(cue.id, 'end', timeStringToSeconds(e.target.value))}
                      placeholder="00:05"
                      className="w-14 bg-transparent text-center font-bold text-slate-800 dark:text-slate-200 outline-none"
                    />
                  </div>
                </div>

                {/* Subtitle Text Input */}
                <div className="flex-1 min-w-0">
                  <input
                    type="text"
                    value={cue.text}
                    onChange={(e) => handleUpdateCue(cue.id, 'text', e.target.value)}
                    placeholder={isHindi ? 'इस समय के लिए बोले गए शब्द लिखें...' : 'Enter spoken text for this timestamp...'}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Delete button */}
                <button
                  type="button"
                  onClick={() => handleRemoveCue(cue.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer self-end sm:self-center shrink-0"
                  title={isHindi ? 'लाइन हटाएं' : 'Delete line'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={handleAddCue}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-blue-500" />
            <span>{isHindi ? 'नई लाइन जोड़ें' : 'Add Timestamp Line'}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-black shadow-md shadow-blue-600/20 flex items-center gap-1.5 cursor-pointer transition-all"
            >
              {isSaving ? (
                <span>{isHindi ? 'सहेजा जा रहा है...' : 'Saving...'}</span>
              ) : savedSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  <span>{isHindi ? 'सहेजा गया!' : 'Saved!'}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{isHindi ? 'कैप्शन सहेजें' : 'Save Captions'}</span>
                </>
              )}
            </button>
            {showMarkDoneAction && (
              <button
                type="button"
                onClick={() => handleSave(true)}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black shadow-md shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Check className="w-4 h-4" />
                <span>Save &amp; Tick Done</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

