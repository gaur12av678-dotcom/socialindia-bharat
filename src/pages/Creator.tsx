import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { userService } from '../services/userService';
import { videoService } from '../services/videoService';
import { subscriptionService } from '../services/subscriptionService';
import { playlistService } from '../services/playlistService';
import { reportService } from '../services/reportService';
import { postService } from '../services/postService';
import { User, Video, Playlist, ReportCategory, CommunityPost } from '../types';
import { VideoGrid } from '../components/VideoGrid';
import { PostCard } from '../components/community/PostCard';
import { CreatePostBox } from '../components/community/CreatePostBox';
import { getInitials, formatSubscribers, formatViews, formatTimeAgo } from '../utils/videoUtils';
import { compressBanner, compressAvatar } from '../utils/imageUtils';
import { UserAvatar, updateUserAvatarCache } from '../components/UserAvatar';
import { openShareModal } from '../components/ShareModal';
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
  Sparkles,
  Loader2,
  Play,
  Plus,
  Lock,
  Eye,
  Flame,
  Globe,
  CheckCircle2,
  Trash2
} from 'lucide-react';

const BANNER_PRESETS = [
  { name: 'Bharat Neon Skyline', url: 'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=1600&q=80' },
  { name: 'Cyber Delhi Gate', url: 'https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=1600&q=80' },
  { name: 'Himalayan Sunrise', url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1600&q=80' },
  { name: 'Mumbai Tech Matrix', url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1600&q=80' },
  { name: 'Vibrant Festival Beats', url: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1600&q=80' },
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

const formatCountryDisplay = (raw?: string) => {
  if (!raw || !raw.trim()) return 'India 🇮🇳';
  const c = raw.trim();
  if (/[\uD83C-\uDBFF\uDC00-\uDFFF]/.test(c)) return c;
  const clean = c.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim();
  const flag = COUNTRY_FLAGS[clean] || COUNTRY_FLAGS[Object.keys(COUNTRY_FLAGS).find(k => k.toLowerCase() === clean.toLowerCase()) || ''] || '🇮🇳';
  return `${clean} ${flag}`;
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
  const { t, isHindi } = useTranslation();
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

  const resolveTab = (subTabStr?: string): 'videos' | 'shorts' | 'playlists' | 'posts' | 'about' => {
    const raw = (subTabStr || '').toLowerCase().trim();
    if (raw === 'shorts' || raw === 'short') return 'shorts';
    if (raw === 'playlists' || raw === 'playlist') return 'playlists';
    if (raw === 'posts' || raw === 'community' || raw === 'post') return 'posts';
    if (raw === 'about' || raw === 'info') return 'about';
    return 'videos';
  };

  const [activeTab, setActiveTab] = useState<'videos' | 'shorts' | 'playlists' | 'posts' | 'about'>(() => {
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

  const handleTabChange = (newTab: 'videos' | 'shorts' | 'playlists' | 'posts' | 'about') => {
    setActiveTab(newTab);
    const channelHandle = creator?.username || targetUsername || (currentUserProfile?.username ? currentUserProfile.username : '');
    if (channelHandle) {
      const cleanHandle = channelHandle.startsWith('@') ? channelHandle : `@${channelHandle}`;
      const newHash = newTab === 'videos' ? `#/${cleanHandle}` : `#/${cleanHandle}/${newTab}`;
      if (window.location.hash !== newHash) {
        window.location.hash = newHash;
      }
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
  const [isSavingBanner, setIsSavingBanner] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  // Channel Report Modal State
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportCategory>('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Channel Country State & Synchronization
  const [isEditingCountry, setIsEditingCountry] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<string>(() => creator?.country || currentUserProfile?.country || 'India');
  const [isSavingCountry, setIsSavingCountry] = useState(false);

  useEffect(() => {
    if (creator?.country) {
      setSelectedCountry(creator.country.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim());
    } else if (currentUserProfile?.country) {
      setSelectedCountry(currentUserProfile.country.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim());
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
      const cleanCountry = selectedCountry.replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'India';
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
              bannerURL: 'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=1600&q=80',
              bio: '',
              country: 'India',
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
              bannerURL: 'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=1600&q=80',
              bio: '',
              country: 'India',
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
      <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-8 animate-pulse">
        {/* Banner Skeleton */}
        <div className="h-48 md:h-72 bg-slate-200 dark:bg-[#1E293B] rounded-3xl w-full" />
        
        {/* Channel Details Skeleton */}
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 px-4">
          <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 bg-slate-300 dark:bg-[#334155] rounded-full shrink-0 -mt-12 sm:-mt-16 border-4 border-white dark:border-[#0f172a]" />
          <div className="flex-1 space-y-3 text-center sm:text-left pt-2">
            <div className="h-7 bg-slate-200 dark:bg-[#1E293B] rounded-xl w-48 mx-auto sm:mx-0" />
            <div className="h-4 bg-slate-200 dark:bg-[#1E293B] rounded-lg w-36 mx-auto sm:mx-0" />
            <div className="h-4 bg-slate-200 dark:bg-[#1E293B] rounded-lg w-64 mx-auto sm:mx-0" />
            <div className="flex gap-3 pt-2 justify-center sm:justify-start">
              <div className="h-10 w-32 bg-slate-200 dark:bg-[#1E293B] rounded-2xl" />
              <div className="h-10 w-28 bg-slate-200 dark:bg-[#1E293B] rounded-2xl" />
            </div>
          </div>
        </div>

        {/* Tabs Skeleton */}
        <div className="flex gap-6 border-b border-slate-200 dark:border-slate-800 pb-3 px-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-8 w-20 bg-slate-200 dark:bg-[#1E293B] rounded-lg" />
          ))}
        </div>

        {/* Tab-matched Grid Skeleton */}
        {activeTab === 'shorts' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 px-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex flex-col space-y-2">
                <div className="aspect-[9/16] bg-slate-200 dark:bg-[#1E293B] rounded-2xl w-full" />
                <div className="h-3.5 bg-slate-200 dark:bg-[#1E293B] rounded-md w-[85%]" />
                <div className="h-2.5 bg-slate-200 dark:bg-[#1E293B] rounded-md w-[50%]" />
              </div>
            ))}
          </div>
        ) : activeTab === 'playlists' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 px-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="mx-auto w-[86%] h-2 rounded-t-xl bg-slate-200/80 dark:bg-slate-800/70" />
                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl overflow-hidden">
                  <div className="aspect-video bg-slate-200 dark:bg-[#1E293B] relative">
                    <div className="absolute inset-y-0 right-0 w-1/3 bg-slate-300/70 dark:bg-slate-700/70" />
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="h-4 bg-slate-200 dark:bg-[#1E293B] rounded-md w-[75%]" />
                    <div className="h-3 bg-slate-200 dark:bg-[#1E293B] rounded-md w-[50%]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 px-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="space-y-3">
                <div className="aspect-video bg-slate-200 dark:bg-[#1E293B] rounded-2xl w-full" />
                <div className="flex gap-3">
                  <div className="w-10 h-10 bg-slate-200 dark:bg-[#1E293B] rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-200 dark:bg-[#1E293B] rounded-lg w-[90%]" />
                    <div className="h-3 bg-slate-200 dark:bg-[#1E293B] rounded-lg w-[60%]" />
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
          <div className="w-16 h-16 rounded-3xl bg-blue-50 dark:bg-blue-950/40 text-[#2563eb] dark:text-[#3b82f6] flex items-center justify-center mb-4 shadow-sm border border-blue-100 dark:border-blue-900/50">
            <UserX className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-black text-slate-900 dark:text-white">
            {isHindi ? 'अपनी प्रोफ़ाइल व चैनल देखें' : 'Sign In to View Your Channel & Profile'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-sm mt-1.5 leading-relaxed">
            {isHindi 
              ? 'अपने वीडियो, प्लेलिस्ट, एनालिटिक्स और चैनल अनुकूलन तक पहुँचने के लिए कृपया साइन इन करें।' 
              : 'Please sign in to access your channel uploads, followers, custom banner, and creator studio.'}
          </p>
          <button 
            onClick={() => navigate('login')}
            className="mt-6 px-6 py-3 bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md shadow-blue-500/20 cursor-pointer active:scale-95 transition-all"
          >
            {isHindi ? 'अभी साइन इन करें' : 'Sign In Now'}
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
        <UserX className="w-12 h-12 text-slate-400 mb-4" />
        <h3 className="text-lg font-bold">{isHindi ? 'क्रिएटर प्रोफ़ाइल नहीं मिली' : 'Creator Profile Not Found'}</h3>
        <p className="text-sm text-slate-500 mt-1 max-w-sm">
          {isHindi ? 'यूज़रनेम' : 'No channel was found registered with username'} "<strong>{targetUsername || 'unknown'}</strong>".
        </p>
        <div className="flex gap-3 mt-4">
          <button 
            onClick={() => navigate('home')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs cursor-pointer shadow-md"
          >
            {isHindi ? 'होम पर जाएं' : 'Return Home'}
          </button>
          <button 
            onClick={() => navigate('trending')}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-semibold rounded-xl text-xs cursor-pointer"
          >
            {isHindi ? 'ट्रेंडिंग क्रिएटर देखें' : 'Explore Creators'}
          </button>
        </div>
      </div>
    );
  }

  const handleShareChannel = () => {
    if (!creator) return;
    const channelUrl = creator.username
      ? `${window.location.origin}/#/@${creator.username}`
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
      addToast(isHindi ? '🎉 चैनल अवतार स्थायी रूप से अपडेट हो गया!' : '🎉 Channel avatar updated permanently!', 'success');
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
      addToast(isHindi ? '🎉 चैनल बैनर स्थायी रूप से अपडेट हो गया!' : '🎉 Channel banner updated permanently!', 'success');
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

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      
      {/* Hidden File Input for Device/Gallery Banner Selection (YouTube-style) */}
      <input 
        type="file" 
        ref={fileInputRef} 
        accept="image/*" 
        onChange={handleBannerFileSelect} 
        className="hidden" 
      />

      {/* YOUTUBE-STYLE CHANNEL HEADER */}
      {creator.bannerURL ? (
        /* 1. CHANNEL WITH CUSTOM BANNER */
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl overflow-hidden shadow-xs">
          <div className="relative w-full h-40 sm:h-52 md:h-64 overflow-hidden flex items-center justify-center group/banner bg-slate-900">
            {/* Mobile Back Button */}
            <button
              onClick={() => navigate('home')}
              style={{ backgroundColor: 'rgba(0, 0, 0, 0.75)', color: '#ffffff' }}
              className="absolute top-3 left-3 md:hidden p-2 text-white rounded-xl flex items-center justify-center transition-all border border-white/20 cursor-pointer shadow-md z-30"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <img 
              src={creator.bannerURL} 
              alt={`${creator.displayName} Banner`} 
              className="w-full h-full object-cover group-hover/banner:scale-101 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />

            {isOwner && (
              <button
                type="button"
                onClick={handleOpenBannerPicker}
                className="absolute top-3 right-3 sm:top-4 sm:right-4 px-3.5 py-2 bg-slate-900/90 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all border border-white/40 cursor-pointer shadow-xl active:scale-95 z-30"
                title={isHindi ? 'सीधे गैलरी या डिवाइस से बैनर चुनें' : 'Choose Channel Banner from Gallery/Device'}
              >
                <Camera className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{isHindi ? 'बैनर बदलें' : 'Change Banner'}</span>
              </button>
            )}
          </div>

          <div className="p-4 sm:p-6 pt-0 flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 text-center sm:text-left relative">
            {/* Overlapping Avatar */}
            <div className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full border-4 border-white dark:border-[#111827] shadow-xl overflow-hidden shrink-0 -mt-10 sm:-mt-12 z-10 relative group bg-slate-100 dark:bg-slate-800">
              <UserAvatar 
                uid={creator.uid}
                fallbackPhotoURL={creator.photoURL}
                fallbackDisplayName={creator.displayName}
                size="xl"
                className="w-full h-full text-2xl sm:text-3xl"
              />
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition-opacity cursor-pointer rounded-full"
                    title="Change Avatar"
                  >
                    <Camera className="w-5 h-5" />
                    <span className="text-[9px] font-bold mt-0.5">Edit</span>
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

            {/* Channel Details */}
            <div className="flex-1 min-w-0 space-y-1.5 pt-1">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] flex items-center justify-center sm:justify-start gap-1.5">
                <span>{creator.displayName}</span>
                {isUserVerified(creator) && (
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm" title="Verified Channel" aria-label="Verified Channel">
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </h1>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
                <span className="font-bold text-slate-800 dark:text-slate-200">@{creator.username}</span>
                <span>•</span>
                <span>{isHindi ? `${formatSubscribers(creator.followersCount).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स` : formatSubscribers(creator.followersCount)}</span>
                <span>•</span>
                <span>{loadingVideos && loadingShorts ? '…' : videos.length + shorts.length} {isHindi ? 'वीडियो' : (!(loadingVideos && loadingShorts) && videos.length + shorts.length === 1 ? 'video' : 'videos')}</span>
              </div>
              {creator.bio && creator.bio.trim() ? (
                <p
                  onClick={() => handleTabChange('about')}
                  className="text-xs text-slate-700 dark:text-slate-300 max-w-2xl font-medium line-clamp-2 pt-1 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {creator.bio.trim()}
                  <span className="text-blue-600 dark:text-blue-400 font-semibold ml-1">...more</span>
                </p>
              ) : isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    setBioDraft('');
                    setIsEditingBio(true);
                    handleTabChange('about');
                  }}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-semibold pt-1 cursor-pointer transition-colors"
                >
                  {isHindi ? '+ चैनल विवरण जोड़ें' : '+ Add channel description'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTabChange('about')}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium pt-1 cursor-pointer transition-colors"
                >
                  {isHindi ? 'चैनल के बारे में अधिक जानें' : 'More about this channel'}
                  <span className="text-blue-600 dark:text-blue-400 font-semibold ml-1">›</span>
                </button>
              )}
            </div>

            {/* Action Buttons */}
            <div className="shrink-0 pt-2 sm:pt-4 flex flex-wrap items-center justify-center gap-2">
              {isOwner ? (
                <>
                  <button
                    onClick={() => navigate('upload')}
                    className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-2 border border-slate-300 dark:border-slate-700 cursor-pointer shadow-xs transition-all active:scale-95"
                  >
                    <Upload className="w-4 h-4 text-blue-500" />
                    <span>{isHindi ? 'वीडियो अपलोड' : 'Upload Video'}</span>
                  </button>
                  <button
                    onClick={handleShareChannel}
                    className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 cursor-pointer shadow-xs transition-all active:scale-95"
                  >
                    <Share2 className="w-4 h-4 text-blue-500" />
                    <span>{isHindi ? 'शेयर' : 'Share'}</span>
                  </button>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSubscribeToggle}
                    disabled={subscribing}
                    className={`min-w-[116px] justify-center px-6 py-2.5 rounded-full font-extrabold text-xs sm:text-sm tracking-wide transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-60 flex items-center gap-2 shrink-0 border ${
                      subscribed ? 'si-btn-following' : 'si-btn-follow'
                    }`}
                  >
                    {subscribed ? (
                      <>
                        <Check className="w-4 h-4 si-btn-following-check stroke-[3]" />
                        <span>{t('action_subscribed', 'Following')}</span>
                      </>
                    ) : (
                      <span>{t('action_subscribe', 'Follow')}</span>
                    )}
                  </button>
                  <button
                    onClick={() => navigate('chat', creator.uid)}
                    className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer shadow-xs transition-all"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-500" />
                    <span>{isHindi ? 'मैसेज' : 'Message'}</span>
                  </button>
                  <button
                    onClick={handleShareChannel}
                    className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer shadow-xs transition-all"
                  >
                    <Share2 className="w-4 h-4 text-blue-500" />
                    <span>{isHindi ? 'शेयर' : 'Share'}</span>
                  </button>
                  <button
                    onClick={() => setReportModalOpen(true)}
                    className="p-2 sm:p-2.5 bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-500 rounded-full transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                    title={isHindi ? 'चैनल रिपोर्ट करें' : 'Report Channel'}
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* 2. CHANNEL WITHOUT BANNER — EXACT YOUTUBE STYLE */
        <div className="pt-1 pb-4">
          {/* Mobile Back Button */}
          <div className="md:hidden pb-3">
            <button
              onClick={() => navigate('home')}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl flex items-center gap-1.5 text-xs font-bold transition-all border border-slate-200 dark:border-slate-700 cursor-pointer shadow-xs active:scale-95"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              <span>{isHindi ? 'होम' : 'Home'}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-8 text-center sm:text-left">
            {/* Circular Avatar on Left */}
            <div className="w-28 h-28 sm:w-36 sm:h-36 md:w-40 md:h-40 rounded-full overflow-hidden shrink-0 border-2 border-slate-200 dark:border-slate-700 shadow-md relative group bg-slate-100 dark:bg-slate-800">
              <UserAvatar 
                uid={creator.uid}
                fallbackPhotoURL={creator.photoURL}
                fallbackDisplayName={creator.displayName}
                size="xl"
                className="w-full h-full text-3xl sm:text-5xl"
              />
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition-opacity cursor-pointer rounded-full"
                    title="Change Avatar"
                  >
                    <Camera className="w-6 h-6" />
                    <span className="text-[10px] font-bold mt-1">Edit</span>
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

            {/* Details on Right */}
            <div className="flex-1 min-w-0 space-y-2 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-center sm:justify-start">
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center justify-center sm:justify-start gap-2">
                  <span>{creator.displayName}</span>
                  {isUserVerified(creator) && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm" title="Verified Channel" aria-label="Verified Channel">
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  )}
                </h1>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-800 dark:text-slate-200">@{creator.username}</span>
                <span>•</span>
                <span>{isHindi ? `${formatSubscribers(creator.followersCount).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स` : formatSubscribers(creator.followersCount)}</span>
                <span>•</span>
                <span>{loadingVideos && loadingShorts ? '…' : videos.length + shorts.length} {isHindi ? 'वीडियो' : (!(loadingVideos && loadingShorts) && videos.length + shorts.length === 1 ? 'video' : 'videos')}</span>
              </div>

              {creator.bio && creator.bio.trim() ? (
                <p 
                  onClick={() => handleTabChange('about')}
                  className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl font-normal line-clamp-2 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                  title={isHindi ? "चैनल के बारे में और जानें" : "More about this channel"}
                >
                  {creator.bio.trim()}
                  <span className="text-blue-600 dark:text-blue-400 font-semibold ml-1">...more</span>
                </p>
              ) : isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    setBioDraft('');
                    setIsEditingBio(true);
                    handleTabChange('about');
                  }}
                  className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-semibold cursor-pointer transition-colors"
                >
                  {isHindi ? '+ चैनल विवरण जोड़ें' : '+ Add channel description'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTabChange('about')}
                  className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium cursor-pointer transition-colors"
                  title={isHindi ? "चैनल के बारे में और जानें" : "More about this channel"}
                >
                  {isHindi ? 'चैनल के बारे में अधिक जानें' : 'More about this channel'}
                  <span className="text-blue-600 dark:text-blue-400 font-semibold ml-1">›</span>
                </button>
              )}

              {/* Action Buttons Row */}
              <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                {isOwner ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('studio')}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 dark:bg-white text-black dark:text-black hover:bg-slate-200 dark:hover:bg-slate-100 border border-slate-300 dark:border-slate-600 font-extrabold text-xs sm:text-sm rounded-full flex items-center gap-2 cursor-pointer shadow-sm transition-all active:scale-95"
                    >
                      <SettingsIcon className="w-4 h-4 text-blue-400 dark:text-blue-600" />
                      <span>{t('nav_studio', 'Creator Studio')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('upload')}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-2 border border-slate-300 dark:border-slate-700 cursor-pointer shadow-xs transition-all active:scale-95"
                    >
                      <Upload className="w-4 h-4 text-blue-500" />
                      <span>{isHindi ? 'वीडियो अपलोड' : 'Upload Video'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenBannerPicker}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-2 border border-slate-300 dark:border-slate-700 cursor-pointer shadow-xs transition-all active:scale-95"
                      title={isHindi ? 'सीधे गैलरी या डिवाइस से बैनर जोड़ें' : 'Add banner from gallery/device'}
                    >
                      <Camera className="w-4 h-4 text-blue-500" />
                      <span>{isHindi ? 'बैनर जोड़ें' : 'Add Banner'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareChannel}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-2 border border-slate-300 dark:border-slate-700 cursor-pointer shadow-xs transition-all active:scale-95"
                    >
                      <Share2 className="w-4 h-4 text-blue-500" />
                      <span>{isHindi ? 'शेयर' : 'Share'}</span>
                    </button>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* SocialIndia Follow / Following Button */}
                    <button
                      type="button"
                      onClick={handleSubscribeToggle}
                      disabled={subscribing}
                      className={`min-w-[116px] justify-center px-6 py-2.5 rounded-full font-extrabold text-xs sm:text-sm tracking-wide transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-60 flex items-center gap-2 shrink-0 border ${
                        subscribed ? 'si-btn-following' : 'si-btn-follow'
                      }`}
                    >
                      {subscribed ? (
                        <>
                          <Check className="w-4 h-4 si-btn-following-check stroke-[3]" />
                          <span>{t('action_subscribed', 'Following')}</span>
                        </>
                      ) : (
                        <span>{t('action_subscribe', 'Follow')}</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('chat', creator.uid)}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer shadow-xs transition-all"
                    >
                      <MessageSquare className="w-4 h-4 text-blue-500" />
                      <span>{isHindi ? 'मैसेज' : 'Message'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShareChannel}
                      className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer shadow-xs transition-all"
                    >
                      <Share2 className="w-4 h-4 text-blue-500" />
                      <span>{isHindi ? 'शेयर' : 'Share'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      className="p-2 sm:p-2.5 bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-500 rounded-full transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                      title={isHindi ? 'चैनल रिपोर्ट करें' : 'Report Channel'}
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* YOUTUBE-STYLE PROFILE NAVIGATION TABS (All sections always available) */}
      <div className="flex border-b border-slate-200 dark:border-[#334155] gap-2 sm:gap-6 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        {/* Videos Tab */}
        <button
          type="button"
          onClick={() => handleTabChange('videos')}
          className={`pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap relative px-2 transition-colors ${activeTab === 'videos' ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          <VideoIcon className="w-4 h-4" />
          <span>{t('tab_videos', 'Videos')}</span>
          <span className="text-[11px] font-normal px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400">
            {loadingVideos && videos.length === 0 ? '…' : videos.length}
          </span>
          {activeTab === 'videos' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />}
        </button>

        {/* Shorts Tab */}
        <button
          type="button"
          onClick={() => handleTabChange('shorts')}
          className={`pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap relative px-2 transition-colors ${activeTab === 'shorts' ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          <Zap className="w-4 h-4 text-red-500 fill-red-500" />
          <span>{t('tab_shorts', 'Clips')}</span>
          <span className="text-[11px] font-normal px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400">
            {loadingShorts && shorts.length === 0 ? '…' : shorts.length}
          </span>
          {activeTab === 'shorts' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />}
        </button>

        {/* Playlists Tab */}
        <button
          type="button"
          onClick={() => handleTabChange('playlists')}
          className={`pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap relative px-2 transition-colors ${activeTab === 'playlists' ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          <Bookmark className="w-4 h-4" />
          <span>{t('tab_playlists', 'Playlists')}</span>
          <span className="text-[11px] font-normal px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400">
            {loadingPlaylists && channelPlaylists.length === 0 ? '…' : channelPlaylists.length}
          </span>
          {activeTab === 'playlists' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />}
        </button>

        {/* Posts Tab */}
        <button
          type="button"
          onClick={() => handleTabChange('posts')}
          className={`pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap relative px-2 transition-colors ${activeTab === 'posts' ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>{isHindi ? 'कम्युनिटी' : 'Community'}</span>
          <span className="text-[11px] font-normal px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400">
            {loadingPosts && posts.length === 0 ? '…' : posts.length}
          </span>
          {activeTab === 'posts' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />}
        </button>

        {/* About Tab */}
        <button
          type="button"
          onClick={() => handleTabChange('about')}
          className={`pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap relative px-2 transition-colors ${activeTab === 'about' ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          <Info className="w-4 h-4" />
          <span>{t('tab_about', 'About')}</span>
          {activeTab === 'about' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />}
        </button>
      </div>

      {/* Tab views layout */}
      <div className="pt-4">
        {/* VIDEOS TAB */}
        {activeTab === 'videos' && (
          <div className="space-y-4">
            {/* YouTube-style Filter Chips */}
            {(videos.length > 0 || loadingVideos) && (
              <div className="flex items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => setVideoSort('latest')}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-all ${
                    videoSort === 'latest'
                      ? 'si-chip-active shadow-xs'
                      : 'si-chip-inactive'
                  }`}
                >
                  {isHindi ? 'नवीनतम' : 'Latest'}
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSort('popular')}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-all flex items-center gap-1 ${
                    videoSort === 'popular'
                      ? 'si-chip-active shadow-xs'
                      : 'si-chip-inactive'
                  }`}
                >
                  <Flame className={`w-3.5 h-3.5 ${videoSort === 'popular' ? 'text-amber-300 dark:text-amber-500' : 'text-amber-500'}`} />
                  <span>{isHindi ? 'लोकप्रिय' : 'Popular'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSort('oldest')}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-all ${
                    videoSort === 'oldest'
                      ? 'si-chip-active shadow-xs'
                      : 'si-chip-inactive'
                  }`}
                >
                  {isHindi ? 'पुराने' : 'Oldest'}
                </button>
              </div>
            )}

            {loadingVideos ? (
              <VideoGrid videos={[]} loading={true} />
            ) : sortedVideos.length > 0 ? (
              <VideoGrid videos={sortedVideos} loading={false} hideNotInterested={true} />
            ) : (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400">
                  <VideoIcon className="w-8 h-8" />
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'कोई वीडियो उपलब्ध नहीं है' : 'No videos uploaded yet'}
                </h4>
                <p className="text-xs text-slate-500 max-w-sm">
                  {isOwner 
                    ? (isHindi ? 'अपनी पहली वीडियो अपलोड करें और दर्शकों के साथ साझा करें।' : 'Upload a video to get started. Start sharing your knowledge, entertainment, and creative moments.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई मानक वीडियो अपलोड नहीं किया है।' : 'This creator has not uploaded any standard videos yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="mt-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-full flex items-center gap-2 cursor-pointer shadow-sm transition-all"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload Video'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* SHORTS TAB (YouTube 9:16 Vertical Grid) */}
        {activeTab === 'shorts' && (
          <div className="space-y-4">
            {loadingShorts ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{ animationDelay: `${idx * 70}ms` }}
                    className="flex flex-col space-y-2 animate-pulse"
                  >
                    <div className="rounded-2xl overflow-hidden aspect-[9/16] bg-[#dbe2ee] dark:bg-slate-800 shadow-xs" />
                    <div className="space-y-1.5 px-0.5">
                      <div className="h-3.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[85%]" />
                      <div className="h-2.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[50%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : shorts.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                {shorts.map((short, idx) => (
                  <a
                    key={short.videoId}
                    href={`/clips/${encodeURIComponent(short.videoId)}?creator=${encodeURIComponent(short.creatorId)}`}
                    draggable={true}
                    title={short.title}
                    style={{ animationDelay: `${idx * 40}ms` }}
                    onClick={(e) => {
                      if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                      e.preventDefault();
                      navigate('clips', short.videoId, { creator: short.creatorId });
                    }}
                    className="group flex flex-col cursor-pointer si-card-animate"
                  >
                    {/* Clean 9:16 Clips Thumbnail (no title overlay) */}
                    <div className="relative rounded-2xl overflow-hidden aspect-[9/16] bg-slate-900 shadow-sm group-hover:shadow-lg transition-all duration-300">
                      {short.thumbnailUrl ? (
                        <img
                          src={short.thumbnailUrl}
                          alt={short.title}
                          draggable={false}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 pointer-events-none select-none"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full bg-linear-to-b from-indigo-950 via-slate-900 to-black flex items-center justify-center">
                          <Zap className="w-10 h-10 text-red-500/70" />
                        </div>
                      )}

                      {short.visibility !== 'public' && currentUser?.uid === short.creatorId && (
                        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 text-[9px] font-bold text-white capitalize pointer-events-none">
                          {short.visibility}
                        </div>
                      )}

                      {/* Hover Play Button */}
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-black/15">
                        <div className="w-12 h-12 rounded-full bg-white/25 backdrop-blur-md flex items-center justify-center text-white scale-90 group-hover:scale-100 transition-transform">
                          <Play className="w-5 h-5 fill-white ml-0.5" />
                        </div>
                      </div>
                    </div>

                    {/* Title & Views below thumbnail (YouTube Channel Shorts Style) */}
                    <div className="mt-2 px-0.5 space-y-0.5">
                      <h4 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {short.title}
                      </h4>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span>{formatViews(short.viewsCount || 0)}</span>
                        {short.createdAt && (
                          <>
                            <span>•</span>
                            <span className="truncate">{formatTimeAgo(short.createdAt)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-16 h-16 rounded-3xl bg-red-50 dark:bg-red-950/40 text-red-500 flex items-center justify-center">
                  <Zap className="w-8 h-8 fill-red-500" />
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'अभी कोई क्लिप नहीं' : 'No Clips yet'}
                </h4>
                <p className="text-xs text-slate-500 max-w-sm">
                  {isOwner 
                    ? (isHindi ? '60 सेकंड तक के वर्टिकल क्लिप्स बनाएं और अधिक दर्शकों तक पहुंचें!' : 'Share vertical videos up to 60 seconds with SocialIndia Clips to reach a wider audience.')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई क्लिप प्रकाशित नहीं किया है।' : 'This creator has not published any Clips yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('upload')}
                    className="mt-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-full flex items-center gap-2 cursor-pointer shadow-sm transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHindi ? 'क्लिप बनाएं' : 'Create Clip'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* PLAYLISTS TAB */}
        {activeTab === 'playlists' && (
          <div className="space-y-4">
            {loadingPlaylists ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} style={{ animationDelay: `${idx * 80}ms` }} className="space-y-1.5 animate-pulse">
                    <div className="mx-auto w-[86%] h-2 rounded-t-xl bg-[#dbe2ee]/80 dark:bg-slate-800/70" />
                    <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl overflow-hidden shadow-xs">
                      <div className="aspect-video bg-[#dbe2ee] dark:bg-slate-800 relative">
                        <div className="absolute inset-y-0 right-0 w-1/3 bg-[#cbd5e1]/80 dark:bg-slate-700/70 flex flex-col items-center justify-center gap-1.5">
                          <div className="w-4 h-4 rounded bg-white/40 dark:bg-slate-600" />
                          <div className="w-6 h-3 rounded bg-white/40 dark:bg-slate-600" />
                        </div>
                      </div>
                      <div className="p-4 space-y-2">
                        <div className="h-4 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[75%]" />
                        <div className="h-3 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[50%]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : channelPlaylists.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {channelPlaylists.map(pl => {
                  const plTargetUrl = pl.videoIds && pl.videoIds.length > 0 
                    ? `#/watch/${pl.videoIds[0]}?list=${pl.playlistId}` 
                    : `#/playlist/${pl.playlistId}`;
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
                      className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl overflow-hidden shadow-xs hover:shadow-lg transition-all cursor-pointer group block"
                    >
                      <div className="aspect-video bg-slate-900 relative overflow-hidden flex items-center justify-center">
                        {pl.thumbnailUrl ? (
                          <img src={pl.thumbnailUrl} alt={pl.title} draggable={false} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none select-none" />
                        ) : (
                          <Film className="w-10 h-10 text-slate-600" />
                        )}
                        
                        {/* Video Count Overlay (YouTube Style) */}
                        <div className="absolute inset-y-0 right-0 w-1/3 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center text-white p-2 pointer-events-none">
                          <Bookmark className="w-4 h-4 mb-1 text-slate-300" />
                          <span className="font-mono font-black text-sm">{pl.videoIds?.length || 0}</span>
                          <span className="text-[10px] uppercase font-bold text-slate-300">{isHindi ? 'वीडियो' : 'Videos'}</span>
                        </div>

                        {/* Lock badge for private playlist */}
                        {pl.isPrivate && (
                          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-xs flex items-center gap-1 text-[10px] text-amber-300 font-bold border border-amber-500/30 pointer-events-none">
                            <Lock className="w-3 h-3" />
                            <span>{isHindi ? 'निजी' : 'Private'}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 space-y-1">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white truncate group-hover:text-blue-500 transition-colors">
                          {pl.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 font-medium">
                          {pl.description || (isHindi ? "SocialIndia पर निर्मित प्लेलिस्ट" : "Playlist created on SocialIndia")}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400">
                  <Bookmark className="w-8 h-8" />
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'कोई प्लेलिस्ट नहीं है' : 'No playlists yet'}
                </h4>
                <p className="text-xs text-slate-500 max-w-sm">
                  {isOwner 
                    ? (isHindi ? 'अपने वीडियो को श्रेणियों में व्यवस्थित करने के लिए प्लेलिस्ट बनाएं।' : 'Group your videos into curated playlists so viewers can watch your series easily.')
                    : (isHindi ? 'इस चैनल द्वारा अभी तक कोई सार्वजनिक प्लेलिस्ट नहीं बनाई गई है।' : 'No public playlists created by this channel yet.')}
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('playlists')}
                    className="mt-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-full flex items-center gap-2 cursor-pointer shadow-sm transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHindi ? 'प्लेलिस्ट प्रबंधित करें' : 'Manage Playlists'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* COMMUNITY / POSTS TAB */}
        {activeTab === 'posts' && (
          <div className="max-w-2xl mx-auto space-y-5">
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
                  <div key={idx} style={{ animationDelay: `${idx * 100}ms` }} className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl p-5 space-y-4 shadow-xs animate-pulse">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#dbe2ee] dark:bg-slate-800 shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-36" />
                        <div className="h-2.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-24" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="h-3.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[90%]" />
                      <div className="h-3.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-md w-[70%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400">
                  <MessageSquare className="w-8 h-8" />
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'अभी कोई कम्युनिटी पोस्ट नहीं है' : 'No community posts yet'}
                </h4>
                <p className="text-xs text-slate-500 max-w-sm">
                  {isOwner 
                    ? (isHindi ? 'ऊपर दिए गए बॉक्स से अपनी पहली पोस्ट, इंटरैक्टिव पोल या फोटो साझा करें!' : 'Publish your first post, interactive poll or photo above to engage your audience!')
                    : (isHindi ? 'इस क्रिएटर ने अभी तक कोई कम्युनिटी पोस्ट साझा नहीं की है।' : 'This creator hasn’t published any community posts yet.')}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map(p => (
                  <PostCard 
                    key={p.postId} 
                    post={p} 
                    onPostDeleted={(deletedId) => {
                      setPosts(prev => prev.filter(item => item.postId !== deletedId));
                    }} 
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ABOUT TAB (YouTube Standard Multi-Card Info & Stats) */}
        {activeTab === 'about' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Description & Country Details (Left 2 cols) */}
            <div className="md:col-span-2 space-y-5">
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-6 rounded-3xl space-y-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase text-slate-900 dark:text-[#F8FAFC] tracking-wider">
                    {isHindi ? "चैनल विवरण" : "Description"}
                  </h3>
                  {isOwner && !isEditingBio && (
                    <button
                      type="button"
                      onClick={() => {
                        setBioDraft(creator.bio || '');
                        setIsEditingBio(true);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline text-xs font-bold cursor-pointer"
                    >
                      {creator.bio && creator.bio.trim()
                        ? (isHindi ? 'बदलें' : 'Edit')
                        : (isHindi ? '+ विवरण जोड़ें' : '+ Add description')}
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
                      placeholder={isHindi ? 'दर्शकों को अपने चैनल के बारे में बताएं...' : 'Tell viewers about your channel. Your description will appear in the About section of your channel.'}
                      className="w-full p-3.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 resize-y"
                      autoFocus
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400 font-medium">
                        {bioDraft.length}/1000
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBioDraft(creator.bio || '');
                            setIsEditingBio(false);
                          }}
                          className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {isHindi ? 'रद्द करें' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={isSavingBio}
                          onClick={handleSaveBio}
                          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {isSavingBio ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'सेव करें' : 'Save')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : creator.bio && creator.bio.trim() ? (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium whitespace-pre-wrap">
                    {creator.bio.trim()}
                  </p>
                ) : (
                  <p className="text-xs sm:text-sm text-slate-400 dark:text-slate-500 italic">
                    {isOwner
                      ? (isHindi ? 'अभी तक कोई विवरण नहीं जोड़ा गया है। दर्शकों को अपने चैनल के बारे में बताने के लिए विवरण जोड़ें।' : 'No description yet. Add a description to tell viewers about your channel.')
                      : (isHindi ? 'इस क्रिएटर ने अभी तक कोई विवरण नहीं जोड़ा है।' : 'No description has been added yet.')}
                  </p>
                )}
              </div>

              {/* Details & Location Box */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-6 rounded-3xl space-y-4 shadow-xs">
                <h3 className="text-xs font-extrabold uppercase text-slate-900 dark:text-[#F8FAFC] tracking-wider">
                  {isHindi ? "विवरण व स्थान" : "Details & Location"}
                </h3>
                
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-blue-500" />
                    {isHindi ? "स्थान / देश" : "Country"}
                  </span>
                  {isOwner && isEditingCountry ? (
                    <div className="flex items-center gap-2">
                      <select
                        value={(selectedCountry || 'India').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim()}
                        onChange={(e) => setSelectedCountry(e.target.value)}
                        className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      >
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
                        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isSavingCountry ? '...' : (isHindi ? 'सेव' : 'Save')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingCountry(false)}
                        className="px-2 py-1 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-900 dark:text-[#F8FAFC] font-bold">
                        {formatCountryDisplay(creator.country || (isOwner ? currentUserProfile?.country : '') || 'India')}
                      </span>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCountry((creator.country || currentUserProfile?.country || 'India').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim());
                            setIsEditingCountry(true);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline text-[11px] font-bold cursor-pointer"
                        >
                          {isHindi ? 'बदलें' : 'Edit'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between py-1 text-xs">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">{isHindi ? "कस्टम हैंडल" : "Channel Handle"}</span>
                  <span className="text-blue-600 dark:text-blue-400 font-mono font-bold">@{creator.username}</span>
                </div>
              </div>
            </div>

            {/* Stats Card (Right 1 col) */}
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-6 rounded-3xl space-y-4 shadow-xs">
                <h3 className="text-xs font-extrabold uppercase text-slate-900 dark:text-[#F8FAFC] tracking-wider">
                  {isHindi ? "चैनल आँकड़े" : "Stats"}
                </h3>

                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? "शामिल होने की तिथि" : "Joined"}</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {creator.createdAt ? new Date(creator.createdAt).toLocaleDateString(isHindi ? 'hi-IN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'Recently'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? "कुल व्यूज" : "Total Views"}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {totalViews.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? "फ़ॉलोअर्स" : "Followers"}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {(creator.followersCount || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{isHindi ? "कुल वीडियो व क्लिप्स" : "Total Videos"}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {(videos.length + shorts.length).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="pt-3">
                  <button
                    onClick={handleShareChannel}
                    className="w-full py-2.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-blue-600 dark:text-blue-400 font-extrabold text-xs rounded-xl flex items-center justify-center gap-2 border border-blue-200 dark:border-blue-900 cursor-pointer transition-all active:scale-95"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{isHindi ? 'चैनल शेयर करें' : 'Share Channel'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* YOUTUBE-STYLE CHANNEL BANNER PREVIEW & CONFIRMATION MODAL */}
      {bannerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#16171d] border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {isHindi ? 'चैनल बैनर प्रीव्यू' : 'Channel Banner Preview'}
                </h3>
              </div>
              <button 
                onClick={() => setBannerModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Live Banner Preview Box with YouTube safe-zone styling */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>{isHindi ? 'बैनर प्रीव्यू (सुझाया गया आकार: 2048 x 1152 px)' : 'Live Preview (Recommended: 2048 x 1152 px)'}</span>
                <span className="text-[11px] text-blue-600 dark:text-blue-400 font-extrabold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isHindi ? 'गैलरी से चयनित' : 'Selected from Device'}
                </span>
              </div>

              <div className="w-full h-40 sm:h-52 rounded-2xl bg-slate-950 overflow-hidden relative border border-slate-200 dark:border-slate-800 flex items-center justify-center shadow-inner">
                {bannerPreview ? (
                  <img src={bannerPreview} alt="Banner Preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-bold text-slate-500">{isHindi ? 'कोई इमेज नहीं चुनी गई' : 'No Banner Image Selected'}</span>
                )}
                {/* Safe area guidance line like YouTube */}
                <div className="absolute inset-x-8 sm:inset-x-16 inset-y-6 sm:inset-y-8 border border-white/40 border-dashed rounded-lg pointer-events-none flex items-start justify-end p-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black/60 backdrop-blur-xs text-white/90 px-2 py-0.5 rounded">
                    {isHindi ? 'सभी डिवाइस पर दृश्य' : 'Viewable on all devices'}
                  </span>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-4 flex items-center gap-2.5">
                  <UserAvatar 
                    uid={creator.uid}
                    fallbackPhotoURL={creator.photoURL}
                    fallbackDisplayName={creator.displayName}
                    size="sm"
                    className="w-10 h-10 border-2 border-white shadow-md text-xs"
                  />
                  <div>
                    <span className="text-xs font-bold text-white drop-shadow-md block">{creator.displayName}</span>
                    <span className="text-[10px] text-white/80 block">@{creator.username}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Actions to pick another photo or choose preset */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[#2563EB] dark:text-blue-400 font-extrabold text-xs rounded-xl flex items-center gap-2 border border-blue-200 dark:border-blue-900/60 cursor-pointer transition-all active:scale-95"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isHindi ? 'गैलरी से दूसरी फोटो चुनें' : 'Choose Another Photo from Gallery'}</span>
                </button>
              </div>

              {creator.bannerURL && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  disabled={isSavingBanner}
                  className="px-3.5 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 transition-colors flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बैनर हटाएं' : 'Remove Banner'}</span>
                </button>
              )}
            </div>

            {/* Curated Themes Preset Gallery (Optional Quick Picks) */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-500">
                {isHindi ? 'या सोशलइंडिया थीम में से चुनें:' : 'Or choose from curated themes:'}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BANNER_PRESETS.slice(0, 3).map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => setBannerPreview(preset.url)}
                    className={`relative rounded-xl overflow-hidden aspect-video border-2 transition-all cursor-pointer group text-left ${
                      bannerPreview === preset.url 
                        ? 'border-blue-500 ring-2 ring-blue-500/30' 
                        : 'border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <img src={preset.url} alt={preset.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent p-2 flex flex-col justify-end">
                      <span className="text-[10px] font-black text-white truncate">{preset.name}</span>
                    </div>
                    {bannerPreview === preset.url && (
                      <div className="absolute top-1 right-1 w-5 h-5 bg-blue-600 rounded-full flex items-center justify-center text-white shadow-md">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setBannerModalOpen(false)}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer transition-all"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveBanner}
                disabled={isSavingBanner || !bannerPreview}
                className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all"
              >
                {isSavingBanner ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 stroke-[3]" />}
                <span>{isHindi ? 'बैनर सेव करें' : 'Save Banner'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHANNEL REPORT MODAL */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleReportChannel} className="bg-white dark:bg-[#16171d] border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-rose-600">
                <Flag className="w-5 h-5" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Report Channel: @{creator.username}</h3>
              </div>
              <button 
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reason for Reporting:
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReportCategory)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Additional Details:
              </label>
              <textarea
                required
                rows={3}
                placeholder="Please describe why this channel violates SocialIndia guidelines..."
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-md disabled:opacity-50 flex items-center gap-1.5"
              >
                {isSubmittingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                <span>Submit Grievance</span>
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};
