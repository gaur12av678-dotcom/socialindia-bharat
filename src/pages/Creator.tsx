import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { userService } from '../services/userService';
import { videoService } from '../services/videoService';
import { subscriptionService } from '../services/subscriptionService';
import { playlistService } from '../services/playlistService';
import { reportService } from '../services/reportService';
import { blockService } from '../services/blockService';
import { postService } from '../services/postService';
import { User, Video, Playlist, ReportCategory, CommunityPost } from '../types';
import { VideoGrid } from '../components/VideoGrid';
import { PostCard } from '../components/community/PostCard';
import { CreatePostBox } from '../components/community/CreatePostBox';
import { getInitials, formatSubscribers, formatViews, formatTimeAgo, formatDuration, prewarmVideoPlayback } from '../utils/videoUtils';
import { compressBanner, compressAvatar } from '../utils/imageUtils';
import { UserAvatar, updateUserAvatarCache } from '../components/UserAvatar';
import { openShareModal } from '../components/ShareModal';
import { FollowSnowman } from '../components/ChristmasCelebration';
import { useTranslation } from '../i18n';
import { isUserVerified } from '../utils/userUtils';
import {
  SITE_URL,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  applySeoMetadata,
  truncateSeoDescription,
} from '../utils/seo';
import { 
  Home as HomeIcon,
  Video as VideoIcon, 
  Film, 
  Zap, 
  Info, 
  UserX, 
  Camera, 
  Settings as SettingsIcon, 
  Bookmark, 
  MessageSquare, 
  ArrowLeft,
  Upload,
  Check,
  X,
  Flag,
  Share2,
  Loader2,
  Play,
  Plus,
  Lock,
  Globe,
  CheckCircle2,
  Trash2,
  Pencil,
  ExternalLink
} from 'lucide-react';
import bannerSkylineImg from '../assets/images/studio_hero_skyline_panoramic_1791388043999.jpg';
import bannerMonumentsImg from '../assets/images/pro_hero_monuments_1791372133427.jpg';
import bannerGateImg from '../assets/images/pro_card_neon_gate_1791372151057.jpg';

const BANNER_PRESETS = [
  { name: 'Bharat Skyline', url: bannerSkylineImg },
  { name: 'Heritage Monuments', url: bannerMonumentsImg },
  { name: 'India Gate Night', url: bannerGateImg },
];

const COUNTRY_FLAGS: Record<string, string> = {
  'India': '🇮🇳',
  'United States': '🇺🇸',
  'United States of America': '🇺🇸',
  'USA': '🇺🇸',
  'United Kingdom': '🇬🇧',
  'UK': '🇬🇧',
  'Canada': '🇨🇦',
  'Australia': '🇦🇺',
  'United Arab Emirates': '🇦🇪',
  'UAE': '🇦🇪',
  'Singapore': '🇸🇬',
  'Germany': '🇩🇪',
  'France': '🇫🇷',
  'Japan': '🇯🇵',
  'Brazil': '🇧🇷',
  'Nepal': '🇳🇵',
  'Bangladesh': '🇧🇩',
  'Saudi Arabia': '🇸🇦',
  'South Africa': '🇿🇦',
  'Indonesia': '🇮🇩',
  'Malaysia': '🇲🇾',
  'Pakistan': '🇵🇰',
  'Sri Lanka': '🇱🇰',
  'Russia': '🇷🇺',
  'New Zealand': '🇳🇿',
  'Netherlands': '🇳🇱',
  'Italy': '🇮🇹',
  'Spain': '🇪🇸'
};

const formatCountryDisplay = (raw?: string, isHindi = false) => {
  if (!raw || !raw.trim()) return isHindi ? 'चयनित नहीं' : 'Not selected';
  const c = raw.trim();
  const clean = c.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim();
  if (!clean || clean.toLowerCase() === 'not selected' || clean === 'चयनित नहीं') {
    return isHindi ? 'चयनित नहीं' : 'Not selected';
  }
  if (/[\uD83C-\uDBFF\uDC00-\uDFFF]/.test(c)) return c;
  const flag = COUNTRY_FLAGS[clean] || COUNTRY_FLAGS[Object.keys(COUNTRY_FLAGS).find(k => k.toLowerCase() === clean.toLowerCase()) || ''] || '';
  return flag ? `${clean} ${flag}` : clean;
};

const persistentChannelCache = new Map<string, {
  creator: User;
  videos: Video[];
  shorts: Video[];
  playlists: Playlist[];
  posts: CommunityPost[];
}>();

export const CreatorProfile: React.FC = () => {
  const { route, navigate } = useRouter();
  const { currentUser, currentUserProfile, addToast, loading: appLoading, refreshProfile, updateUserProfileState } = useApp();
  const { t, isHindi, formatViews: formatLocalizedViews, formatTime } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';
  
  // Resolve target username safely (remove leading @ and fallback to current logged-in profile if empty)
  const rawParam = route.param;
  const currentUsername = currentUserProfile?.username 
    ? String(currentUserProfile.username).trim() 
    : (currentUser?.email ? currentUser.email.split('@')[0] : (currentUser?.uid || ''));
  const currentUsernameLower = currentUsername.toLowerCase();

  const targetUsername = (rawParam || currentUsername || '')
    .replace(/^@/, '')
    .trim()
    .toLowerCase();

  const channelCacheKey = targetUsername || rawParam || activeUid || '';
  const cachedChannelSnapshot = channelCacheKey ? persistentChannelCache.get(channelCacheKey) : undefined;
  const initialChannelSnapshot = cachedChannelSnapshot && (
    cachedChannelSnapshot.creator.uid === activeUid ||
    [...cachedChannelSnapshot.videos, ...cachedChannelSnapshot.shorts].every(video => video.visibility === 'public')
  ) ? cachedChannelSnapshot : undefined;

  const [creator, setCreator] = useState<User | null>(() => {
    if (initialChannelSnapshot?.creator) return initialChannelSnapshot.creator;
    if (currentUserProfile) {
      const matchesUsername = Boolean(currentUsernameLower && targetUsername && currentUsernameLower === targetUsername);
      const matchesUid = Boolean(rawParam && currentUserProfile.uid === rawParam);
      if (matchesUsername || matchesUid || (!rawParam && !targetUsername)) {
        return currentUserProfile;
      }
    }
    if (targetUsername) {
      const cachedByUsername = userService.getCachedUserByUsername(targetUsername);
      if (cachedByUsername) return cachedByUsername;
    }
    if (rawParam) {
      const cachedByUid = userService.getCachedUserProfile(rawParam);
      if (cachedByUid) return cachedByUid;
    }
    return null;
  });
  const [videos, setVideos] = useState<Video[]>(() => {
    if (initialChannelSnapshot) return initialChannelSnapshot.videos;
    if (creator?.uid) {
      const cachedVids = videoService.getCachedVideos({ creatorId: creator.uid, creatorUsername: creator.username });
      return cachedVids.filter(v => v.visibility === 'public' && !v.isShort);
    }
    return [];
  });
  const [shorts, setShorts] = useState<Video[]>(() => {
    if (initialChannelSnapshot) return initialChannelSnapshot.shorts;
    if (creator?.uid) {
      const cachedVids = videoService.getCachedVideos({ creatorId: creator.uid, creatorUsername: creator.username });
      return cachedVids.filter(v => v.visibility === 'public' && v.isShort);
    }
    return [];
  });
  const [playlists, setPlaylists] = useState<Playlist[]>(() => initialChannelSnapshot?.playlists || []);
  const [posts, setPosts] = useState<CommunityPost[]>(() => initialChannelSnapshot?.posts || []);
  const [loading, setLoading] = useState(!creator);
  const [loadingVideos, setLoadingVideos] = useState<boolean>(() => {
    if (initialChannelSnapshot) return false;
    if (creator?.uid) {
      const cachedVids = videoService.getCachedVideos({ creatorId: creator.uid, creatorUsername: creator.username });
      return cachedVids.filter(v => v.visibility === 'public' && !v.isShort).length === 0;
    }
    return true;
  });
  const [loadingShorts, setLoadingShorts] = useState<boolean>(() => {
    if (initialChannelSnapshot) return false;
    if (creator?.uid) {
      const cachedVids = videoService.getCachedVideos({ creatorId: creator.uid, creatorUsername: creator.username });
      return cachedVids.filter(v => v.visibility === 'public' && v.isShort).length === 0;
    }
    return true;
  });
  const [loadingPlaylists, setLoadingPlaylists] = useState<boolean>(() => {
    if (initialChannelSnapshot) return false;
    return true;
  });
  const [loadingPosts, setLoadingPosts] = useState<boolean>(() => {
    if (initialChannelSnapshot) return false;
    return true;
  });

  type CreatorTab = 'home' | 'videos' | 'shorts' | 'playlists' | 'posts' | 'about';

  const resolveTab = (subTabStr?: string): CreatorTab => {
    const raw = (subTabStr || '').toLowerCase().trim();
    if (raw === 'videos' || raw === 'video') return 'videos';
    if (raw === 'shorts' || raw === 'short' || raw === 'clips' || raw === 'clip') return 'shorts';
    if (raw === 'playlists' || raw === 'playlist') return 'playlists';
    if (raw === 'posts' || raw === 'community' || raw === 'post') return 'posts';
    if (raw === 'about' || raw === 'info') return 'about';
    return 'home';
  };

  const [activeTab, setActiveTab] = useState<CreatorTab>(() => {
    return resolveTab(route.subTab || route.searchParams?.tab);
  });

  const lastTargetRef = useRef<string>(targetUsername || rawParam || '');

  // Keep activeTab in sync with route subTab or searchParams if user navigates or uses Back/Forward
  useEffect(() => {
    const nextTab = resolveTab(route.subTab || route.searchParams?.tab);
    setActiveTab(nextTab);
    if (nextTab === 'posts') {
      const scrollTimer = setTimeout(() => {
        const box = document.getElementById('creator-post-creation-box');
        if (box) {
          box.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const input = document.getElementById('community-post-input');
          if (input) {
            (input as HTMLInputElement).focus();
          }
        }
      }, 250);
      return () => clearTimeout(scrollTimer);
    }
  }, [route.subTab, route.searchParams?.tab]);

  const handleTabChange = (newTab: CreatorTab) => {
    setActiveTab(newTab);
    const channelHandle = creator?.username || targetUsername || (currentUserProfile?.username ? currentUserProfile.username : '');
    if (channelHandle) {
      const cleanHandle = channelHandle.startsWith('@') ? channelHandle : `@${channelHandle}`;
      const publicTab = newTab === 'shorts' ? 'clips' : newTab;
      const targetUrl = newTab === 'home' ? `/${cleanHandle}` : `/${cleanHandle}/${publicTab}`;
      try {
        if (window.location.pathname !== targetUrl || window.location.hash) {
          window.history.replaceState(null, '', targetUrl);
        }
      } catch {}
    }
  };

  const [subscribed, setSubscribed] = useState(() => {
    if (activeUid && creator) {
      return subscriptionService.isSubscribedSync(activeUid, creator.uid, creator.username);
    }
    return false;
  });
  const subscriptionSyncVersionRef = useRef(0);
  const [subscribing, setSubscribing] = useState(false);

  // Immediately re-sync Follow state when activeUid or creator hydrates on reload
  useEffect(() => {
    if (!activeUid || !creator?.uid) return;
    setSubscribed(subscriptionService.isSubscribedSync(activeUid, creator.uid, creator.username));
  }, [activeUid, creator?.uid, creator?.username]);

  // Banner Customization Modal State
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [bannerPreview, setBannerPreview] = useState<string>(() => creator?.bannerURL || '');
  const [bannerLoadFailed, setBannerLoadFailed] = useState(false);
  const [isSavingBanner, setIsSavingBanner] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBannerLoadFailed(false);
  }, [creator?.bannerURL]);

  // Channel Report Modal State
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportCategory>('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [blockedUsersVersion, setBlockedUsersVersion] = useState(0);

  useEffect(() => {
    return blockService.subscribeBlockedUsers(() => setBlockedUsersVersion((v) => v + 1));
  }, []);

  // Channel Country State & Synchronization
  const [isEditingCountry, setIsEditingCountry] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<string>(() => creator?.country || currentUserProfile?.country || 'Not selected');
  const [isSavingCountry, setIsSavingCountry] = useState(false);

  useEffect(() => {
    if (creator?.country) {
      setSelectedCountry(creator.country.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected');
    } else if (currentUserProfile?.country) {
      setSelectedCountry(currentUserProfile.country.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected');
    } else {
      setSelectedCountry('Not selected');
    }
  }, [creator?.country, currentUserProfile?.country]);

  // Channel Description / Bio Inline Editing State (YouTube-style)
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState<string>(() => creator?.bio || '');
  const [isSavingBio, setIsSavingBio] = useState(false);

  useEffect(() => {
    if (!isEditingBio) {
      setBioDraft(creator?.bio || '');
    }
  }, [creator?.bio, creator?.uid, isEditingBio]);

  // Update document title and social/SEO metadata for Creator Channel page
  useEffect(() => {
    if (creator?.displayName || creator?.username) {
      const name = creator.displayName || creator.username;
      const handlePart = creator.username ? ` (@${creator.username})` : '';
      const pageTitle = `${name}${handlePart} - SocialIndia`;
      const canonicalUrl = creator.username
        ? `${SITE_URL}/@${encodeURIComponent(creator.username)}`
        : `${SITE_URL}/`;
      applySeoMetadata({
        title: pageTitle,
        description: truncateSeoDescription(
          creator.bio,
          `Discover ${name}${handlePart} on SocialIndia. Watch videos, explore Clips, view shared photos, and connect with creators across India.`
        ),
        canonicalUrl,
        image: creator.bannerURL || creator.photoURL || undefined,
        imageAlt: `${name} on SocialIndia`,
        ogType: 'profile',
      });
    }
    return () => {
      applySeoMetadata({
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        canonicalUrl: `${SITE_URL}/`,
      });
    };
  }, [creator?.displayName, creator?.username, creator?.bio, creator?.bannerURL, creator?.photoURL]);

  const [videoSort, setVideoSort] = useState<'latest' | 'popular' | 'oldest'>('latest');

  // Channel playlists: owners can see all their playlists; visitors see public playlists
  const isOwner = Boolean(
    currentUser && creator && (
      currentUser.uid === creator.uid ||
      (currentUserProfile?.username && creator.username && currentUserProfile.username.toLowerCase() === creator.username.toLowerCase())
    )
  );

  const channelPlaylists = isOwner 
    ? playlists 
    : playlists.filter(p => !p.isPrivate && p.title.toLowerCase() !== 'saved videos');

  const latestVideos = useMemo(() => {
    return [...videos].sort((a, b) => {
      const timeA = typeof a.createdAt === 'object' && a.createdAt !== null && 'seconds' in a.createdAt ? (a.createdAt as any).seconds * 1000 : new Date(a.createdAt || 0).getTime() || 0;
      const timeB = typeof b.createdAt === 'object' && b.createdAt !== null && 'seconds' in b.createdAt ? (b.createdAt as any).seconds * 1000 : new Date(b.createdAt || 0).getTime() || 0;
      return timeB - timeA;
    });
  }, [videos]);

  const sortedVideos = useMemo(() => {
    const list = [...videos];
    if (videoSort === 'popular') {
      return list.sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    }
    if (videoSort === 'oldest') {
      return list.sort((a, b) => {
        const timeA = typeof a.createdAt === 'object' && a.createdAt !== null && 'seconds' in a.createdAt ? (a.createdAt as any).seconds * 1000 : new Date(a.createdAt || 0).getTime() || 0;
        const timeB = typeof b.createdAt === 'object' && b.createdAt !== null && 'seconds' in b.createdAt ? (b.createdAt as any).seconds * 1000 : new Date(b.createdAt || 0).getTime() || 0;
        return timeA - timeB;
      });
    }
    return list.sort((a, b) => {
      const timeA = typeof a.createdAt === 'object' && a.createdAt !== null && 'seconds' in a.createdAt ? (a.createdAt as any).seconds * 1000 : new Date(a.createdAt || 0).getTime() || 0;
      const timeB = typeof b.createdAt === 'object' && b.createdAt !== null && 'seconds' in b.createdAt ? (b.createdAt as any).seconds * 1000 : new Date(b.createdAt || 0).getTime() || 0;
      return timeB - timeA;
    });
  }, [videos, videoSort]);

  const totalViews = useMemo(() => {
    return [...videos, ...shorts].reduce((acc, v) => acc + (v.viewsCount || 0), 0);
  }, [videos, shorts]);

  const handleSaveCountry = async () => {
    if (!creator || !currentUser) return;
    setIsSavingCountry(true);
    try {
      const targetUid = currentUser.uid;
      const cleanCountry = selectedCountry.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected';
      updateUserProfileState({ country: cleanCountry });
      setCreator(prev => prev ? { ...prev, country: cleanCountry } : null);
      await userService.updateProfile(targetUid, { country: cleanCountry });
      await refreshProfile();
      setIsEditingCountry(false);
      addToast(isHindi ? 'देश सफलतापूर्वक अपडेट हो गया!' : 'Country updated successfully!', 'success');
    } catch (err) {
      addToast(isHindi ? 'देश अपडेट करने में विफल।' : 'Failed to update country.', 'error');
    } finally {
      setIsSavingCountry(false);
    }
  };

  const handleSaveBio = async () => {
    if (!creator || !currentUser) return;
    setIsSavingBio(true);
    try {
      const cleanBio = bioDraft.trim();
      updateUserProfileState({ bio: cleanBio });
      const updatedCreator = { ...creator, bio: cleanBio };
      setCreator(updatedCreator);
      if (channelCacheKey) {
        const existingSnap = persistentChannelCache.get(channelCacheKey);
        if (existingSnap) {
          persistentChannelCache.set(channelCacheKey, { ...existingSnap, creator: updatedCreator });
        }
      }
      await userService.updateProfile(currentUser.uid, { bio: cleanBio });
      await refreshProfile();
      setIsEditingBio(false);
      addToast(isHindi ? 'चैनल विवरण सफलतापूर्वक सेव हो गया!' : 'Channel description updated!', 'success');
    } catch (err) {
      addToast(isHindi ? 'चैनल विवरण सेव करने में विफल।' : 'Failed to save description.', 'error');
    } finally {
      setIsSavingBio(false);
    }
  };

  useEffect(() => {
    // Wait for Firebase Auth if viewing own profile without URL param (prevents Sign-In flash!)
    if (!targetUsername && !currentUser) {
      if (!appLoading) {
        setLoading(false);
        setLoadingVideos(false);
        setLoadingShorts(false);
        setLoadingPlaylists(false);
        setLoadingPosts(false);
      }
      return;
    }

    let isMounted = true;

    const loadCreatorProfile = async () => {
      const currentTargetKey = targetUsername || rawParam || activeUid || '';
      const isDifferentTarget = lastTargetRef.current !== currentTargetKey;
      const snapshot = currentTargetKey ? persistentChannelCache.get(currentTargetKey) : undefined;

      if (isDifferentTarget) {
        lastTargetRef.current = currentTargetKey;
        if (snapshot) {
          setCreator(snapshot.creator);
          setBannerPreview(snapshot.creator.bannerURL || '');
          setVideos(snapshot.videos);
          setShorts(snapshot.shorts);
          setPlaylists(snapshot.playlists);
          setPosts(snapshot.posts);
          setLoading(false);
          setLoadingVideos(false);
          setLoadingShorts(false);
          setLoadingPlaylists(false);
          setLoadingPosts(false);
        } else {
          setVideos([]);
          setShorts([]);
          setPlaylists([]);
          setPosts([]);
          setLoadingVideos(true);
          setLoadingShorts(true);
          setLoadingPlaylists(true);
          setLoadingPosts(true);
        }
        setActiveTab(resolveTab(route.subTab || route.searchParams?.tab));
      }

      // Check cache first so no loading flash occurs for already cached user
      const cached = snapshot?.creator || userService.getCachedUserByUsername(targetUsername) || (rawParam ? userService.getCachedUserProfile(rawParam) : null);
      if (cached && !snapshot) {
        setCreator(cached);
        setBannerPreview(cached.bannerURL || '');
        setLoading(false);
        if (activeUid) {
          setSubscribed(subscriptionService.isSubscribedSync(activeUid, cached.uid, cached.username));
        }
        // Instantly seed creator videos/shorts from local cache if available,
        // while keeping loading flags active for any tab whose content has not yet arrived.
        const cachedCreatorVids = videoService.getCachedVideos({ creatorId: cached.uid, creatorUsername: cached.username });
        const publicVids = cachedCreatorVids.filter(v => v.visibility === 'public');
        const cachedLongs = publicVids.filter(v => !v.isShort);
        const cachedShortsList = publicVids.filter(v => v.isShort);
        if (cachedLongs.length > 0) {
          setVideos(cachedLongs);
          setLoadingVideos(false);
        } else {
          setLoadingVideos(true);
        }
        if (cachedShortsList.length > 0) {
          setShorts(cachedShortsList);
          setLoadingShorts(false);
        } else {
          setLoadingShorts(true);
        }
        const cachedPls = playlistService.getCachedUserPlaylists(cached.uid);
        if (cachedPls.length > 0) {
          setPlaylists(cachedPls);
          setLoadingPlaylists(false);
        } else {
          setLoadingPlaylists(true);
        }
        setLoadingPosts(true);
      } else if (!cached) {
        // Critical: Clear previous creator data so old user's profile is not shown while loading
        setCreator(null);
        setLoading(true);
        setLoadingVideos(true);
        setLoadingShorts(true);
        setLoadingPlaylists(true);
        setLoadingPosts(true);
      }

      try {
        let uProfile: User | null = null;
        const isCurrentMatch = currentUser && (
          (!rawParam) ||
          (rawParam === currentUser.uid) ||
          (currentUserProfile?.username && rawParam.toLowerCase() === currentUserProfile.username.toLowerCase()) ||
          (currentUser.email && rawParam.toLowerCase() === currentUser.email.split('@')[0].toLowerCase())
        );

        if (isCurrentMatch) {
          uProfile = await userService.getUserProfile(currentUser.uid, true);
          if (!uProfile) {
            uProfile = currentUserProfile || await userService.recoverOrCreateProfile(currentUser);
          }
          if (uProfile) {
            updateUserProfileState(uProfile);
          }
        } else if (targetUsername) {
          try {
            uProfile = await userService.getUserByUsername(targetUsername, true);
          } catch (e) {
            console.warn('getUserByUsername notice:', e);
          }
          if (!uProfile && rawParam) {
            try {
              uProfile = await userService.getUserProfile(rawParam, true);
            } catch (e) {
              console.warn('getUserProfile notice:', e);
            }
          }
        }

        // Fallback: If not registered in users collection, look up from videos in cache or platform
        if (!uProfile && (targetUsername || rawParam)) {
          const allCached = videoService.getCachedVideos();
          const match = allCached.find(v => 
            (v.creatorUsername && v.creatorUsername.toLowerCase() === targetUsername) ||
            (v.creatorId && v.creatorId === rawParam) ||
            (v.creatorId && v.creatorId === targetUsername)
          );
          if (match) {
            const matchVids = allCached.filter(v => v.creatorId === match.creatorId);
            uProfile = {
              uid: match.creatorId || `creator_${targetUsername}`,
              username: match.creatorUsername || targetUsername,
              displayName: match.creatorDisplayName || targetUsername,
              photoURL: match.creatorPhotoURL,
              bannerURL: '',
              bio: '',
              country: 'Not selected',
              followersCount: 14200,
              followingCount: 12,
              videosCount: matchVids.length,
              role: 'user',
              status: 'active',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
          } else if (targetUsername) {
            // Graceful synthesized channel so profile page ALWAYS opens
            uProfile = {
              uid: rawParam || `creator_${targetUsername}`,
              username: targetUsername,
              displayName: targetUsername.charAt(0).toUpperCase() + targetUsername.slice(1),
              bannerURL: '',
              bio: '',
              country: 'Not selected',
              followersCount: 0,
              followingCount: 0,
              videosCount: 0,
              role: 'user',
              status: 'active',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
          }
        }

        if (!isMounted) return;

        if (!uProfile) {
          if (!cached) setCreator(null);
          setLoading(false);
          setLoadingVideos(false);
          setLoadingShorts(false);
          setLoadingPlaylists(false);
          setLoadingPosts(false);
          return;
        }

        setCreator(uProfile);
        setBannerPreview(uProfile.bannerURL || '');

        // Fetch subscriptions, videos, playlists, and community posts in PARALLEL (No waterfall!)
        const subscriptionSyncVersion = ++subscriptionSyncVersionRef.current;
        const isViewingOwnChannel = Boolean(
          currentUser && (
            currentUser.uid === uProfile.uid ||
            (currentUserProfile?.username && uProfile.username && currentUserProfile.username.toLowerCase() === uProfile.username.toLowerCase())
          )
        );
        const [subResult, vidsResult, plsResult, postsResult] = await Promise.allSettled([
          currentUser
            ? subscriptionService.isSubscribed(currentUser.uid, uProfile.uid, uProfile.username)
            : Promise.resolve(activeUid ? subscriptionService.isSubscribedSync(activeUid, uProfile.uid, uProfile.username) : false),
          videoService.getCreatorVideos(uProfile.uid, uProfile.username, isViewingOwnChannel),
          playlistService.getUserPlaylists(uProfile.uid, uProfile.username, uProfile.displayName),
          postService.getPosts({ authorId: uProfile.uid })
        ]);

        if (isMounted) {
          let nextVideos = videos;
          let nextShorts = shorts;
          let nextPlaylists = playlists;
          let nextPosts = posts;

          if (subResult.status === 'fulfilled' && subscriptionSyncVersionRef.current === subscriptionSyncVersion) {
            setSubscribed(subResult.value);
          }
          if (vidsResult.status === 'fulfilled') {
            const visibleVids = isViewingOwnChannel
              ? vidsResult.value 
              : vidsResult.value.filter(v => v.visibility === 'public');
            nextVideos = visibleVids.filter(v => !v.isShort);
            nextShorts = visibleVids.filter(v => v.isShort);
            setVideos(nextVideos);
            setShorts(nextShorts);
            setCreator(current => current?.uid === uProfile.uid
              ? { ...current, videosCount: visibleVids.length }
              : current);
          }
          setLoadingVideos(false);
          setLoadingShorts(false);

          if (plsResult.status === 'fulfilled') {
            nextPlaylists = plsResult.value;
            setPlaylists(nextPlaylists);
          }
          setLoadingPlaylists(false);

          if (postsResult.status === 'fulfilled') {
            nextPosts = postsResult.value;
            setPosts(nextPosts);
          }
          setLoadingPosts(false);

          if (currentTargetKey) {
            persistentChannelCache.set(currentTargetKey, {
              creator: uProfile,
              videos: nextVideos,
              shorts: nextShorts,
              playlists: nextPlaylists,
              posts: nextPosts
            });
          }
          setLoading(false);
        }

      } catch (err) {
        console.error('Failed to load creator profile:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
          setLoadingVideos(false);
          setLoadingShorts(false);
          setLoadingPlaylists(false);
          setLoadingPosts(false);
        }
      }
    };

    loadCreatorProfile();

    const handlePlaylistChanged = () => {
      const targetUid = creator?.uid || activeUid;
      if (!targetUid) return;
      const updated = playlistService.getCachedUserPlaylists(targetUid);
      const targetCacheKey = targetUsername || rawParam || activeUid || '';
      if (updated.length > 0 && isMounted) {
        setPlaylists(updated);
        if (targetCacheKey) {
          const prevEntry = persistentChannelCache.get(targetCacheKey);
          if (prevEntry) {
            persistentChannelCache.set(targetCacheKey, { ...prevEntry, playlists: updated });
          }
        }
      }
    };
    window.addEventListener('socialindia:playlist_changed', handlePlaylistChanged);

    return () => {
      isMounted = false;
      window.removeEventListener('socialindia:playlist_changed', handlePlaylistChanged);
    };
  }, [targetUsername, rawParam, activeUid, currentUser?.uid, appLoading]);

  // Loading skeleton (also holds while Firebase Auth hydrates own profile route)
  if ((loading || (appLoading && !targetUsername && !currentUser)) && !creator) {
    return (
      <div className="px-0 py-3 sm:p-6 max-w-6xl mx-auto space-y-5 sm:space-y-6 animate-pulse">
        {/* Banner Skeleton */}
        <div className="px-3.5 sm:px-0">
          <div className="h-36 sm:h-48 md:h-56 bg-slate-200 dark:bg-white/[0.06] rounded-xl w-full" />
        </div>

        {/* Channel Details Skeleton */}
        <div className="px-3.5 sm:px-0 grid grid-cols-[64px_1fr] sm:grid-cols-[112px_1fr] md:grid-cols-[128px_1fr] gap-x-4 gap-y-3 sm:gap-x-6 py-1 items-center sm:items-start">
          <div className="w-16 h-16 sm:w-28 sm:h-28 md:w-32 md:h-32 bg-slate-200 dark:bg-white/[0.08] rounded-full shrink-0" />
          <div className="space-y-2.5">
            <div className="h-6 sm:h-7 bg-slate-200 dark:bg-white/[0.08] rounded-lg w-48" />
            <div className="h-4 bg-slate-200 dark:bg-white/[0.06] rounded-md w-40" />
          </div>
          <div className="col-span-2 sm:col-span-1 sm:col-start-2 space-y-2.5">
            <div className="h-4 bg-slate-200 dark:bg-white/[0.06] rounded-md w-72 max-w-full" />
            <div className="flex gap-2.5 pt-1">
              <div className="h-9 w-32 bg-slate-200 dark:bg-white/[0.08] rounded-lg" />
              <div className="h-9 w-28 bg-slate-200 dark:bg-white/[0.06] rounded-lg" />
            </div>
          </div>
        </div>

        {/* Tabs Skeleton */}
        <div className="px-3.5 sm:px-0 flex gap-6 border-b border-slate-200 dark:border-white/[0.08] pb-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-5 w-14 bg-slate-200 dark:bg-white/[0.06] rounded-md" />
          ))}
        </div>

        {/* Tab-matched Grid Skeleton */}
        {activeTab === 'shorts' ? (
          <div className="px-3.5 sm:px-0 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex flex-col space-y-2">
                <div className="aspect-[9/16] bg-slate-200 dark:bg-white/[0.06] rounded-xl w-full" />
                <div className="h-3.5 bg-slate-200 dark:bg-white/[0.06] rounded w-[85%]" />
                <div className="h-2.5 bg-slate-200 dark:bg-white/[0.04] rounded w-[50%]" />
              </div>
            ))}
          </div>
        ) : activeTab === 'playlists' ? (
          <div className="px-3.5 sm:px-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                <div className="aspect-video bg-slate-200 dark:bg-white/[0.06] relative">
                  <div className="absolute inset-y-0 right-0 w-1/3 bg-slate-300/60 dark:bg-white/[0.08]" />
                </div>
                <div className="p-4 space-y-2">
                  <div className="h-4 bg-slate-200 dark:bg-white/[0.08] rounded w-[75%]" />
                  <div className="h-3 bg-slate-200 dark:bg-white/[0.06] rounded w-[50%]" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="space-y-3">
                <div className="aspect-video bg-slate-200 dark:bg-white/[0.06] rounded-none sm:rounded-xl w-full" />
                <div className="flex gap-3 px-3.5 sm:px-0">
                  <div className="w-9 h-9 bg-slate-200 dark:bg-white/[0.06] rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-200 dark:bg-white/[0.08] rounded w-[90%]" />
                    <div className="h-3 bg-slate-200 dark:bg-white/[0.06] rounded w-[60%]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!creator) {
    if (!rawParam && !currentUser) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
          <div className="max-w-md w-full bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-8 flex flex-col items-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
              <UserX className="w-6 h-6 stroke-[1.75]" />
            </div>
            <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'अपनी प्रोफ़ाइल व चैनल देखें' : 'Sign in to view your channel'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              {isHindi
                ? 'अपने वीडियो, प्लेलिस्ट, एनालिटिक्स और चैनल अनुकूलन तक पहुँचने के लिए कृपया साइन इन करें।'
                : 'Sign in to access your channel uploads, followers, custom banner, and Creator Studio.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('signin')}
              className="mt-6 min-h-[40px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg cursor-pointer transition-colors"
            >
              {isHindi ? 'साइन इन करें' : 'Sign in'}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
        <div className="max-w-md w-full bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-8 flex flex-col items-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-400 flex items-center justify-center mb-4">
            <UserX className="w-6 h-6 stroke-[1.75]" />
          </div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            {isHindi ? 'क्रिएटर प्रोफ़ाइल नहीं मिली' : 'Channel not found'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            {isHindi ? 'यूज़रनेम' : 'No channel was found for'} <span className="font-mono text-slate-700 dark:text-slate-200">@{targetUsername || 'unknown'}</span>.
          </p>
          <div className="flex gap-2.5 mt-6">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg text-xs cursor-pointer transition-colors"
            >
              {isHindi ? 'होम पर जाएं' : 'Return home'}
            </button>
            <button
              type="button"
              onClick={() => navigate('trending')}
              className="px-4 py-2 bg-slate-100 dark:bg-white/[0.08] hover:bg-slate-200 dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-200 font-medium rounded-lg text-xs cursor-pointer transition-colors"
            >
              {isHindi ? 'ट्रेंडिंग क्रिएटर देखें' : 'Explore creators'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleShareChannel = () => {
    if (!creator) return;
    const channelUrl = creator.username
      ? `${window.location.origin}/@${creator.username}`
      : window.location.href;
    openShareModal({
      url: channelUrl,
      title: `${creator.displayName} (@${creator.username})`,
      description: creator.bio || (isHindi ? `SocialIndia पर @${creator.username} का चैनल देखें!` : `Check out @${creator.username}'s channel on SocialIndia!`),
      thumbnailUrl: creator.photoURL || creator.bannerURL,
      mediaType: 'channel'
    });
  };

  const handleSubscribeToggle = async () => {
    if (!currentUser) {
      addToast(isHindi ? 'इस चैनल को फ़ॉलो करने के लिए कृपया साइन इन करें।' : 'Please sign in to follow this channel.', 'info');
      navigate('signin');
      return;
    }
    if (subscribing) return;
    setSubscribing(true);
    const subscriptionActionVersion = ++subscriptionSyncVersionRef.current;

    const previousSub = subscribed;
    const nextSub = !previousSub;

    // Instant optimistic update (YouTube style)
    setSubscribed(nextSub);
    setCreator(prev => prev ? { ...prev, followersCount: Math.max(0, (prev.followersCount || 0) + (nextSub ? 1 : -1)) } : null);

    try {
      const isSub = await subscriptionService.toggleSubscription(currentUser.uid, creator.uid, {
        username: creator.username,
        displayName: creator.displayName,
        photoURL: creator.photoURL
      }, nextSub);
      if (subscriptionSyncVersionRef.current === subscriptionActionVersion) {
        setSubscribed(isSub);
      }
    } catch (err) {
      console.warn('Creator subscription sync warning:', err);
    } finally {
      setSubscribing(false);
    }
  };

  // Directly trigger device/gallery file picker like YouTube
  const handleOpenBannerPicker = () => {
    if (!isOwner) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleBannerFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      addToast(isHindi ? 'गैलरी से इमेज ली जा रही है...' : 'Loading image from device gallery...', 'info');
      const compressed = await compressBanner(file);
      setBannerPreview(compressed);
      setBannerModalOpen(true);
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'बैनर इमेज प्रोसेस करने में विफल।' : 'Failed to process banner image.', 'error');
    }
  };

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !creator) return;

    const targetUid = currentUser?.uid || creator.uid;

    try {
      addToast(isHindi ? 'अवतार इमेज प्रोसेस हो रही है...' : 'Compressing avatar image...', 'info');
      const compressed = await compressAvatar(file);
      updateUserProfileState({ photoURL: compressed });
      setCreator(prev => prev ? { ...prev, photoURL: compressed } : null);
      updateUserAvatarCache(targetUid, compressed, creator.displayName || creator.username);
      
      // Update Firestore profile
      await userService.updateProfile(targetUid, { photoURL: compressed });
      
      // Sync to all uploaded videos by this creator so they don't show old avatar
      videoService.syncCreatorProfileToVideos(targetUid, { photoURL: compressed }).catch(console.warn);
      
      await refreshProfile();
      addToast(isHindi ? 'चैनल अवतार सफलतापूर्वक अपडेट हो गया।' : 'Channel avatar updated.', 'success');
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'अवतार अपडेट करने में विफल।' : 'Failed to update avatar image.', 'error');
    }
  };

  const handleSaveBanner = async () => {
    if (!creator) return;
    const targetUid = currentUser?.uid || creator.uid;
    setIsSavingBanner(true);
    try {
      let finalBanner = bannerPreview;
      if (finalBanner && finalBanner.startsWith('data:image')) {
        finalBanner = await compressBanner(finalBanner);
      }
      updateUserProfileState({ bannerURL: finalBanner });
      setCreator(prev => prev ? { ...prev, bannerURL: finalBanner } : null);
      await userService.updateProfile(targetUid, {
        bannerURL: finalBanner,
      });
      await refreshProfile();
      setBannerModalOpen(false);
      addToast(isHindi ? 'चैनल बैनर सफलतापूर्वक अपडेट हो गया।' : 'Channel banner updated.', 'success');
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'चैनल बैनर सेव करने में विफल।' : 'Failed to save channel banner.', 'error');
    } finally {
      setIsSavingBanner(false);
    }
  };

  const handleRemoveBanner = async () => {
    if (!creator) return;
    const targetUid = currentUser?.uid || creator.uid;
    setIsSavingBanner(true);
    try {
      updateUserProfileState({ bannerURL: '' });
      setCreator(prev => prev ? { ...prev, bannerURL: '' } : null);
      setBannerPreview('');
      await userService.updateProfile(targetUid, {
        bannerURL: '',
      });
      await refreshProfile();
      setBannerModalOpen(false);
      addToast(isHindi ? 'चैनल बैनर डिफ़ॉल्ट पर रीसेट हो गया।' : 'Channel banner reset to default.', 'info');
    } catch (err) {
      addToast(isHindi ? 'बैनर हटाने में विफल।' : 'Failed to remove banner.', 'error');
    } finally {
      setIsSavingBanner(false);
    }
  };

  const handleReportChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      addToast('Please sign in to report this channel.', 'info');
      navigate('signin');
      return;
    }

    setIsSubmittingReport(true);
    try {
      await reportService.submitReport(
        currentUser.uid,
        'creator',
        creator.uid,
        reportReason,
        reportDetails,
        false,
        currentUserProfile?.username,
        `Channel: @${creator.username} (${creator.displayName})`
      );
      setReportModalOpen(false);
      setReportDetails('');
      addToast('Channel report submitted.', 'success');
    } catch (err) {
      addToast('Failed to submit channel report.', 'error');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const isCreatorBlocked = useMemo(
    () => Boolean(creator?.uid && blockService.isBlocked(currentUser?.uid, creator.uid)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.uid, creator?.uid, blockedUsersVersion]
  );

  const handleToggleBlockCreator = () => {
    if (!currentUser) {
      addToast(isHindi ? 'ब्लॉक करने के लिए कृपया साइन इन करें।' : 'Please sign in to block users.', 'info');
      navigate('signin');
      return;
    }
    if (!creator?.uid || creator.uid === currentUser.uid) return;
    if (isCreatorBlocked) {
      blockService.unblockUser(currentUser.uid, creator.uid);
      addToast(
        isHindi ? `@${creator.username} को अनब्लॉक किया गया।` : `Unblocked @${creator.username}.`,
        'success'
      );
    } else {
      blockService.blockUser(currentUser.uid, {
        uid: creator.uid,
        displayName: creator.displayName,
        username: creator.username,
        photoURL: creator.photoURL,
      });
      if (subscribed) {
        subscriptionService
          .toggleSubscription(
            currentUser.uid,
            creator.uid,
            {
              username: creator.username,
              displayName: creator.displayName,
              photoURL: creator.photoURL,
            },
            false
          )
          .catch(() => {});
        setSubscribed(false);
      }
      addToast(
        isHindi
          ? `@${creator.username} को ब्लॉक कर दिया गया है। अब उनका कंटेंट आपके फ़ीड में नहीं दिखेगा।`
          : `Blocked @${creator.username}. Their content is now hidden from your feed.`,
        'info'
      );
    }
  };

  const normalizedWebsite = creator.socialLinks?.website?.trim()
    ? /^https?:\/\//i.test(creator.socialLinks.website.trim())
      ? creator.socialLinks.website.trim()
      : `https://${creator.socialLinks.website.trim()}`
    : '';
  const hasVisibleBanner = Boolean(creator.bannerURL && !bannerLoadFailed);
  const totalVideoCount = loadingVideos && loadingShorts ? null : videos.length + shorts.length;

  return (
    <div className="px-0 py-3 sm:p-6 max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* Hidden File Input for Device/Gallery Banner Selection */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleBannerFileSelect}
        className="hidden"
      />

      {/* UNIFIED CHANNEL HEADER */}
      <header className="px-3.5 sm:px-0 space-y-4 sm:space-y-5">
        {hasVisibleBanner ? (
          <div className="relative w-full h-32 sm:h-48 md:h-56 rounded-xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-100 dark:bg-white/[0.04] group/banner">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="absolute top-3 left-3 md:hidden p-2 bg-black/65 hover:bg-black/80 text-white rounded-lg flex items-center justify-center transition-colors border border-white/20 cursor-pointer z-20"
              title={isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <img
              src={creator.bannerURL}
              alt={`${creator.displayName} banner`}
              referrerPolicy="no-referrer"
              onError={() => setBannerLoadFailed(true)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/15 pointer-events-none" />

            {isOwner && (
              <button
                type="button"
                onClick={handleOpenBannerPicker}
                className="absolute top-3 right-3 px-3 py-1.5 bg-black/65 hover:bg-black/80 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors border border-white/20 cursor-pointer z-20"
                title={isHindi ? 'गैलरी या डिवाइस से बैनर बदलें' : 'Change channel banner'}
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'बैनर बदलें' : 'Change banner'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="md:hidden">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="px-3 py-1.5 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors border border-slate-200 dark:border-white/[0.1] cursor-pointer"
              title={isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isHindi ? 'होम' : 'Home'}</span>
            </button>
          </div>
        )}

        {/* Channel Identity & Actions (Compact horizontal Avatar+Meta on mobile, full desktop columns) */}
        <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[112px_minmax(0,1fr)] md:grid-cols-[128px_minmax(0,1fr)] gap-x-3.5 gap-y-3 sm:gap-x-6 sm:gap-y-2.5 items-center sm:items-start">
          {/* Avatar */}
          <div className="relative w-[68px] h-[68px] sm:w-28 sm:h-28 md:w-32 md:h-32 sm:row-span-2 rounded-full overflow-hidden shrink-0 ring-1 ring-slate-200 dark:ring-white/[0.12] bg-slate-100 dark:bg-white/[0.06] group">
            <UserAvatar
              uid={creator.uid}
              fallbackPhotoURL={creator.photoURL}
              fallbackDisplayName={creator.displayName}
              size="xl"
              className="w-full h-full text-xl sm:text-4xl"
            />
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={() => avatarFileInputRef.current?.click()}
                  className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition-opacity cursor-pointer rounded-full"
                  title={isHindi ? 'प्रोफ़ाइल फ़ोटो बदलें' : 'Change profile photo'}
                >
                  <Camera className="w-5 h-5" />
                  <span className="text-[11px] font-medium mt-0.5">{isHindi ? 'बदलें' : 'Edit'}</span>
                </button>
                <input
                  ref={avatarFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileSelect}
                  className="hidden"
                />
              </>
            )}
          </div>

          {/* Channel Title + Handle/Followers/Videos */}
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5 sm:gap-2">
              <span className="truncate">{creator.displayName}</span>
              {isUserVerified(creator) && (
                <CheckCircle2
                  className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600 dark:text-blue-400 shrink-0"
                  aria-label="Verified Channel"
                />
              )}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] sm:text-[13px] text-slate-600 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-200">@{creator.username}</span>
              <span aria-hidden="true">·</span>
              <span>
                {isHindi
                  ? `${formatSubscribers(creator.followersCount).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स`
                  : formatSubscribers(creator.followersCount)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {totalVideoCount === null ? '—' : totalVideoCount.toLocaleString()}{' '}
                {isHindi ? 'वीडियो' : totalVideoCount === 1 ? 'video' : 'videos'}
              </span>
              {normalizedWebsite && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={normalizedWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    <span className="truncate max-w-[180px]">
                      {normalizedWebsite.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Bio & Unified Action Row */}
          <div className="col-span-2 sm:col-span-1 sm:col-start-2 min-w-0 space-y-2.5">
            {creator.bio && creator.bio.trim() ? (
              <button
                type="button"
                onClick={() => handleTabChange('about')}
                className="block text-left text-[13px] sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                title={isHindi ? 'चैनल के बारे में अधिक जानें' : 'More about this channel'}
              >
                <span className="line-clamp-2">{creator.bio.trim()}</span>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 inline-block">
                  {isHindi ? '...और पढ़ें' : '...more'}
                </span>
              </button>
            ) : isOwner ? (
              <button
                type="button"
                onClick={() => {
                  setBioDraft('');
                  setIsEditingBio(true);
                  handleTabChange('about');
                }}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {isHindi ? '+ चैनल विवरण जोड़ें' : '+ Add channel description'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTabChange('about')}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
              >
                {isHindi ? 'चैनल के बारे में अधिक जानें ›' : 'More about this channel ›'}
              </button>
            )}

            {/* Unified Action Row */}
            <div className="pt-0.5 flex flex-wrap items-center gap-2">
              {isOwner ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('studio')}
                    className="px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <SettingsIcon className="w-4 h-4 shrink-0" />
                    <span>{t('nav_studio', 'Creator Studio')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                  >
                    <Upload className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isHindi ? 'वीडियो अपलोड' : 'Upload'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('settings', 'profile')}
                    className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isHindi ? 'प्रोफ़ाइल संपादित करें' : 'Edit profile'}</span>
                  </button>
                  {!hasVisibleBanner && (
                    <button
                      type="button"
                      onClick={handleOpenBannerPicker}
                      className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                      title={isHindi ? 'गैलरी या डिवाइस से बैनर जोड़ें' : 'Add channel banner'}
                    >
                      <Camera className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>{isHindi ? 'बैनर जोड़ें' : 'Add banner'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleShareChannel}
                    className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                  >
                    <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isHindi ? 'शेयर' : 'Share'}</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleSubscribeToggle}
                      disabled={subscribing}
                      className={`min-w-[112px] justify-center px-5 py-2 rounded-full sm:rounded-lg font-semibold text-[13px] transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 border ${
                        subscribed ? 'si-btn-following' : 'si-btn-follow'
                      }`}
                    >
                      {subscribed ? (
                        <>
                          <Check className="w-4 h-4 si-btn-following-check stroke-[2.5]" />
                          <span>{t('action_subscribed', 'Following')}</span>
                        </>
                      ) : (
                        <span>{t('action_subscribe', 'Follow')}</span>
                      )}
                    </button>
                    <FollowSnowman className="w-7 h-8 -mt-1" />
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('chat', creator.uid)}
                    className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isHindi ? 'मैसेज' : 'Message'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareChannel}
                    className="px-3.5 py-2 bg-white dark:bg-[#141414] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-[13px] font-semibold rounded-full sm:rounded-lg inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
                  >
                    <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isHindi ? 'शेयर' : 'Share'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleBlockCreator}
                    className={`p-2 rounded-full sm:rounded-lg transition-colors cursor-pointer border ${
                      isCreatorBlocked
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/60'
                        : 'bg-white dark:bg-[#141414] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 border-slate-200 dark:border-white/[0.1]'
                    }`}
                    title={
                      isCreatorBlocked
                        ? isHindi ? 'यूज़र अनब्लॉक करें' : 'Unblock user'
                        : isHindi ? 'यूज़र ब्लॉक करें' : 'Block user'
                    }
                    aria-label={
                      isCreatorBlocked
                        ? isHindi ? 'यूज़र अनब्लॉक करें' : 'Unblock user'
                        : isHindi ? 'यूज़र ब्लॉक करें' : 'Block user'
                    }
                  >
                    <UserX className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    className="p-2 bg-white dark:bg-[#141414] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-full sm:rounded-lg transition-colors cursor-pointer border border-slate-200 dark:border-white/[0.1]"
                    title={isHindi ? 'चैनल रिपोर्ट करें' : 'Report channel'}
                    aria-label={isHindi ? 'चैनल रिपोर्ट करें' : 'Report channel'}
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {!isOwner && isCreatorBlocked && (
            <div className="mt-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-medium text-rose-800 dark:text-rose-200">
                <UserX className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi
                    ? `आपने @${creator.username} को ब्लॉक किया हुआ है। इनके वीडियो और पोस्ट आपके फ़ीड से छिपाए गए हैं।`
                    : `You blocked @${creator.username}. Their videos and posts are hidden from your feed.`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleBlockCreator}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#18181c] border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer transition-colors"
              >
                {isHindi ? 'अनब्लॉक करें' : 'Unblock'}
              </button>
            </div>
          )}
        </div>
      </header>

      {/* PROFILE NAVIGATION TABS (YouTube-style Home + Videos + Clips + Playlists + Community + About) */}
      <nav
        aria-label="Channel sections"
        className="px-3.5 sm:px-0 flex border-b border-slate-200 dark:border-white/[0.08] gap-1 sm:gap-5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          onClick={() => handleTabChange('home')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'home'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <HomeIcon className="w-4 h-4 shrink-0" />
          <span>{t('nav_home', 'Home')}</span>
          {activeTab === 'home' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('videos')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'videos'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <VideoIcon className="w-4 h-4 shrink-0" />
          <span>{t('tab_videos', 'Videos')}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            {loadingVideos && videos.length === 0 ? '—' : videos.length}
          </span>
          {activeTab === 'videos' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('shorts')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'shorts'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>{t('tab_shorts', 'Clips')}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            {loadingShorts && shorts.length === 0 ? '—' : shorts.length}
          </span>
          {activeTab === 'shorts' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('playlists')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'playlists'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Bookmark className="w-4 h-4 shrink-0" />
          <span>{t('tab_playlists', 'Playlists')}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            {loadingPlaylists && channelPlaylists.length === 0 ? '—' : channelPlaylists.length}
          </span>
          {activeTab === 'playlists' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('posts')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'posts'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>{isHindi ? 'कम्युनिटी' : 'Community'}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            {loadingPosts && posts.length === 0 ? '—' : posts.length}
          </span>
          {activeTab === 'posts' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('about')}
          className={`pb-3 px-2.5 sm:px-2 text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap relative transition-colors ${
            activeTab === 'about'
              ? 'font-semibold text-slate-900 dark:text-white'
              : 'font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>{t('tab_about', 'About')}</span>
          {activeTab === 'about' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
          )}
        </button>
      </nav>

      {/* TAB CONTENT */}
      <div className="pt-1 sm:pt-2">
        {/* HOME TAB (YouTube-style Channel Home with Homepage-style mobile video cards + Clips + Playlists + Community shelves) */}
        {activeTab === 'home' && (
          <div className="space-y-6 sm:space-y-8">
            {/* 1. Videos Shelf (Homepage-style full-bleed mobile video cards) */}
            {(loadingVideos || latestVideos.length > 0) && (
              <section className="space-y-3 sm:space-y-4">
                <div className="px-3.5 sm:px-0 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <VideoIcon className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                    <h2 className="text-[16px] sm:text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      {t('tab_videos', 'Videos')}
                    </h2>
                  </div>
                  {latestVideos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('videos')}
                      className="px-3 py-1 rounded-full text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                    >
                      {isHindi ? 'सभी देखें' : 'View all'}
                    </button>
                  )}
                </div>

                {loadingVideos ? (
                  <VideoGrid
                    videos={[]}
                    loading={true}
                    skeletonCount={3}
                    fullBleedMobile={true}
                    gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4 sm:gap-6"
                  />
                ) : (
                  <VideoGrid
                    videos={latestVideos.slice(0, 6)}
                    loading={false}
                    hideNotInterested={true}
                    fullBleedMobile={true}
                    priorityCount={2}
                    gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4 sm:gap-6"
                  />
                )}
              </section>
            )}

            {/* 2. Clips Shelf (Horizontal swipe strip on mobile matching Homepage) */}
            {shorts.length > 0 && (
              <section className="space-y-3 sm:space-y-4">
                <div className="px-3.5 sm:px-0 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h2 className="text-[16px] sm:text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      {t('tab_shorts', 'Clips')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange('shorts')}
                    className="px-3 py-1 rounded-full text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                  >
                    {isHindi ? 'सभी देखें' : 'View all'}
                  </button>
                </div>

                <div className="flex overflow-x-auto gap-3 px-3.5 pb-1 snap-x snap-mandatory [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:px-0 sm:overflow-visible">
                  {shorts.slice(0, 10).map((short) => (
                    <a
                      key={short.videoId}
                      href={`/clips/${encodeURIComponent(short.videoId)}?creator=${encodeURIComponent(short.creatorId)}`}
                      draggable={true}
                      title={short.title}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'touch') return;
                        videoService.cacheVideo(short);
                        prewarmVideoPlayback(short.videoUrl, { isShort: true, fileSizeBytes: short.fileSizeBytes, duration: short.duration });
                      }}
                      onClick={(e) => {
                        if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.preventDefault();
                        navigate('clips', short.videoId, { creator: short.creatorId });
                      }}
                      className="w-[41vw] min-w-[144px] max-w-[168px] shrink-0 snap-start sm:w-full sm:min-w-0 sm:max-w-none sm:shrink group flex flex-col cursor-pointer"
                    >
                      <div className="relative rounded-xl overflow-hidden aspect-[9/16] bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08]">
                        {short.thumbnailUrl ? (
                          <img
                            src={short.thumbnailUrl}
                            alt={short.title}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none select-none"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-600">
                            <Zap className="w-8 h-8" />
                          </div>
                        )}
                        {short.duration ? (
                          <span className="duration-badge">{formatDuration(short.duration)}</span>
                        ) : null}
                      </div>

                      <div className="mt-2 px-0.5 space-y-0.5">
                        <h4 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {short.title}
                        </h4>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{formatLocalizedViews(short.viewsCount || 0)}</span>
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Playlists Shelf */}
            {channelPlaylists.length > 0 && (
              <section className="px-3.5 sm:px-0 space-y-3 sm:space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                    <h2 className="text-[16px] sm:text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      {t('tab_playlists', 'Playlists')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange('playlists')}
                    className="px-3 py-1 rounded-full text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                  >
                    {isHindi ? 'सभी देखें' : 'View all'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {channelPlaylists.slice(0, 3).map((pl) => {
                    const plTargetUrl = pl.videoIds && pl.videoIds.length > 0
                      ? `/watch/${pl.videoIds[0]}?list=${pl.playlistId}`
                      : `/playlists/${pl.playlistId}`;
                    return (
                      <a
                        key={pl.playlistId}
                        href={plTargetUrl}
                        draggable={true}
                        title={pl.title}
                        onClick={(e) => {
                          if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                          e.preventDefault();
                          if (pl.videoIds && pl.videoIds.length > 0) {
                            navigate('watch', pl.videoIds[0], { list: pl.playlistId });
                          } else {
                            addToast(isHindi ? 'यह प्लेलिस्ट अभी खाली है।' : 'This playlist is currently empty.', 'info');
                          }
                        }}
                        className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] rounded-xl overflow-hidden transition-colors cursor-pointer group block"
                      >
                        <div className="aspect-video bg-slate-100 dark:bg-white/[0.05] relative overflow-hidden flex items-center justify-center">
                          {pl.thumbnailUrl ? (
                            <img
                              src={pl.thumbnailUrl}
                              alt={pl.title}
                              referrerPolicy="no-referrer"
                              draggable={false}
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none select-none"
                            />
                          ) : (
                            <Film className="w-9 h-9 text-slate-400 dark:text-slate-600" />
                          )}
                          <div className="absolute inset-y-0 right-0 w-1/3 bg-black/75 flex flex-col items-center justify-center text-white p-2 pointer-events-none">
                            <Bookmark className="w-4 h-4 mb-1 text-white/80" />
                            <span className="text-sm font-semibold tabular-nums">{pl.videoIds?.length || 0}</span>
                            <span className="text-[11px] text-white/75">{isHindi ? 'वीडियो' : 'videos'}</span>
                          </div>
                        </div>
                        <div className="p-3.5 sm:p-4 space-y-1">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {pl.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {pl.description || (isHindi ? 'SocialIndia पर निर्मित प्लेलिस्ट' : 'Playlist on SocialIndia')}
                          </p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. Latest Community Post Preview */}
            {posts.length > 0 && (
              <section className="px-3.5 sm:px-0 space-y-3 sm:space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                    <h2 className="text-[16px] sm:text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      {isHindi ? 'कम्युनिटी' : 'Community'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange('posts')}
                    className="px-3 py-1 rounded-full text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                  >
                    {isHindi ? 'सभी देखें' : 'View all'}
                  </button>
                </div>

                <div className="max-w-2xl">
                  <PostCard
                    post={posts[0]}
                    onPostDeleted={(deletedId) => {
                      setPosts((prev) => prev.filter((item) => item.postId !== deletedId));
                    }}
                  />
                </div>
              </section>
            )}

            {/* Empty Channel Home State */}
            {!loadingVideos && !loadingShorts && !loadingPlaylists && !loadingPosts &&
              videos.length === 0 && shorts.length === 0 && channelPlaylists.length === 0 && posts.length === 0 && (
              <div className="mx-3.5 sm:mx-0 py-16 px-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl text-center flex flex-col items-center justify-center space-y-2.5 bg-slate-50/40 dark:bg-white/[0.01]">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-400 dark:text-slate-500">
                  <HomeIcon className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'इस चैनल पर अभी कोई सामग्री नहीं है' : 'This channel has no content yet'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isOwner
                    ? (isHindi ? 'अपना पहला वीडियो या क्लिप अपलोड करें और इसे अपने चैनल होम पर दिखाएं।' : 'Upload your first video or Clip to showcase it on your channel Home.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई वीडियो, क्लिप या पोस्ट अपलोड नहीं किया है।' : 'This creator has not shared any videos, Clips, or posts yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="mt-2 px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload video'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* VIDEOS TAB */}
        {activeTab === 'videos' && (
          <div className="space-y-4">
            {(videos.length > 0 || loadingVideos) && (
              <div className="px-3.5 sm:px-0">
                <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-lg gap-0.5">
                  {(['latest', 'popular', 'oldest'] as const).map((mode) => {
                    const labels = {
                      latest: isHindi ? 'नवीनतम' : 'Latest',
                      popular: isHindi ? 'लोकप्रिय' : 'Popular',
                      oldest: isHindi ? 'पुराने' : 'Oldest',
                    };
                    const active = videoSort === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setVideoSort(mode)}
                        className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                          active
                            ? 'bg-white dark:bg-[#1a1a1a] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {labels[mode]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {loadingVideos ? (
              <VideoGrid
                videos={[]}
                loading={true}
                fullBleedMobile={true}
                gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4 sm:gap-6"
              />
            ) : sortedVideos.length > 0 ? (
              <VideoGrid
                videos={sortedVideos}
                loading={false}
                hideNotInterested={true}
                fullBleedMobile={true}
                gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4 sm:gap-6"
              />
            ) : (
              <div className="mx-3.5 sm:mx-0 py-16 px-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl text-center flex flex-col items-center justify-center space-y-2.5 bg-slate-50/40 dark:bg-white/[0.01]">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-400 dark:text-slate-500">
                  <VideoIcon className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'कोई वीडियो उपलब्ध नहीं है' : 'No videos uploaded yet'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isOwner
                    ? (isHindi ? 'अपना पहला वीडियो अपलोड करें और दर्शकों के साथ साझा करें।' : 'Upload your first video to share it with your followers.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई मानक वीडियो अपलोड नहीं किया है।' : 'This creator has not uploaded any standard videos yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="mt-2 px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload video'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* SHORTS / CLIPS TAB */}
        {activeTab === 'shorts' && (
          <div className="px-3.5 sm:px-0 space-y-4">
            {loadingShorts ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{ animationDelay: `${idx * 70}ms` }}
                    className="flex flex-col space-y-2 animate-pulse"
                  >
                    <div className="rounded-xl overflow-hidden aspect-[9/16] bg-slate-200 dark:bg-white/[0.06]" />
                    <div className="space-y-1.5 px-0.5">
                      <div className="h-3.5 bg-slate-200 dark:bg-white/[0.06] rounded w-[85%]" />
                      <div className="h-2.5 bg-slate-200 dark:bg-white/[0.06] rounded w-[50%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : shorts.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                {shorts.map((short) => (
                  <a
                    key={short.videoId}
                    href={`/clips/${encodeURIComponent(short.videoId)}?creator=${encodeURIComponent(short.creatorId)}`}
                    draggable={true}
                    title={short.title}
                    onClick={(e) => {
                      if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                      e.preventDefault();
                      navigate('clips', short.videoId, { creator: short.creatorId });
                    }}
                    className="group flex flex-col cursor-pointer"
                  >
                    <div className="relative rounded-xl overflow-hidden aspect-[9/16] bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08]">
                      {short.thumbnailUrl ? (
                        <img
                          src={short.thumbnailUrl}
                          alt={short.title}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none select-none"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-600">
                          <Zap className="w-8 h-8" />
                        </div>
                      )}

                      {short.visibility !== 'public' && currentUser?.uid === short.creatorId && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-medium text-white capitalize pointer-events-none">
                          {short.visibility}
                        </div>
                      )}

                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-black/20">
                        <div className="w-10 h-10 rounded-full bg-black/60 flex items-center justify-center text-white">
                          <Play className="w-4 h-4 fill-white ml-0.5" />
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 px-0.5 space-y-0.5">
                      <h4 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {short.title}
                      </h4>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatLocalizedViews(short.viewsCount || 0)}</span>
                        {short.createdAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{formatTime(short.createdAt)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <div className="py-16 px-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl text-center flex flex-col items-center justify-center space-y-2.5 bg-slate-50/40 dark:bg-white/[0.01]">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500 flex items-center justify-center">
                  <Zap className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'अभी कोई क्लिप नहीं' : 'No Clips yet'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isOwner
                    ? (isHindi ? '60 सेकंड तक के वर्टिकल क्लिप्स बनाएं और अधिक दर्शकों तक पहुंचें।' : 'Share vertical videos up to 60 seconds with SocialIndia Clips.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई क्लिप प्रकाशित नहीं किया है।' : 'This creator has not published any Clips yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="mt-2 px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'क्लिप बनाएं' : 'Create Clip'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* PLAYLISTS TAB */}
        {activeTab === 'playlists' && (
          <div className="px-3.5 sm:px-0 space-y-4">
            {loadingPlaylists ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} style={{ animationDelay: `${idx * 80}ms` }} className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden animate-pulse">
                    <div className="aspect-video bg-slate-200 dark:bg-white/[0.06]" />
                    <div className="p-4 space-y-2">
                      <div className="h-4 bg-slate-200 dark:bg-white/[0.06] rounded w-[75%]" />
                      <div className="h-3 bg-slate-200 dark:bg-white/[0.06] rounded w-[50%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : channelPlaylists.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {channelPlaylists.map((pl) => {
                  const plTargetUrl = pl.videoIds && pl.videoIds.length > 0
                    ? `/watch/${pl.videoIds[0]}?list=${pl.playlistId}`
                    : `/playlists/${pl.playlistId}`;
                  return (
                    <a
                      key={pl.playlistId}
                      href={plTargetUrl}
                      draggable={true}
                      title={pl.title}
                      onClick={(e) => {
                        if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.preventDefault();
                        if (pl.videoIds && pl.videoIds.length > 0) {
                          navigate('watch', pl.videoIds[0], { list: pl.playlistId });
                        } else {
                          addToast(isHindi ? 'यह प्लेलिस्ट अभी खाली है।' : 'This playlist is currently empty.', 'info');
                        }
                      }}
                      className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] rounded-xl overflow-hidden transition-colors cursor-pointer group block"
                    >
                      <div className="aspect-video bg-slate-100 dark:bg-white/[0.05] relative overflow-hidden flex items-center justify-center">
                        {pl.thumbnailUrl ? (
                          <img
                            src={pl.thumbnailUrl}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none select-none"
                          />
                        ) : (
                          <Film className="w-9 h-9 text-slate-400 dark:text-slate-600" />
                        )}

                        <div className="absolute inset-y-0 right-0 w-1/3 bg-black/75 flex flex-col items-center justify-center text-white p-2 pointer-events-none">
                          <Bookmark className="w-4 h-4 mb-1 text-white/80" />
                          <span className="text-sm font-semibold tabular-nums">{pl.videoIds?.length || 0}</span>
                          <span className="text-[11px] text-white/75">{isHindi ? 'वीडियो' : 'videos'}</span>
                        </div>

                        {pl.isPrivate && (
                          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 flex items-center gap-1 text-[11px] text-white font-medium pointer-events-none">
                            <Lock className="w-3 h-3" />
                            <span>{isHindi ? 'निजी' : 'Private'}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 space-y-1">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {pl.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {pl.description || (isHindi ? 'SocialIndia पर निर्मित प्लेलिस्ट' : 'Playlist on SocialIndia')}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="py-16 px-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl text-center flex flex-col items-center justify-center space-y-2.5 bg-slate-50/40 dark:bg-white/[0.01]">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-400 dark:text-slate-500">
                  <Bookmark className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'कोई प्लेलिस्ट नहीं है' : 'No playlists yet'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isOwner
                    ? (isHindi ? 'अपने वीडियो को श्रेणियों में व्यवस्थित करने के लिए प्लेलिस्ट बनाएं।' : 'Group your videos into playlists so viewers can watch series easily.')
                    : (isHindi ? 'इस चैनल द्वारा अभी तक कोई सार्वजनिक प्लेलिस्ट नहीं बनाई गई है।' : 'No public playlists created by this channel yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('playlists')}
                    className="mt-2 px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'प्लेलिस्ट प्रबंधित करें' : 'Manage playlists'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* COMMUNITY / POSTS TAB */}
        {activeTab === 'posts' && (
          <div className="px-3.5 sm:px-0 max-w-2xl mx-auto space-y-5">
            {isOwner && (
              <div id="creator-post-creation-box" className="scroll-mt-20">
                <CreatePostBox
                  onPostCreated={() => {
                    postService.getPosts({ authorId: creator.uid }).then(setPosts);
                  }}
                />
              </div>
            )}

            {loadingPosts ? (
              <div className="space-y-4">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{ animationDelay: `${idx * 100}ms` }}
                    className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-4 animate-pulse"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 bg-slate-200 dark:bg-white/[0.06] rounded w-36" />
                        <div className="h-2.5 bg-slate-200 dark:bg-white/[0.06] rounded w-24" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="h-3.5 bg-slate-200 dark:bg-white/[0.06] rounded w-[90%]" />
                      <div className="h-3.5 bg-slate-200 dark:bg-white/[0.06] rounded w-[70%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="py-16 px-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-xl text-center flex flex-col items-center justify-center space-y-2.5 bg-slate-50/40 dark:bg-white/[0.01]">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-400 dark:text-slate-500">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'अभी कोई कम्युनिटी पोस्ट नहीं है' : 'No community posts yet'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isOwner
                    ? (isHindi ? 'ऊपर दिए गए बॉक्स से अपनी पहली पोस्ट, पोल या फोटो साझा करें।' : 'Publish your first update, poll, or photo above to engage your audience.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई कम्युनिटी पोस्ट साझा नहीं की है।' : 'This creator has not published any community posts yet.')}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((p) => (
                  <PostCard
                    key={p.postId}
                    post={p}
                    onPostDeleted={(deletedId) => {
                      setPosts((prev) => prev.filter((item) => item.postId !== deletedId));
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ABOUT TAB */}
        {activeTab === 'about' && (
          <div className="px-3.5 sm:px-0 grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Description & Details (Left 2 cols) */}
            <div className="md:col-span-2 space-y-5">
              <div className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] p-5 rounded-xl space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isHindi ? 'चैनल विवरण' : 'Description'}
                  </h3>
                  {isOwner && !isEditingBio && (
                    <button
                      type="button"
                      onClick={() => {
                        setBioDraft(creator.bio || '');
                        setIsEditingBio(true);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>
                        {creator.bio && creator.bio.trim()
                          ? (isHindi ? 'बदलें' : 'Edit')
                          : (isHindi ? 'विवरण जोड़ें' : 'Add description')}
                      </span>
                    </button>
                  )}
                </div>

                {isOwner && isEditingBio ? (
                  <div className="space-y-3">
                    <textarea
                      rows={4}
                      maxLength={1000}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      placeholder={isHindi ? 'दर्शकों को अपने चैनल के बारे में बताएं...' : 'Tell viewers about your channel.'}
                      className="w-full p-3 bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 resize-y"
                      autoFocus
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400 tabular-nums">
                        {bioDraft.length}/1000
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBioDraft(creator.bio || '');
                            setIsEditingBio(false);
                          }}
                          className="px-3.5 py-1.5 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                        >
                          {isHindi ? 'रद्द करें' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={isSavingBio}
                          onClick={handleSaveBio}
                          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {isSavingBio ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'सेव करें' : 'Save')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : creator.bio && creator.bio.trim() ? (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {creator.bio.trim()}
                  </p>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {isOwner
                      ? (isHindi ? 'अभी तक कोई विवरण नहीं जोड़ा गया है। दर्शकों को अपने चैनल के बारे में बताने के लिए विवरण जोड़ें।' : 'No description yet. Add a description to tell viewers about your channel.')
                      : (isHindi ? 'इस क्रिएटर ने अभी तक कोई विवरण नहीं जोड़ा है।' : 'No description has been added yet.')}
                  </p>
                )}
              </div>

              {/* Details & Location Card */}
              <div className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] p-5 rounded-xl space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'विवरण व स्थान' : 'Details'}
                </h3>

                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs sm:text-[13px]">
                  <div className="flex items-center justify-between py-2.5 gap-3">
                    <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                      <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{isHindi ? 'स्थान / देश' : 'Country'}</span>
                    </span>
                    {isOwner && isEditingCountry ? (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={(selectedCountry || 'Not selected').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected'}
                          onChange={(e) => setSelectedCountry(e.target.value)}
                          className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-lg font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        >
                          <option value="Not selected">{isHindi ? 'चयनित नहीं' : 'Not selected'}</option>
                          <option value="India">India 🇮🇳</option>
                          <option value="United States">United States 🇺🇸</option>
                          <option value="United Kingdom">United Kingdom 🇬🇧</option>
                          <option value="Canada">Canada 🇨🇦</option>
                          <option value="Australia">Australia 🇦🇺</option>
                          <option value="United Arab Emirates">United Arab Emirates 🇦🇪</option>
                          <option value="Singapore">Singapore 🇸🇬</option>
                          <option value="Germany">Germany 🇩🇪</option>
                          <option value="France">France 🇫🇷</option>
                          <option value="Japan">Japan 🇯🇵</option>
                          <option value="Brazil">Brazil 🇧🇷</option>
                          <option value="Nepal">Nepal 🇳🇵</option>
                          <option value="Bangladesh">Bangladesh 🇧🇩</option>
                          <option value="Saudi Arabia">Saudi Arabia 🇸🇦</option>
                          <option value="South Africa">South Africa 🇿🇦</option>
                          <option value="Indonesia">Indonesia 🇮🇩</option>
                          <option value="Malaysia">Malaysia 🇲🇾</option>
                          <option value="Pakistan">Pakistan 🇵🇰</option>
                          <option value="Sri Lanka">Sri Lanka 🇱🇰</option>
                          <option value="Russia">Russia 🇷🇺</option>
                          <option value="New Zealand">New Zealand 🇳🇿</option>
                          <option value="Netherlands">Netherlands 🇳🇱</option>
                          <option value="Italy">Italy 🇮🇹</option>
                          <option value="Spain">Spain 🇪🇸</option>
                        </select>
                        <button
                          type="button"
                          disabled={isSavingCountry}
                          onClick={handleSaveCountry}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isSavingCountry ? '...' : (isHindi ? 'सेव' : 'Save')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingCountry(false)}
                          className="p-1.5 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
                          aria-label={isHindi ? 'रद्द करें' : 'Cancel'}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-900 dark:text-white font-medium">
                          {formatCountryDisplay(creator.country || (isOwner ? currentUserProfile?.country : '') || 'Not selected', isHindi)}
                        </span>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCountry((creator.country || currentUserProfile?.country || 'Not selected').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected');
                              setIsEditingCountry(true);
                            }}
                            className="text-blue-600 dark:text-blue-400 hover:underline text-xs font-medium cursor-pointer"
                          >
                            {isHindi ? 'बदलें' : 'Edit'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between py-2.5 gap-3">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isHindi ? 'चैनल हैंडल' : 'Handle'}
                    </span>
                    <span className="text-slate-900 dark:text-white font-mono text-xs">@{creator.username}</span>
                  </div>

                  {normalizedWebsite && (
                    <div className="flex items-center justify-between py-2.5 gap-3">
                      <span className="text-slate-500 dark:text-slate-400">
                        {isHindi ? 'वेबसाइट' : 'Website'}
                      </span>
                      <a
                        href={normalizedWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium truncate max-w-[240px]"
                      >
                        <span className="truncate">{normalizedWebsite.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Stats Card (Right 1 col) */}
            <div>
              <div className="bg-white dark:bg-[#141414] border border-slate-200/80 dark:border-white/[0.08] p-5 rounded-xl space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'चैनल आँकड़े' : 'Stats'}
                </h3>

                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs sm:text-[13px]">
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'शामिल हुए' : 'Joined'}</span>
                    <span className="font-medium text-slate-900 dark:text-white tabular-nums">
                      {creator.createdAt
                        ? new Date(creator.createdAt).toLocaleDateString(isHindi ? 'hi-IN' : 'en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'Recently'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'कुल व्यूज' : 'Total views'}</span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {totalViews.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'फ़ॉलोअर्स' : 'Followers'}</span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {(creator.followersCount || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'कुल वीडियो' : 'Total videos'}</span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {(videos.length + shorts.length).toLocaleString()}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleShareChannel}
                  className="w-full py-2 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-800 dark:text-slate-100 font-semibold text-xs rounded-lg inline-flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/[0.08] cursor-pointer transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'चैनल शेयर करें' : 'Share channel'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CHANNEL BANNER PREVIEW & CONFIRMATION MODAL */}
      {bannerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-2xl w-full p-5 sm:p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'चैनल बैनर प्रीव्यू' : 'Channel banner'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBannerModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{isHindi ? 'सुझाया गया आकार: 2048 x 1152 px' : 'Recommended size: 2048 × 1152 px'}</span>
                {bannerPreview && (
                  <span className="text-blue-600 dark:text-blue-400 font-medium inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'चयनित' : 'Ready to save'}</span>
                  </span>
                )}
              </div>

              <div className="w-full h-40 sm:h-52 rounded-xl bg-slate-950 overflow-hidden relative border border-slate-200 dark:border-white/[0.08] flex items-center justify-center">
                {bannerPreview ? (
                  <img
                    src={bannerPreview}
                    alt="Banner preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-medium text-slate-400">
                    {isHindi ? 'कोई इमेज नहीं चुनी गई' : 'No banner image selected'}
                  </span>
                )}
                <div className="absolute inset-x-8 sm:inset-x-16 inset-y-6 sm:inset-y-8 border border-white/40 border-dashed rounded-lg pointer-events-none flex items-start justify-end p-2">
                  <span className="text-[11px] font-medium bg-black/65 text-white/90 px-2 py-0.5 rounded">
                    {isHindi ? 'सभी डिवाइस पर दृश्य' : 'Safe area'}
                  </span>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-4 flex items-center gap-2.5">
                  <UserAvatar
                    uid={creator.uid}
                    fallbackPhotoURL={creator.photoURL}
                    fallbackDisplayName={creator.displayName}
                    size="sm"
                    className="w-9 h-9 border border-white/80 text-xs"
                  />
                  <div>
                    <span className="text-xs font-semibold text-white block">{creator.displayName}</span>
                    <span className="text-[11px] text-white/80 block">@{creator.username}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-white/[0.03] rounded-xl border border-slate-200/70 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 bg-white dark:bg-[#1a1a1a] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 font-medium text-xs rounded-lg inline-flex items-center justify-center gap-2 border border-slate-200 dark:border-white/[0.1] cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isHindi ? 'गैलरी से फोटो चुनें' : 'Choose from device'}</span>
              </button>

              {creator.bannerURL && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  disabled={isSavingBanner}
                  className="px-3 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बैनर हटाएं' : 'Remove banner'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                {isHindi ? 'या सोशलइंडिया थीम चुनें' : 'Curated themes'}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => setBannerPreview(preset.url)}
                    className={`relative rounded-lg overflow-hidden aspect-video border-2 transition-all cursor-pointer group text-left ${
                      bannerPreview === preset.url
                        ? 'border-blue-600 ring-2 ring-blue-600/20'
                        : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.2]'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent p-2 flex flex-col justify-end">
                      <span className="text-[11px] font-medium text-white truncate">{preset.name}</span>
                    </div>
                    {bannerPreview === preset.url && (
                      <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-blue-600 rounded-full flex items-center justify-center text-white">
                        <Check className="w-3 h-3 stroke-[2.5]" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setBannerModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg cursor-pointer transition-colors"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveBanner}
                disabled={isSavingBanner || !bannerPreview}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors"
              >
                {isSavingBanner ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{isHindi ? 'बैनर सेव करें' : 'Save banner'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHANNEL REPORT MODAL */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleReportChannel}
            className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? `चैनल रिपोर्ट करें: @${creator.username}` : `Report @${creator.username}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isHindi ? 'रिपोर्ट करने का कारण' : 'Reason for reporting'}
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReportCategory)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              >
                <option value="harassment">Harassment or Cyberbullying</option>
                <option value="impersonation">Impersonation / Fake Identity</option>
                <option value="copyright">Copyright Infringement</option>
                <option value="illegal">Illegal or Dangerous Content</option>
                <option value="privacy">Privacy Violation / Doxxing</option>
                <option value="child_safety">Child Harmful / Child Safety</option>
                <option value="spam">Spam, Scams or Bots</option>
                <option value="sensitive_24h">Urgent 24h Takedown (Intimate / Sexual content)</option>
                <option value="other">Other Violation</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isHindi ? 'अतिरिक्त विवरण' : 'Additional details'}
              </label>
              <textarea
                required
                rows={3}
                placeholder={isHindi ? 'कृपया बताएं कि यह चैनल दिशानिर्देशों का उल्लंघन कैसे करता है...' : 'Describe why this channel violates SocialIndia guidelines...'}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg cursor-pointer transition-colors"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-lg disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isSubmittingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                <span>{isHindi ? 'रिपोर्ट सबमिट करें' : 'Submit report'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
