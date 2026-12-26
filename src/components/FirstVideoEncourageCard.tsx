import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { ShortsLogo } from './ShortsLogo';
import { UserAvatar } from './UserAvatar';
import {
  CREATOR_STARTER_IDEAS,
  CreatorStarterIdea,
  FIRST_VIDEO_TOTAL_POINTS,
  dismissFirstVideoNudge,
  hasCreatorUploadedLocally,
  isFirstVideoNudgeDismissed,
  verifyCreatorUploadStatus,
} from '../utils/creatorEncouragement';
import {
  Sparkles,
  Upload,
  Award,
  TrendingUp,
  Coins,
  X,
  ArrowRight,
  Lightbulb,
} from 'lucide-react';

interface FirstVideoEncourageCardProps {
  variant?: 'home' | 'studio' | 'channel' | 'compact';
  forceShow?: boolean;
  onStartUpload?: () => void;
}

export const FirstVideoEncourageCard: React.FC<FirstVideoEncourageCardProps> = ({
  variant = 'home',
  forceShow = false,
  onStartUpload,
}) => {
  const { currentUser, currentUserProfile, updateUserProfileState } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const uid = currentUser?.uid || currentUserProfile?.uid || '';
  const hasUploadedVideo = (currentUserProfile?.videosCount ?? 0) > 0 || hasCreatorUploadedLocally(uid);
  const [dismissed, setDismissed] = useState<boolean>(() =>
    variant === 'home' ? isFirstVideoNudgeDismissed(uid) : false
  );
  const [uploadCheckState, setUploadCheckState] = useState<'checking' | 'has_uploaded' | 'zero_confirmed'>(() =>
    hasUploadedVideo ? 'has_uploaded' : 'checking'
  );

  useEffect(() => {
    setDismissed(variant === 'home' ? isFirstVideoNudgeDismissed(uid) : false);
  }, [uid, variant]);

  useEffect(() => {
    let active = true;
    if (!uid || !currentUserProfile || forceShow) {
      return () => {
        active = false;
      };
    }

    if ((currentUserProfile.videosCount ?? 0) > 0 || hasCreatorUploadedLocally(uid)) {
      setUploadCheckState('has_uploaded');
      return () => {
        active = false;
      };
    }

    setUploadCheckState('checking');
    void verifyCreatorUploadStatus(uid, currentUserProfile.username, currentUserProfile.videosCount).then((status) => {
      if (!active) return;
      if (status.hasUploaded) {
        setUploadCheckState('has_uploaded');
        if (status.verifiedCount && status.verifiedCount > 0 && (currentUserProfile.videosCount ?? 0) === 0) {
          updateUserProfileState({ videosCount: status.verifiedCount });
        }
      } else if (status.verifiedCount === 0) {
        setUploadCheckState('zero_confirmed');
      } else {
        setUploadCheckState('checking');
      }
    });

    return () => {
      active = false;
    };
  }, [uid, currentUserProfile?.uid, currentUserProfile?.username, currentUserProfile?.videosCount, forceShow, updateUserProfileState]);

  if (!uid || !currentUserProfile) return null;
  if (!forceShow && (hasUploadedVideo || uploadCheckState !== 'zero_confirmed')) return null;
  if (variant === 'home' && dismissed) return null;

  const handleDismiss = () => {
    dismissFirstVideoNudge(uid);
    setDismissed(true);
  };

  const handleUploadVideo = () => {
    if (onStartUpload) {
      onStartUpload();
      return;
    }
    navigate('upload', undefined, { mode: 'video' });
  };

  const handleCreateClip = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      window.dispatchEvent(new CustomEvent('socialindia:open-shorts-studio'));
      return;
    }
    navigate('upload', undefined, { mode: 'short' });
  };

  const handleIdeaClick = (idea: CreatorStarterIdea) => {
    const ideaTitle = isHindi ? idea.titlePrefixHi : idea.titlePrefixEn;
    navigate('upload', undefined, {
      mode: idea.mode,
      category: idea.category,
      ideaTitle,
    });
  };

  if (variant === 'compact') {
    return (
      <div className="bg-gradient-to-br from-blue-50 via-white to-indigo-50/70 dark:from-[#131b2e] dark:via-[#16171a] dark:to-[#181626] border border-blue-200/80 dark:border-blue-900/50 rounded-3xl p-4 shadow-xs space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#2563eb] text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-600/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                +{FIRST_VIDEO_TOTAL_POINTS} {isHindi ? 'बोनस पॉइंट्स' : 'Starter Pts'}
              </span>
            </div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white mt-1 leading-snug">
              {isHindi
                ? 'अपना पहला वीडियो या क्लिप डालें!'
                : 'Share your first video or Clip!'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              {isHindi
                ? 'सिर्फ 1 अपलोड से अपना चैनल शुरू करें और बोनस पॉइंट्स कमाएं।'
                : 'Launch your channel in 1 tap and claim your First Creator Bonus.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCreateClip}
            className="py-2.5 px-3 bg-white dark:bg-[#1e293b] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 text-xs font-extrabold rounded-2xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-2xs"
          >
            <ShortsLogo className="w-4 h-4 shrink-0" />
            <span className="truncate">{isHindi ? 'क्लिप बनाएं' : 'Create Clip'}</span>
          </button>
          <button
            type="button"
            onClick={handleUploadVideo}
            className="py-2.5 px-3 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-extrabold rounded-2xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-sm shadow-blue-600/25"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isHindi ? 'वीडियो डालें' : 'Upload Video'}</span>
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'home') {
    const firstName =
      currentUserProfile.displayName?.trim().split(/\s+/)[0] ||
      currentUserProfile.username ||
      (isHindi ? 'दोस्त' : 'Creator');

    return (
      <section
        aria-label={isHindi ? 'पहला वीडियो अपलोड करें' : 'Start creating on SocialIndia'}
        className="relative rounded-2xl bg-white dark:bg-[#1a1a1a] border border-neutral-200/90 dark:border-[#2e2e2e] px-3.5 py-3 sm:px-4 sm:py-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 pr-8 sm:pr-0">
            <UserAvatar
              uid={uid}
              fallbackPhotoURL={currentUserProfile.photoURL}
              fallbackDisplayName={currentUserProfile.displayName || currentUserProfile.username}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-[#f1f1f1] truncate">
                {isHindi
                  ? `${firstName}, अपना पहला वीडियो या क्लिप डालें`
                  : `${firstName}, share your first video or Clip`}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 truncate tabular-nums">
                {isHindi
                  ? `शुरुआत करें · पहले अपलोड पर +${FIRST_VIDEO_TOTAL_POINTS} पॉइंट्स`
                  : `Get started · +${FIRST_VIDEO_TOTAL_POINTS} points on your first upload`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCreateClip}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-[#272727] dark:hover:bg-[#383838] text-slate-900 dark:text-[#f1f1f1] text-xs font-semibold rounded-full flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <ShortsLogo className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'क्लिप' : 'Clip'}</span>
            </button>
            <button
              type="button"
              onClick={handleUploadVideo}
              className="flex-1 sm:flex-initial px-4 py-1.5 bg-[#065fd4] hover:bg-[#054fb1] dark:bg-[#3ea6ff] dark:hover:bg-[#65b8ff] text-white dark:text-[#0f0f0f] text-xs font-semibold rounded-full flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={isHindi ? 'बंद करें' : 'Dismiss'}
              title={isHindi ? 'बंद करें' : 'Dismiss'}
              className="absolute top-2.5 right-2.5 sm:static w-7 h-7 rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-[#272727] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Rich onboarding panel for Studio Dashboard (0 videos) & Owner's empty Channel
  return (
    <div className="bg-gradient-to-br from-blue-50/85 via-white to-amber-50/40 dark:from-[#12192b] dark:via-[#16171a] dark:to-[#1a1623] border border-blue-200/80 dark:border-blue-900/50 rounded-3xl p-5 sm:p-7 shadow-xs space-y-5 text-left">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2563eb] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
              <Sparkles className="w-3 h-3" />
              {isHindi ? 'अपनी क्रिएटर यात्रा शुरू करें' : 'Start Your Creator Journey'}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold border border-amber-200/80 dark:border-amber-800/50">
              <Award className="w-3.5 h-3.5" />
              {isHindi
                ? `पहला वीडियो बोनस: +${FIRST_VIDEO_TOTAL_POINTS} पॉइंट्स`
                : `1st Upload Bonus: +${FIRST_VIDEO_TOTAL_POINTS} Points`}
            </span>
          </div>

          <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {isHindi
              ? 'आपका चैनल तैयार है — अब पहला वीडियो या क्लिप डालें!'
              : 'Your channel is ready — publish your first video or Clip!'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
            {isHindi
              ? 'शुरुआत करने के लिए बड़े स्टूडियो की ज़रूरत नहीं। अपने फ़ोन से 30 सेकंड का क्लिप या कोई उपयोगी वीडियो अपलोड करें।'
              : 'You do not need expensive gear to start. Share a quick 30-second Clip or a helpful video straight from your device.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={handleCreateClip}
            className="px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 text-xs font-extrabold rounded-full flex items-center gap-2 cursor-pointer shadow-xs active:scale-95 transition-all"
          >
            <ShortsLogo className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'क्लिप रिकॉर्ड / डालें' : 'Create a Clip'}</span>
          </button>
          <button
            type="button"
            onClick={handleUploadVideo}
            className="px-5 py-2.5 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-extrabold rounded-full flex items-center gap-2 cursor-pointer shadow-md shadow-blue-600/25 active:scale-95 transition-all"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'पहला वीडियो अपलोड करें' : 'Upload First Video'}</span>
          </button>
        </div>
      </div>

      {/* 3 Clear Motivation Benefits */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-black text-slate-900 dark:text-white">
              {isHindi ? `+${FIRST_VIDEO_TOTAL_POINTS} पॉइंट्स बोनस` : `+${FIRST_VIDEO_TOTAL_POINTS} Starter Points`}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isHindi
                ? 'पहले अपलोड पर तुरंत +50 अतिरिक्त बोनस पाएं'
                : '20 upload + 50 first-creator bonus instantly'}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-black text-slate-900 dark:text-white">
              {isHindi ? 'भारत भर में रीच' : 'Reach Across Bharat'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isHindi
                ? 'होम फ़ीड और क्लिप्स में नए दर्शकों से जुड़ें'
                : 'Get discovered on Home & Clips feeds'}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-black text-slate-900 dark:text-white">
              {isHindi ? 'मोनेटाइजेशन और वॉलेट' : 'Unlock Monetization'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isHindi
                ? '500 फ़ॉलोअर्स + 1,000 वॉच घंटे या 10 लाख क्लिप्स व्यूज़'
                : '500 followers + 1,000 watch hrs or 1M Clips views'}
            </p>
          </div>
        </div>
      </div>

      {/* Starter Ideas Grid */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
          <Lightbulb className="w-4 h-4 text-amber-500" />
          <span>
            {isHindi
              ? 'समझ नहीं आ रहा क्या डालें? इनमें से एक आइडिया चुनें:'
              : 'Not sure what to post? Pick a 1-tap starter idea:'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {CREATOR_STARTER_IDEAS.map((idea) => (
            <button
              key={idea.id}
              type="button"
              onClick={() => handleIdeaClick(idea)}
              className="p-3 rounded-2xl bg-white/95 dark:bg-slate-900/80 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 border border-slate-200/90 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 text-left transition-all cursor-pointer group flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 dark:text-white group-hover:text-[#2563eb] dark:group-hover:text-blue-400 truncate">
                  {isHindi ? idea.labelHi : idea.labelEn}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {isHindi ? idea.hintHi : idea.hintEn}
                </p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#2563eb] group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
