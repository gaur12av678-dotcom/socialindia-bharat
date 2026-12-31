import React, { useState, useEffect, useRef, useMemo } from 'react';
import { userService } from '../services/userService';
import { useApp } from '../context/AppContext';

export interface UserAvatarProps {
  uid?: string;
  fallbackPhotoURL?: string;
  fallbackDisplayName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}

// SocialIndia solid color palette for letter avatars
export const SI_AVATAR_COLORS = [
  '#c5221f', // Crimson Red
  '#e37400', // Deep Orange
  '#b06000', // Amber / Ochre
  '#137333', // Forest Green
  '#007b83', // Deep Teal
  '#00897b', // Teal Green
  '#1a73e8', // Brand Blue
  '#3949ab', // Indigo
  '#7b1fa2', // Purple
  '#c2185b', // Pink / Rose
  '#5f6368', // Slate Neutral Grey
];

export function getAvatarColor(str: string): string {
  if (!str) return '#5f6368';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % SI_AVATAR_COLORS.length;
  return SI_AVATAR_COLORS[index];
}

// Single uppercase letter avatar
export function getUserInitial(name: string): string {
  if (!name) return '';
  const clean = name.replace(/^@/, '').trim();
  if (!clean) return '';
  const match = clean.match(/[a-zA-Z0-9\u0900-\u097F]/);
  return (match ? match[0] : clean[0]).toUpperCase();
}

// Versioned authoritative avatar cache (v2 purges legacy entries poisoned by stale video/comment fallbacks)
const AVATAR_CACHE_PREFIX = 'si_av_v2_';
const LEGACY_AVATAR_CACHE_PREFIX = 'si_av_';
const profileCache: Record<string, { photoURL: string; displayName: string; resolved: boolean }> = {};
// Track URLs already decoded in this browser session so cached current avatars paint without skeleton flash
const loadedImageUrls = new Set<string>();

function getPersistedAvatar(uid: string): { photoURL: string; displayName: string; resolved: boolean } | null {
  if (!uid) return null;
  if (profileCache[uid]) return profileCache[uid];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Remove legacy poisoned cache entry if present
      if (localStorage.getItem(`${LEGACY_AVATAR_CACHE_PREFIX}${uid}`) !== null) {
        localStorage.removeItem(`${LEGACY_AVATAR_CACHE_PREFIX}${uid}`);
      }
      const raw = localStorage.getItem(`${AVATAR_CACHE_PREFIX}${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.photoURL === 'string') {
          const entry = {
            photoURL: parsed.photoURL.trim(),
            displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
            resolved: true,
          };
          profileCache[uid] = entry;
          return entry;
        }
      }
    }
  } catch (_) {}
  return null;
}

const avatarUidSubscribers = new Map<string, Set<(detail: { uid: string; photoURL: string; displayName: string }) => void>>();

/**
 * Update the authoritative avatar cache for a user.
 * Call ONLY from authoritative profile sources (live Firestore user docs or profile edits),
 * never from potentially stale video/comment/notification snapshots.
 */
export function updateUserAvatarCache(uid: string, photoURL: string, displayName: string = '') {
  if (!uid) return;
  const cleanPhoto = typeof photoURL === 'string' ? photoURL.trim() : '';
  const existing = getPersistedAvatar(uid);
  if (existing && existing.resolved && existing.photoURL === cleanPhoto && (existing.displayName === displayName || !displayName)) {
    return;
  }
  const nextEntry = {
    photoURL: cleanPhoto,
    displayName: displayName || existing?.displayName || '',
    resolved: true,
  };
  profileCache[uid] = nextEntry;
  try {
    if (typeof window !== 'undefined') {
      if (window.localStorage) {
        localStorage.removeItem(`${LEGACY_AVATAR_CACHE_PREFIX}${uid}`);
        localStorage.setItem(`${AVATAR_CACHE_PREFIX}${uid}`, JSON.stringify(nextEntry));
      }
      const subs = avatarUidSubscribers.get(uid);
      if (subs) {
        const detail = { uid, photoURL: cleanPhoto, displayName: nextEntry.displayName };
        subs.forEach((cb) => cb(detail));
      }
    }
  } catch (_) {}
}

function getAuthoritativeCachedPhoto(uid: string): { hasValue: boolean; photoURL: string; displayName: string } {
  if (!uid) return { hasValue: false, photoURL: '', displayName: '' };
  if (userService.hasFullUserProfile(uid)) {
    const full = userService.getCachedUserProfile(uid);
    if (full && typeof full.photoURL === 'string') {
      return {
        hasValue: true,
        photoURL: full.photoURL.trim(),
        displayName: (full.displayName || full.username || '').trim(),
      };
    }
  }
  const persisted = getPersistedAvatar(uid);
  if (persisted?.resolved) {
    return {
      hasValue: true,
      photoURL: persisted.photoURL,
      displayName: persisted.displayName,
    };
  }
  return { hasValue: false, photoURL: '', displayName: '' };
}

const UserAvatarBase: React.FC<UserAvatarProps> = ({
  uid,
  fallbackPhotoURL = '',
  fallbackDisplayName = '',
  size = 'md',
  className = '',
  onClick
}) => {
  const { currentUser, currentUserProfile } = useApp();
  const imgRef = useRef<HTMLImageElement>(null);

  // Check if this avatar belongs to current logged in user
  const currentUsernameLower = (currentUserProfile?.username || '').trim().toLowerCase();
  const currentDisplayNameLower = (currentUserProfile?.displayName || '').trim().toLowerCase();
  const fallbackNameLower = (fallbackDisplayName || '').trim().toLowerCase();
  const uidLower = (uid || '').trim().toLowerCase();

  const activeLoggedUid = currentUser?.uid || currentUserProfile?.uid;
  const isCurrentLoggedInUser = Boolean(
    (uid && activeLoggedUid && activeLoggedUid === uid) ||
    (!uid && (
      (fallbackNameLower && currentUsernameLower && currentUsernameLower === fallbackNameLower) ||
      (fallbackNameLower && currentDisplayNameLower && currentDisplayNameLower === fallbackNameLower)
    )) ||
    (uidLower && currentUsernameLower && currentUsernameLower === uidLower)
  );

  const resolvedOwnerKey = uid || (fallbackDisplayName ? `name:${fallbackDisplayName.trim().toLowerCase()}` : 'anon');

  // Guarded access to currentUserProfile: ONLY use it when it strictly belongs to this UserAvatar's uid/target
  const profileMatchesTarget = Boolean(
    currentUserProfile && (
      (uid && currentUserProfile.uid === uid) ||
      (!uid && isCurrentLoggedInUser) ||
      (uidLower && currentUsernameLower && currentUsernameLower === uidLower)
    )
  );
  const matchedProfile = profileMatchesTarget ? currentUserProfile : null;

  const resolveInitialState = () => {
    if (isCurrentLoggedInUser) {
      if (matchedProfile && typeof matchedProfile.photoURL === 'string') {
        return {
          photoURL: matchedProfile.photoURL.trim(),
          displayName: (matchedProfile.displayName || matchedProfile.username || fallbackDisplayName || '').trim(),
          resolved: true,
        };
      }
      if (uid) {
        const authCached = getAuthoritativeCachedPhoto(uid);
        if (authCached.hasValue) {
          return {
            photoURL: authCached.photoURL,
            displayName: authCached.displayName || fallbackDisplayName.trim(),
            resolved: true,
          };
        }
      }
      return {
        photoURL: fallbackPhotoURL.trim(),
        displayName: fallbackDisplayName.trim(),
        resolved: Boolean(matchedProfile),
      };
    }

    if (uid) {
      const authCached = getAuthoritativeCachedPhoto(uid);
      if (authCached.hasValue) {
        return {
          photoURL: authCached.photoURL,
          displayName: authCached.displayName || fallbackDisplayName.trim(),
          resolved: true,
        };
      }
      if (fallbackPhotoURL && fallbackPhotoURL.trim()) {
        return {
          photoURL: fallbackPhotoURL.trim(),
          displayName: fallbackDisplayName.trim(),
          resolved: false,
        };
      }
      return {
        photoURL: '',
        displayName: fallbackDisplayName.trim(),
        resolved: false,
      };
    }

    return {
      photoURL: fallbackPhotoURL.trim(),
      displayName: fallbackDisplayName.trim(),
      resolved: Boolean(fallbackPhotoURL.trim() || !fallbackDisplayName.trim()),
    };
  };

  const initialState = resolveInitialState();

  const [liveState, setLiveState] = useState<{
    ownerKey: string;
    photoURL: string;
    displayName: string;
    resolved: boolean;
  }>(() => ({
    ownerKey: resolvedOwnerKey,
    photoURL: initialState.photoURL,
    displayName: initialState.displayName,
    resolved: initialState.resolved,
  }));

  const [imgError, setImgError] = useState(false);

  // Only read liveState when it belongs to this exact resolvedOwnerKey
  const scopedLiveState = liveState.ownerKey === resolvedOwnerKey
    ? liveState
    : { ownerKey: resolvedOwnerKey, ...initialState };

  // Synchronize when current user profile updates (strictly matching active uid)
  useEffect(() => {
    if (isCurrentLoggedInUser && matchedProfile) {
      const cleanPhoto = (matchedProfile.photoURL || '').trim();
      const cleanName = (matchedProfile.displayName || matchedProfile.username || '').trim();
      setLiveState({
        ownerKey: resolvedOwnerKey,
        photoURL: cleanPhoto,
        displayName: cleanName,
        resolved: true,
      });
      setImgError(false);
      if (matchedProfile.uid) {
        updateUserAvatarCache(matchedProfile.uid, cleanPhoto, cleanName);
      }
    }
  }, [
    isCurrentLoggedInUser,
    resolvedOwnerKey,
    matchedProfile?.uid,
    matchedProfile?.photoURL,
    matchedProfile?.displayName,
    matchedProfile?.username,
  ]);

  // Reset and synchronize whenever uid or fallback props change so another user's avatar never leaks through
  useEffect(() => {
    const next = resolveInitialState();
    setLiveState({
      ownerKey: resolvedOwnerKey,
      photoURL: next.photoURL,
      displayName: next.displayName,
      resolved: next.resolved,
    });
    setImgError(false);
  }, [resolvedOwnerKey, uid, fallbackPhotoURL, fallbackDisplayName, isCurrentLoggedInUser]);

  // Listen for scoped authoritative user avatar updates (only notifies instances with matching uid)
  useEffect(() => {
    if (!uid) return;
    const handleAvatarUpdate = (detail: { uid: string; photoURL: string; displayName: string }) => {
      if (detail && detail.uid === uid) {
        setLiveState((prev) => ({
          ownerKey: resolvedOwnerKey,
          photoURL: typeof detail.photoURL === 'string' ? detail.photoURL : (prev.ownerKey === resolvedOwnerKey ? prev.photoURL : ''),
          displayName: detail.displayName || (prev.ownerKey === resolvedOwnerKey ? prev.displayName : ''),
          resolved: true,
        }));
        setImgError(false);
      }
    };

    let subs = avatarUidSubscribers.get(uid);
    if (!subs) {
      subs = new Set();
      avatarUidSubscribers.set(uid, subs);
    }
    subs.add(handleAvatarUpdate);
    return () => {
      const currentSubs = avatarUidSubscribers.get(uid);
      if (currentSubs) {
        currentSubs.delete(handleAvatarUpdate);
        if (currentSubs.size === 0) {
          avatarUidSubscribers.delete(uid);
        }
      }
    };
  }, [uid, resolvedOwnerKey]);

  // Fetch authoritative remote profile whenever we don't yet have a verified full profile
  // (self-heals stale fallbackPhotoURL from old videos/comments across the entire platform)
  useEffect(() => {
    if (isCurrentLoggedInUser) return;
    let active = true;

    if (uid) {
      const hasFull = userService.hasFullUserProfile(uid);
      if (hasFull) {
        const full = userService.getCachedUserProfile(uid);
        if (full && active) {
          const cleanPhoto = (full.photoURL || '').trim();
          const cleanName = (full.displayName || full.username || '').trim();
          updateUserAvatarCache(uid, cleanPhoto, cleanName);
          setLiveState({
            ownerKey: resolvedOwnerKey,
            photoURL: cleanPhoto,
            displayName: cleanName,
            resolved: true,
          });
          setImgError(false);
        }
      } else {
        userService.getUserProfile(uid).then(profile => {
          if (!active) return;
          if (!profile) {
            setLiveState(prev => ({
              ownerKey: resolvedOwnerKey,
              photoURL: prev.ownerKey === resolvedOwnerKey ? prev.photoURL : fallbackPhotoURL.trim(),
              displayName: prev.ownerKey === resolvedOwnerKey ? prev.displayName : fallbackDisplayName.trim(),
              resolved: true,
            }));
            return;
          }
          const cleanPhoto = (profile.photoURL || '').trim();
          const cleanName = (profile.displayName || profile.username || '').trim();
          updateUserAvatarCache(uid, cleanPhoto, cleanName);
          setLiveState({
            ownerKey: resolvedOwnerKey,
            photoURL: cleanPhoto,
            displayName: cleanName,
            resolved: true,
          });
          setImgError(false);
        }).catch(() => {
          if (!active) return;
          setLiveState(prev => ({
            ownerKey: resolvedOwnerKey,
            photoURL: prev.ownerKey === resolvedOwnerKey ? prev.photoURL : fallbackPhotoURL.trim(),
            displayName: prev.ownerKey === resolvedOwnerKey ? prev.displayName : fallbackDisplayName.trim(),
            resolved: true,
          }));
        });
      }
    } else if (fallbackDisplayName && !fallbackPhotoURL) {
      userService.getUserByUsername(fallbackDisplayName).then(uProfile => {
        if (!active) return;
        if (!uProfile) {
          setLiveState(prev => ({
            ownerKey: resolvedOwnerKey,
            photoURL: prev.ownerKey === resolvedOwnerKey ? prev.photoURL : '',
            displayName: prev.ownerKey === resolvedOwnerKey ? prev.displayName : fallbackDisplayName.trim(),
            resolved: true,
          }));
          return;
        }
        const cleanPhoto = (uProfile.photoURL || '').trim();
        const cleanName = (uProfile.displayName || uProfile.username || '').trim();
        if (uProfile.uid) {
          updateUserAvatarCache(uProfile.uid, cleanPhoto, cleanName);
        }
        setLiveState({
          ownerKey: resolvedOwnerKey,
          photoURL: cleanPhoto,
          displayName: cleanName || fallbackDisplayName.trim(),
          resolved: true,
        });
        setImgError(false);
      }).catch(() => {
        if (!active) return;
        setLiveState(prev => ({
          ownerKey: resolvedOwnerKey,
          photoURL: prev.ownerKey === resolvedOwnerKey ? prev.photoURL : '',
          displayName: prev.ownerKey === resolvedOwnerKey ? prev.displayName : fallbackDisplayName.trim(),
          resolved: true,
        }));
      });
    }

    return () => {
      active = false;
    };
  }, [uid, resolvedOwnerKey, fallbackDisplayName, fallbackPhotoURL, isCurrentLoggedInUser]);

  // Compute final effective photo (authoritative full profile ALWAYS wins over stale fallbackPhotoURL)
  const effectivePhoto = useMemo(() => {
    if (isCurrentLoggedInUser) {
      if (matchedProfile && typeof matchedProfile.photoURL === 'string') {
        return matchedProfile.photoURL.trim();
      }
      if (uid) {
        const authCached = getAuthoritativeCachedPhoto(uid);
        if (authCached.hasValue) return authCached.photoURL;
      }
      return (scopedLiveState.photoURL || fallbackPhotoURL || '').trim();
    }

    if (uid) {
      if (scopedLiveState.resolved) {
        return (scopedLiveState.photoURL || '').trim();
      }
      const authCached = getAuthoritativeCachedPhoto(uid);
      if (authCached.hasValue) {
        return authCached.photoURL;
      }
      return (scopedLiveState.photoURL || fallbackPhotoURL || '').trim();
    }

    return (scopedLiveState.photoURL || fallbackPhotoURL || '').trim();
  }, [isCurrentLoggedInUser, matchedProfile?.photoURL, scopedLiveState.photoURL, scopedLiveState.resolved, uid, fallbackPhotoURL]);

  const effectiveDisplayName = useMemo(() => {
    return (
      (isCurrentLoggedInUser && matchedProfile && (matchedProfile.displayName || matchedProfile.username)
        ? (matchedProfile.displayName || matchedProfile.username)
        : '') ||
      scopedLiveState.displayName ||
      fallbackDisplayName ||
      'User'
    ).trim();
  }, [isCurrentLoggedInUser, matchedProfile?.displayName, matchedProfile?.username, scopedLiveState.displayName, fallbackDisplayName]);

  const [isImgLoaded, setIsImgLoaded] = useState<boolean>(() => Boolean(effectivePhoto && loadedImageUrls.has(effectivePhoto)));

  // Check image readiness upon source changes
  useEffect(() => {
    setImgError(false);
    if (!effectivePhoto) {
      setIsImgLoaded(false);
      return;
    }
    if (loadedImageUrls.has(effectivePhoto)) {
      setIsImgLoaded(true);
      return;
    }
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      loadedImageUrls.add(effectivePhoto);
      setIsImgLoaded(true);
    } else {
      setIsImgLoaded(false);
    }
  }, [effectivePhoto, resolvedOwnerKey]);

  const isSocialIndiaBrandAvatar = useMemo(() => {
    const photo = effectivePhoto.toLowerCase();
    const name = effectiveDisplayName.toLowerCase();
    const isBrandPath =
      photo === '/socialindia-icon.png' ||
      photo === '/icon-192.png' ||
      photo === '/icon-512.png' ||
      photo === '/favicon.svg' ||
      photo === '/logo.svg' ||
      photo.endsWith('/socialindia-icon.png');
    const isTeamNameWithoutCustomPhoto =
      !effectivePhoto &&
      (name === 'team socialindia' || name === 'socialindia system' || uidLower === 'system' || uidLower === 'team_socialindia');
    return isBrandPath || isTeamNameWithoutCustomPhoto;
  }, [effectivePhoto, effectiveDisplayName, uidLower]);

  const hasPhoto = Boolean(effectivePhoto && !imgError && !isSocialIndiaBrandAvatar);
  const showSkeleton = !isSocialIndiaBrandAvatar && (
    (hasPhoto && !isImgLoaded) ||
    (!hasPhoto && !imgError && !scopedLiveState.resolved && Boolean(uid || (fallbackDisplayName && !fallbackPhotoURL)))
  );
  const showInitialFallback = !isSocialIndiaBrandAvatar && !hasPhoto && !showSkeleton;
  const initial = getUserInitial(effectiveDisplayName);
  const solidColor = isSocialIndiaBrandAvatar ? '#235DE5' : getAvatarColor(effectiveDisplayName || uid || 'User');

  // Sizing maps
  const getSizeStyles = () => {
    switch (size) {
      case 'xs':
        return 'w-6 h-6 min-w-[24px] min-h-[24px] text-[11px]';
      case 'sm':
        return 'w-9 h-9 min-w-[36px] min-h-[36px] text-sm';
      case 'lg':
        return 'w-12 h-12 min-w-[48px] min-h-[48px] text-lg';
      case 'xl':
        return 'w-16 h-16 min-w-[64px] min-h-[64px] text-2xl';
      case 'md':
      default:
        return 'w-10 h-10 min-w-[40px] min-h-[40px] text-base';
    }
  };

  const sizeStyle = getSizeStyles();

  return (
    <div
      onClick={onClick}
      style={
        showInitialFallback || isSocialIndiaBrandAvatar
          ? { backgroundColor: solidColor, color: '#ffffff' }
          : undefined
      }
      className={`relative ${sizeStyle} !rounded-full overflow-hidden flex items-center justify-center font-medium shrink-0 select-none shadow-xs transition-transform ${
        !showInitialFallback && !isSocialIndiaBrandAvatar ? 'bg-slate-200/80 dark:bg-white/[0.08]' : ''
      } ${onClick ? 'cursor-pointer hover:opacity-95 active:scale-95' : ''} ${className}`}
    >
      {isSocialIndiaBrandAvatar ? (
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full"
          role="img"
          aria-label="SocialIndia"
        >
          <rect width="100" height="100" fill="#235DE5" />
          <path
            d="M 38.5 33 C 38.5 30.3 41.4 28.7 43.7 30.1 L 69.2 46.8 C 71.2 48.1 71.2 51.1 69.2 52.4 L 43.7 69.1 C 41.4 70.5 38.5 68.9 38.5 66.2 Z"
            fill="#ffffff"
          />
        </svg>
      ) : (
        <>
          {/* Clean neutral skeleton while profile or image is loading (never flashes a colored/stale circle) */}
          {showSkeleton && (
            <div
              className="absolute inset-0 !rounded-full bg-slate-200 dark:bg-white/[0.1] animate-pulse"
              aria-hidden="true"
            />
          )}

          {/* Initial Fallback: shown ONLY when resolved with no photo or image load error */}
          {showInitialFallback && (
            <div className="w-full h-full flex items-center justify-center font-semibold text-white leading-none select-none tracking-normal !rounded-full">
              {initial ? (
                <span className="uppercase transform translate-y-[-0.5px]">{initial}</span>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-[60%] h-[60%] fill-current text-white/95"
                  aria-hidden="true"
                >
                  <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                </svg>
              )}
            </div>
          )}

          {/* Real Image Layer */}
          {hasPhoto && (
            <img
              key={`${resolvedOwnerKey}:${effectivePhoto}`}
              ref={imgRef}
              src={effectivePhoto}
              alt={effectiveDisplayName}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => {
                loadedImageUrls.add(effectivePhoto);
                setIsImgLoaded(true);
                setImgError(false);
              }}
              onError={() => {
                loadedImageUrls.delete(effectivePhoto);
                setImgError(true);
                setIsImgLoaded(false);
              }}
              className={`absolute inset-0 w-full h-full object-cover !rounded-full pointer-events-none transition-opacity duration-150 ${
                isImgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </>
      )}
    </div>
  );
};

export const UserAvatar = React.memo(UserAvatarBase);
