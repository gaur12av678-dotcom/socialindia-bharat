import React from 'react';
import { ArrowLeft, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { DeleteAccountPanel } from '../components/settings/DeleteAccountPanel';

export const DeleteAccountPage: React.FC = () => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  return (
    <div className="min-h-[100dvh] w-full bg-white dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="inline-flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-semibold">
            <Trash2 className="w-4 h-4" />
            <span>{isHindi ? 'डेटा और गोपनीयता' : 'Data & Account Controls'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {isHindi ? 'SocialIndia खाता और डेटा हटाएं' : 'Delete your SocialIndia account'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isHindi
              ? 'आप ऐप के अंदर (Settings → Delete account) या नीचे दिए गए फ़ॉर्म से अपना खाता और डेटा स्थायी रूप से हटाने का अनुरोध कर सकते हैं।'
              : 'You can request permanent deletion of your SocialIndia account and associated data directly here — even without opening the Android app.'}
          </p>
        </div>

        <DeleteAccountPanel
          uid={currentUser?.uid}
          defaultName={currentUserProfile?.displayName || currentUser?.displayName || ''}
          defaultEmail={currentUser?.email || ''}
          defaultUsername={currentUserProfile?.username || ''}
          isHindi={isHindi}
          onReturnHome={() => navigate('home')}
          onToast={(message, type) => addToast(message, type)}
        />

        <div className="flex items-center justify-end gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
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
      </main>
    </div>
  );
};
