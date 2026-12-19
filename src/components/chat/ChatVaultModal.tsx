import React, { useEffect, useState } from 'react';
import { Shield, Lock, Unlock, X, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  E2EEBackupStatus,
  enableE2EEBackupPassphrase,
  getE2EEBackupStatus,
  removeE2EEBackupPassphrase,
  unlockE2EEWithPassphrase,
} from '../../utils/messageCrypto';

interface ChatVaultModalProps {
  isOpen: boolean;
  uid: string;
  isHindi: boolean;
  onClose: () => void;
  onStatusChange?: (status: E2EEBackupStatus) => void;
  onUnlocked?: () => void;
}

export const ChatVaultModal: React.FC<ChatVaultModalProps> = ({
  isOpen,
  uid,
  isHindi,
  onClose,
  onStatusChange,
  onUnlocked,
}) => {
  const [status, setStatus] = useState<E2EEBackupStatus>('missing');
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<'protect' | 'unlock' | 'remove'>('protect');

  useEffect(() => {
    if (!isOpen || !uid) return;
    setError(null);
    setSuccessMsg(null);
    setPassphrase('');
    setConfirmPassphrase('');
    setLoadingStatus(true);
    void getE2EEBackupStatus(uid).then((st) => {
      setStatus(st);
      onStatusChange?.(st);
      setMode(st === 'locked' ? 'unlock' : st === 'protected' ? 'remove' : 'protect');
      setLoadingStatus(false);
    });
  }, [isOpen, uid, onStatusChange]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (mode === 'protect') {
      if (passphrase.trim().length < 6) {
        setError(
          isHindi
            ? 'कम से कम 6 अक्षर या अंकों का पासफ़्रेज़ चुनें।'
            : 'Use at least 6 characters for your encryption passphrase.'
        );
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError(
          isHindi
            ? 'दोनों पासफ़्रेज़ मेल नहीं खा रहे हैं।'
            : 'Passphrases do not match.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'protect') {
        await enableE2EEBackupPassphrase(uid, passphrase);
        setStatus('protected');
        onStatusChange?.('protected');
        setPassphrase('');
        setConfirmPassphrase('');
        setSuccessMsg(
          isHindi
            ? 'आपकी चैट की अब पासफ़्रेज़ से सुरक्षित लॉक है।'
            : 'Your encrypted key backup is now locked with your passphrase.'
        );
        setMode('remove');
      } else if (mode === 'unlock') {
        await unlockE2EEWithPassphrase(uid, passphrase);
        setStatus('protected');
        onStatusChange?.('protected');
        setPassphrase('');
        setSuccessMsg(
          isHindi
            ? 'आपकी एन्क्रिप्टेड चैट अनलॉक हो गई है।'
            : 'Your encrypted chats are now unlocked on this device.'
        );
        onUnlocked?.();
        window.setTimeout(() => onClose(), 650);
      } else if (mode === 'remove') {
        await removeE2EEBackupPassphrase(uid, passphrase);
        setStatus('unprotected');
        onStatusChange?.('unprotected');
        setPassphrase('');
        setSuccessMsg(
          isHindi
            ? 'पासफ़्रेज़ लॉक हटा दिया गया है।'
            : 'Passphrase lock removed from your cloud backup.'
        );
        setMode('protect');
      }
    } catch (err: any) {
      setError(err?.message || (isHindi ? 'कुछ गलत हो गया।' : 'Something went wrong.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? 'चैट एन्क्रिप्शन बैकअप' : 'Encrypted Chat Backup'}
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                status === 'protected'
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : status === 'locked'
                    ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                    : 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
              }`}
            >
              {status === 'locked' ? (
                <Lock className="w-4 h-4" />
              ) : (
                <Shield className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {isHindi ? 'एन्क्रिप्टेड चैट बैकअप' : 'Encrypted Chat Backup'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {status === 'protected'
                  ? (isHindi ? 'पासफ़्रेज़ लॉक सक्रिय' : 'Passphrase lock active')
                  : status === 'locked'
                    ? (isHindi ? 'इस डिवाइस पर अनलॉक करें' : 'Unlock required on this device')
                    : (isHindi ? 'जीरो-नॉलेज सुरक्षा जोड़ें' : 'Add passphrase lock')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isHindi ? 'बंद करें' : 'Close'}
            className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {loadingStatus ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{isHindi ? 'स्थिति जांच रहे हैं...' : 'Checking encryption status...'}</span>
            </div>
          ) : (
            <>
              <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1.5">
                {mode === 'protect' && (
                  <p>
                    {isHindi
                      ? 'अपने चैट बैकअप को निजी पासफ़्रेज़ से लॉक करें। इसके बाद बिना आपके पासफ़्रेज़ के कोई भी (सर्वर या एडमिन भी) आपकी निजी चाबी नहीं खोल सकता।'
                      : 'Lock your cloud key backup with a private passphrase. Once enabled, your private key is encrypted before leaving this device using PBKDF2-SHA256 & AES-256-GCM.'}
                  </p>
                )}
                {mode === 'unlock' && (
                  <p>
                    {isHindi
                      ? 'यह अकाउंट पासफ़्रेज़ से सुरक्षित है। इस डिवाइस पर पुरानी चैट और नए सुरक्षित संदेश खोलने के लिए अपना पासफ़्रेज़ डालें।'
                      : 'Your encrypted key backup is protected with a passphrase. Enter it to unlock your messages on this device.'}
                  </p>
                )}
                {mode === 'remove' && (
                  <p>
                    {isHindi
                      ? 'आपकी चैट की अभी पासफ़्रेज़ से सुरक्षित है। लॉक हटाने या बदलने के लिए अपना वर्तमान पासफ़्रेज़ डालें।'
                      : 'Your backup is currently locked with your passphrase (zero-knowledge). Enter your current passphrase if you want to remove the lock.'}
                  </p>
                )}
              </div>

              {error && (
                <div className="px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="px-3 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {mode === 'protect'
                      ? (isHindi ? 'नया एन्क्रिप्शन पासफ़्रेज़' : 'New Encryption Passphrase')
                      : (isHindi ? 'आपका एन्क्रिप्शन पासफ़्रेज़' : 'Your Encryption Passphrase')}
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder={isHindi ? 'कम से कम 6 अक्षर...' : 'Minimum 6 characters...'}
                      autoComplete={mode === 'protect' ? 'new-password' : 'current-password'}
                      className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((p) => !p)}
                      aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'protect' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isHindi ? 'पासफ़्रेज़ दोबारा लिखें' : 'Confirm Passphrase'}
                    </label>
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder={isHindi ? 'दोबारा लिखें...' : 'Re-enter passphrase...'}
                      autoComplete="new-password"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] px-4 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {isHindi ? 'बंद करें' : 'Close'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !passphrase.trim()}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-50 cursor-pointer ${
                      mode === 'remove'
                        ? 'bg-slate-800 hover:bg-slate-700 dark:bg-white/20 dark:hover:bg-white/30'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    {submitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : mode === 'unlock' ? (
                      <Unlock className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {mode === 'protect'
                        ? (isHindi ? 'बैकअप लॉक करें' : 'Lock Backup')
                        : mode === 'unlock'
                          ? (isHindi ? 'चैट अनलॉक करें' : 'Unlock Chats')
                          : (isHindi ? 'लॉक हटाएं' : 'Remove Lock')}
                    </span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
