import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { User } from '../types';
import { userService } from '../services/userService';
import { subscriptionService } from '../services/subscriptionService';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { isUserVerified } from '../utils/userUtils';
import { UserAvatar } from './UserAvatar';
import { FollowSnowman } from './ChristmasCelebration';

const TARGET_CARD_COUNT = 5;

let persistentPool: User[] = [];
let persistentCreators: User[] = [];
let persistentOwnerUid = '';
let persistentRefreshVersion = 0;

interface SuggestedCreatorsStripProps {
  refreshVersion?: number;
}

export const SuggestedCreatorsStrip: React.FC<SuggestedCreatorsStripProps> = ({
  refreshVersion = 0,
}) => {
  const { currentUser, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const currentUid = currentUser?.uid || '';
  const dismissedRef = useRef<Set<string>>(new Set());
  const [pool, setPool] = useState<User[]>(() => persistentPool);
  const [creators, setCreators] = useState<User[]>(() => {
    if (persistentOwnerUid === currentUid && persistentCreators.length > 0) {
      return persistentCreators;
    }
    return [];
  });
  const [loading, setLoading] = useState<boolean>(
    () => !(persistentOwnerUid === currentUid && persistentCreators.length > 0)
  );
  const [shuffling, setShuffling] = useState(false);
  const [subVersion, setSubVersion] = useState(0);
  const [pendingUids, setPendingUids] = useState<Record<string, boolean>>({});

  const pickFreshBatch = useCallback(
    (sourcePool: User[]) => {
      if (!sourcePool.length) {
        persistentCreators = [];
        setCreators([]);
        return;
      }

      // Prefer accounts the current user hasn't followed yet; fill any leftover slots from remaining pool
      const notFollowingPool = currentUid
        ? sourcePool.filter(
            (u) =>
              u.uid !== currentUid &&
              !dismissedRef.current.has(u.uid) &&
              !subscriptionService.isSubscribedSync(currentUid, u.uid, u.username)
          )
        : sourcePool.filter((u) => !dismissedRef.current.has(u.uid));

      let picked = userService.pickRandomSuggestedCreators(notFollowingPool, {
        currentUserUid: currentUid,
        excludeUids: dismissedRef.current,
        count: TARGET_CARD_COUNT,
      });

      if (picked.length < TARGET_CARD_COUNT) {
        const alreadyPicked = new Set<string>([
          ...dismissedRef.current,
          ...picked.map((u) => u.uid),
        ]);
        const fallback = userService.pickRandomSuggestedCreators(sourcePool, {
          currentUserUid: currentUid,
          excludeUids: alreadyPicked,
          count: TARGET_CARD_COUNT - picked.length,
        });
        picked = [...picked, ...fallback];
      }

      persistentOwnerUid = currentUid;
      persistentCreators = picked;
      setCreators(picked);
    },
    [currentUid]
  );

  // Sync subscription button states across components
  useEffect(() => {
    const onSubChanged = () => setSubVersion((v) => v + 1);
    window.addEventListener('socialindia:subscription_changed', onSubChanged);
    return () => window.removeEventListener('socialindia:subscription_changed', onSubChanged);
  }, []);

  // Load pool on mount or when account/refreshVersion changes
  useEffect(() => {
    let active = true;
    const isExternalRefresh = refreshVersion !== persistentRefreshVersion;
    const hasCachedForUser =
      persistentOwnerUid === currentUid && persistentCreators.length > 0;

    if (hasCachedForUser && !isExternalRefresh) {
      setLoading(false);
      return;
    }

    persistentRefreshVersion = refreshVersion;
    if (!hasCachedForUser) {
      setLoading(true);
    }

    userService
      .getSuggestedCreatorsPool(isExternalRefresh)
      .then((fetchedPool) => {
        if (!active) return;
        persistentPool = fetchedPool;
        setPool(fetchedPool);
        pickFreshBatch(fetchedPool);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUid, refreshVersion, pickFreshBatch]);

  const handleManualShuffle = async () => {
    if (shuffling) return;
    setShuffling(true);
    try {
      const source = pool.length > 0 ? pool : await userService.getSuggestedCreatorsPool(false);
      if (source.length > 0) {
        persistentPool = source;
        setPool(source);
        pickFreshBatch(source);
      }
    } finally {
      window.setTimeout(() => setShuffling(false), 220);
    }
  };

  const handleDismissCard = (uid: string) => {
    dismissedRef.current.add(uid);
    const currentIds = new Set<string>([
      ...dismissedRef.current,
      ...creators.map((c) => c.uid),
    ]);
    const replacement = userService.pickRandomSuggestedCreators(pool, {
      currentUserUid: currentUid,
      excludeUids: currentIds,
      count: 1,
    })[0];

    const next = replacement
      ? creators.map((c) => (c.uid === uid ? replacement : c))
      : creators.filter((c) => c.uid !== uid);
    persistentCreators = next;
    setCreators(next);
  };

  const handleFollowToggle = async (e: React.MouseEvent, creator: User) => {
    e.stopPropagation();
    e.preventDefault();
    if (!currentUid) {
      navigate('signin');
      return;
    }
    if (pendingUids[creator.uid]) return;

    setPendingUids((prev) => ({ ...prev, [creator.uid]: true }));
    try {
      const result = await subscriptionService.toggleSubscription(currentUid, creator.uid, {
        uid: creator.uid,
        username: creator.username,
        displayName: creator.displayName || creator.username,
        photoURL: creator.photoURL,
      });
      setSubVersion((v) => v + 1);
      addToast(
        result
          ? isHindi
            ? `${creator.displayName || creator.username} को फ़ॉलो किया`
            : `Following ${creator.displayName || creator.username}`
          : isHindi
            ? `${creator.displayName || creator.username} को अनफ़ॉलो किया`
            : `Unfollowed ${creator.displayName || creator.username}`,
        'info'
      );
    } catch {
      addToast(isHindi ? 'फ़ॉलो अपडेट नहीं हो सका।' : 'Could not update follow status.', 'error');
    } finally {
      setPendingUids((prev) => {
        const next = { ...prev };
        delete next[creator.uid];
        return next;
      });
    }
  };

  const handleOpenCreator = (creator: User) => {
    const slug = (creator.username || creator.uid || '').trim();
    if (slug) {
      navigate('creator', slug);
    }
  };

  if (!loading && creators.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={isHindi ? 'आपके लिए सुझाव' : 'Suggested for you'}
      className="space-y-2.5"
    >
      {/* Instagram-style Strip Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] md:text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
          {isHindi ? 'आपके लिए सुझाव' : 'Suggested for you'}
        </h2>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleManualShuffle()}
            aria-label={isHindi ? 'नए अकाउंट देखें' : 'Refresh suggestions'}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${shuffling ? 'animate-spin' : ''}`} />
            <span>{isHindi ? 'बदलें' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Mobile: Horizontal Swipeable Instagram Strip | Desktop: Clean 5-Card Row */}
      {loading && creators.length === 0 ? (
        <div
          data-no-scrollbar="true"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          className="flex gap-2.5 overflow-x-hidden md:grid md:grid-cols-5 md:gap-3.5 py-0.5"
        >
          {Array.from({ length: TARGET_CARD_COUNT }).map((_, i) => (
            <div
              key={i}
              className="w-[140px] sm:w-[152px] shrink-0 md:w-full md:shrink rounded-2xl bg-white dark:bg-[#16181f] border border-slate-200/80 dark:border-white/[0.08] p-3.5 flex flex-col items-center animate-pulse"
            >
              <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
              <div className="mt-3 h-3.5 w-20 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
              <div className="mt-1.5 h-2.5 w-14 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
              <div className="mt-3 h-8 w-full rounded-lg bg-[#dbe2ee] dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : (
        <div
          data-no-scrollbar="true"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory scrollbar-none no-scrollbar scroll-smooth md:grid md:grid-cols-5 md:gap-3.5 md:overflow-visible py-0.5"
        >
          {creators.map((creator) => {
            void subVersion;
            const isFollowing = currentUid
              ? subscriptionService.isSubscribedSync(currentUid, creator.uid, creator.username)
              : false;
            const isVerified = isUserVerified(creator);
            const displayName = (creator.displayName || creator.username || 'Creator').trim();
            const handle = creator.username ? `@${creator.username.replace(/^@/, '')}` : '';
            const isBusy = Boolean(pendingUids[creator.uid]);

            return (
              <div
                key={creator.uid}
                className="relative w-[140px] sm:w-[152px] shrink-0 snap-start md:w-full md:shrink rounded-2xl bg-white dark:bg-[#16181f] border border-slate-200/85 dark:border-white/[0.08] px-3 py-3.5 flex flex-col items-center text-center shadow-2xs hover:border-slate-300 dark:hover:border-white/20 transition-colors"
              >
                {/* Dismiss (x) button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDismissCard(creator.uid);
                  }}
                  aria-label={isHindi ? 'हटाएं' : 'Dismiss suggestion'}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* Avatar */}
                <button
                  type="button"
                  onClick={() => handleOpenCreator(creator)}
                  className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                  title={displayName}
                >
                  <UserAvatar
                    uid={creator.uid}
                    fallbackPhotoURL={creator.photoURL}
                    fallbackDisplayName={displayName}
                    size="lg"
                    className={`w-14 h-14 md:w-16 md:h-16 ${
                      isVerified
                        ? 'ring-2 ring-[#0095f6]/25 dark:ring-[#3ea6ff]/30'
                        : 'ring-1 ring-slate-200 dark:ring-white/10'
                    }`}
                  />
                </button>

                {/* Display Name + Blue Tick */}
                <button
                  type="button"
                  onClick={() => handleOpenCreator(creator)}
                  className="mt-2.5 w-full min-w-0 flex items-center justify-center gap-1 cursor-pointer group"
                >
                  <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {displayName}
                  </span>
                  {isVerified && (
                    <span
                      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-xs"
                      title={isHindi ? 'सत्यापित क्रिएटर' : 'Verified Creator'}
                      aria-label="Verified"
                    >
                      <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path
                          d="m5 12.5 4.2 4.2L19 7"
                          stroke="currentColor"
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  )}
                </button>

                {/* Handle / Subtitle */}
                <p className="mt-0.5 w-full text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">
                  {handle || (isHindi ? 'क्रिएटर' : 'Creator')}
                </p>

                {/* Follow / Following Button */}
                <div className="mt-3 w-full flex items-center gap-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => void handleFollowToggle(e, creator)}
                    className={`flex-1 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60 ${
                      isFollowing
                        ? 'bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.09] dark:hover:bg-white/[0.15] text-slate-800 dark:text-slate-100'
                        : 'bg-[#0095f6] hover:bg-[#0081d6] text-white shadow-xs'
                    }`}
                  >
                    {isFollowing
                      ? isHindi
                        ? 'फ़ॉलो किया'
                        : 'Following'
                      : isHindi
                        ? 'फ़ॉलो करें'
                        : 'Follow'}
                  </button>
                  <FollowSnowman className="w-6 h-7 -mr-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
