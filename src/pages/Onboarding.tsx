import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video as VideoIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { SocialIndiaLogo } from '../components/SocialIndiaLogo';
import { ShortsLogo } from '../components/ShortsLogo';
import { UserAvatar, updateUserAvatarCache } from '../components/UserAvatar';
import { userService } from '../services/userService';
import { subscriptionService } from '../services/subscriptionService';
import { videoService } from '../services/videoService';
import { User } from '../types';
import { compressAvatar } from '../utils/imageUtils';
import { isUserVerified } from '../utils/userUtils';
import { formatSubscribers } from '../utils/videoUtils';
import {
  FIRST_VIDEO_TOTAL_POINTS,
  markOnboardingCompletedLocally,
} from '../utils/creatorEncouragement';

type OnboardingStepId = 'avatar' | 'follow' | 'upload';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const VerifiedBlueTick: React.FC<{ title?: string }> = ({ title = 'Verified Creator' }) => (
  <span
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#0b57d0] dark:bg-[#3b82f6] text-white"
    title={title}
    aria-label={title}
  >
    <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m5 12.5 4.2 4.2L19 7"
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);

export const OnboardingPage: React.FC = () => {
  const { currentUser, currentUserProfile, updateUserProfileState, refreshProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const uid = currentUser?.uid || currentUserProfile?.uid || '';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [photoURL, setPhotoURL] = useState<string>(() => (currentUserProfile?.photoURL || '').trim());
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const [loadingCreators, setLoadingCreators] = useState(true);
  const [creatorsError, setCreatorsError] = useState(false);
  const [allPoolUsers, setAllPoolUsers] = useState<User[]>([]);
  const [verifiedCreators, setVerifiedCreators] = useState<User[]>([]);
  const [randomCreators, setRandomCreators] = useState<User[]>([]);
  const [followedMap, setFollowedMap] = useState<Record<string, boolean>>({});
  const [togglingMap, setTogglingMap] = useState<Record<string, boolean>>({});
  const [finishing, setFinishing] = useState(false);

  const steps: { id: OnboardingStepId; num: string; titleEn: string; titleHi: string; descEn: string; descHi: string }[] = useMemo(
    () => [
      {
        id: 'avatar',
        num: '01',
        titleEn: 'Add profile photo',
        titleHi: 'प्रोफ़ाइल फ़ोटो जोड़ें',
        descEn: 'Help people recognize your channel',
        descHi: 'अपनी पहचान के लिए एक फ़ोटो लगाएं',
      },
      {
        id: 'follow',
        num: '02',
        titleEn: 'Follow creators',
        titleHi: 'क्रिएटर्स को फ़ॉलो करें',
        descEn: 'Famous verified channels & contacts',
        descHi: 'लोकप्रिय वेरिफाइड व नए क्रिएटर्स चुनें',
      },
      {
        id: 'upload',
        num: '03',
        titleEn: 'Upload first video',
        titleHi: 'पहला वीडियो डालें',
        descEn: 'Publish a video or quick Clip',
        descHi: 'वीडियो या क्लिप के साथ शुरुआत करें',
      },
    ],
    []
  );

  const currentStep = steps[stepIndex] || steps[0];

  useEffect(() => {
    if (currentUserProfile?.photoURL && !photoURL) {
      setPhotoURL(currentUserProfile.photoURL.trim());
    }
  }, [currentUserProfile?.photoURL, photoURL]);

  const pickCreatorGroups = useCallback(
    (users: User[], activeUid: string) => {
      const eligible = users.filter(
        (u) =>
          u &&
          u.uid &&
          u.uid !== activeUid &&
          u.status !== 'suspended' &&
          Boolean((u.displayName || u.username || '').trim())
      );

      const verifiedPool = eligible.filter((u) => isUserVerified(u));
      const official = verifiedPool.filter((u) => (u.username || '').trim().toLowerCase() === 'socialindia');
      const otherVerified = verifiedPool
        .filter((u) => (u.username || '').trim().toLowerCase() !== 'socialindia')
        .sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0));

      // Mix top verified creators + light shuffle of remaining verified accounts (max 4 famous blue-tick creators)
      const topFamousVerified = otherVerified.slice(0, 2);
      const remainingVerified = shuffleArray(otherVerified.slice(2));
      const selectedVerified = [...official, ...topFamousVerified, ...remainingVerified].slice(0, 4);
      const verifiedIds = new Set(selectedVerified.map((u) => u.uid));

      // Pick 5 random non-verified creators from real Firestore users
      const nonVerifiedPool = eligible.filter((u) => !verifiedIds.has(u.uid));
      const prioritizedNonVerified = nonVerifiedPool.filter(
        (u) => Boolean(u.photoURL) || (u.videosCount || 0) > 0 || (u.followersCount || 0) > 0
      );
      const otherNonVerified = nonVerifiedPool.filter((u) => !prioritizedNonVerified.includes(u));
      const selectedRandom = [
        ...shuffleArray(prioritizedNonVerified),
        ...shuffleArray(otherNonVerified),
      ].slice(0, 5);

      setVerifiedCreators(selectedVerified);
      setRandomCreators(selectedRandom);

      if (activeUid) {
        const nextFollowState: Record<string, boolean> = {};
        [...selectedVerified, ...selectedRandom].forEach((u) => {
          nextFollowState[u.uid] = subscriptionService.isSubscribedSync(activeUid, u.uid, u.username);
        });
        setFollowedMap(nextFollowState);
      }
    },
    []
  );

  const loadCreators = useCallback(async () => {
    setLoadingCreators(true);
    setCreatorsError(false);
    try {
      const users = await userService.getAllUsers();
      setAllPoolUsers(users);
      pickCreatorGroups(users, uid);
    } catch {
      setCreatorsError(true);
    } finally {
      setLoadingCreators(false);
    }
  }, [uid, pickCreatorGroups]);

  useEffect(() => {
    void loadCreators();
  }, [loadCreators]);

  const handleShuffleRandomCreators = () => {
    if (allPoolUsers.length === 0) {
      void loadCreators();
      return;
    }
    pickCreatorGroups(allPoolUsers, uid);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !uid) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError(isHindi ? 'कृपया कोई मान्य इमेज फ़ाइल चुनें।' : 'Please choose a valid image file.');
      return;
    }

    setPhotoError('');
    setUploadingPhoto(true);
    try {
      const compressed = await compressAvatar(file);
      setPhotoURL(compressed);
      updateUserProfileState({ photoURL: compressed });
      updateUserAvatarCache(
        uid,
        compressed,
        currentUserProfile?.displayName || currentUserProfile?.username || ''
      );
      await userService.updateProfile(uid, { photoURL: compressed });
      videoService.syncCreatorProfileToVideos(uid, { photoURL: compressed }).catch(() => {});
      addToast(isHindi ? 'प्रोफ़ाइल फ़ोटो सेव हो गई!' : 'Profile photo saved!', 'success');
    } catch (err) {
      console.error('Onboarding avatar upload error:', err);
      setPhotoError(isHindi ? 'फ़ोटो अपलोड नहीं हो सकी। कृपया पुनः प्रयास करें।' : 'Could not save photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!uid || uploadingPhoto) return;
    setUploadingPhoto(true);
    setPhotoError('');
    try {
      setPhotoURL('');
      updateUserProfileState({ photoURL: '' });
      updateUserAvatarCache(uid, '', currentUserProfile?.displayName || currentUserProfile?.username || '');
      await userService.updateProfile(uid, { photoURL: '' });
    } catch (err) {
      console.error('Remove avatar error:', err);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleToggleFollow = async (creator: User) => {
    if (!uid || !creator?.uid || togglingMap[creator.uid]) return;
    const prevState = Boolean(followedMap[creator.uid]);
    const nextState = !prevState;

    setFollowedMap((prev) => ({ ...prev, [creator.uid]: nextState }));
    setTogglingMap((prev) => ({ ...prev, [creator.uid]: true }));
    try {
      await subscriptionService.toggleSubscription(
        uid,
        creator.uid,
        {
          username: creator.username,
          displayName: creator.displayName,
          photoURL: creator.photoURL,
        },
        nextState
      );
    } catch (err) {
      console.error('Onboarding follow error:', err);
      setFollowedMap((prev) => ({ ...prev, [creator.uid]: prevState }));
    } finally {
      setTogglingMap((prev) => ({ ...prev, [creator.uid]: false }));
    }
  };

  const completeOnboarding = async (destination: 'home' | 'upload-video' | 'upload-short') => {
    if (finishing) return;
    setFinishing(true);

    if (uid) {
      markOnboardingCompletedLocally(uid);
      updateUserProfileState({ onboardingCompleted: true });
      try {
        await userService.updateProfile(uid, { onboardingCompleted: true });
        void refreshProfile().catch(() => {});
      } catch (err) {
        console.warn('Could not sync onboarding completion flag:', err);
      }
    }

    if (destination === 'upload-video') {
      navigate('upload', undefined, { mode: 'video' });
    } else if (destination === 'upload-short') {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        navigate('home');
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('socialindia:open-shorts-studio'));
        }, 120);
      } else {
        navigate('upload', undefined, { mode: 'short' });
      }
    } else {
      navigate('home');
    }
  };

  const handleSkipStep = () => {
    if (stepIndex < steps.length - 1) {
      setStepIndex((prev) => prev + 1);
      return;
    }
    void completeOnboarding('home');
  };

  const handleBackStep = () => {
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  };

  const followedCount = useMemo(
    () => Object.values(followedMap).filter(Boolean).length,
    [followedMap]
  );

  const displayName =
    currentUserProfile?.displayName ||
    currentUserProfile?.username ||
    currentUser?.displayName ||
    (isHindi ? 'क्रिएटर' : 'Creator');
  const usernameHandle = currentUserProfile?.username || 'creator';

  const renderCreatorRow = (creator: User) => {
    const isFollowed = Boolean(followedMap[creator.uid]);
    const isBusy = Boolean(togglingMap[creator.uid]);
    const verified = isUserVerified(creator);
    const followerText = formatSubscribers(creator.followersCount || 0);

    return (
      <div
        key={creator.uid}
        className="min-h-[68px] py-3 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/[0.06] last:border-b-0"
      >
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            uid={creator.uid}
            fallbackPhotoURL={creator.photoURL}
            fallbackDisplayName={creator.displayName || creator.username}
            size="md"
            className="w-11 h-11 min-w-[44px] min-h-[44px]"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
                {creator.displayName || creator.username}
              </span>
              {verified && (
                <VerifiedBlueTick title={isHindi ? 'सत्यापित खाता' : 'Verified account'} />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
              <span className="truncate">@{creator.username}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">
                {followerText} {isHindi ? 'फ़ॉलोअर्स' : 'followers'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleFollow(creator)}
          disabled={isBusy}
          className={`min-h-[38px] min-w-[96px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.97] ${
            isFollowed
              ? 'bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/[0.12]'
              : 'bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#2563eb] dark:hover:bg-[#1d4ed8] text-white'
          }`}
        >
          {isFollowed ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'फ़ॉलो किया' : 'Following'}</span>
            </>
          ) : (
            <>
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'फ़ॉलो करें' : 'Follow'}</span>
            </>
          )}
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full bg-white dark:bg-[#0f0f0f] lg:bg-[#f8fafc] lg:dark:bg-[#0b0d11] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={handleBackStep}
              aria-label={isHindi ? 'पिछला चरण' : 'Previous step'}
              className="min-w-[44px] min-h-[44px] -ml-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <SocialIndiaLogo size="sm" />
          )}
        </div>

        <div className="flex flex-col items-center gap-1.5 min-w-[140px]">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {isHindi ? `चरण ${stepIndex + 1} / ${steps.length}` : `Step ${stepIndex + 1} of ${steps.length}`}
          </span>
          <div className="grid grid-cols-3 gap-1.5 w-32 sm:w-40">
            {steps.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1 rounded-full transition-colors duration-200 ${
                  idx <= stepIndex
                    ? 'bg-[#0b57d0] dark:bg-[#3b82f6]'
                    : 'bg-slate-200 dark:bg-white/[0.12]'
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSkipStep}
          disabled={finishing}
          className="min-h-[40px] px-3 -mr-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {stepIndex === steps.length - 1
            ? (isHindi ? 'बाद में' : 'Skip')
            : (isHindi ? 'छोड़ें' : 'Skip')}
        </button>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 flex flex-col lg:items-center lg:justify-center lg:p-8">
        <div className="flex-1 lg:flex-none w-full lg:max-w-4xl bg-white dark:bg-[#0f0f0f] lg:border lg:border-slate-200/90 lg:dark:border-white/[0.08] lg:rounded-3xl lg:shadow-sm lg:grid lg:grid-cols-[290px_1fr] lg:overflow-hidden flex flex-col">
          {/* Desktop Editorial Step Rail */}
          <aside className="hidden lg:flex flex-col justify-between p-7 bg-slate-50/80 dark:bg-[#14161a] border-r border-slate-200/80 dark:border-white/[0.08]">
            <div className="space-y-8">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#0b57d0] dark:text-[#60a5fa]">
                  {isHindi ? 'खाता सेटअप' : 'Account setup'}
                </p>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                  {isHindi ? 'SocialIndia पर आपका स्वागत है' : 'Welcome to SocialIndia'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'सिर्फ़ 3 छोटे चरणों में अपनी प्रोफ़ाइल तैयार करें।'
                    : 'Set up your profile in 3 quick steps.'}
                </p>
              </div>

              <nav aria-label="Onboarding steps" className="space-y-2">
                {steps.map((s, idx) => {
                  const isActive = idx === stepIndex;
                  const isCompleted = idx < stepIndex;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        if (idx <= stepIndex) setStepIndex(idx);
                      }}
                      disabled={idx > stepIndex}
                      className={`w-full text-left p-3 rounded-2xl transition-colors flex items-start gap-3 ${
                        isActive
                          ? 'bg-white dark:bg-[#1c1f26] border border-slate-200 dark:border-white/[0.1] shadow-2xs'
                          : idx < stepIndex
                            ? 'hover:bg-white/60 dark:hover:bg-white/[0.04] cursor-pointer'
                            : 'opacity-55 cursor-default'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          isCompleted
                            ? 'bg-emerald-600 text-white'
                            : isActive
                              ? 'bg-[#0b57d0] text-white'
                              : 'bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {isCompleted ? <Check className="w-3.5 h-3.5" /> : s.num}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {isHindi ? s.titleHi : s.titleEn}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {isHindi ? s.descHi : s.descEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Live Account Preview Card */}
            <div className="pt-6 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center gap-3">
              <UserAvatar
                uid={uid}
                fallbackPhotoURL={photoURL}
                fallbackDisplayName={displayName}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {displayName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  @{usernameHandle} · {followedCount} {isHindi ? 'फ़ॉलोइंग' : 'following'}
                </p>
              </div>
            </div>
          </aside>

          {/* Active Step Workspace */}
          <div className="flex-1 flex flex-col justify-between min-w-0">
            <div className="flex-1 p-5 sm:p-8 lg:p-10">
              {currentStep.id === 'avatar' && (
                <div className="max-w-md mx-auto flex flex-col items-center text-center space-y-6 pt-4 sm:pt-6">
                  <div className="space-y-2">
                    <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      {isHindi ? 'एक प्रोफ़ाइल फ़ोटो जोड़ें' : 'Add a profile photo'}
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                      {isHindi
                        ? 'अपनी प्रोफ़ाइल फ़ोटो लगाएं ताकि दोस्त और दर्शक आपको आसानी से पहचान सकें।'
                        : 'Add a photo so friends and viewers can recognize your account right away.'}
                    </p>
                  </div>

                  {/* Interactive Avatar Picker */}
                  <div className="relative pt-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto}
                      aria-label={isHindi ? 'प्रोफ़ाइल फ़ोटो चुनें' : 'Choose profile photo'}
                      className="group relative w-32 h-32 rounded-full border-2 border-dashed border-slate-300 dark:border-white/[0.2] hover:border-[#0b57d0] dark:hover:border-[#60a5fa] p-1 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {photoURL ? (
                        <img
                          src={photoURL}
                          alt={displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full rounded-full bg-slate-100 dark:bg-white/[0.06] flex flex-col items-center justify-center text-slate-500 dark:text-slate-300 gap-1.5">
                          <Camera className="w-8 h-8 stroke-[1.6]" />
                          <span className="text-[11px] font-semibold">
                            {isHindi ? 'फ़ोटो चुनें' : 'Upload'}
                          </span>
                        </div>
                      )}

                      <span className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-[#0b57d0] text-white border-2 border-white dark:border-[#0f0f0f] flex items-center justify-center shadow-sm">
                        {uploadingPhoto ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-0.5">
                    <p className="text-base font-bold text-slate-900 dark:text-white">{displayName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">@{usernameHandle}</p>
                  </div>

                  {photoError && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{photoError}</p>
                  )}

                  {photoURL && (
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingPhoto}
                        className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                      >
                        {isHindi ? 'फ़ोटो बदलें' : 'Change photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemovePhoto()}
                        disabled={uploadingPhoto}
                        className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'हटाएं' : 'Remove'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {currentStep.id === 'follow' && (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                        {isHindi ? 'क्रिएटर्स और कॉन्टैक्ट्स को फ़ॉलो करें' : 'Follow creators & contacts'}
                      </h1>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                        {isHindi
                          ? 'ब्लू टिक वाले लोकप्रिय क्रिएटर्स और नए लोगों को फ़ॉलो करके अपना होम फ़ीड तैयार करें।'
                          : 'Follow verified channels and suggested creators to personalize your feed.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleShuffleRandomCreators}
                      disabled={loadingCreators}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingCreators ? 'animate-spin' : ''}`} />
                      <span>{isHindi ? 'बदलें' : 'Shuffle'}</span>
                    </button>
                  </div>

                  {loadingCreators ? (
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06] animate-pulse">
                      {[0, 1, 2, 3, 4, 5].map((idx) => (
                        <div key={idx} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-white/[0.08]" />
                            <div className="space-y-2">
                              <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-white/[0.08]" />
                              <div className="h-3 w-24 rounded bg-slate-100 dark:bg-white/[0.06]" />
                            </div>
                          </div>
                          <div className="h-9 w-24 rounded-xl bg-slate-200 dark:bg-white/[0.08]" />
                        </div>
                      ))}
                    </div>
                  ) : creatorsError ? (
                    <div className="py-12 text-center space-y-3">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {isHindi ? 'क्रिएटर्स लोड नहीं हो सके।' : 'Could not load creators right now.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void loadCreators()}
                        className="min-h-[40px] px-4 rounded-xl bg-[#0b57d0] text-white text-xs font-semibold cursor-pointer"
                      >
                        {isHindi ? 'पुनः प्रयास करें' : 'Try again'}
                      </button>
                    </div>
                  ) : verifiedCreators.length === 0 && randomCreators.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <Users className="w-8 h-8 text-slate-400 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {isHindi ? 'अभी कोई सुझाव उपलब्ध नहीं है।' : 'No suggested creators available right now.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {verifiedCreators.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 dark:border-white/[0.08]">
                            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              {isHindi ? 'लोकप्रिय व ब्लू टिक क्रिएटर्स' : 'Verified & popular creators'}
                            </h2>
                            <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                              {verifiedCreators.length}
                            </span>
                          </div>
                          <div>{verifiedCreators.map(renderCreatorRow)}</div>
                        </div>
                      )}

                      {randomCreators.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 dark:border-white/[0.08]">
                            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              {isHindi ? 'आपके लिए सुझाव' : 'Suggested people & contacts'}
                            </h2>
                            <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                              {randomCreators.length}
                            </span>
                          </div>
                          <div>{randomCreators.map(renderCreatorRow)}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {currentStep.id === 'upload' && (
                <div className="max-w-md mx-auto flex flex-col items-center text-center space-y-6 pt-3 sm:pt-5">
                  {/* Minimalist Editorial Creator Illustration */}
                  <div className="w-24 h-24 rounded-3xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.1] flex items-center justify-center">
                    <svg className="w-12 h-12" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                      <rect
                        x="8"
                        y="14"
                        width="48"
                        height="36"
                        rx="9"
                        className="stroke-[#0b57d0] dark:stroke-[#60a5fa]"
                        strokeWidth="3"
                      />
                      <path
                        d="M27 25.5L40 32L27 38.5V25.5Z"
                        className="fill-[#0b57d0] dark:fill-[#60a5fa]"
                      />
                    </svg>
                  </div>

                  <div className="space-y-2">
                    <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      {isHindi ? 'अपना पहला वीडियो या क्लिप डालें' : 'Upload your first video'}
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                      {isHindi
                        ? `एक छोटा क्लिप रिकॉर्ड करें या वीडियो अपलोड करें और अपने चैनल पर +${FIRST_VIDEO_TOTAL_POINTS} पॉइंट्स से शुरुआत करें।`
                        : `Launch your channel with a full video or a quick vertical Clip and earn +${FIRST_VIDEO_TOTAL_POINTS} starter points.`}
                    </p>
                  </div>

                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => void completeOnboarding('upload-video')}
                      disabled={finishing}
                      className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#2563eb] dark:hover:bg-[#1d4ed8] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
                    >
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload video'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void completeOnboarding('upload-short')}
                      disabled={finishing}
                      className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-900 dark:text-white border border-slate-200 dark:border-white/[0.12] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
                    >
                      <ShortsLogo className="w-4 h-4 shrink-0" />
                      <span>{isHindi ? 'क्लिप बनाएं' : 'Create a Clip'}</span>
                    </button>
                  </div>

                  <div className="w-full pt-1 flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <VideoIcon className="w-3.5 h-3.5" />
                      {isHindi ? 'वीडियो और क्लिप्स' : 'Videos & Clips'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      +{FIRST_VIDEO_TOTAL_POINTS} {isHindi ? 'स्टार्टर पॉइंट्स' : 'starter pts'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Bar */}
            <div className="mt-auto shrink-0 p-4 sm:px-8 sm:py-5 bg-white dark:bg-[#0f0f0f] border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
              {currentStep.id === 'avatar' && (
                <>
                  <button
                    type="button"
                    onClick={handleSkipStep}
                    className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                  >
                    {isHindi ? 'अभी छोड़ें' : 'Skip for now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (photoURL) {
                        setStepIndex(1);
                      } else {
                        fileInputRef.current?.click();
                      }
                    }}
                    disabled={uploadingPhoto}
                    className="flex-1 sm:flex-initial min-w-[160px] min-h-[48px] px-6 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#2563eb] dark:hover:bg-[#1d4ed8] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : photoURL ? (
                      <>
                        <span>{isHindi ? 'आगे बढ़ें' : 'Next'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4" />
                        <span>{isHindi ? 'फ़ोटो जोड़ें' : 'Add a photo'}</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {currentStep.id === 'follow' && (
                <>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {followedCount > 0
                      ? (isHindi ? `${followedCount} फ़ॉलो किए` : `${followedCount} followed`)
                      : (isHindi ? 'अपनी पसंद के क्रिएटर चुनें' : 'Pick creators you like')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStepIndex(2)}
                    className="min-w-[150px] min-h-[48px] px-6 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#2563eb] dark:hover:bg-[#1d4ed8] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <span>{isHindi ? 'आगे बढ़ें' : 'Next'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </>
              )}

              {currentStep.id === 'upload' && (
                <button
                  type="button"
                  onClick={() => void completeOnboarding('home')}
                  disabled={finishing}
                  className="w-full min-h-[48px] px-6 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
                >
                  {finishing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{isHindi ? 'होम फ़ीड पर जाएं' : 'Skip for now & go to Home'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
