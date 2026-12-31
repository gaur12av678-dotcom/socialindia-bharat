import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  Trash2,
} from 'lucide-react';
import { grievanceService } from '../../services/grievanceService';
import { SITE_URL } from '../../utils/seo';

interface DeleteAccountPanelProps {
  uid?: string | null;
  defaultName?: string;
  defaultEmail?: string;
  defaultUsername?: string;
  isHindi: boolean;
  compact?: boolean;
  onOpenPublicPage?: () => void;
  onReturnHome?: () => void;
  onToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const DeleteAccountPanel: React.FC<DeleteAccountPanelProps> = ({
  uid,
  defaultName = '',
  defaultEmail = '',
  defaultUsername = '',
  isHindi,
  compact = false,
  onOpenPublicPage,
  onReturnHome,
  onToast,
}) => {
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [username, setUsername] = useState(defaultUsername);
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [trackingId, setTrackingId] = useState('');

  useEffect(() => {
    if (!name && defaultName) setName(defaultName);
  }, [defaultName, name]);

  useEffect(() => {
    if (!email && defaultEmail) setEmail(defaultEmail);
  }, [defaultEmail, email]);

  useEffect(() => {
    if (!username && defaultUsername) setUsername(defaultUsername);
  }, [defaultUsername, username]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanUsername = username.trim().replace(/^@+/, '');

    if (!cleanName) {
      setError(isHindi ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your name.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(
        isHindi
          ? 'कृपया अपने SocialIndia खाते से जुड़ा सही ईमेल दर्ज करें।'
          : 'Please enter the valid email address linked to your SocialIndia account.'
      );
      return;
    }
    if (!confirmed) {
      setError(
        isHindi
          ? 'कृपया पुष्टि करें कि आप खाता स्थायी रूप से हटाना चाहते हैं।'
          : 'Please confirm that you understand account deletion is permanent.'
      );
      return;
    }
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setError(
        isHindi
          ? 'कृपया पुष्टि के लिए बॉक्स में DELETE लिखें।'
          : 'Please type DELETE in the confirmation box to submit your request.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const descriptionLines = [
        uid
          ? 'ACCOUNT DELETION REQUEST (In-App Settings)'
          : 'ACCOUNT DELETION REQUEST (Google Play / Web)',
        `Account Email: ${cleanEmail}`,
        cleanUsername ? `Username: @${cleanUsername}` : '',
        uid ? `Signed-in UID: ${uid}` : 'Submitted while signed out',
        reason.trim() ? `Reason: ${reason.trim()}` : 'Reason: Not specified',
      ].filter(Boolean);

      const id = await grievanceService.submit({
        complainantName: cleanName.slice(0, 120),
        email: cleanEmail.slice(0, 180),
        category: 'Account-Related Complaint',
        targetUrl: `${SITE_URL}/delete-account`,
        emergency: false,
        description: descriptionLines.join('\n').slice(0, 2000),
        evidenceReference: cleanUsername
          ? `@${cleanUsername}`.slice(0, 200)
          : uid
          ? 'In-app deletion request'
          : 'Web deletion request',
      });

      setTrackingId(id);
      onToast?.(
        isHindi
          ? 'खाता हटाने का अनुरोध भेज दिया गया है।'
          : 'Account deletion request submitted.',
        'success'
      );
    } catch (err: any) {
      setError(
        err?.message ||
          (isHindi
            ? 'अनुरोध भेजने में समस्या आई। कृपया ईमेल द्वारा संपर्क करें।'
            : 'Could not submit your request. Please email socialindia.ib@gmail.com.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={compact ? 'space-y-5' : 'space-y-8'}>
      {/* Summary of deleted vs retained data */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1115] space-y-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
            {isHindi ? 'स्थायी रूप से हटाया जाने वाला डेटा' : 'Data permanently deleted'}
          </h3>
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 list-disc pl-4 leading-relaxed">
            <li>{isHindi ? 'प्रोफ़ाइल, नाम, यूज़रनेम और फ़ोटो' : 'Profile, name, username & photo'}</li>
            <li>{isHindi ? 'अपलोड किए गए वीडियो और क्लिप्स' : 'Uploaded videos and Clips'}</li>
            <li>{isHindi ? 'कमेंट्स, लाइक्स, प्लेलिस्ट और सेव्ड आइटम' : 'Comments, likes, playlists & saved items'}</li>
            <li>{isHindi ? 'रिवॉर्ड पॉइंट्स और डेली मिशन डेटा' : 'Reward points & daily mission history'}</li>
          </ul>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1115] space-y-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
            {isHindi ? 'समय सीमा और सुरक्षा नियम' : 'Timeline & retention'}
          </h3>
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 list-disc pl-4 leading-relaxed">
            <li>
              {isHindi
                ? 'आपका खाता एक क्लिक में नहीं हटता — पहले अनुरोध सत्यापित किया जाता है।'
                : 'Your account is never deleted immediately on click — requests are verified first.'}
            </li>
            <li>
              {isHindi
                ? 'सत्यापित अनुरोध 7 कार्यदिवसों के भीतर प्रोसेस होते हैं।'
                : 'Verified requests are processed within 7 business days.'}
            </li>
            <li>
              {isHindi
                ? 'कानूनी या पेआउट रिकॉर्ड आवश्यकतानुसार 90 दिनों तक रखे जा सकते हैं।'
                : 'Legal or payout records may be retained up to 90 days where required.'}
            </li>
          </ul>
        </div>
      </div>

      {trackingId ? (
        <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <h3 className="text-sm font-bold">
              {isHindi ? 'खाता हटाने का अनुरोध प्राप्त हुआ' : 'Deletion request submitted'}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            {isHindi
              ? 'हमारी टीम आपके ईमेल से पुष्टि करके 7 कार्यदिवसों में खाता और डेटा हटा देगी।'
              : 'Our team will verify ownership via your email and permanently delete your account within 7 business days.'}
          </p>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            {isHindi ? 'ट्रैकिंग आईडी:' : 'Tracking ID:'}{' '}
            <span className="font-mono text-slate-900 dark:text-white">{trackingId}</span>
          </p>
          {onReturnHome && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onReturnHome}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isHindi ? 'होम पर जाएं' : 'Return to Home'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151d] space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'खाता हटाने का अनुरोध फ़ॉर्म' : 'Account deletion request form'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isHindi
                ? 'सुरक्षा के लिए अपना नाम, ईमेल और नीचे DELETE लिखकर पुष्टि करें।'
                : 'For your safety, confirm your details and type DELETE below to submit.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'पूरा नाम *' : 'Full name *'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHindi ? 'आपका नाम' : 'Your name'}
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'पंजीकृत ईमेल *' : 'Account email *'}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'यूज़रनेम (वैकल्पिक)' : 'Username (optional)'}
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="@username"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'पुष्टि के लिए DELETE लिखें *' : 'Type DELETE to confirm *'}
              </label>
              <input
                type="text"
                required
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm font-semibold tracking-wide text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isHindi ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isHindi
                  ? 'आप अपना खाता क्यों हटाना चाहते हैं...'
                  : 'Tell us if there is anything we should know...'
              }
              className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 accent-rose-600"
            />
            <span>
              {isHindi
                ? 'मैं समझता हूँ कि मेरे SocialIndia खाते, वीडियो और रिवॉर्ड पॉइंट्स को हटाने का अनुरोध स्थायी है।'
                : 'I understand that deleting my SocialIndia account, uploaded content, and reward points is permanent and cannot be undone.'}
            </span>
          </label>

          {error && (
            <div className="flex items-start gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting || !confirmed || confirmText.trim().toUpperCase() !== 'DELETE'}
              className="h-10 px-5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>
                {isHindi ? 'खाता हटाने का अनुरोध भेजें' : 'Submit deletion request'}
              </span>
            </button>

            {onOpenPublicPage && (
              <button
                type="button"
                onClick={onOpenPublicPage}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <span>{isHindi ? 'पब्लिक वेब पेज खोलें' : 'Open public deletion page'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </form>
      )}

      {/* Contact row */}
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Mail className="w-3.5 h-3.5 shrink-0" />
        <span>
          {isHindi ? 'ईमेल सहायता:' : 'Direct email:'}{' '}
          <a
            href="mailto:socialindia.ib@gmail.com"
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            socialindia.ib@gmail.com
          </a>
        </span>
      </div>
    </div>
  );
};
