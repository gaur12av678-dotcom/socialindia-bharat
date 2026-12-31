import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { grievanceService } from '../services/grievanceService';
import { SITE_URL } from '../utils/seo';

export const DeleteAccountPage: React.FC = () => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [name, setName] = useState(
    currentUserProfile?.displayName || currentUser?.displayName || ''
  );
  const [email, setEmail] = useState(currentUser?.email || '');
  const [username, setUsername] = useState(currentUserProfile?.username || '');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [trackingId, setTrackingId] = useState('');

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
          : 'Please confirm that you understand this deletion request is permanent.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const descriptionLines = [
        'ACCOUNT DELETION REQUEST (Google Play / Web)',
        `Account Email: ${cleanEmail}`,
        cleanUsername ? `Username: @${cleanUsername}` : '',
        currentUser?.uid ? `Signed-in UID: ${currentUser.uid}` : 'Submitted while signed out',
        reason.trim() ? `Reason: ${reason.trim()}` : 'Reason: Not specified',
      ].filter(Boolean);

      const id = await grievanceService.submit({
        complainantName: cleanName.slice(0, 120),
        email: cleanEmail.slice(0, 180),
        category: 'Account-Related Complaint',
        targetUrl: `${SITE_URL}/delete-account`,
        emergency: false,
        description: descriptionLines.join('\n').slice(0, 2000),
        evidenceReference: cleanUsername ? `@${cleanUsername}`.slice(0, 200) : 'Web deletion request',
      });

      setTrackingId(id);
      addToast(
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
    <div className="min-h-[100dvh] w-full bg-white dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      {/* Header */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0b0e14]/95">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isHindi ? 'होम पर वापस' : 'Back to SocialIndia'}</span>
          </button>

          <span className="text-base font-extrabold tracking-tight">
            <span className="text-slate-900 dark:text-white">Social</span>
            <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="space-y-2 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="inline-flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-semibold">
            <Trash2 className="w-4 h-4" />
            <span>{isHindi ? 'डेटा और गोपनीयता' : 'Data & Account Controls'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {isHindi ? 'SocialIndia खाता और डेटा हटाएं' : 'Delete your SocialIndia account'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isHindi
              ? 'आप ऐप के अंदर (Settings → Delete account) या नीचे दिए गए फ़ॉर्म से अपना सोशलइंडिया खाता और उससे जुड़ा व्यक्तिगत डेटा स्थायी रूप से हटाने का अनुरोध कर सकते हैं।'
              : 'You can request permanent deletion of your SocialIndia account and associated data directly here — even without opening the Android app.'}
          </p>
        </div>

        {/* What Gets Deleted / Retained */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#11151d] space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'स्थायी रूप से हटाया जाने वाला डेटा' : 'Data permanently deleted'}
            </h2>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
              <li>{isHindi ? 'प्रोफ़ाइल, नाम, यूज़रनेम और फ़ोटो' : 'Profile, display name, username & photo'}</li>
              <li>{isHindi ? 'अपलोड किए गए वीडियो और क्लिप्स' : 'Uploaded videos and Clips'}</li>
              <li>{isHindi ? 'कमेंट्स, लाइक्स, प्लेलिस्ट और सेव्ड आइटम' : 'Comments, likes, playlists & saved videos'}</li>
              <li>{isHindi ? 'रिवॉर्ड पॉइंट्स और डेली मिशन डेटा' : 'Reward points & daily mission history'}</li>
            </ul>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#11151d] space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'सीमित समय के लिए रखा जाने वाला डेटा' : 'Temporary retention & timeline'}
            </h2>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
              <li>
                {isHindi
                  ? 'सत्यापित अनुरोध 7 कार्यदिवसों के भीतर प्रोसेस किए जाते हैं।'
                  : 'Verified deletion requests are processed within 7 business days.'}
              </li>
              <li>
                {isHindi
                  ? 'कानूनी, सुरक्षा या पेआउट रिकॉर्ड केवल आवश्यक होने पर 90 दिनों तक सुरक्षित रखे जा सकते हैं।'
                  : 'Legal, fraud-prevention, or payout audit records may be retained for up to 90 days where required by law.'}
              </li>
              <li>
                {isHindi
                  ? 'खाता हटने के बाद डेटा वापस नहीं लाया जा सकता।'
                  : 'Once completed, deleted data cannot be recovered.'}
              </li>
            </ul>
          </div>
        </div>

        {/* Submission Form or Confirmation */}
        {trackingId ? (
          <div className="p-6 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-3">
            <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-bold">
                {isHindi ? 'अनुरोध सफलतापूर्वक प्राप्त हुआ' : 'Deletion request received'}
              </h2>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {isHindi
                ? 'हमारी टीम आपके ईमेल से खाते की पुष्टि करके 7 कार्यदिवसों के भीतर आपका खाता और डेटा हटा देगी।'
                : 'Our team will verify ownership via your email and permanently delete your account within 7 business days.'}
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
              {isHindi ? 'ट्रैकिंग आईडी:' : 'Tracking ID:'}{' '}
              <span className="font-mono text-slate-900 dark:text-white">{trackingId}</span>
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isHindi ? 'होम पर जाएं' : 'Return to Home'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151d] space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isHindi ? 'खाता हटाने का अनुरोध भेजें' : 'Submit a deletion request'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isHindi ? 'पूरा नाम *' : 'Full name *'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isHindi ? 'आपका नाम' : 'Your name'}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isHindi ? 'पंजीकृत ईमेल *' : 'Account email *'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'यूज़रनेम (वैकल्पिक)' : 'Username (optional)'}
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="@username"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  isHindi
                    ? 'आप अपना खाता क्यों हटाना चाहते हैं...'
                    : 'Tell us if there is anything we should know...'
                }
                className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 resize-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 accent-rose-600"
              />
              <span>
                {isHindi
                  ? 'मैं समझता हूँ कि मेरे SocialIndia खाते, वीडियो और रिवॉर्ड पॉइंट्स को हटाने की प्रक्रिया स्थायी है।'
                  : 'I understand that deleting my SocialIndia account, uploaded content, and reward points is permanent and cannot be undone.'}
              </span>
            </label>

            {error && (
              <div className="flex items-start gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto h-11 px-6 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>
                {isHindi ? 'खाता हटाने का अनुरोध भेजें' : 'Request account deletion'}
              </span>
            </button>
          </form>
        )}

        {/* Contact & Policy Links */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="inline-flex items-center gap-2">
            <Mail className="w-3.5 h-3.5" />
            <span>
              {isHindi ? 'संपर्क:' : 'Direct email:'}{' '}
              <a
                href="mailto:socialindia.ib@gmail.com"
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                socialindia.ib@gmail.com
              </a>
            </span>
          </div>
          <div className="inline-flex items-center gap-3">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="font-semibold hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isHindi ? 'गोपनीयता नीति' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              onClick={() => navigate('terms')}
              className="font-semibold hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isHindi ? 'शर्तें' : 'Terms'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
