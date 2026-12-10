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

// Global in-memory cache initialized with localStorage
const profileCache: Record<string, { photoURL: string; displayName: string }> = {};

function getPersistedAvatar(uid: string): { photoURL: string; displayName: string } | null {
  if (!uid) return null;
  if (profileCache[uid]) return profileCache[uid];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(`si_av_${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        profileCache[uid] = parsed;
        return parsed;
      }
    }
  } catch (_) {}
  return null;
}

const avatarUidSubscribers = new Map<string, Set<(detail: { uid: string; photoURL: string; displayName: string }) => void>>();

export function updateUserAvatarCache(uid: string, photoURL: string, displayName: string = '') {
  if (!uid) return;
  const existing = getPersistedAvatar(uid);
  if (existing && existing.photoURL === photoURL && (existing.displayName === displayName || !displayName)) {
    return;
  }
  const nextEntry = {
    photoURL,
    displayName: displayName || existing?.displayName || '',
  };
  profileCache[uid] = nextEntry;
  try {
    if (typeof window !== 'undefined') {
      if (window.localStorage) {
        localStorage.setItem(`si_av_${uid}`, JSON.stringify(nextEntry));
      }
      const subs = avatarUidSubscribers.get(uid);
      if (subs) {
        const detail = { uid, ...nextEntry };
        subs.forEach((cb) => cb(detail));
      }
    }
  } catch (_) {}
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

  const resolveInitialPhoto = () => {
    if (isCurrentLoggedInUser) {
      if (matchedProfile && typeof matchedProfile.photoURL === 'string') {
        return matchedProfile.photoURL.trim();
      }
      if (fallbackPhotoURL && fallbackPhotoURL.trim()) return fallbackPhotoURL.trim();
      if (uid) {
        const u = userService.getCachedUserProfile(uid);
        if (u && typeof u.photoURL === 'string') return u.photoURL.trim();
        const persisted = getPersistedAvatar(uid);
        if (persisted?.photoURL) return persisted.photoURL;
      }
      return '';
    }
    if (fallbackPhotoURL && fallbackPhotoURL.trim()) return fallbackPhotoURL.trim();
    if (uid) {
      const u = userService.getCachedUserProfile(uid);
      if (u && typeof u.photoURL === 'string') return u.photoURL.trim();
      const persisted = getPersistedAvatar(uid);
      if (persisted?.photoURL) return persisted.photoURL;
    }
    return '';
  };

  const resolveInitialName = () => {
    if (isCurrentLoggedInUser && matchedProfile && (matchedProfile.displayName || matchedProfile.username)) {
      return matchedProfile.displayName || matchedProfile.username;
    }
    if (fallbackDisplayName && fallbackDisplayName.trim()) return fallbackDisplayName.trim();
    if (uid) {
      const u = userService.getCachedUserProfile(uid);
      if (u) return u.displayName || u.username;
      const persisted = getPersistedAvatar(uid);
      if (persisted?.displayName) return persisted.displayName;
    }
    return '';
  };

  const initialPhoto = resolveInitialPhoto();
  const initialName = resolveInitialName();

  const [liveState, setLiveState] = useState<{
    ownerKey: string;
    photoURL: string;
    displayName: string;
  }>(() => ({
    ownerKey: resolvedOwnerKey,
    photoURL: initialPhoto,
    displayName: initialName,
  }));

  const [imgError, setImgError] = useState(false);
  // Default to true if we already have a photo URL, eliminating avatar flicker/delay!
  const [isImgLoaded, setIsImgLoaded] = useState<boolean>(() => Boolean(initialPhoto));

  // Only read liveState when it belongs to this exact resolvedOwnerKey
  const scopedLivePhoto = liveState.ownerKey === resolvedOwnerKey ? liveState.photoURL : initialPhoto;
  const scopedLiveDisplayName = liveState.ownerKey === resolvedOwnerKey ? liveState.displayName : initialName;

  // Pre-seed cache if valid fallback photo is passed
  useEffect(() => {
    if (uid && fallbackPhotoURL && fallbackPhotoURL.trim()) {
      updateUserAvatarCache(uid, fallbackPhotoURL.trim(), fallbackDisplayName || '');
    }
  }, [uid, fallbackPhotoURL, fallbackDisplayName]);

  // Synchronize when current user profile updates (strictly matching active uid)
  useEffect(() => {
    if (isCurrentLoggedInUser && matchedProfile) {
      const cleanPhoto = (matchedProfile.photoURL || '').trim();
      const cleanName = (matchedProfile.displayName || matchedProfile.username || '').trim();
      setLiveState({
        ownerKey: resolvedOwnerKey,
        photoURL: cleanPhoto,
        displayName: cleanName,
      });
      setImgError(false);
      setIsImgLoaded(Boolean(cleanPhoto));
      if (matchedProfile.uid && cleanPhoto) {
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
    const nextPhoto = resolveInitialPhoto();
    const nextName = resolveInitialName();
    setLiveState({
      ownerKey: resolvedOwnerKey,
      photoURL: nextPhoto,
      displayName: nextName,
    });
    setImgError(false);
    setIsImgLoaded(Boolean(nextPhoto));
  }, [resolvedOwnerKey, uid, fallbackPhotoURL, fallbackDisplayName, isCurrentLoggedInUser]);

  // Listen for scoped user avatar updates (only notifies instances with matching uid)
  useEffect(() => {
    if (!uid) return;
    const handleAvatarUpdate = (detail: { uid: string; photoURL: string; displayName: string }) => {
      if (detail && detail.uid === uid) {
        setLiveState((prev) => ({
          ownerKey: resolvedOwnerKey,
          photoURL: typeof detail.photoURL === 'string' ? detail.photoURL : (prev.ownerKey === resolvedOwnerKey ? prev.photoURL : ''),
          displayName: detail.displayName || (prev.ownerKey === resolvedOwnerKey ? prev.displayName : ''),
        }));
        if (detail.photoURL) {
          setImgError(false);
          setIsImgLoaded(true);
        }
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

  // Background fetch for remote profiles only if no photo or name is available
  useEffect(() => {
    if (isCurrentLoggedInUser) return;
    let active = true;

    if (uid) {
      const cachedProfile = userService.getCachedUserProfile(uid);
      const cachedHasExplicitPhoto = Boolean(cachedProfile && typeof cachedProfile.photoURL === 'string');
      const persisted = getPersistedAvatar(uid);

      if (!fallbackPhotoURL && !cachedHasExplicitPhoto && persisted?.photoURL) {
        setLiveState((prev) => ({
          ownerKey: resolvedOwnerKey,
          photoURL: persisted.photoURL,
          displayName: prev.ownerKey === resolvedOwnerKey && prev.displayName ? prev.displayName : (persisted.displayName || ''),
        }));
        setImgError(false);
        setIsImgLoaded(true);
      }
      if (!fallbackDisplayName && persisted?.displayName) {
        setLiveState((prev) => ({
          ownerKey: resolvedOwnerKey,
          photoURL: prev.ownerKey === resolvedOwnerKey ? prev.photoURL : initialPhoto,
          displayName: persisted.displayName,
        }));
      }

      // Fetch from Firestore once per session if not already cached in userService memory cache
      if (!fallbackPhotoURL && !cachedHasExplicitPhoto) {
        userService.getUserProfile(uid).then(profile => {
          if (!active || !profile) return;
          const cleanPhoto = (profile.photoURL || '').trim();
          const cleanName = profile.displayName || profile.username || '';
          updateUserAvatarCache(uid, cleanPhoto, cleanName);
          setLiveState({
            ownerKey: resolvedOwnerKey,
            photoURL: cleanPhoto,
            displayName: cleanName,
          });
          setImgError(false);
          setIsImgLoaded(Boolean(cleanPhoto));
        }).catch(() => {});
      }
    } else if (fallbackDisplayName && !fallbackPhotoURL) {
      userService.getUserByUsername(fallbackDisplayName).then(uProfile => {
        if (!active || !uProfile) return;
        const cleanPhoto = (uProfile.photoURL || '').trim();
        const cleanName = uProfile.displayName || uProfile.username || '';
        if (cleanPhoto && uProfile.uid) {
          updateUserAvatarCache(uProfile.uid, cleanPhoto, cleanName);
        }
        setLiveState((prev) => ({
          ownerKey: resolvedOwnerKey,
          photoURL: cleanPhoto || (prev.ownerKey === resolvedOwnerKey ? prev.photoURL : ''),
          displayName: cleanName || (prev.ownerKey === resolvedOwnerKey ? prev.displayName : ''),
        }));
        if (cleanPhoto) {
          setImgError(false);
          setIsImgLoaded(true);
        }
      }).catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [uid, resolvedOwnerKey, fallbackDisplayName, fallbackPhotoURL, isCurrentLoggedInUser]);

  // Compute final effective photo & name
  const effectivePhoto = useMemo(() => {
    if (isCurrentLoggedInUser) {
      if (matchedProfile && typeof matchedProfile.photoURL === 'string') {
        return matchedProfile.photoURL.trim();
      }
      return (scopedLivePhoto || fallbackPhotoURL || '').trim();
    }
    const cachedUser = uid ? userService.getCachedUserProfile(uid) : null;
    if (fallbackPhotoURL && fallbackPhotoURL.trim()) {
      return fallbackPhotoURL.trim();
    }
    if (cachedUser && typeof cachedUser.photoURL === 'string') {
      return (scopedLivePhoto || cachedUser.photoURL).trim();
    }
    const raw =
      scopedLivePhoto ||
      (uid ? (profileCache[uid]?.photoURL || getPersistedAvatar(uid)?.photoURL || '') : '') ||
      '';

    return raw.trim();
  }, [isCurrentLoggedInUser, matchedProfile?.photoURL, scopedLivePhoto, uid, fallbackPhotoURL]);

  const effectiveDisplayName = useMemo(() => {
    return (
      (isCurrentLoggedInUser && matchedProfile && (matchedProfile.displayName || matchedProfile.username)
        ? (matchedProfile.displayName || matchedProfile.username)
        : '') ||
      scopedLiveDisplayName ||
      fallbackDisplayName ||
      'User'
    ).trim();
  }, [isCurrentLoggedInUser, matchedProfile?.displayName, matchedProfile?.username, scopedLiveDisplayName, fallbackDisplayName]);

  // Check image readiness upon source changes
  useEffect(() => {
    setImgError(false);
    if (!effectivePhoto) {
      setIsImgLoaded(false);
      return;
    }
    // Check if the image element is already cached and loaded
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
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
      style={{
        backgroundColor: solidColor,
        color: '#ffffff'
      }}
      className={`relative ${sizeStyle} !rounded-full overflow-hidden flex items-center justify-center font-medium shrink-0 select-none shadow-xs transition-transform ${
        onClick ? 'cursor-pointer hover:opacity-95 active:scale-95' : ''
      } ${className}`}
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
          {/* Default Fallback: Single Letter or Silhouette */}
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
                setIsImgLoaded(true);
                setImgError(false);
              }}
              onError={() => {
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
