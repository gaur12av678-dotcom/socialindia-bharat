import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { lockBodyScroll } from '../utils/scrollLock';
import {
  X,
  Info,
  MoreHorizontal,
  ThumbsUp,
  ThumbsDown,
  MessageSquare,
  Heart,
  Pin,
  Edit3,
  Trash2,
  Flag,
  Send,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Comment, User, Video } from '../types';
import { UserAvatar } from './UserAvatar';
import { formatTimeAgo } from '../utils/videoUtils';
import { blockService } from '../services/blockService';

const formatCompactCount = (count?: number): string => {
  const safe = Number(count || 0);
  if (!Number.isFinite(safe) || safe <= 0) return '0';
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(safe));
};

export type CommentSortMode = 'top' | 'newest';

interface VideoCommentsPanelProps {
  mode: 'sheet' | 'inline';
  isOpen?: boolean;
  topOffsetPx?: number;
  video: Video;
  comments: Comment[];
  commentsLoading: boolean;
  visibleCommentsCount: number;
  isOnline: boolean;
  isHindi: boolean;
  isVideoOwner: boolean;
  currentUserUid?: string;
  currentUserProfile: Pick<User, 'uid' | 'displayName' | 'username' | 'photoURL'> | null;
  newCommentText: string;
  setNewCommentText: (val: string) => void;
  isPostingComment: boolean;
  likedCommentIds: Set<string>;
  dislikedCommentIds: Set<string>;
  expandedReplies: Record<string, boolean>;
  setExpandedReplies: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  editingCommentId: string | null;
  setEditingCommentId: (id: string | null) => void;
  editingCommentText: string;
  setEditingCommentText: (val: string) => void;
  renderCommentText: (text: string) => React.ReactNode;
  onClose?: () => void;
  onLoadMore: () => void;
  onPostComment: (e: React.FormEvent) => void;
  onPostReply: (parentCommentId: string) => void;
  onStartReply: (parentCommentId: string) => void;
  onApproveComment: (commentId: string) => void;
  onLikeComment: (comment: Comment) => void;
  onDislikeComment: (comment: Comment) => void;
  onHeartComment: (comment: Comment) => void;
  onPinComment: (commentId: string, pinned: boolean) => void;
  onEditComment: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  onReportComment: (commentId: string) => void;
  onRequireAuth?: () => void;
}

const formatHandle = (comm: Pick<Comment, 'username' | 'displayName'>): string => {
  const raw = (comm.username || comm.displayName || 'user').trim();
  return raw.startsWith('@') ? raw : `@${raw}`;
};

export const VideoCommentsPanel: React.FC<VideoCommentsPanelProps> = ({
  mode,
  isOpen = true,
  topOffsetPx = 240,
  video,
  comments,
  commentsLoading,
  visibleCommentsCount,
  isOnline,
  isHindi,
  isVideoOwner,
  currentUserUid,
  currentUserProfile,
  newCommentText,
  setNewCommentText,
  isPostingComment,
  likedCommentIds,
  dislikedCommentIds,
  expandedReplies,
  setExpandedReplies,
  editingCommentId,
  setEditingCommentId,
  editingCommentText,
  setEditingCommentText,
  renderCommentText,
  onClose,
  onLoadMore,
  onPostComment,
  onPostReply,
  onStartReply,
  onApproveComment,
  onLikeComment,
  onDislikeComment,
  onHeartComment,
  onPinComment,
  onEditComment,
  onDeleteComment,
  onReportComment,
  onRequireAuth,
}) => {
  const isSheet = mode === 'sheet';
  const [sortMode, setSortMode] = useState<CommentSortMode>('top');
  const [showInfoTip, setShowInfoTip] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [sheetReplyTarget, setSheetReplyTarget] = useState<Comment | null>(null);
  const [viewportBottomInset, setViewportBottomInset] = useState(0);

  const dragStartYRef = useRef<number | null>(null);
  const bottomInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const [blockedUsersVersion, setBlockedUsersVersion] = useState(0);

  useEffect(() => {
    return blockService.subscribeBlockedUsers(() => setBlockedUsersVersion((v) => v + 1));
  }, []);

  const blockedUserIds = useMemo(
    () => blockService.getBlockedIds(currentUserUid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUserUid, blockedUsersVersion]
  );

  // Sort comments cleanly for Top vs Newest while keeping pinned comments on top
  const sortedTopLevelComments = useMemo(() => {
    const list = comments.filter(
      (c) => !c.parentCommentId && (!c.uid || !blockedUserIds.has(c.uid))
    );
    return [...list].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
        return a.isPinned ? -1 : 1;
      }
      if (sortMode === 'top') {
        const likeDiff = (Number(b.likesCount) || 0) - (Number(a.likesCount) || 0);
        if (likeDiff !== 0) return likeDiff;
      }
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return timeB - timeA;
    });
  }, [comments, sortMode, blockedUserIds]);

  const repliesByParentId = useMemo(() => {
    const map: Record<string, Comment[]> = {};
    for (const c of comments) {
      if (!c.parentCommentId || (c.uid && blockedUserIds.has(c.uid))) continue;
      if (!map[c.parentCommentId]) map[c.parentCommentId] = [];
      map[c.parentCommentId].push(c);
    }
    return map;
  }, [comments, blockedUserIds]);

  const visibleTopLevelComments = sortedTopLevelComments.slice(0, visibleCommentsCount);
  const remainingCount = sortedTopLevelComments.length - visibleTopLevelComments.length;

  // Reset transient state when sheet closes
  useEffect(() => {
    if (!isSheet || !isOpen) {
      setOpenMenuId(null);
      setShowInfoTip(false);
      setDragOffsetY(0);
      setIsDragging(false);
      setSheetReplyTarget(null);
    }
  }, [isSheet, isOpen]);

  // Body scroll lock while mobile sheet is open (ref-counted to avoid stuck scroll)
  useEffect(() => {
    if (!isSheet || !isOpen) return;
    return lockBodyScroll();
  }, [isSheet, isOpen]);

  // Escape handler while mobile sheet is open
  useEffect(() => {
    if (!isSheet || !isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenuId) {
          setOpenMenuId(null);
        } else if (showInfoTip) {
          setShowInfoTip(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSheet, isOpen, openMenuId, showInfoTip, onClose]);

  // Keep mobile sheet bottom input lifted above soft keyboard
  useEffect(() => {
    if (!isSheet || !isOpen || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateInset = () => {
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setViewportBottomInset(keyboardHeight > 80 ? keyboardHeight : 0);
    };
    updateInset();
    vv.addEventListener('resize', updateInset);
    vv.addEventListener('scroll', updateInset);
    return () => {
      vv.removeEventListener('resize', updateInset);
      vv.removeEventListener('scroll', updateInset);
    };
  }, [isSheet, isOpen]);

  // Close open 3-dot dropdown on outside pointer click
  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-comment-menu]')) return;
      setOpenMenuId(null);
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [openMenuId]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSheet) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragStartYRef.current = e.clientY;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartYRef.current === null) return;
    const delta = e.clientY - dragStartYRef.current;
    setDragOffsetY(delta > 0 ? delta : 0);
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const shouldClose = dragOffsetY > 96;
    setIsDragging(false);
    dragStartYRef.current = null;
    if (shouldClose) {
      setDragOffsetY(0);
      onClose?.();
    } else {
      setDragOffsetY(0);
    }
  };

  const handleReplyButton = (comm: Comment) => {
    if (!currentUserUid) {
      onRequireAuth?.();
      return;
    }
    if (isSheet) {
      setSheetReplyTarget(comm);
      setEditingCommentId(`reply-${comm.commentId}`);
      setEditingCommentText('');
      window.setTimeout(() => bottomInputRef.current?.focus(), 40);
    } else {
      onStartReply(comm.commentId);
    }
  };

  const handleSheetComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserUid) {
      onRequireAuth?.();
      return;
    }
    if (sheetReplyTarget) {
      if (!editingCommentText.trim()) return;
      onPostReply(sheetReplyTarget.commentId);
      setSheetReplyTarget(null);
      return;
    }
    onPostComment(e);
  };

  const renderCommentMenu = (comm: Comment) => {
    const isMenuOpen = openMenuId === comm.commentId;
    return (
      <div className="relative shrink-0" data-comment-menu>
        <button
          type="button"
          onClick={() => setOpenMenuId(isMenuOpen ? null : comm.commentId)}
          aria-label={isHindi ? 'कमेंट विकल्प' : 'Comment options'}
          className="w-9 h-9 -mr-1.5 -mt-1 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <MoreHorizontal className="w-[18px] h-[18px]" />
        </button>

        {isMenuOpen && (
          <div
            ref={menuContainerRef}
            className="absolute right-0 top-8 z-30 min-w-[164px] py-1.5 rounded-xl bg-white dark:bg-[#212121] border border-black/10 dark:border-white/15 shadow-xl text-[13px] font-medium text-[#0f0f0f] dark:text-[#f1f1f1]"
          >
            {isVideoOwner && (
              <button
                type="button"
                onClick={() => {
                  onPinComment(comm.commentId, !comm.isPinned);
                  setOpenMenuId(null);
                }}
                className="w-full px-3.5 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 text-left flex items-center gap-2.5 text-blue-600 dark:text-blue-400 cursor-pointer"
              >
                <Pin className={`w-4 h-4 rotate-45 ${comm.isPinned ? 'fill-current' : ''}`} />
                <span>{comm.isPinned ? (isHindi ? 'अनपिन करें' : 'Unpin') : (isHindi ? 'पिन करें' : 'Pin comment')}</span>
              </button>
            )}

            {currentUserUid === comm.uid ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommentId(comm.commentId);
                    setEditingCommentText(comm.text);
                    setOpenMenuId(null);
                  }}
                  className="w-full px-3.5 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{isHindi ? 'बदलें' : 'Edit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteComment(comm.commentId);
                    setOpenMenuId(null);
                  }}
                  className="w-full px-3.5 py-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/35 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isHindi ? 'हटाएं' : 'Delete'}</span>
                </button>
              </>
            ) : isVideoOwner ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteComment(comm.commentId);
                  setOpenMenuId(null);
                }}
                className="w-full px-3.5 py-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/35 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isHindi ? 'हटाएं' : 'Delete'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onReportComment(comm.commentId);
                  setOpenMenuId(null);
                }}
                className="w-full px-3.5 py-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/35 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2.5 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                <span>{isHindi ? 'रिपोर्ट करें' : 'Report'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSortRow = () => (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setSortMode('top')}
        className={`min-h-[34px] px-3.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
          sortMode === 'top'
            ? 'si-comment-sort-active'
            : 'si-comment-sort-inactive'
        }`}
      >
        {isHindi ? 'टॉप' : 'Top'}
      </button>
      <button
        type="button"
        onClick={() => setSortMode('newest')}
        className={`min-h-[34px] px-3.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
          sortMode === 'newest'
            ? 'si-comment-sort-active'
            : 'si-comment-sort-inactive'
        }`}
      >
        {isHindi ? 'नए' : 'Newest'}
      </button>
    </div>
  );

  const renderThreadBody = () => {
    if (commentsLoading && comments.length === 0) {
      return (
        <div className="space-y-5 py-2" aria-label={isHindi ? 'टिप्पणियां लोड हो रही हैं' : 'Loading comments'}>
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} className="flex gap-3 items-start animate-pulse">
              <div className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/10 shrink-0" />
              <div className="flex-1 space-y-2 pt-0.5">
                <div className="h-3 w-36 rounded bg-black/10 dark:bg-white/10" />
                <div className={`h-3.5 rounded bg-black/10 dark:bg-white/10 ${idx % 2 === 0 ? 'w-11/12' : 'w-3/4'}`} />
                <div className="flex items-center gap-4 pt-1">
                  <div className="h-3 w-10 rounded bg-black/10 dark:bg-white/10" />
                  <div className="h-3 w-6 rounded bg-black/10 dark:bg-white/10" />
                  <div className="h-3 w-8 rounded bg-black/10 dark:bg-white/10" />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (sortedTopLevelComments.length === 0) {
      return (
        <div className="py-12 px-4 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1]">
            {!isOnline
              ? (isHindi ? 'ऑफ़लाइन होने पर कमेंट्स उपलब्ध नहीं हैं' : 'Comments unavailable offline')
              : (isHindi ? 'अभी कोई कमेंट नहीं है' : 'No comments yet')}
          </p>
          {isOnline && (
            <p className="text-xs text-[#606060] dark:text-[#aaaaaa]">
              {isHindi ? 'बातचीत की शुरुआत आप करें।' : 'Be the first to start the conversation.'}
            </p>
          )}
        </div>
      );
    }

    return (
      <div className={isSheet ? 'divide-y divide-black/[0.06] dark:divide-white/[0.06]' : 'space-y-5'}>
        {visibleTopLevelComments.map((comm) => {
          const commentReplies = repliesByParentId[comm.commentId] || [];
          const repliesCount = commentReplies.length;
          const isExpanded = Boolean(expandedReplies[comm.commentId]);
          const isLiked = likedCommentIds.has(comm.commentId);
          const isDisliked = dislikedCommentIds.has(comm.commentId);
          const isEditingThis = editingCommentId === comm.commentId;
          const isReplyingInline = !isSheet && editingCommentId === `reply-${comm.commentId}`;

          return (
            <div key={comm.commentId} className={isSheet ? 'py-3.5 first:pt-2' : ''}>
              <div className="flex gap-3 items-start">
                <UserAvatar
                  uid={comm.uid}
                  fallbackPhotoURL={comm.photoURL}
                  fallbackDisplayName={comm.displayName || comm.username}
                  size="sm"
                  className="w-8 h-8 shrink-0 mt-0.5"
                />

                <div className="flex-1 min-w-0">
                  {comm.isPinned && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#606060] dark:text-[#aaaaaa] mb-0.5">
                      <Pin className="w-3 h-3 rotate-45 fill-current" />
                      <span>
                        {isHindi ? `${video.creatorDisplayName} द्वारा पिन किया गया` : `Pinned by ${video.creatorDisplayName}`}
                      </span>
                    </div>
                  )}

                  {/* Author @handle · relative time + 3-dots menu */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span
                        className={`text-[12px] font-medium truncate ${
                          comm.uid === video.creatorId
                            ? 'text-[#0f0f0f] dark:text-white font-semibold'
                            : 'text-[#606060] dark:text-[#aaaaaa]'
                        }`}
                      >
                        {formatHandle(comm)}
                      </span>
                      <span className="text-[12px] text-[#606060] dark:text-[#aaaaaa]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[12px] text-[#606060] dark:text-[#aaaaaa] tabular-nums whitespace-nowrap">
                        {formatTimeAgo(comm.createdAt)}
                      </span>
                      {comm.status === 'pending' && isVideoOwner && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          · {isHindi ? 'समीक्षा के लिए रोका गया' : 'Held for review'}
                        </span>
                      )}
                    </div>

                    {renderCommentMenu(comm)}
                  </div>

                  {/* Body or Edit Form */}
                  {isEditingThis ? (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        autoFocus
                        value={editingCommentText}
                        onChange={(e) => setEditingCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editingCommentText.trim()) {
                            e.preventDefault();
                            onEditComment(comm.commentId);
                          }
                        }}
                        className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#f2f2f2] dark:bg-[#272727] text-[#0f0f0f] dark:text-white border border-black/10 dark:border-white/15 focus:outline-none focus:border-blue-500"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCommentId(null)}
                          className="min-h-[34px] px-3.5 rounded-full text-xs font-medium text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          {isHindi ? 'रद्द करें' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditComment(comm.commentId)}
                          disabled={!editingCommentText.trim()}
                          className="min-h-[34px] px-4 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          {isHindi ? 'सेव करें' : 'Save'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="mt-0.5 text-[14px] leading-[1.42] text-[#0f0f0f] dark:text-[#f1f1f1] whitespace-pre-wrap break-words">
                        {renderCommentText(comm.text)}
                      </p>

                      {/* YouTube-Exact Action Row: Like + count, Dislike, Reply icon + count, Creator Heart */}
                      <div className="flex items-center gap-1 mt-1.5 -ml-2">
                        {isVideoOwner && comm.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onApproveComment(comm.commentId)}
                            className="ml-2 mr-1 px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {isHindi ? 'स्वीकारें' : 'Approve'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onLikeComment(comm)}
                          aria-label={isHindi ? 'लाइक करें' : 'Like comment'}
                          className={`min-h-[34px] px-2 rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 ${
                            isLiked
                              ? 'text-[#0f0f0f] dark:text-white'
                              : 'text-[#606060] dark:text-[#d0d0d0] hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          <ThumbsUp className={`w-[16px] h-[16px] ${isLiked ? 'fill-current' : ''}`} strokeWidth={1.8} />
                          {(comm.likesCount || 0) > 0 && (
                            <span className="text-[12px] font-normal tabular-nums text-[#606060] dark:text-[#aaaaaa]">
                              {formatCompactCount(comm.likesCount)}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onDislikeComment(comm)}
                          aria-label={isHindi ? 'डिसलाइक करें' : 'Dislike comment'}
                          className={`min-w-[34px] min-h-[34px] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                            isDisliked
                              ? 'text-[#0f0f0f] dark:text-white'
                              : 'text-[#606060] dark:text-[#d0d0d0] hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          <ThumbsDown className={`w-[16px] h-[16px] ${isDisliked ? 'fill-current' : ''}`} strokeWidth={1.8} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleReplyButton(comm)}
                          aria-label={isHindi ? 'जवाब दें' : 'Reply to comment'}
                          className="min-h-[34px] px-2.5 rounded-full inline-flex items-center gap-1.5 text-[#606060] dark:text-[#d0d0d0] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer active:scale-95"
                        >
                          <MessageSquare className="w-[15px] h-[15px]" strokeWidth={1.8} />
                          {repliesCount > 0 ? (
                            <span className="text-[12px] tabular-nums text-[#606060] dark:text-[#aaaaaa]">
                              {repliesCount}
                            </span>
                          ) : !isSheet ? (
                            <span className="text-[12px] font-medium">
                              {isHindi ? 'जवाब दें' : 'Reply'}
                            </span>
                          ) : null}
                        </button>

                        {isVideoOwner ? (
                          <button
                            type="button"
                            onClick={() => onHeartComment(comm)}
                            aria-label={comm.hasCreatorHeart ? 'Remove creator heart' : 'Heart comment'}
                            className={`min-w-[34px] min-h-[34px] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                              comm.hasCreatorHeart
                                ? 'text-rose-500'
                                : 'text-[#606060] dark:text-[#d0d0d0] hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10'
                            }`}
                          >
                            <Heart className={`w-[15px] h-[15px] ${comm.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} strokeWidth={1.8} />
                          </button>
                        ) : comm.hasCreatorHeart ? (
                          <div
                            className="inline-flex items-center relative ml-1"
                            title={`${video.creatorDisplayName} ♥`}
                          >
                            <UserAvatar
                              uid={video.creatorId}
                              fallbackPhotoURL={video.creatorPhotoURL}
                              fallbackDisplayName={video.creatorDisplayName}
                              size="xs"
                              className="w-5 h-5"
                            />
                            <Heart className="w-3 h-3 fill-rose-500 text-rose-500 -ml-1.5 mt-2.5 drop-shadow" />
                          </div>
                        ) : null}
                      </div>
                    </>
                  )}

                  {/* Inline Reply Composer (Desktop) */}
                  {isReplyingInline && (
                    <div className="mt-2.5 flex gap-2.5 items-center">
                      <UserAvatar
                        uid={currentUserUid}
                        fallbackPhotoURL={currentUserProfile?.photoURL}
                        fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
                        size="xs"
                        className="w-6 h-6 shrink-0"
                      />
                      <input
                        type="text"
                        autoFocus
                        placeholder={isHindi ? `${formatHandle(comm)} को जवाब लिखें...` : `Reply to ${formatHandle(comm)}...`}
                        value={editingCommentText}
                        onChange={(e) => setEditingCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && editingCommentText.trim()) {
                            e.preventDefault();
                            onPostReply(comm.commentId);
                          }
                        }}
                        className="flex-1 min-w-0 px-3 py-1.5 text-[13px] border-b border-black/20 dark:border-white/25 bg-transparent text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#0f0f0f] dark:focus:border-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommentId(null);
                          setEditingCommentText('');
                        }}
                        className="px-3 py-1.5 rounded-full text-xs font-medium text-[#606060] dark:text-[#aaaaaa] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {isHindi ? 'रद्द' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPostReply(comm.commentId)}
                        disabled={!editingCommentText.trim()}
                        className="px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
                      >
                        {isHindi ? 'जवाब' : 'Reply'}
                      </button>
                    </div>
                  )}

                  {/* Collapsible Replies Toggle & Nested List */}
                  {repliesCount > 0 && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReplies((prev) => ({
                            ...prev,
                            [comm.commentId]: !isExpanded,
                          }))
                        }
                        className="min-h-[32px] -ml-2 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium text-blue-600 dark:text-[#3ea6ff] hover:bg-blue-50 dark:hover:bg-[#263850] transition-colors cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        <span className="tabular-nums">
                          {isExpanded
                            ? (isHindi ? 'जवाब छुपाएं' : 'Hide replies')
                            : isHindi
                              ? `${repliesCount} जवाब`
                              : `${repliesCount} ${repliesCount === 1 ? 'reply' : 'replies'}`}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="mt-2 space-y-3 pl-1">
                          {commentReplies.map((reply) => {
                            const replyLiked = likedCommentIds.has(reply.commentId);
                            const replyDisliked = dislikedCommentIds.has(reply.commentId);
                            return (
                              <div key={reply.commentId} className="flex gap-2.5 items-start group">
                                <UserAvatar
                                  uid={reply.uid}
                                  fallbackPhotoURL={reply.photoURL}
                                  fallbackDisplayName={reply.displayName || reply.username}
                                  size="xs"
                                  className="w-6 h-6 shrink-0 mt-0.5"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap text-[12px] text-[#606060] dark:text-[#aaaaaa]">
                                      <span className="font-medium truncate">
                                        {formatHandle(reply)}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums whitespace-nowrap">
                                        {formatTimeAgo(reply.createdAt)}
                                      </span>
                                      {reply.status === 'pending' && isVideoOwner && (
                                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                          · {isHindi ? 'रोका गया' : 'Held'}
                                        </span>
                                      )}
                                    </div>
                                    {currentUserUid === reply.uid && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteComment(reply.commentId)}
                                        aria-label={isHindi ? 'जवाब हटाएं' : 'Delete reply'}
                                        className="p-1 text-[#606060] dark:text-[#888888] hover:text-rose-500 transition-colors cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <p className="mt-0.5 text-[13.5px] leading-[1.4] text-[#0f0f0f] dark:text-[#f1f1f1] whitespace-pre-wrap break-words">
                                    {renderCommentText(reply.text)}
                                  </p>

                                  <div className="flex items-center gap-1 mt-1 -ml-2">
                                    {isVideoOwner && reply.status === 'pending' && (
                                      <button
                                        type="button"
                                        onClick={() => onApproveComment(reply.commentId)}
                                        className="ml-2 mr-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer"
                                      >
                                        {isHindi ? 'स्वीकारें' : 'Approve'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onLikeComment(reply)}
                                      className={`min-h-[30px] px-2 rounded-full inline-flex items-center gap-1 text-[#606060] dark:text-[#d0d0d0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                                        replyLiked ? 'text-[#0f0f0f] dark:text-white' : ''
                                      }`}
                                    >
                                      <ThumbsUp className={`w-3.5 h-3.5 ${replyLiked ? 'fill-current' : ''}`} strokeWidth={1.8} />
                                      {(reply.likesCount || 0) > 0 && (
                                        <span className="text-[11px] tabular-nums text-[#606060] dark:text-[#aaaaaa]">
                                          {formatCompactCount(reply.likesCount)}
                                        </span>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDislikeComment(reply)}
                                      className={`min-w-[30px] min-h-[30px] rounded-full inline-flex items-center justify-center text-[#606060] dark:text-[#d0d0d0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                                        replyDisliked ? 'text-[#0f0f0f] dark:text-white' : ''
                                      }`}
                                    >
                                      <ThumbsDown className={`w-3.5 h-3.5 ${replyDisliked ? 'fill-current' : ''}`} strokeWidth={1.8} />
                                    </button>
                                    {isVideoOwner ? (
                                      <button
                                        type="button"
                                        onClick={() => onHeartComment(reply)}
                                        className={`min-w-[30px] min-h-[30px] rounded-full inline-flex items-center justify-center cursor-pointer ${
                                          reply.hasCreatorHeart ? 'text-rose-500' : 'text-[#606060] dark:text-[#d0d0d0]'
                                        }`}
                                      >
                                        <Heart className={`w-3.5 h-3.5 ${reply.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} strokeWidth={1.8} />
                                      </button>
                                    ) : reply.hasCreatorHeart ? (
                                      <Heart className="w-3 h-3 fill-rose-500 text-rose-500 ml-1" />
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {remainingCount > 0 && (
          <div className="pt-3 pb-2 flex justify-center">
            <button
              type="button"
              onClick={onLoadMore}
              className="min-h-[40px] px-5 rounded-full bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[13px] font-medium text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <ChevronDown className="w-4 h-4" />
              <span>
                {isHindi
                  ? `और कमेंट देखें (${remainingCount})`
                  : `Show more comments (${remainingCount})`}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const totalCommentsCount = Math.max(Number(video.commentsCount || 0), comments.length);

  // ========================================================
  // MODE 1: MOBILE YOUTUBE-STYLE BOTTOM SHEET (BELOW PLAYER)
  // ========================================================
  if (isSheet) {
    if (!isOpen || typeof document === 'undefined') return null;

    const clampedTop = Math.max(180, Math.min(topOffsetPx, Math.round(window.innerHeight * 0.48)));

    return createPortal(
      <div
        className="md:hidden fixed inset-x-0 bottom-0 z-[130] flex flex-col bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] shadow-[0_-8px_32px_rgba(0,0,0,0.28)] dark:shadow-[0_-8px_32px_rgba(0,0,0,0.65)] border-t border-black/10 dark:border-white/10"
        style={{
          top: `${clampedTop}px`,
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
          paddingBottom: viewportBottomInset > 0 ? `${viewportBottomInset}px` : undefined,
        }}
        role="dialog"
        aria-modal="true"
        aria-label={isHindi ? 'कमेंट्स' : 'Comments'}
      >
        {/* Drag Handle + Header + Sort Controls */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className="shrink-0 px-4 pt-2 pb-3 border-b border-black/[0.08] dark:border-white/[0.08] space-y-3 select-none touch-none bg-white dark:bg-[#0f0f0f]"
        >
          {/* Centered Grab Handle */}
          <div className="flex justify-center">
            <div className="w-10 h-1 rounded-full bg-black/20 dark:bg-white/25" />
          </div>

          {/* Header Row: Comments + count + (i) + X */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h3 className="text-[20px] font-bold tracking-tight text-[#0f0f0f] dark:text-white leading-none">
                {isHindi ? 'कमेंट्स' : 'Comments'}
              </h3>
              {totalCommentsCount > 0 && (
                <span className="text-[14px] font-normal text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                  {formatCompactCount(totalCommentsCount)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowInfoTip((prev) => !prev)}
                aria-label={isHindi ? 'कमेंट दिशानिर्देश' : 'Comment guidelines'}
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Info className="w-[21px] h-[21px]" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={isHindi ? 'बंद करें' : 'Close comments'}
                className="min-w-[40px] min-h-[40px] -mr-1.5 rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-[22px] h-[22px]" strokeWidth={1.9} />
              </button>
            </div>
          </div>

          {showInfoTip && (
            <p className="text-[12px] leading-relaxed text-[#606060] dark:text-[#b5b5b5] bg-[#f2f2f2] dark:bg-[#1f1f1f] px-3 py-2 rounded-lg">
              {isHindi
                ? 'सम्मानजनक भाषा का प्रयोग करें। आपत्तिजनक कमेंट्स पर रिपोर्ट करें।'
                : 'Keep comments respectful and follow SocialIndia community guidelines.'}
            </p>
          )}

          {/* Top | Newest Filter Buttons */}
          {renderSortRow()}
        </div>

        {/* Scrollable Comments List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-1 bg-white dark:bg-[#0f0f0f]">
          {renderThreadBody()}
        </div>

        {/* Pinned Sticky Bottom Comment Input Bar */}
        <div className="shrink-0 bg-white dark:bg-[#0f0f0f] border-t border-black/[0.08] dark:border-white/[0.08] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {video.commentsMode === 'disabled' ? (
            <p className="py-1.5 text-center text-xs text-[#606060] dark:text-[#aaaaaa]">
              {isHindi ? 'इस वीडियो के लिए कमेंट्स बंद हैं।' : 'Comments are turned off for this video.'}
            </p>
          ) : (
            <form onSubmit={handleSheetComposerSubmit} className="space-y-1.5">
              {sheetReplyTarget && (
                <div className="flex items-center justify-between px-2 text-[12px] text-[#606060] dark:text-[#aaaaaa]">
                  <span className="truncate">
                    {isHindi
                      ? `${formatHandle(sheetReplyTarget)} को जवाब दे रहे हैं`
                      : `Replying to ${formatHandle(sheetReplyTarget)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetReplyTarget(null);
                      setEditingCommentId(null);
                      setEditingCommentText('');
                    }}
                    aria-label={isHindi ? 'जवाब रद्द करें' : 'Cancel reply'}
                    className="p-1 text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <UserAvatar
                  uid={currentUserUid}
                  fallbackPhotoURL={currentUserProfile?.photoURL}
                  fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username || 'You'}
                  size="sm"
                  className="w-8 h-8 shrink-0 text-xs"
                />
                <input
                  ref={bottomInputRef}
                  type="text"
                  value={sheetReplyTarget ? editingCommentText : newCommentText}
                  onChange={(e) => {
                    if (sheetReplyTarget) {
                      setEditingCommentText(e.target.value);
                    } else {
                      setNewCommentText(e.target.value);
                    }
                  }}
                  placeholder={
                    sheetReplyTarget
                      ? (isHindi ? 'जवाब लिखें...' : 'Add a reply...')
                      : (isHindi ? 'कमेंट लिखें...' : 'Comment...')
                  }
                  className="flex-1 min-w-0 min-h-[42px] px-4 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[14px] text-[#0f0f0f] dark:text-white placeholder:text-[#606060] dark:placeholder:text-[#8e8e8e] focus:outline-none focus:ring-1 focus:ring-black/20 dark:focus:ring-white/25"
                />
                {(sheetReplyTarget ? editingCommentText.trim() : newCommentText.trim()) && (
                  <button
                    type="submit"
                    disabled={isPostingComment}
                    aria-label={isHindi ? 'भेजें' : 'Post comment'}
                    className="min-w-[42px] min-h-[42px] rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>,
      document.body
    );
  }

  // ========================================================
  // MODE 2: DESKTOP CLEAN YOUTUBE INLINE THREAD
  // ========================================================
  return (
    <div className="space-y-5">
      {/* Header + Sort Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <h3 className="text-[19px] font-bold tracking-tight text-[#0f0f0f] dark:text-white tabular-nums">
            {totalCommentsCount > 0 ? `${formatCompactCount(totalCommentsCount)} ` : ''}
            {isHindi ? 'कमेंट्स' : totalCommentsCount === 1 ? 'Comment' : 'Comments'}
          </h3>
          {renderSortRow()}
        </div>
      </div>

      {/* Inline Composer */}
      <form onSubmit={onPostComment} className="flex gap-3 items-start">
        <UserAvatar
          uid={currentUserUid}
          fallbackPhotoURL={currentUserProfile?.photoURL}
          fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
          size="sm"
          className="w-10 h-10 shrink-0"
        />
        <div className="flex-1 min-w-0 space-y-2">
          <input
            type="text"
            value={newCommentText}
            onChange={(e) => setNewCommentText(e.target.value)}
            placeholder={isHindi ? 'पब्लिक कमेंट जोड़ें...' : 'Add a comment...'}
            className="w-full py-2 text-[14px] border-b border-black/15 dark:border-white/20 bg-transparent text-[#0f0f0f] dark:text-white placeholder:text-[#606060] dark:placeholder:text-[#8e8e8e] focus:outline-none focus:border-[#0f0f0f] dark:focus:border-white transition-colors"
          />
          {newCommentText.trim() && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewCommentText('')}
                className="min-h-[34px] px-4 rounded-full text-[13px] font-medium text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isPostingComment}
                className="min-h-[34px] px-4 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>{isHindi ? 'कमेंट करें' : 'Comment'}</span>
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Clean Flat Thread */}
      {renderThreadBody()}
    </div>
  );
};
