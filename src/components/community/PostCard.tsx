import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CommunityPost, PostComment, ReportCategory } from '../../types';
import { postService } from '../../services/postService';
import { reportService } from '../../services/reportService';
import { blockService } from '../../services/blockService';
import { subscriptionService } from '../../services/subscriptionService';
import { useApp } from '../../context/AppContext';
import { useRouter } from '../../hooks/useRouter';
import { UserAvatar } from '../UserAvatar';
import { userService } from '../../services/userService';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import { RichText } from '../RichText';
import { openShareModal } from '../ShareModal';
import { formatTimeAgo, formatViews } from '../../utils/videoUtils';
import { formatLinkHost, normalizeLinkUrl } from '../../utils/linkUtils';
import { isUserVerified } from '../../utils/userUtils';
import { useTranslation } from '../../i18n';
import { 
  Heart,
  ThumbsDown, 
  MessageCircle, 
  Share2, 
  MoreHorizontal, 
  Trash2, 
  Flag,
  CheckCircle2,
  Send, 
  Check, 
  ExternalLink,
  Link2,
  Globe,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  UserX
} from 'lucide-react';

const authorProfileRefreshes = new Map<string, ReturnType<typeof userService.getUserProfile>>();

const getFreshAuthorProfile = (uid: string) => {
  const pending = authorProfileRefreshes.get(uid);
  if (pending) return pending;

  const request = userService.getUserProfile(uid, true).finally(() => {
    authorProfileRefreshes.delete(uid);
  });
  authorProfileRefreshes.set(uid, request);
  return request;
};

interface PostCardProps {
  post: CommunityPost;
  onPostDeleted?: (postId: string) => void;
  showFollowButton?: boolean;
  className?: string;
}

export const PostCard: React.FC<PostCardProps> = ({ post, onPostDeleted, showFollowButton = false, className = '' }) => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { t, isHindi } = useTranslation();

  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  // Reaction states (hydrated synchronously from local cache to avoid unliked flash on reload)
  const [likesCount, setLikesCount] = useState(Math.max(0, Number(post.likesCount) || 0));
  const [dislikesCount, setDislikesCount] = useState(Math.max(0, Number(post.dislikesCount) || 0));
  const [isLiked, setIsLiked] = useState(() =>
    activeUid ? postService.getUserReactions(activeUid).likedPostIds.has(post.postId) : false
  );
  const [isDisliked, setIsDisliked] = useState(() =>
    activeUid ? postService.getUserReactions(activeUid).dislikedPostIds.has(post.postId) : false
  );

  // Poll state
  const [poll, setPoll] = useState(post.poll);
  const [userVotedOptionId, setUserVotedOptionId] = useState<string | null>(() => {
    if (!activeUid) return null;
    const { pollVotes } = postService.getUserReactions(activeUid);
    return pollVotes[post.postId] || post.poll?.voters?.[activeUid] || null;
  });

  // Comments state
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount || 0);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');

  // 3-dot dropdown menu, delete confirmation & report modal state
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportCategory>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Instagram-style image carousel & lightbox state
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const carouselTouchStartXRef = React.useRef<number | null>(null);
  const carouselTouchStartYRef = React.useRef<number | null>(null);

  const menuContainerRef = React.useRef<HTMLDivElement>(null);
  const [authorIsVerified, setAuthorIsVerified] = useState(() => {
    const profile = currentUserProfile?.uid === post.authorId
      ? currentUserProfile
      : userService.getCachedUserProfile(post.authorId);
    return Boolean(post.authorIsVerified || isUserVerified(profile));
  });

  const currentUsername = (currentUserProfile?.username || '').trim().toLowerCase();
  const postUsername = (post.authorUsername || '').trim().toLowerCase();
  const isAuthor = Boolean(
    (activeUid && activeUid === post.authorId) ||
    (currentUsername && postUsername && currentUsername === postUsername)
  );
  const canShowFollow = Boolean(showFollowButton && post.authorId && !isAuthor);

  useEffect(() => {
    const cachedProfile = currentUserProfile?.uid === post.authorId
      ? currentUserProfile
      : userService.getCachedUserProfile(post.authorId);
    setAuthorIsVerified(Boolean(post.authorIsVerified || isUserVerified(cachedProfile)));
    if (!post.authorId) return;

    let active = true;
    getFreshAuthorProfile(post.authorId).then(profile => {
      if (active && profile) setAuthorIsVerified(isUserVerified(profile));
    }).catch(error => {
      console.error(`Could not load verification status for post author ${post.authorId}:`, error);
    });

    return () => {
      active = false;
    };
  }, [
    post.authorId,
    post.authorIsVerified,
    currentUserProfile?.uid,
    currentUserProfile?.isVerified,
    currentUserProfile?.verified,
    currentUserProfile?.isPro,
    currentUserProfile?.role,
    currentUserProfile?.verificationStatus
  ]);

  const [following, setFollowing] = useState<boolean>(() => {
    if (!activeUid || !post.authorId || isAuthor) return false;
    return subscriptionService.isSubscribedSync(activeUid, post.authorId, post.authorUsername);
  });

  useEffect(() => {
    if (!activeUid || !post.authorId || isAuthor) {
      setFollowing(false);
      return;
    }
    setFollowing(subscriptionService.isSubscribedSync(activeUid, post.authorId, post.authorUsername));
    let cancelled = false;
    if (currentUser?.uid) {
      subscriptionService
        .isSubscribed(currentUser.uid, post.authorId, post.authorUsername)
        .then((res) => {
          if (!cancelled) setFollowing(res);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [activeUid, currentUser?.uid, post.authorId, post.authorUsername, isAuthor]);

  useEffect(() => {
    const handleSubChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail) return;
      const cleanAuthorUsername = (post.authorUsername || '').trim().toLowerCase();
      const matchesId = detail.creatorId === post.authorId || detail.rawCreatorId === post.authorId;
      const matchesUsername = cleanAuthorUsername && detail.creatorUsername && detail.creatorUsername === cleanAuthorUsername;
      if (matchesId || matchesUsername) {
        setFollowing(Boolean(detail.subscribed));
      }
    };
    window.addEventListener('socialindia:subscription_changed', handleSubChanged);
    return () => window.removeEventListener('socialindia:subscription_changed', handleSubChanged);
  }, [post.authorId, post.authorUsername]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [menuOpen]);

  useEffect(() => {
    setActiveImageIndex(0);
    setLightboxIndex(null);
    setLikesCount(Math.max(0, Number(post.likesCount) || 0));
    setDislikesCount(Math.max(0, Number(post.dislikesCount) || 0));
    setCommentsCount(Math.max(0, Number(post.commentsCount) || 0));
    setPoll(post.poll);
  }, [post.postId, post.likesCount, post.dislikesCount, post.commentsCount, post.poll]);

  // Synchronize user reactions & poll votes (waits for authenticated currentUser.uid before reading private cloud doc)
  useEffect(() => {
    const uid = activeUid;
    if (!uid) {
      setIsLiked(false);
      setIsDisliked(false);
      setUserVotedOptionId(null);
      return;
    }

    let cancelled = false;
    const applyLocalReactions = () => {
      if (cancelled) return;
      const { likedPostIds, dislikedPostIds, pollVotes } = postService.getUserReactions(uid);
      setIsLiked(likedPostIds.has(post.postId));
      setIsDisliked(dislikedPostIds.has(post.postId));
      if (pollVotes[post.postId]) {
        setUserVotedOptionId(pollVotes[post.postId]);
      } else if (post.poll?.voters && post.poll.voters[uid]) {
        setUserVotedOptionId(post.poll.voters[uid]);
      } else {
        setUserVotedOptionId(null);
      }
    };

    applyLocalReactions();

    const handleReactionsChanged = (e: Event) => {
      const changedUid = (e as CustomEvent)?.detail?.uid as string | undefined;
      if (!changedUid || changedUid === uid) {
        applyLocalReactions();
      }
    };
    window.addEventListener('socialindia:post_reactions_changed', handleReactionsChanged);

    // Only hit Firestore private postReactions once Firebase Auth confirms currentUser.uid
    if (currentUser?.uid && currentUser.uid === uid) {
      postService.syncUserReactionsFromCloud(currentUser.uid).then(() => {
        applyLocalReactions();
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('socialindia:post_reactions_changed', handleReactionsChanged);
    };
  }, [activeUid, currentUser?.uid, post.postId, post.poll]);

  // Load comments when drawer is opened (0ms cached hydration)
  useEffect(() => {
    if (!commentsOpen) return;
    const cached = postService.getCachedComments(post.postId);
    if (cached.length > 0) {
      setComments(cached);
      setLoadingComments(false);
      return;
    }
    if (comments.length === 0) {
      setLoadingComments(true);
      postService.getComments(post.postId).then(res => {
        setComments(res);
      }).finally(() => {
        setLoadingComments(false);
      });
    }
  }, [commentsOpen, post.postId]);

  const handleLike = () => {
    if (!currentUser) {
      addToast(isHindi ? 'लाइक करने के लिए कृपया साइन इन करें।' : 'Please sign in to like this post.', 'info');
      navigate('signin');
      return;
    }

    const prevLiked = isLiked;
    const prevDisliked = isDisliked;
    const prevLikesCount = Math.max(0, likesCount);
    const prevDislikesCount = Math.max(0, dislikesCount);

    setIsLiked(!prevLiked);
    if (prevDisliked) {
      setIsDisliked(false);
      setDislikesCount(prev => Math.max(0, prev - 1));
    }
    setLikesCount(prev => Math.max(0, prev + (!prevLiked ? 1 : -1)));

    void postService.toggleLike(post.postId, currentUser.uid, !prevLiked).then(res => {
      setIsLiked(res.liked);
      setLikesCount(Math.max(0, res.likesCount));
      setDislikesCount(Math.max(0, res.dislikesCount));
    }).catch(() => {
      setIsLiked(prevLiked);
      setIsDisliked(prevDisliked);
      setLikesCount(prevLikesCount);
      setDislikesCount(prevDislikesCount);
    });
  };

  const handleDislike = () => {
    if (!currentUser) {
      addToast(isHindi ? 'डिसलाइक करने के लिए कृपया साइन इन करें।' : 'Please sign in to react to this post.', 'info');
      navigate('signin');
      return;
    }

    const prevDisliked = isDisliked;
    const prevLiked = isLiked;
    const prevLikesCount = Math.max(0, likesCount);
    const prevDislikesCount = Math.max(0, dislikesCount);

    setIsDisliked(!prevDisliked);
    setDislikesCount(prev => Math.max(0, prev + (!prevDisliked ? 1 : -1)));
    if (prevLiked) {
      setIsLiked(false);
      setLikesCount(prev => Math.max(0, prev - 1));
    }

    void postService.toggleDislike(post.postId, currentUser.uid, !prevDisliked).then(res => {
      setIsDisliked(res.disliked);
      setLikesCount(Math.max(0, res.likesCount));
      setDislikesCount(Math.max(0, res.dislikesCount));
    }).catch(() => {
      setIsDisliked(prevDisliked);
      setIsLiked(prevLiked);
      setLikesCount(prevLikesCount);
      setDislikesCount(prevDislikesCount);
    });
  };

  const handleVote = (optionId: string) => {
    if (!currentUser) {
      addToast(isHindi ? 'वोट करने के लिए कृपया साइन इन करें।' : 'Please sign in to vote in this poll.', 'info');
      navigate('signin');
      return;
    }
    if (!poll || userVotedOptionId === optionId) return;

    const prevVote = userVotedOptionId;
    const prevPoll = poll;

    // 0ms optimistic poll calculation so percentages & bar animate immediately
    const optimisticOptions = poll.options.map(opt => {
      let count = opt.votesCount || 0;
      if (opt.id === optionId) count += 1;
      if (prevVote && opt.id === prevVote) count = Math.max(0, count - 1);
      return { ...opt, votesCount: count };
    });
    const optimisticPoll = {
      ...poll,
      options: optimisticOptions,
      totalVotes: prevVote ? (poll.totalVotes || 0) : (poll.totalVotes || 0) + 1,
      voters: { ...(poll.voters || {}), [currentUser.uid]: optionId }
    };

    setUserVotedOptionId(optionId);
    setPoll(optimisticPoll);

    void postService.votePoll(post.postId, optionId, currentUser.uid, prevPoll).then(updatedPoll => {
      if (updatedPoll) {
        setPoll(updatedPoll);
      }
    }).catch(err => {
      console.error('Vote failed:', err);
      setUserVotedOptionId(prevVote);
      setPoll(prevPoll);
    });
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/@${post.authorUsername}/posts`;
    openShareModal({
      url: shareUrl,
      title: `${post.authorDisplayName} on SocialIndia`,
      description: post.content,
      thumbnailUrl: post.videoThumbnailUrl || post.images?.[0] || post.authorPhotoURL,
      mediaType: 'post'
    });
    setMenuOpen(false);
  };

  const handleRequestDeletePost = () => {
    if (!activeUid || !isAuthor) return;
    setMenuOpen(false);
    setConfirmDeleteOpen(true);
  };

  const handleConfirmDeletePost = () => {
    if (!activeUid || !isAuthor) return;
    setConfirmDeleteOpen(false);
    addToast(isHindi ? 'पोस्ट हटा दिया गया।' : 'Post deleted successfully.', 'success');
    onPostDeleted?.(post.postId);

    void postService.deletePost(post.postId, activeUid).catch(() => {
      addToast(isHindi ? 'पोस्ट हटाने में विफल।' : 'Failed to delete post.', 'error');
    });
  };

  const handleOpenReportModal = () => {
    setMenuOpen(false);
    if (!currentUser) {
      addToast(isHindi ? 'रिपोर्ट करने के लिए कृपया साइन इन करें।' : 'Please sign in to report this post.', 'info');
      navigate('signin');
      return;
    }
    setReportReason('spam');
    setReportDetails('');
    setReportError(null);
    setReportSubmitted(false);
    setReportModalOpen(true);
  };

  const handleCloseReportModal = () => {
    if (reportSubmitting) return;
    setReportModalOpen(false);
    setReportError(null);
  };

  const handleSubmitPostReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      navigate('signin');
      return;
    }
    if (reportSubmitting) return;
    setReportSubmitting(true);
    setReportError(null);
    try {
      const snippet = (post.content || '').trim().slice(0, 80);
      const targetTitle = snippet
        ? `@${post.authorUsername}: ${snippet}`
        : `Post by @${post.authorUsername}`;
      const isUrgent = reportReason === 'child_safety' || reportReason === 'impersonation' || reportReason === 'sensitive_24h';
      await reportService.submitReport(
        currentUser.uid,
        'post',
        post.postId,
        reportReason,
        reportDetails.trim(),
        isUrgent,
        currentUserProfile?.username || currentUser.displayName || 'user',
        targetTitle
      );
      setReportSubmitted(true);
    } catch (err) {
      console.error('Failed to submit post report:', err);
      setReportError(
        isHindi
          ? 'रिपोर्ट भेजने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'Could not submit your report. Please try again.'
      );
    } finally {
      setReportSubmitting(false);
    }
  };

  const reportReasonOptions: Array<{ id: ReportCategory; label: string; hint: string }> = [
    {
      id: 'spam',
      label: isHindi ? 'स्पैम या भ्रामक जानकारी' : 'Spam or misleading',
      hint: isHindi ? 'धोखाधड़ी, प्रचार स्पैम या नकली दावे' : 'Scams, repetitive promotion, or deceptive content',
    },
    {
      id: 'harassment',
      label: isHindi ? 'उत्पीड़न या नफरत फैलाना' : 'Harassment or hate speech',
      hint: isHindi ? 'धमकी, अपमानजनक भाषा या लक्षित दुर्व्यवहार' : 'Bullying, abusive language, or targeted attacks',
    },
    {
      id: 'inappropriate',
      label: isHindi ? 'अनुचित या अश्लील सामग्री' : 'Inappropriate content',
      hint: isHindi ? 'हिंसा, अश्लीलता या आपत्तिजनक दृश्य' : 'Explicit, violent, or unsafe media',
    },
    {
      id: 'misleading',
      label: isHindi ? 'गलत या झूठी सूचना' : 'False information',
      hint: isHindi ? 'नुकसानदेह या भ्रामक अफ़वाहें' : 'Harmful rumors or fabricated news',
    },
    {
      id: 'impersonation',
      label: isHindi ? 'नकल या पहचान का दुरुपयोग' : 'Impersonation',
      hint: isHindi ? 'किसी और व्यक्ति या ब्रांड की नकल करना' : 'Pretending to be someone else or another brand',
    },
    {
      id: 'privacy',
      label: isHindi ? 'निजता का उल्लंघन' : 'Privacy violation',
      hint: isHindi ? 'बिना अनुमति व्यक्तिगत जानकारी साझा करना' : 'Sharing private personal details without consent',
    },
    {
      id: 'copyright',
      label: isHindi ? 'कॉपीराइट उल्लंघन' : 'Copyright infringement',
      hint: isHindi ? 'बिना अनुमति मूल सामग्री का उपयोग' : 'Using original work without permission',
    },
    {
      id: 'child_safety',
      label: isHindi ? 'बाल सुरक्षा संबंधी चिंता' : 'Child safety concern',
      hint: isHindi ? 'प्राथमिकता के साथ 24 घंटे में समीक्षा' : 'Prioritized for urgent 24-hour review',
    },
    {
      id: 'illegal',
      label: isHindi ? 'गैर-कानूनी सामग्री' : 'Illegal content',
      hint: isHindi ? 'भारतीय कानून का उल्लंघन करने वाली सामग्री' : 'Content violating applicable laws',
    },
    {
      id: 'other',
      label: isHindi ? 'अन्य समस्या' : 'Something else',
      hint: isHindi ? 'नीचे अतिरिक्त विवरण लिखें' : 'Add extra context below',
    },
  ];

  const handleFollowToggle = () => {
    if (!currentUser) {
      addToast(isHindi ? 'फ़ॉलो करने के लिए कृपया साइन इन करें।' : 'Please sign in to follow this creator.', 'info');
      navigate('signin');
      return;
    }
    if (isAuthor || !post.authorId) return;

    const previous = following;
    const next = !previous;
    setFollowing(next);

    if (next) {
      addToast(
        isHindi
          ? `${post.authorDisplayName || post.authorUsername} को फ़ॉलो किया गया!`
          : `Following ${post.authorDisplayName || post.authorUsername}!`,
        'success'
      );
    } else {
      addToast(
        isHindi
          ? `${post.authorDisplayName || post.authorUsername} को अनफ़ॉलो किया गया`
          : `Unfollowed ${post.authorDisplayName || post.authorUsername}`,
        'info'
      );
    }

    void subscriptionService.toggleSubscription(
      currentUser.uid,
      post.authorId,
      {
        username: post.authorUsername,
        displayName: post.authorDisplayName,
        photoURL: post.authorPhotoURL
      },
      next
    ).then(res => {
      setFollowing(res);
    }).catch(err => {
      console.warn('Explore post follow toggle failed:', err);
      setFollowing(previous);
      addToast(isHindi ? 'फ़ॉलो अपडेट करने में समस्या हुई।' : 'Failed to update follow status.', 'error');
    });
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      addToast(isHindi ? 'कमेंट करने के लिए कृपया साइन इन करें।' : 'Please sign in to comment.', 'info');
      navigate('signin');
      return;
    }
    const text = commentInput.trim();
    if (!text) return;

    setCommentInput('');
    void postService.addComment(post.postId, {
      uid: currentUser.uid,
      username: currentUserProfile?.username || currentUser.email?.split('@')[0] || 'user',
      displayName: currentUserProfile?.displayName || currentUser.displayName || 'User',
      photoURL: currentUserProfile?.photoURL || currentUser.photoURL || '',
      text
    }).then(newComment => {
      setComments(prev => [newComment, ...prev.filter(c => c.commentId !== newComment.commentId)]);
      setCommentsCount(prev => prev + 1);
    }).catch(() => {
      addToast(isHindi ? 'कमेंट पोस्ट करने में विफल।' : 'Failed to post comment.', 'error');
    });
  };

  const handleDeleteComment = (commentId: string) => {
    if (!currentUser) return;
    const prevComments = comments;
    setComments(prev => prev.filter(c => c.commentId !== commentId));
    setCommentsCount(prev => Math.max(0, prev - 1));
    addToast(isHindi ? 'कमेंट हटा दिया गया।' : 'Comment removed.', 'info');

    void postService.deleteComment(post.postId, commentId, currentUser.uid).catch(() => {
      setComments(prevComments);
      setCommentsCount(prev => prev + 1);
      addToast(isHindi ? 'कमेंट हटाने में विफल।' : 'Failed to delete comment.', 'error');
    });
  };

  const postImages = post.images && post.images.length > 0 ? post.images : [];
  const safeImageIndex = postImages.length > 0 ? Math.min(activeImageIndex, postImages.length - 1) : 0;

  const handleCarouselTouchStart = (e: React.TouchEvent) => {
    carouselTouchStartXRef.current = e.touches[0]?.clientX ?? null;
    carouselTouchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleCarouselTouchEnd = (e: React.TouchEvent) => {
    if (carouselTouchStartXRef.current === null || carouselTouchStartYRef.current === null || postImages.length <= 1) {
      carouselTouchStartXRef.current = null;
      carouselTouchStartYRef.current = null;
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? carouselTouchStartXRef.current;
    const endY = e.changedTouches[0]?.clientY ?? carouselTouchStartYRef.current;
    const dx = endX - carouselTouchStartXRef.current;
    const dy = endY - carouselTouchStartYRef.current;
    carouselTouchStartXRef.current = null;
    carouselTouchStartYRef.current = null;

    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      if (dx < 0 && safeImageIndex < postImages.length - 1) {
        setActiveImageIndex(safeImageIndex + 1);
      } else if (dx > 0 && safeImageIndex > 0) {
        setActiveImageIndex(safeImageIndex - 1);
      }
    }
  };

  return (
    <article className={`bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 transition-colors ${className}`}>
      
      {/* 1. Header (Author Avatar, Channel Name, Verified Badge, Time, Menu) */}
      <div className="flex items-center justify-between gap-3 relative mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            uid={post.authorId}
            fallbackPhotoURL={post.authorPhotoURL}
            fallbackDisplayName={post.authorDisplayName || post.authorUsername}
            size="md"
            onClick={() => navigate('creator', post.authorUsername)}
            className="w-10 h-10 ring-1 ring-slate-200 dark:ring-slate-800 cursor-pointer hover:opacity-90 shrink-0"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span 
                onClick={() => navigate('creator', post.authorUsername)}
                className="text-sm font-semibold text-slate-900 dark:text-white hover:underline cursor-pointer truncate"
              >
                {post.authorDisplayName}
              </span>
              {authorIsVerified && (
                <span className="inline-flex items-center justify-center bg-blue-600 text-white text-[9px] w-3.5 h-3.5 rounded-full font-black shrink-0" title="Verified Creator">
                  ✓
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span 
                onClick={() => navigate('creator', post.authorUsername)}
                className="hover:underline cursor-pointer truncate"
              >
                @{post.authorUsername}
              </span>
              <span>•</span>
              <span className="shrink-0">{formatTimeAgo(post.createdAt)}</span>
              {post.originalCreatorUsername &&
                post.originalCreatorUsername.toLowerCase() !== (post.authorUsername || '').toLowerCase() && (
                  <>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => navigate('creator', post.originalCreatorUsername!)}
                      className="hover:underline text-slate-500 dark:text-slate-400 truncate cursor-pointer"
                    >
                      {isHindi
                        ? `क्रिएटर @${post.originalCreatorUsername}`
                        : `from @${post.originalCreatorUsername}`}
                    </button>
                  </>
                )}
            </div>
          </div>
        </div>

        {/* Follow Button & 3-dots Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canShowFollow && (
            <button
              type="button"
              onClick={handleFollowToggle}
              className={`px-3.5 py-1.5 rounded-lg font-semibold text-xs transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 shrink-0 border ${
                following
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'
              }`}
            >
              {following ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{t('action_subscribed', 'Following')}</span>
                </>
              ) : (
                <span>{t('action_subscribe', 'Follow')}</span>
              )}
            </button>
          )}

          {/* 3-dots Menu */}
          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="h-9 w-9 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
              title="Options"
              aria-label="Post options"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 w-48 bg-white dark:bg-[#18181c] border border-slate-200 dark:border-slate-700/80 rounded-xl shadow-xl z-30 py-1.5 overflow-hidden"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleShare}
                  className="w-full min-h-[42px] px-3.5 py-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                >
                  <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>{isHindi ? 'शेयर करें' : 'Share'}</span>
                </button>

                {!isAuthor && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-white/[0.07]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        if (!currentUser) {
                          addToast(
                            isHindi ? 'ब्लॉक करने के लिए कृपया साइन इन करें।' : 'Please sign in to block users.',
                            'info'
                          );
                          navigate('signin');
                          return;
                        }
                        if (!post.authorId) return;
                        blockService.blockUser(currentUser.uid, {
                          uid: post.authorId,
                          displayName: post.authorDisplayName,
                          username: post.authorUsername,
                          photoURL: post.authorPhotoURL,
                        });
                        addToast(
                          isHindi
                            ? `@${post.authorUsername || 'user'} को ब्लॉक किया गया।`
                            : `Blocked @${post.authorUsername || 'user'}.`,
                          'info'
                        );
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <UserX className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>{isHindi ? 'यूज़र ब्लॉक करें' : 'Block user'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleOpenReportModal}
                      className="w-full min-h-[42px] px-3.5 py-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <Flag className="w-4 h-4 shrink-0" />
                      <span>{isHindi ? 'पोस्ट रिपोर्ट करें' : 'Report post'}</span>
                    </button>
                  </>
                )}

                {isAuthor && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-white/[0.07]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleRequestDeletePost}
                      className="w-full min-h-[42px] px-3.5 py-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{isHindi ? 'पोस्ट हटाएं' : 'Delete Post'}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Delete Confirmation Banner */}
      {confirmDeleteOpen && (
        <div className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
            {isHindi ? 'क्या आप वाकई इस पोस्ट को हटाना चाहते हैं?' : 'Delete this post permanently?'}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleConfirmDeletePost}
              className="px-3 py-1.5 rounded-lg border border-rose-700 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isHindi ? 'हटाएं' : 'Delete'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Post Content Text */}
      {post.content && (
        <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-normal whitespace-pre-wrap break-words mb-3">
          <RichText text={post.content} />
        </div>
      )}

      {/* 2b. Attached Clickable Link Card */}
      {post.linkUrl && (() => {
        const href = normalizeLinkUrl(post.linkUrl);
        if (!href) return null;
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="mb-3 flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#17171c] border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition-colors group/link cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-200/70 dark:border-blue-900/50">
                <Globe className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white group-hover/link:text-blue-600 dark:group-hover/link:text-blue-400 transition-colors truncate">
                  {post.linkTitle || formatLinkHost(href)}
                </p>
                <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium truncate flex items-center gap-1">
                  <Link2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{href}</span>
                </p>
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover/link:text-blue-600 dark:group-hover/link:text-blue-400 shrink-0 transition-colors" />
          </a>
        );
      })()}

      {/* 3. Media: Uncropped Instagram-style Carousel / Single Photo */}
      {post.postType === 'image' && postImages.length > 0 && (
        <div className="mb-3">
          <div
            onTouchStart={handleCarouselTouchStart}
            onTouchEnd={handleCarouselTouchEnd}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
            className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-zinc-950 select-none [-webkit-touch-callout:none]"
          >
            <div
              onClick={() => setLightboxIndex(safeImageIndex)}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              className="relative w-full cursor-pointer flex items-center justify-center"
            >
              <img
                src={postImages[safeImageIndex]}
                alt={`Post photo ${safeImageIndex + 1}`}
                loading="lazy"
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                className="pointer-events-none select-none block mx-auto w-full h-auto max-h-[min(78vh,640px)] object-contain"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 z-[1]"
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
              />
            </div>

            {postImages.length > 1 && (
              <>
                {/* Instagram-style top-right counter */}
                <div className="pointer-events-none absolute top-3 right-3 z-10 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold tabular-nums backdrop-blur-xs">
                  {safeImageIndex + 1} / {postImages.length}
                </div>

                {/* Previous slide button */}
                {safeImageIndex > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex((idx) => Math.max(0, idx - 1));
                    }}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 h-9 w-9 flex items-center justify-center rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs transition-colors cursor-pointer"
                    aria-label={isHindi ? 'पिछली फ़ोटो' : 'Previous photo'}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                {/* Next slide button */}
                {safeImageIndex < postImages.length - 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex((idx) => Math.min(postImages.length - 1, idx + 1));
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 h-9 w-9 flex items-center justify-center rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs transition-colors cursor-pointer"
                    aria-label={isHindi ? 'अगली फ़ोटो' : 'Next photo'}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Instagram-style dot indicators below frame */}
          {postImages.length > 1 && (
            <div className="mt-2.5 flex items-center justify-center gap-1.5" role="tablist" aria-label="Carousel slides">
              {postImages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeImageIndex}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === safeImageIndex
                      ? 'w-4 bg-blue-600 dark:bg-blue-400'
                      : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400 dark:hover:bg-slate-500'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3b. Media: Explore Native Video / Shared Video & Clip (Uncropped Instagram Style) */}
      {post.postType === 'video' && post.videoUrl && (
        <CommunityVideoPlayer
          src={post.videoUrl}
          poster={post.videoThumbnailUrl || undefined}
          isClip={post.sharedMediaType === 'clip'}
        />
      )}

      {/* 4. Media: Interactive Community Poll */}
      {post.postType === 'poll' && poll && poll.options && (
        <div className="mb-3 space-y-2 bg-slate-50 dark:bg-[#16161a] p-3 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            {poll.options.map((opt) => {
              const totalVotes = Math.max(1, poll.totalVotes || 0);
              const percentage = poll.totalVotes > 0 ? Math.round((opt.votesCount / totalVotes) * 100) : 0;
              const isSelected = userVotedOptionId === opt.id;
              const hasVoted = Boolean(userVotedOptionId);

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleVote(opt.id)}
                  className={`w-full rounded-xl border text-left transition-colors p-3 space-y-1.5 cursor-pointer select-none ${
                    isSelected
                      ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 bg-white dark:bg-[#1b1b20]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                        isSelected 
                          ? 'border-blue-600 bg-blue-600 text-white' 
                          : 'border-slate-400 dark:border-slate-600'
                      }`}>
                        {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <span className="text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        {opt.text}
                      </span>
                    </div>

                    {hasVoted && (
                      <span className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 shrink-0 tabular-nums">
                        {percentage}%
                      </span>
                    )}
                  </div>

                  {hasVoted && (
                    <progress
                      value={percentage}
                      max={100}
                      className={`block w-full h-1.5 rounded-full overflow-hidden appearance-none bg-slate-200/80 dark:bg-slate-700/70 [&::-webkit-progress-bar]:bg-slate-200/80 dark:[&::-webkit-progress-bar]:bg-slate-700/70 ${
                        isSelected
                          ? '[&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600'
                          : '[&::-webkit-progress-value]:bg-slate-500 [&::-moz-progress-bar]:bg-slate-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Poll Summary Footer */}
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1 pt-1 font-medium">
            <span>{formatViews(poll.totalVotes || 0).replace(/views/i, 'votes')}</span>
            <span>{userVotedOptionId ? (isHindi ? 'वोट बदल सकते हैं' : 'Tap to change vote') : (isHindi ? 'वोट करने के लिए विकल्प चुनें' : 'Vote to see live results')}</span>
          </div>
        </div>
      )}

      {/* 5. Instagram-Style Bottom Action Bar */}
      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-1 sm:gap-2">
          {/* Like (Heart) */}
          <button
            type="button"
            onClick={handleLike}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer ${
              isLiked ? 'text-rose-600 dark:text-rose-500 font-semibold' : ''
            }`}
            title={isHindi ? 'पसंद करें' : 'Like'}
          >
            <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
            <span className="text-xs font-semibold tabular-nums">
              {formatViews(Math.max(0, likesCount)).replace(/views/i, '').trim() || 0}
            </span>
          </button>

          {/* Comments Toggle */}
          <button
            type="button"
            onClick={() => setCommentsOpen(!commentsOpen)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer ${
              commentsOpen ? 'text-blue-600 dark:text-blue-400' : ''
            }`}
            title={isHindi ? 'टिप्पणियाँ' : 'Comments'}
          >
            <MessageCircle className="w-5 h-5" />
            <span className="text-xs font-semibold tabular-nums">{commentsCount}</span>
          </button>

          {/* Share */}
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
            title={isHindi ? 'शेयर करें' : 'Share'}
          >
            <Share2 className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Dislike (compact, right-aligned) */}
        <button
          type="button"
          onClick={handleDislike}
          className={`p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer ${
            isDisliked ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'
          }`}
          title={isHindi ? 'नापसंद करें' : 'Dislike'}
        >
          <ThumbsDown className={`w-4 h-4 ${isDisliked ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* 6. Expandable Comments Section */}
      {commentsOpen && (
        <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-3">
          {/* Post Comment Input */}
          <form onSubmit={handleAddComment} className="flex items-center gap-2">
            <UserAvatar
              uid={currentUser?.uid}
              fallbackPhotoURL={currentUserProfile?.photoURL}
              fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
              size="xs"
              className="w-8 h-8 shrink-0"
            />
            <input
              type="text"
              placeholder={isHindi ? 'कम्युनिटी पोस्ट पर टिप्पणी जोड़ें...' : 'Add a comment...'}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-[#1a1a20] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-medium"
            />
            <button
              type="submit"
              disabled={!commentInput.trim()}
              className="h-8 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 flex items-center justify-center"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          {/* Comments List */}
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {loadingComments ? (
              <div className="py-4 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Loading comments...</span>
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-3">
                {isHindi ? 'अभी कोई टिप्पणी नहीं है। पहली टिप्पणी लिखें!' : 'No comments yet. Be the first to reply!'}
              </p>
            ) : (
              comments.map((c) => (
                <div key={c.commentId} className="flex items-start gap-2.5 group/comm bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/70">
                  <UserAvatar
                    uid={c.uid}
                    fallbackPhotoURL={c.photoURL}
                    fallbackDisplayName={c.displayName || c.username}
                    size="xs"
                    className="w-7 h-7 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">{c.displayName}</span>
                        <span className="text-[10px] text-slate-400">@{c.username}</span>
                        <span className="text-[10px] text-slate-400">• {formatTimeAgo(c.createdAt)}</span>
                      </div>
                      {(currentUser?.uid === c.uid || isAuthor) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.commentId)}
                          className="opacity-70 sm:opacity-0 sm:group-hover/comm:opacity-100 p-1 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer"
                          title="Delete comment"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 whitespace-pre-wrap break-words">
                      <RichText text={c.text} />
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Image Carousel Lightbox */}
      {lightboxIndex !== null && postImages[lightboxIndex] && (
        <div 
          onClick={() => setLightboxIndex(null)}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-sm flex items-center justify-center p-4 select-none [-webkit-touch-callout:none]"
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 h-10 w-10 flex items-center justify-center bg-white/15 hover:bg-white/25 text-white rounded-full cursor-pointer z-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {postImages.length > 1 && (
            <div className="absolute top-5 left-5 px-3 py-1 rounded-full bg-black/70 text-white text-xs font-semibold tabular-nums z-50">
              {lightboxIndex + 1} / {postImages.length}
            </div>
          )}

          {postImages.length > 1 && lightboxIndex > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((idx) => (idx !== null ? Math.max(0, idx - 1) : 0));
              }}
              className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer z-50"
              aria-label={isHindi ? 'पिछली फ़ोटो' : 'Previous photo'}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
            className="relative flex items-center justify-center max-w-full max-h-[88vh]"
          >
            <img 
              src={postImages[lightboxIndex]} 
              alt={`Post photo ${lightboxIndex + 1}`} 
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              className="pointer-events-none select-none max-w-full max-h-[88vh] object-contain rounded-lg" 
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 z-10"
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            />
          </div>

          {postImages.length > 1 && lightboxIndex < postImages.length - 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((idx) => (idx !== null ? Math.min(postImages.length - 1, idx + 1) : 0));
              }}
              className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer z-50"
              aria-label={isHindi ? 'अगली फ़ोटो' : 'Next photo'}
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}
        </div>
      )}

      {/* Report Post Modal */}
      {reportModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={handleCloseReportModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`report-post-title-${post.postId}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[460px] max-h-[88dvh] flex flex-col bg-white dark:bg-[#141418] text-slate-900 dark:text-slate-100 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-[24px] sm:rounded-2xl shadow-2xl overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0"
          >
            {/* Mobile grab bar */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Flag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id={`report-post-title-${post.postId}`}
                    className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
                  >
                    {isHindi ? 'पोस्ट रिपोर्ट करें' : 'Report post'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    @{post.authorUsername}
                    {post.content ? ` · ${post.content.trim().slice(0, 40)}${post.content.trim().length > 40 ? '…' : ''}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseReportModal}
                disabled={reportSubmitting}
                aria-label={isHindi ? 'बंद करें' : 'Close'}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors disabled:opacity-40 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportSubmitted ? (
              <div className="p-6 text-center space-y-3.5">
                <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    {isHindi ? 'रिपोर्ट प्राप्त हुई' : 'Thanks for letting us know'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                    {isHindi
                      ? 'हमारी मॉडरेशन टीम इस पोस्ट की समीक्षा कम्युनिटी गाइडलाइंस के अनुसार करेगी। आपकी पहचान गोपनीय रहेगी।'
                      : 'Our moderation team will review this post against our Community Guidelines. Your report is confidential.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseReportModal}
                  className="mt-2 min-h-[42px] px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                >
                  {isHindi ? 'ठीक है' : 'Done'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitPostReport} className="flex flex-col min-h-0 flex-1">
                <div className="overflow-y-auto overscroll-contain px-5 py-3.5 space-y-3.5 flex-1">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isHindi
                      ? 'यह पोस्ट किस वजह से गलत लग रही है? सबसे उपयुक्त कारण चुनें:'
                      : 'Why are you reporting this post? Choose the reason that fits best.'}
                  </p>

                  <div className="space-y-1.5" role="radiogroup" aria-label={isHindi ? 'रिपोर्ट का कारण' : 'Report reason'}>
                    {reportReasonOptions.map((opt) => {
                      const active = reportReason === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setReportReason(opt.id)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border flex items-start gap-3 text-left cursor-pointer transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 dark:border-blue-500'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              active ? 'border-blue-600 dark:border-blue-400' : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {active && <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                              {opt.hint}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor={`report-details-${post.postId}`}
                        className="text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isHindi ? 'अतिरिक्त जानकारी (वैकल्पिक)' : 'Additional details (optional)'}
                      </label>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {reportDetails.length}/500
                      </span>
                    </div>
                    <textarea
                      id={`report-details-${post.postId}`}
                      rows={3}
                      maxLength={500}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder={
                        isHindi
                          ? 'समीक्षा में मदद करने के लिए संक्षिप्त विवरण लिखें...'
                          : 'Share any context that helps our team review this...'
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1a1a20] text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-600 resize-none"
                    />
                  </div>

                  {reportError && (
                    <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs font-medium text-rose-700 dark:text-rose-300">
                      {reportError}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#101014] flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCloseReportModal}
                    disabled={reportSubmitting}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1a1a20] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors disabled:opacity-40"
                  >
                    {isHindi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="min-h-[40px] px-5 rounded-xl border border-rose-700 bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {reportSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{reportSubmitting ? (isHindi ? 'भेजा जा रहा है...' : 'Submitting...') : (isHindi ? 'रिपोर्ट भेजें' : 'Submit report')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </article>
  );
};
