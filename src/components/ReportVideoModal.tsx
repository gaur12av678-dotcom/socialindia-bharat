import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Flag, Loader2, X } from 'lucide-react';
import { ReportCategory, Video } from '../types';
import { reportService } from '../services/reportService';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { lockBodyScroll } from '../utils/scrollLock';

interface ReportVideoModalProps {
  video: Video | null;
  isOpen: boolean;
  onClose: () => void;
  isClip?: boolean;
}

const REPORT_REASONS: Array<{
  value: ReportCategory;
  labelEn: string;
  labelHi: string;
  urgent?: boolean;
}> = [
  { value: 'copyright', labelEn: 'Copyright / Intellectual property', labelHi: 'कॉपीराइट / बौद्धिक संपदा चोरी' },
  { value: 'harassment', labelEn: 'Harassment or hate speech', labelHi: 'उत्पीड़न या नफरत फैलाने वाली भाषा' },
  { value: 'spam', labelEn: 'Spam or misleading ads', labelHi: 'स्पैम या भ्रामक विज्ञापन' },
  { value: 'misleading', labelEn: 'Misleading or scam', labelHi: 'धोखाधड़ी या भ्रामक जानकारी' },
  { value: 'inappropriate', labelEn: 'Sexual or adult content', labelHi: 'अश्लील या अनुपयुक्त सामग्री' },
  { value: 'illegal', labelEn: 'Illegal or dangerous content', labelHi: 'गैर-कानूनी या खतरनाक सामग्री' },
  { value: 'privacy', labelEn: 'Privacy violation', labelHi: 'निजता का उल्लंघन' },
  { value: 'sensitive_24h', labelEn: 'Impersonation / Intimate (Urgent 24h)', labelHi: 'नकली पहचान / आपत्तिजनक निजी सामग्री (24h)', urgent: true },
  { value: 'child_safety', labelEn: 'Child safety concern (Urgent 24h)', labelHi: 'बाल सुरक्षा से जुड़ा मुद्दा (24h)', urgent: true },
  { value: 'other', labelEn: 'Other issue', labelHi: 'अन्य समस्या' },
];

export const ReportVideoModal: React.FC<ReportVideoModalProps> = ({
  video,
  isOpen,
  onClose,
  isClip = false,
}) => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [reason, setReason] = useState<ReportCategory>('copyright');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setReason('copyright');
    setDetails('');
    setSubmitting(false);
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, submitting]);

  if (!isOpen || !video || typeof document === 'undefined') return null;

  const isUrgent = reason === 'sensitive_24h' || reason === 'child_safety';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onClose();
      addToast(
        isHindi ? 'रिपोर्ट करने के लिए कृपया साइन इन करें।' : 'Please sign in to submit a report.',
        'info'
      );
      navigate('signin');
      return;
    }

    setSubmitting(true);
    try {
      await reportService.submitReport(
        currentUser.uid,
        'video',
        video.videoId,
        reason,
        details.trim(),
        isUrgent,
        currentUserProfile?.username || currentUser.displayName || undefined,
        video.title
      );
      addToast(
        isHindi
          ? 'रिपोर्ट भेज दी गई है। समीक्षा टीम को सूचना मिल गई है।'
          : 'Report submitted. Our review team has been notified.',
        'success'
      );
      onClose();
    } catch {
      addToast(
        isHindi
          ? 'रिपोर्ट भेजने में समस्या आई। कृपया दोबारा कोशिश करें।'
          : 'Failed to submit report. Please try again.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[180] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? 'सामग्री रिपोर्ट करें' : 'Report content'}
      onClick={(e) => {
        e.stopPropagation();
        if (!submitting) onClose();
      }}
    >
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px]" />

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-md bg-white dark:bg-[#14171f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Flag className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {isClip
                  ? (isHindi ? 'क्लिप रिपोर्ट करें' : 'Report Clip')
                  : (isHindi ? 'वीडियो रिपोर्ट करें' : 'Report Video')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {video.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={isHindi ? 'बंद करें' : 'Close'}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="report-reason-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isHindi ? 'कारण चुनें' : 'Select reason'}
            </label>
            <select
              id="report-reason-select"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportCategory)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1c202b] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            >
              {REPORT_REASONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {isHindi ? opt.labelHi : opt.labelEn}
                </option>
              ))}
            </select>
          </div>

          {isUrgent && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isHindi
                  ? 'यह रिपोर्ट प्राथमिकता (24 घंटे के अंदर समीक्षा) के साथ एडमिन टीम को भेजी जाएगी।'
                  : 'This report is flagged as urgent for priority 24-hour admin review.'}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="report-details-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isHindi ? 'विवरण (वैकल्पिक)' : 'Details (optional)'}
            </label>
            <textarea
              id="report-details-input"
              rows={3}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={
                isHindi
                  ? 'समस्या या कॉपीराइट जानकारी संक्षेप में लिखें...'
                  : 'Briefly explain the issue or copyright claim...'
              }
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1c202b] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
            />
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isHindi ? 'औपचारिक DMCA / कॉपीराइट नोटिस भेजने के लिए ' : 'For formal DMCA / copyright takedown notices, visit '}
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('grievance');
              }}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {isHindi ? 'शिकायत केंद्र (/grievance)' : 'Grievance Portal (/grievance)'}
            </button>
            .
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 cursor-pointer transition-colors disabled:opacity-50"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isHindi ? 'रिपोर्ट भेजें' : 'Submit Report'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
