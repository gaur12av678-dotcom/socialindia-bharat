import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { chatService, computeNextMessageReactions } from '../services/chatService';
import { userService } from '../services/userService';
import { blockService } from '../services/blockService';
import { ChatMessage, ChatSession, User } from '../types';
import { 
  Search, 
  Trash2, 
  Send, 
  MessageSquare, 
  User as UserIcon, 
  Loader2, 
  ArrowLeft,
  Lock,
  Smile,
  Paperclip,
  X,
  Download,
  Mic,
  MicOff,
  Check,
  Reply,
  Edit2,
  MoreHorizontal,
  Share2,
  UsersRound,
  Plus,
  HardDrive,
  Camera,
  Shield,
  UserPlus,
  UserMinus,
  LogOut,
  Info,
  CheckCircle2,
  AlertCircle,
  Link2,
  ExternalLink,
  Globe,
  Play,
  Bell,
  BellOff,
  MoreVertical,
  Keyboard,
  Pin,
  PinOff,
  Palette,
  BookmarkPlus,
  ChevronUp,
  ChevronDown,
  Sticker as StickerIcon,
  Image as ImageIcon,
  Film,
  Clock
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { SocialIndiaLogo } from '../components/SocialIndiaLogo';
import { EmojiText } from '../components/EmojiGraphic';
import { ChatTray, ChatTrayTab } from '../components/chat/ChatTray';
import { StickerGraphic, GifGraphic } from '../components/chat/ChatStickersAndGifs';
import {
  ChatThreeDotMenu,
  ChatBackgroundModal,
  ChatInfoModal,
  ChatUserPrefs,
  loadChatPrefs,
  saveChatPrefs,
  resolveChatBoardBackground
} from '../components/chat/ChatHeaderMenu';
import { VoiceMessageBubble, VoiceRecorderBar } from '../components/chat/VoiceNoteComponents';
import { ChatMediaLightbox, ChatMediaItem } from '../components/chat/ChatMediaLightbox';
import { ChatImageMessage } from '../components/chat/ChatImageMessage';
import {
  downloadChatMedia,
  shareChatMedia,
  isAndroidApkWebView,
  autoSaveIncomingChatImages,
  getChatAutoSaveEnabled,
  setChatAutoSaveEnabled,
} from '../utils/mediaDownloadShare';
import { isLikelyImageMediaUrl } from '../utils/imageUtils';
import { UserAvatar } from '../components/UserAvatar';
import {
  OFFICIAL_SOCIALINDIA_UID,
  formatWhatsAppPresence,
  isOfficialCreatorCommunity,
  isOfficialSocialIndiaAccount,
  isUserCurrentlyOnline,
  isUserVerified,
} from '../utils/userUtils';
import { tokenizeTextWithUrls, extractUrlsFromText, normalizeLinkUrl, formatLinkHost } from '../utils/linkUtils';

const ChatMessageText: React.FC<{ text: string; isMine: boolean }> = React.memo(({ text, isMine }) => {
  if (!text) return null;
  return (
    <>
      {text.split(/\n/).map((line, lineIdx) => (
        <React.Fragment key={lineIdx}>
          {lineIdx > 0 && <br />}
          {tokenizeTextWithUrls(line).map((token, idx) =>
            token.type === 'url' && token.href ? (
              <a
                key={`u_${idx}`}
                href={token.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className={`underline font-semibold break-all cursor-pointer transition-colors ${
                  isMine
                    ? 'text-white decoration-white/75 hover:decoration-white'
                    : 'text-blue-600 dark:text-blue-400 decoration-blue-600/40 dark:decoration-blue-400/40 hover:decoration-current'
                }`}
              >
                {token.value}
              </a>
            ) : (
              <EmojiText key={`t_${idx}`} text={token.value} />
            )
          )}
        </React.Fragment>
      ))}
    </>
  );
});

export const ChatPage: React.FC = () => {
  const { currentUser, currentUserProfile, addToast, loading: appLoading } = useApp();
  const { route, navigate } = useRouter();
  const { t, isHindi } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  // Selected chat partner ID
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<ChatSession | null>(null);

  // Chat lists & messages with instant localStorage cache hydration
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    return activeUid ? chatService.getCachedSessions(activeUid) : [];
  });
  const [chatStateUid, setChatStateUid] = useState<string | null>(() => activeUid || null);
  const prevChatUidRef = useRef<string | null>(activeUid || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesChatKey, setMessagesChatKey] = useState<string>('');
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [messageActionId, setMessageActionId] = useState<string | null>(null);
  const [reactionBarMsgId, setReactionBarMsgId] = useState<string | null>(null);
  const [showAllReactionEmojis, setShowAllReactionEmojis] = useState(false);
  const [reactionBurst, setReactionBurst] = useState<{ msgId: string; emoji: string; key: number } | null>(null);
  const lastBubbleTapRef = useRef<{ msgId: string; time: number; x: number; y: number } | null>(null);
  const lastReactionOpenTimeRef = useRef<{ msgId: string; time: number } | null>(null);
  const reactionBurstTimerRef = useRef<number | null>(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupAvatarFile, setGroupAvatarFile] = useState<File | null>(null);
  const [groupAvatarPreview, setGroupAvatarPreview] = useState<string | null>(null);
  const [groupSearch, setGroupSearch] = useState('');
  const [groupResults, setGroupResults] = useState<User[]>([]);
  const [suggestedGroupContacts, setSuggestedGroupContacts] = useState<User[]>([]);
  const [loadingGroupContacts, setLoadingGroupContacts] = useState(false);
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<User[]>([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // WhatsApp-style Group Info & Admin Management Modal state
  const [showGroupInfoModal, setShowGroupInfoModal] = useState(false);
  const [groupMembersDetails, setGroupMembersDetails] = useState<User[]>([]);
  const [loadingGroupInfo, setLoadingGroupInfo] = useState(false);
  const [editingGroupInfo, setEditingGroupInfo] = useState(false);
  const [editGroupNameInput, setEditGroupNameInput] = useState('');
  const [editGroupDescInput, setEditGroupDescInput] = useState('');
  const [savingGroupInfo, setSavingGroupInfo] = useState(false);
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const [showAddMembersPicker, setShowAddMembersPicker] = useState(false);
  const [addMemberSearch, setAddMemberSearch] = useState('');
  const [addMemberPool, setAddMemberPool] = useState<User[]>([]);
  const [loadingAddPool, setLoadingAddPool] = useState(false);
  const [selectedNewMemberIds, setSelectedNewMemberIds] = useState<string[]>([]);
  const [addingMembers, setAddingMembers] = useState(false);
  const [memberActionUid, setMemberActionUid] = useState<string | null>(null);
  const [confirmLeaveGroup, setConfirmLeaveGroup] = useState(false);
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [groupInfoError, setGroupInfoError] = useState<string | null>(null);
  const [groupInfoNotice, setGroupInfoNotice] = useState<string | null>(null);
  const createGroupAvatarInputRef = useRef<HTMLInputElement>(null);
  const editGroupAvatarInputRef = useRef<HTMLInputElement>(null);

  const [presenceMap, setPresenceMap] = useState<Record<string, { isOnline?: boolean; lastSeen?: string; isVerified?: boolean }>>({});
  const [, setPresenceTick] = useState(0);
  const [unreadBySender, setUnreadBySender] = useState<Record<string, number>>(() =>
    activeUid ? chatService.getCachedUnreadBySender(activeUid).bySender : {}
  );
  
  // UI states
  const [searchQuery, setSearchQuery] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'groups' | 'direct'>('all');
  const [messageText, setMessageText] = useState('');
  const [loadingSessions, setLoadingSessions] = useState(() => {
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    if (isOfflineNow) return false;
    return activeUid ? chatService.getCachedSessions(activeUid).length === 0 : true;
  });
  const [isSending, setIsSending] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const isCurrentSession = Boolean(activeUid && chatStateUid === activeUid);
  const isChatThreadActive = Boolean(isCurrentSession && selectedUserId);

  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent('socialindia:chat-thread-change', { detail: { isOpen: isChatThreadActive } }));
  }, [isChatThreadActive]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(new CustomEvent('socialindia:chat-thread-change', { detail: { isOpen: false } }));
    };
  }, []);

  // Media attachment, Link, Tray (Emoji/Sticker/GIF) & Header Menu states
  const [showTray, setShowTray] = useState(false);
  const [trayTab, setTrayTab] = useState<ChatTrayTab>('emoji');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [chatLinkInput, setChatLinkInput] = useState('');
  const [chatLinkError, setChatLinkError] = useState<string | null>(null);
  const MAX_CHAT_PHOTOS = 5;
  type PendingChatMedia = { id: string; file: File; previewUrl: string; type: 'image' | 'video' };
  const [selectedMediaItems, setSelectedMediaItems] = useState<PendingChatMedia[]>([]);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const selectedMediaFile = selectedMediaItems[0]?.file ?? null;
  const mediaPreviewUrl = selectedMediaItems[0]?.previewUrl ?? null;
  const mediaType = selectedMediaItems[0]?.type ?? null;
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [activeMediaMessageId, setActiveMediaMessageId] = useState<string | null>(null);

  // Header 3-dot tools, Search, Pin, Mute, Background, Shortcuts
  const [chatPrefs, setChatPrefs] = useState<ChatUserPrefs>(() => loadChatPrefs(activeUid));
  const [showThreeDotMenu, setShowThreeDotMenu] = useState(false);
  const [threeDotAnchor, setThreeDotAnchor] = useState<{ x: number; y: number } | null>(null);
  const [sidebarContextMenu, setSidebarContextMenu] = useState<{
    session: ChatSession;
    x: number;
    y: number;
  } | null>(null);
  const [showBgModal, setShowBgModal] = useState(false);
  const [showChatInfoModal, setShowChatInfoModal] = useState(false);
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatSearchMatchIdx, setChatSearchMatchIdx] = useState(0);

  // Voice recording & web microphone availability states
  const isAndroidApp = useMemo(() => isAndroidApkWebView(), []);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [webMicStatus, setWebMicStatus] = useState<'ready' | 'denied' | 'unavailable' | 'unsupported'>('ready');
  const [micNotice, setMicNotice] = useState<{ title: string; detail: string } | null>(null);

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesBoardRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const threeDotButtonRef = useRef<HTMLButtonElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const attachBtnRef = useRef<HTMLButtonElement>(null);
  const chatSearchInputRef = useRef<HTMLInputElement>(null);
  const messageLongPressTimerRef = useRef<number | null>(null);
  const pendingSendTempIdsRef = useRef<Set<string>>(new Set());
  const lastAppliedRouteParamRef = useRef<string | undefined>(undefined);
  const sessionsRef = useRef<ChatSession[]>(sessions);
  sessionsRef.current = sessions;
  const shouldInstantScrollRef = useRef<boolean>(true);
  const prevSelectedChatForScrollRef = useRef<string | null>(null);
  const prevMsgCountForScrollRef = useRef<number>(0);
  const hydratedChatTargetRef = useRef<string | null>(null);
  const [visibleMessageLimit, setVisibleMessageLimit] = useState<number>(45);
  const [autoSavePhotos, setAutoSavePhotos] = useState<boolean>(() => getChatAutoSaveEnabled());
  const isPocket = Boolean(selectedUser?.isPocket);
  const isGroup = Boolean(selectedUser?.isGroup);
  const isOfficialCommunity = isOfficialCreatorCommunity(selectedUser);
  const isOfficialCommunityAdmin = Boolean(
    activeUid &&
      (isOfficialSocialIndiaAccount(currentUserProfile) ||
        activeUid === OFFICIAL_SOCIALINDIA_UID ||
        (isOfficialCommunity &&
          (selectedUser?.createdBy === activeUid ||
            selectedUser?.adminIds?.includes(activeUid))))
  );
  const canSendToActiveChat = !isOfficialCommunity || isOfficialCommunityAdmin;

  const startMessageLongPress = (messageId: string) => {
    if (messageLongPressTimerRef.current !== null) {
      window.clearTimeout(messageLongPressTimerRef.current);
    }
    messageLongPressTimerRef.current = window.setTimeout(() => {
      setMessageActionId(messageId);
      messageLongPressTimerRef.current = null;
    }, 450);
  };

  const cancelMessageLongPress = () => {
    if (messageLongPressTimerRef.current !== null) {
      window.clearTimeout(messageLongPressTimerRef.current);
      messageLongPressTimerRef.current = null;
    }
  };

  useEffect(() => () => {
    cancelMessageLongPress();
    if (reactionBurstTimerRef.current !== null) {
      window.clearTimeout(reactionBurstTimerRef.current);
    }
  }, []);

  const QUICK_REACTION_EMOJIS = ['👍', '🙏', '😘', '🥰', '😊', '😍'] as const;
  const EXTRA_REACTION_EMOJIS = [
    '❤️', '😂', '😮', '😢', '🔥', '🎉', '👏', '💯',
    '🙌', '🤩', '🥳', '😎', '👌', '💐', '🤯', '💔',
  ] as const;

  const openReactionBarForMessage = useCallback((msgId: string) => {
    if (!msgId || msgId.startsWith('temp_')) return;
    const now = Date.now();
    if (
      lastReactionOpenTimeRef.current &&
      lastReactionOpenTimeRef.current.msgId === msgId &&
      now - lastReactionOpenTimeRef.current.time < 350
    ) {
      return;
    }
    lastReactionOpenTimeRef.current = { msgId, time: now };
    cancelMessageLongPress();
    try {
      window.getSelection()?.removeAllRanges();
    } catch {}
    setMessageActionId(null);
    setShowThreeDotMenu(false);
    setSidebarContextMenu(null);
    setShowAllReactionEmojis(false);
    setReactionBarMsgId(msgId);
  }, []);

  useEffect(() => {
    setReactionBarMsgId(null);
    setShowAllReactionEmojis(false);
  }, [selectedUserId]);

  // Load suggested contacts when Create Group modal opens
  useEffect(() => {
    if (!showCreateGroup) return;
    setGroupError(null);
    let active = true;
    const fromSessions: User[] = sessions
      .filter(s => !s.isGroup && !s.isPocket && s.userId && s.userId !== currentUser?.uid)
      .map(s => ({
        uid: s.userId,
        username: s.username,
        displayName: s.displayName,
        photoURL: s.photoURL,
        followersCount: 0,
        followingCount: 0,
        videosCount: 0,
        role: 'user',
        status: 'active',
        createdAt: '',
        updatedAt: ''
      }));
    setSuggestedGroupContacts(fromSessions);
    setLoadingGroupContacts(true);
    userService.getAllUsers()
      .then(all => {
        if (!active) return;
        const map = new Map<string, User>();
        fromSessions.forEach(u => map.set(u.uid, u));
        all.forEach(u => {
          if (u.uid && u.uid !== currentUser?.uid && !map.has(u.uid)) {
            map.set(u.uid, u);
          }
        });
        setSuggestedGroupContacts(Array.from(map.values()).slice(0, 25));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingGroupContacts(false);
      });
    return () => {
      active = false;
    };
  }, [showCreateGroup, sessions, currentUser?.uid]);

  useEffect(() => {
    if (!showCreateGroup || groupSearch.trim().length < 2) {
      setGroupResults([]);
      return;
    }

    const timer = window.setTimeout(() => {
      userService.searchUsers(groupSearch).then(results => {
        setGroupResults(results.filter(user => user.uid && user.uid !== currentUser?.uid));
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [showCreateGroup, groupSearch, currentUser?.uid]);

  // Stabilized list of DM partner UIDs so updating lastMessage doesn't tear down & re-subscribe listeners
  const dmPresenceIdsKey = useMemo(() => {
    if (!currentUser) return '';
    const dmUserIds: string[] = [];
    const seen = new Set<string>();
    if (
      selectedUserId &&
      !selectedUser?.isGroup &&
      !selectedUser?.isPocket &&
      !isOfficialSocialIndiaAccount(selectedUser || { uid: selectedUserId })
    ) {
      seen.add(selectedUserId);
      dmUserIds.push(selectedUserId);
    }
    for (const s of sessions) {
      if (dmUserIds.length >= 25) break;
      if (
        !s.isGroup &&
        !s.isPocket &&
        s.userId &&
        !seen.has(s.userId) &&
        !isOfficialSocialIndiaAccount(s)
      ) {
        seen.add(s.userId);
        dmUserIds.push(s.userId);
      }
    }
    return dmUserIds.join(',');
  }, [currentUser?.uid, selectedUserId, selectedUser?.isGroup, selectedUser?.isPocket, sessions]);

  // Batched real-time WhatsApp-style presence subscriptions (collapses 25 snapshot ticks into 1 render)
  useEffect(() => {
    if (!currentUser || !dmPresenceIdsKey) return;
    const ids = dmPresenceIdsKey.split(',').filter(Boolean);

    // Seed initial presence from local user cache immediately
    const initialPatch: Record<string, { isOnline?: boolean; lastSeen?: string; isVerified?: boolean }> = {};
    for (const uid of ids) {
      const cached = userService.getCachedUserProfile(uid);
      if (cached) {
        initialPatch[uid] = {
          isOnline: cached.isOnline,
          lastSeen: cached.lastSeen,
          isVerified: isUserVerified(cached),
        };
      }
    }
    if (Object.keys(initialPatch).length > 0) {
      setPresenceMap(prev => ({ ...initialPatch, ...prev }));
    }

    let pendingPatch: Record<string, { isOnline?: boolean; lastSeen?: string; isVerified?: boolean }> = {};
    let flushTimer: number | null = null;
    let cancelled = false;

    const flushPresence = () => {
      flushTimer = null;
      if (cancelled || Object.keys(pendingPatch).length === 0) return;
      const batch = pendingPatch;
      pendingPatch = {};
      setPresenceMap(prev => ({ ...prev, ...batch }));
    };

    const queuePresenceUpdate = (
      uid: string,
      presence: { isOnline?: boolean; lastSeen?: string; isVerified?: boolean }
    ) => {
      pendingPatch[uid] = presence;
      if (flushTimer === null) {
        flushTimer = window.setTimeout(flushPresence, 60);
      }
    };

    const primaryIds = ids.slice(0, 12);
    const secondaryIds = ids.slice(12);
    const unsubs = primaryIds.map(uid =>
      userService.subscribeToUserPresence(uid, presence => {
        queuePresenceUpdate(uid, presence);
      })
    );

    let secondaryTimer: number | null = null;
    if (secondaryIds.length > 0) {
      secondaryTimer = window.setTimeout(() => {
        if (cancelled) return;
        secondaryIds.forEach(uid => {
          unsubs.push(
            userService.subscribeToUserPresence(uid, presence => {
              queuePresenceUpdate(uid, presence);
            })
          );
        });
      }, 450);
    }

    const refreshTicker = window.setInterval(() => {
      setPresenceTick(v => v + 1);
    }, 30_000);

    return () => {
      cancelled = true;
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      if (secondaryTimer !== null) window.clearTimeout(secondaryTimer);
      unsubs.forEach(unsub => unsub());
      window.clearInterval(refreshTicker);
    };
  }, [currentUser?.uid, dmPresenceIdsKey]);

  // Cancel active voice recording when switching conversations
  useEffect(() => {
    setIsVoiceRecording(false);
    setMicNotice(null);
  }, [selectedUserId]);

  const buildMicNotice = (
    status: 'denied' | 'unavailable' | 'unsupported',
    customDetail?: string
  ): { title: string; detail: string } => {
    if (status === 'unsupported') {
      return {
        title: isHindi ? 'माइक्रोफ़ोन उपलब्ध नहीं है' : 'Microphone unavailable on this page',
        detail:
          customDetail ||
          (isHindi
            ? 'आपका ब्राउज़र या गैर-HTTPS कनेक्शन वॉइस रिकॉर्डिंग को सपोर्ट नहीं करता।'
            : 'Audio recording requires a supported browser on a secure HTTPS connection.'),
      };
    }
    if (status === 'unavailable') {
      return {
        title: isHindi ? 'माइक्रोफ़ोन बंद है या नहीं मिला' : 'No microphone detected or mic is off',
        detail:
          customDetail ||
          (isHindi
            ? 'कृपया अपने कंप्यूटर/फ़ोन से माइक्रोफ़ोन जोड़ें या डिवाइस सेटिंग्स में माइक ऑन करें।'
            : 'Please connect a microphone or turn on your device microphone in system settings.'),
      };
    }
    return {
      title: isHindi ? 'ब्राउज़र में माइक्रोफ़ोन बंद/ब्लॉक है' : 'Microphone is off or blocked in browser',
      detail:
        customDetail ||
        (isHindi
          ? 'एड्रेस बार के बाईं ओर लॉक/साइट सेटिंग आइकन पर क्लिक करें और Microphone को Allow करें।'
          : 'Click the lock/site-settings icon next to the URL bar and allow Microphone access, then try again.'),
    };
  };

  const inspectWebMicAvailability = async (): Promise<'ready' | 'denied' | 'unavailable' | 'unsupported'> => {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      return 'unsupported';
    }

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (perm.state === 'denied') {
          return 'denied';
        }
      }
    } catch {
      // Ignore browsers that don't support microphone permission query
    }

    try {
      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasAudioInput = devices.some((d) => d.kind === 'audioinput');
        if (!hasAudioInput) {
          return 'unavailable';
        }
      }
    } catch {
      // Ignore enumerateDevices restrictions
    }

    return 'ready';
  };

  useEffect(() => {
    let active = true;
    let permObj: PermissionStatus | null = null;

    const refresh = async () => {
      const status = await inspectWebMicAvailability();
      if (!active) return;
      setWebMicStatus(status);
      if (status === 'ready') {
        setMicNotice(null);
      }
    };

    const initialMicTimer = window.setTimeout(() => {
      void refresh();
    }, 800);

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((perm) => {
          if (!active) return;
          permObj = perm;
          perm.onchange = () => {
            void refresh();
          };
        })
        .catch(() => {});
    }

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const onDeviceChange = () => {
      void refresh();
    };
    mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

    return () => {
      active = false;
      window.clearTimeout(initialMicTimer);
      if (permObj) permObj.onchange = null;
      mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, []);

  const handleMicButtonClick = async () => {
    setShowAttachMenu(false);
    setShowTray(false);
    setShowLinkInput(false);

    const status = await inspectWebMicAvailability();
    setWebMicStatus(status);

    if (status !== 'ready') {
      const notice = buildMicNotice(status);
      setMicNotice(notice);
      addToast(`${notice.title}: ${notice.detail}`, 'error');
      return;
    }

    setMicNotice(null);
    setIsVoiceRecording(true);
  };

  // Send recorded WhatsApp-style voice note
  const handleSendVoiceNote = async (
    blob: Blob,
    durationSec: number,
    waveform: number[]
  ) => {
    setIsVoiceRecording(false);
    const senderUid = currentUser?.uid || activeUid;
    if (!senderUid || !isCurrentSession || !selectedUserId || !canSendToActiveChat) return;

    const chatKind: 'direct' | 'group' | 'pocket' = selectedUser?.isPocket
      ? 'pocket'
      : selectedUser?.isGroup
        ? 'group'
        : 'direct';
    const senderName = currentUserProfile?.displayName || currentUser?.displayName || 'You';
    const reply = replyTo
      ? { messageId: replyTo.id, senderId: replyTo.senderId, text: replyTo.text, mediaType: replyTo.mediaType }
      : undefined;

    const queueVoiceOffline = async () => {
      if (blob.size > 750 * 1024) {
        addToast(
          isHindi
            ? 'ऑफ़लाइन होने पर 750KB तक के वॉइस नोट ही कतार में सेव होते हैं।'
            : 'Offline voice notes are limited to 750KB.',
          'error'
        );
        return;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('encode failed')));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(blob);
      });
      const pendingId = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const pendingMsg = chatService.enqueueOfflineMessage(senderUid, {
        clientTempId: pendingId,
        userId: senderUid,
        targetId: selectedUserId,
        chatKind,
        senderDisplayName: senderName,
        text: '',
        mediaUrl: dataUrl,
        mediaType: 'audio',
        mediaDuration: durationSec,
        waveform,
        replyTo: reply,
        createdAt: new Date().toISOString(),
      });
      setMessages(prev => {
        const updated = [...prev, pendingMsg];
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
      setReplyTo(null);
      setSessions(prev => {
        const updated = chatService.applyOutboxToSessions(senderUid, prev);
        chatService.setCachedSessions(senderUid, updated);
        return updated;
      });
    };

    if (!navigator.onLine) {
      try {
        await queueVoiceOffline();
      } catch {
        addToast(isHindi ? 'वॉइस नोट सेव करने में त्रुटि हुई।' : 'Could not queue voice note offline.', 'error');
      }
      return;
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    pendingSendTempIdsRef.current.add(tempId);
    const localObjectUrl = URL.createObjectURL(blob);

    const optimisticMessage: ChatMessage = {
      id: tempId,
      clientTempId: tempId,
      senderId: senderUid,
      receiverId: selectedUser?.isPocket ? senderUid : selectedUserId,
      groupId: selectedUser?.isGroup ? selectedUserId : undefined,
      senderDisplayName: senderName,
      text: '',
      mediaUrl: localObjectUrl,
      mediaType: 'audio',
      mediaDuration: durationSec,
      waveform,
      replyTo: reply,
      deliveryStatus: 'uploading',
      uploadProgress: 50,
      createdAt: new Date().toISOString(),
      read: false,
    };

    setMessages(prev => {
      const updated = [...prev, optimisticMessage];
      chatService.setCachedMessages(senderUid, selectedUserId, updated);
      return updated;
    });
    setReplyTo(null);

    setSessions(prev => {
      const updated = prev.map(s =>
        s.userId === selectedUserId
          ? { ...s, lastMessage: '🎤 Voice message', lastMessageTime: new Date().toISOString(), lastMessagePending: false }
          : s
      );
      chatService.setCachedSessions(senderUid, updated);
      return updated;
    });

    try {
      const audioUrl = await chatService.uploadChatAudio(blob);
      const audioMeta = { duration: durationSec, waveform };
      const sentId = selectedUser?.isPocket
        ? await chatService.sendPocketMessage(senderUid, '', audioUrl, 'audio', reply, tempId, audioMeta)
        : selectedUser?.isGroup
          ? await chatService.sendGroupMessage(
              selectedUserId,
              senderUid,
              senderName,
              '',
              audioUrl,
              'audio',
              reply,
              tempId,
              audioMeta
            )
          : await chatService.sendMessage(
              senderUid,
              selectedUserId,
              '',
              audioUrl,
              'audio',
              reply,
              tempId,
              audioMeta
            );

      pendingSendTempIdsRef.current.delete(tempId);
      URL.revokeObjectURL(localObjectUrl);
      setMessages(prev => {
        const alreadySynced = Boolean(
          sentId &&
          prev.some(
            m => m.id === sentId || (m.id !== tempId && m.clientTempId === tempId)
          )
        );
        const updated = alreadySynced
          ? prev.filter(m => m.id !== tempId)
          : prev.map(m =>
              m.id === tempId
                ? { ...m, id: sentId || m.id, mediaUrl: audioUrl, deliveryStatus: undefined, uploadProgress: undefined }
                : m
            );
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
    } catch (err) {
      pendingSendTempIdsRef.current.delete(tempId);
      URL.revokeObjectURL(localObjectUrl);
      if (chatService.isNetworkOrOfflineError(err) && blob.size <= 750 * 1024) {
        setMessages(prev => prev.filter(m => m.id !== tempId));
        await queueVoiceOffline().catch(() => {});
        return;
      }
      console.error('Failed to send voice note:', err);
      setMessages(prev => {
        const updated = prev.filter(m => m.id !== tempId);
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
      addToast(isHindi ? 'वॉइस मैसेज भेजने में त्रुटि हुई।' : 'Failed to send voice message.', 'error');
    }
  };

  // Load and listen to chat sessions in real time.
  useEffect(() => {
    if (!activeUid) {
      if (!appLoading) {
        prevChatUidRef.current = null;
        setChatStateUid(null);
        setSessions([]);
        setLoadingSessions(false);
        setSelectedUserId(null);
        setSelectedUser(null);
        setMessages([]);
      }
      return;
    }

    const isAccountSwitch = Boolean(prevChatUidRef.current && prevChatUidRef.current !== activeUid);
    prevChatUidRef.current = activeUid;

    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    const cached = chatService.applyOutboxToSessions(activeUid, chatService.getCachedSessions(activeUid));
    setChatStateUid(activeUid);
    setSessions(cached);
    setLoadingSessions(cached.length === 0 && !isOfflineNow);
    setChatPrefs(loadChatPrefs(activeUid));
    setUnreadBySender(chatService.getCachedUnreadBySender(activeUid).bySender);

    // Pre-warm top recent chats into memory so tapping a row opens in <5ms
    for (const s of cached.slice(0, 5)) {
      chatService.getCachedMessages(activeUid, s.userId);
    }

    if (isAccountSwitch) {
      setSelectedUserId(null);
      setSelectedUser(null);
      setMessages([]);
      setReplyTo(null);
      setEditingMessageId(null);
      setMessageActionId(null);
      setShowTray(false);
      setShowChatSearch(false);
      setShowThreeDotMenu(false);
    }

    if (!currentUser?.uid) {
      return;
    }

    if (navigator.onLine) {
      void chatService.flushOutbox(currentUser.uid);
    }

    const unsubscribe = chatService.listenToConversations(
      currentUser.uid,
      data => {
        setSessions(data);
        setLoadingSessions(false);
      }
    );

    const unsubscribeUnread = chatService.listenToUnreadBySender(
      currentUser.uid,
      counts => {
        setUnreadBySender(counts);
      }
    );

    return () => {
      unsubscribe();
      unsubscribeUnread();
    };
  }, [activeUid, currentUser?.uid, appLoading]);

  // Keep offline outbox synced automatically on reconnect & update Clock -> Tick immediately
  useEffect(() => {
    const syncUid = currentUser?.uid || activeUid;
    const handleOnline = () => {
      setIsOnline(true);
      if (syncUid) {
        void chatService.flushOutbox(syncUid);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleOutboxSynced = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as {
        userId?: string;
        targetId?: string;
        clientTempId?: string;
        sentId?: string;
        mediaUrl?: string;
      } | undefined;
      if (!detail || !syncUid || detail.userId !== syncUid) return;

      if (detail.targetId && selectedUserId === detail.targetId && detail.clientTempId) {
        setMessages(prev => {
          const alreadySynced = Boolean(
            detail.sentId &&
            prev.some(
              m =>
                m.id === detail.sentId ||
                (m.id !== detail.clientTempId && m.clientTempId === detail.clientTempId && m.deliveryStatus !== 'pending')
            )
          );
          const updated = alreadySynced
            ? prev.filter(m => m.id !== detail.clientTempId)
            : prev.map(m =>
                m.id === detail.clientTempId || m.clientTempId === detail.clientTempId
                  ? {
                      ...m,
                      id: detail.sentId || m.id,
                      ...(detail.mediaUrl ? { mediaUrl: detail.mediaUrl } : {}),
                      deliveryStatus: undefined,
                      uploadProgress: undefined,
                    }
                  : m
              );
          chatService.setCachedMessages(syncUid, detail.targetId!, updated);
          return updated;
        });
      }

      setSessions(prev => {
        const updated = chatService.applyOutboxToSessions(syncUid, prev);
        chatService.setCachedSessions(syncUid, updated);
        return updated;
      });
    };
    const handleOutboxUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as { userId?: string } | undefined;
      if (!detail || !syncUid || detail.userId !== syncUid) return;
      setSessions(prev => chatService.applyOutboxToSessions(syncUid, prev));
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('socialindia:chat-outbox-synced', handleOutboxSynced);
    window.addEventListener('socialindia:chat-outbox-updated', handleOutboxUpdated);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('socialindia:chat-outbox-synced', handleOutboxSynced);
      window.removeEventListener('socialindia:chat-outbox-updated', handleOutboxUpdated);
    };
  }, [activeUid, currentUser?.uid, selectedUserId]);

  // Keep selectedUser synced with live session updates (group avatar/name/description/admins/members)
  useEffect(() => {
    if (!selectedUserId) return;
    const match = sessions.find(s => s.userId === selectedUserId);
    if (match) {
      setSelectedUser(match);
    }
  }, [sessions, selectedUserId]);

  // Handle selected user parameter route mapping
  useEffect(() => {
    if (!route.param) {
      lastAppliedRouteParamRef.current = undefined;
      return;
    }

    const targetId = route.param;
    const isNewRouteParam = lastAppliedRouteParamRef.current !== targetId;
    if (isNewRouteParam) {
      lastAppliedRouteParamRef.current = targetId;
      setSelectedUserId(targetId);
    } else if (selectedUserId !== targetId) {
      // User manually selected a different conversation (e.g. My Pocket) in the sidebar
      return;
    }

    // Try finding the user details in already loaded sessions
    const target = sessions.find(s => s.userId === targetId);
    if (target) {
      setSelectedUser(target);
    } else if (isNewRouteParam || !selectedUser || selectedUser.userId !== targetId) {
      // Fetch profile dynamically from database to start chat
      const fetchTarget = async () => {
        try {
          const profile = await userService.getUserProfile(targetId);
          if (profile) {
            setSelectedUser({
              userId: profile.uid,
              displayName: profile.displayName,
              username: profile.username,
              photoURL: profile.photoURL,
              isVerified: isUserVerified(profile),
              isOnline: profile.isOnline,
              lastSeen: profile.lastSeen,
              unreadCount: 0
            });
          }
        } catch (err) {
          console.error('Failed to pre-fetch partner user profile:', err);
        }
      };
      fetchTarget();
    }
  }, [route.param, sessions, selectedUserId, selectedUser]);

  // Real-time listener for current selected chat with instant cache preload
  useEffect(() => {
    if (!activeUid || !isCurrentSession || !selectedUserId) {
      setMessages([]);
      setMessagesChatKey('');
      setLoadingMessages(false);
      return;
    }

    const uid = activeUid;
    const deduplicateMessages = (list: ChatMessage[]): ChatMessage[] => {
      const seenIds = new Set<string>();
      const seenTempIds = new Set<string>();
      const result: ChatMessage[] = [];
      for (const msg of list) {
        if (!msg?.id || seenIds.has(msg.id)) continue;
        if (msg.clientTempId && seenTempIds.has(msg.clientTempId)) continue;
        seenIds.add(msg.id);
        if (msg.clientTempId) seenTempIds.add(msg.clientTempId);
        result.push(msg);
      }
      return result;
    };

    const mergeIncomingWithPending = (incomingMsgs: ChatMessage[], persistCache: boolean) => {
      if (incomingMsgs.length > 0) {
        autoSaveIncomingChatImages(incomingMsgs, uid);
      }
      setMessages(prev => {
        const pending = prev.filter(m => {
          const isLocalPending = pendingSendTempIdsRef.current.has(m.id) || m.deliveryStatus === 'pending';
          if (!isLocalPending) return false;
          const alreadyInIncoming = incomingMsgs.some(
            inc =>
              inc.id === m.id ||
              (inc.clientTempId === m.id && inc.deliveryStatus !== 'pending') ||
              (m.clientTempId && inc.clientTempId === m.clientTempId && inc.deliveryStatus !== 'pending')
          );
          if (alreadyInIncoming) {
            pendingSendTempIdsRef.current.delete(m.id);
            return false;
          }
          return true;
        });
        const merged = deduplicateMessages(
          chatService.mergeMessagesWithOutbox(uid, selectedUserId, [...incomingMsgs, ...pending])
        );
        if (persistCache) {
          chatService.setCachedMessages(uid, selectedUserId, merged);
        }
        return merged;
      });
      setLoadingMessages(false);
    };

    // Reset message window & scroll instantly when switching chats
    const targetKey = `${uid}_${selectedUserId}`;
    const alreadyHydratedByClick = hydratedChatTargetRef.current === targetKey;
    hydratedChatTargetRef.current = targetKey;

    if (!alreadyHydratedByClick) {
      setVisibleMessageLimit(45);
      shouldInstantScrollRef.current = true;
      prevMsgCountForScrollRef.current = 0;

      // 1. Immediately hydrate cached + offline-queued conversation messages (0ms instant display!)
      const cachedMsgs = chatService.mergeMessagesWithOutbox(
        uid,
        selectedUserId,
        chatService.getCachedMessages(uid, selectedUserId)
      );
      setMessages(cachedMsgs);
      setMessagesChatKey(targetKey);
      setLoadingMessages(cachedMsgs.length === 0 && navigator.onLine);
    }

    if (!currentUser?.uid) {
      setLoadingMessages(false);
      return;
    }

    if (selectedUser?.isPocket) {
      const unsubscribe = chatService.listenToPocketMessages(uid, incomingMsgs => {
        mergeIncomingWithPending(incomingMsgs, true);
      });
      return () => unsubscribe();
    }

    if (selectedUser?.isGroup) {
      const unsubscribe = chatService.listenToGroupMessages(selectedUserId, incomingMsgs => {
        mergeIncomingWithPending(incomingMsgs, true);
      }, uid);
      return () => unsubscribe();
    }

    // Only ensureConversation if this partner isn't already in our loaded sessions
    const hasExistingSession = sessionsRef.current.some(
      s => s.userId === selectedUserId && !s.isGroup && !s.isPocket
    );
    if (!hasExistingSession) {
      chatService.ensureConversation(uid, selectedUserId)
        .catch(err => console.error('Failed to ensure conversation:', err));
    }

    if ((unreadBySender[selectedUserId] || 0) > 0) {
      void chatService.markAsRead(uid, selectedUserId);
    }

    const unsubscribe = chatService.listenToMessages(
      uid,
      selectedUserId,
      incomingMsgs => {
        mergeIncomingWithPending(incomingMsgs, false);
        const hasUnreadFromPartner = incomingMsgs.some(
          m => m.senderId === selectedUserId && !m.read
        );
        if (hasUnreadFromPartner) {
          void chatService.markAsRead(uid, selectedUserId);
        }
      }
    );

    return () => unsubscribe();
  }, [activeUid, currentUser?.uid, isCurrentSession, selectedUser?.isGroup, selectedUser?.isPocket, selectedUserId]);

  // Also clear newly arriving unread messages automatically while that direct chat is already open
  useEffect(() => {
    if (!currentUser || !isCurrentSession || !selectedUserId) return;
    if (selectedUser?.isPocket || selectedUser?.isGroup) return;
    if (selectedUserId.startsWith('pocket_') || selectedUserId.startsWith('grp_')) return;
    if ((unreadBySender[selectedUserId] || 0) > 0) {
      void chatService.markAsRead(currentUser.uid, selectedUserId);
    }
  }, [currentUser?.uid, isCurrentSession, selectedUser?.isGroup, selectedUser?.isPocket, selectedUserId, unreadBySender]);

  // Auto scroll to bottom BEFORE paint on chat open/switch (WhatsApp-style, zero visible jump)
  useLayoutEffect(() => {
    const activeKey = activeUid && selectedUserId ? `${activeUid}_${selectedUserId}` : '';
    if (!activeKey || messagesChatKey !== activeKey) return;

    const switchedChat = prevSelectedChatForScrollRef.current !== selectedUserId;
    prevSelectedChatForScrollRef.current = selectedUserId;
    if (switchedChat) {
      isNearBottomRef.current = true;
      setShowScrollToBottom(false);
    }

    if (messages.length === 0 && selectedMediaItems.length === 0) return;

    const board = messagesBoardRef.current;
    const latestMessage = messages[messages.length - 1];
    const shouldInstant =
      switchedChat ||
      shouldInstantScrollRef.current ||
      prevMsgCountForScrollRef.current === 0;
    const shouldScroll =
      shouldInstant ||
      isNearBottomRef.current ||
      latestMessage?.senderId === activeUid;

    prevMsgCountForScrollRef.current = messages.length;
    if (messages.length > 0) {
      shouldInstantScrollRef.current = false;
    }

    if (!shouldScroll) return;

    if (shouldInstant && board) {
      board.scrollTop = board.scrollHeight;
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, messagesChatKey, selectedMediaItems.length, selectedUserId, activeUid]);

  const handleChatImageLoaded = useCallback(() => {
    if (isNearBottomRef.current && messagesBoardRef.current) {
      messagesBoardRef.current.scrollTop = messagesBoardRef.current.scrollHeight;
    }
  }, []);

  // Handle Media File Selection (up to 5 photos at once, or 1 video)
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (rawFiles.length === 0) return;

    const maxBytes = 50 * 1024 * 1024;
    const validImages: File[] = [];
    let firstVideo: File | null = null;
    let skippedInvalid = false;
    let skippedLarge = false;

    for (const file of rawFiles) {
      const isImg = file.type.startsWith('image/');
      const isVid = file.type.startsWith('video/');
      if (!isImg && !isVid) {
        skippedInvalid = true;
        continue;
      }
      if (file.size > maxBytes) {
        skippedLarge = true;
        continue;
      }
      if (isVid) {
        if (!firstVideo) firstVideo = file;
      } else {
        validImages.push(file);
      }
    }

    if (validImages.length === 0 && !firstVideo) {
      setMediaNotice(
        skippedLarge
          ? (isHindi ? 'फ़ाइल 50MB से बड़ी है।' : 'File exceeds 50MB limit.')
          : (isHindi ? 'कृपया सही फ़ोटो या वीडियो चुनें।' : 'Please select valid image or video files.')
      );
      return;
    }

    // Video selected with no images → single video attachment
    if (firstVideo && validImages.length === 0) {
      setSelectedMediaItems(prev => {
        prev.forEach(item => {
          if (item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
        });
        return [{
          id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: firstVideo!,
          previewUrl: URL.createObjectURL(firstVideo!),
          type: 'video'
        }];
      });
      setMediaNotice(
        skippedLarge
          ? (isHindi ? 'कुछ बड़ी फ़ाइलें छोड़ दी गईं (अधिकतम 50MB)।' : 'Skipped files larger than 50MB.')
          : null
      );
    } else {
      // Photos selected → keep up to 5 photos total (append if existing attachments are photos)
      setSelectedMediaItems(prev => {
        const existingImages = prev.filter(item => item.type === 'image');
        const removedVideos = prev.filter(item => item.type === 'video');
        removedVideos.forEach(item => {
          if (item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
        });
        const remainingSlots = Math.max(0, MAX_CHAT_PHOTOS - existingImages.length);
        const accepted = validImages.slice(0, remainingSlots);
        const nextAdded: PendingChatMedia[] = accepted.map(file => ({
          id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          type: 'image'
        }));
        if (validImages.length > remainingSlots) {
          setMediaNotice(
            isHindi
              ? `एक बार में अधिकतम ${MAX_CHAT_PHOTOS} फ़ोटो भेज सकते हैं।`
              : `You can attach up to ${MAX_CHAT_PHOTOS} photos at once.`
          );
        } else if (skippedLarge || skippedInvalid) {
          setMediaNotice(
            skippedLarge
              ? (isHindi ? '50MB से बड़ी फ़ोटो छोड़ दी गईं।' : 'Skipped photos larger than 50MB.')
              : (isHindi ? 'अमान्य फ़ाइलें छोड़ दी गईं।' : 'Skipped unsupported files.')
          );
        } else {
          setMediaNotice(null);
        }
        return [...existingImages, ...nextAdded];
      });
    }

    setShowTray(false);
    setShowAttachMenu(false);
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 50);
  };

  const handleRemoveMediaItem = (id: string) => {
    setSelectedMediaItems(prev => {
      const target = prev.find(item => item.id === id);
      if (target && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      const next = prev.filter(item => item.id !== id);
      if (next.length < MAX_CHAT_PHOTOS) {
        setMediaNotice(null);
      }
      return next;
    });
  };

  const handleClearMedia = (revokePreview = true) => {
    if (revokePreview) {
      setSelectedMediaItems(prev => {
        prev.forEach(item => {
          if (item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
        });
        return [];
      });
    } else {
      setSelectedMediaItems([]);
    }
    setMediaNotice(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  };

  // Handle Image Paste from Clipboard (supports appending up to 5 photos)
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const pastedImages: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length === 0) return;

    e.preventDefault();
    setSelectedMediaItems(prev => {
      const existingImages = prev.filter(item => item.type === 'image');
      prev.filter(item => item.type === 'video').forEach(item => {
        if (item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
      });
      const remaining = Math.max(0, MAX_CHAT_PHOTOS - existingImages.length);
      if (remaining === 0) {
        setMediaNotice(
          isHindi
            ? `एक बार में अधिकतम ${MAX_CHAT_PHOTOS} फ़ोटो भेज सकते हैं।`
            : `You can attach up to ${MAX_CHAT_PHOTOS} photos at once.`
        );
        return existingImages;
      }
      const nextAdded: PendingChatMedia[] = pastedImages.slice(0, remaining).map(file => ({
        id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        type: 'image'
      }));
      setMediaNotice(null);
      return [...existingImages, ...nextAdded];
    });
    setShowTray(false);
    addToast('Image attached from clipboard!', 'info');
  };

  // Handle Emoji Insertion at current cursor position
  const handleInsertEmoji = (emoji: string) => {
    if (textInputRef.current) {
      const input = textInputRef.current;
      const start = input.selectionStart ?? messageText.length;
      const end = input.selectionEnd ?? messageText.length;
      const nextText = messageText.slice(0, start) + emoji + messageText.slice(end);
      setMessageText(nextText);
      
      setTimeout(() => {
        const nextPos = start + emoji.length;
        try {
          input.setSelectionRange(nextPos, nextPos);
        } catch {}
      }, 10);
    } else {
      setMessageText(prev => prev + emoji);
    }
  };

  // Close Attachment menu on outside click
  useEffect(() => {
    if (!showAttachMenu) return;
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (
        attachMenuRef.current &&
        !attachMenuRef.current.contains(node) &&
        (!attachBtnRef.current || !attachBtnRef.current.contains(node))
      ) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showAttachMenu]);

  // Close sidebar right-click menu, message action popover & reaction bar on outside click or Escape
  useEffect(() => {
    if (!sidebarContextMenu && !messageActionId && !reactionBarMsgId) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const el = e.target as HTMLElement | null;
      if (sidebarContextMenu && !el?.closest('[data-sidebar-context-menu="true"]')) {
        setSidebarContextMenu(null);
      }
      if (messageActionId && !el?.closest('[data-msg-action-bar="true"]') && !el?.closest('[data-msg-action-trigger="true"]')) {
        setMessageActionId(null);
      }
      if (reactionBarMsgId && !el?.closest('[data-msg-react-bar="true"]') && !el?.closest('[data-msg-react-trigger="true"]')) {
        setReactionBarMsgId(null);
        setShowAllReactionEmojis(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarContextMenu(null);
        setMessageActionId(null);
        setReactionBarMsgId(null);
        setShowAllReactionEmojis(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [sidebarContextMenu, messageActionId, reactionBarMsgId]);

  // Preferences helper (Pin, Mute, Shortcuts, Backgrounds)
  const updateChatPrefs = (updater: (prev: ChatUserPrefs) => ChatUserPrefs) => {
    setChatPrefs(prev => {
      const next = updater(prev);
      if (activeUid) saveChatPrefs(activeUid, next);
      return next;
    });
  };

  const isChatPinned = Boolean(selectedUserId && chatPrefs.pinnedIds.includes(selectedUserId));
  const isChatMuted = Boolean(selectedUserId && chatPrefs.mutedIds.includes(selectedUserId));
  const hasChatShortcut = Boolean(selectedUserId && chatPrefs.shortcutIds.includes(selectedUserId));
  const activeChatBg =
    (selectedUserId && chatPrefs.backgrounds[selectedUserId]) ||
    chatPrefs.backgrounds['__default__'] ||
    'default';

  const handleTogglePinChat = (targetId?: string) => {
    const id = targetId || selectedUserId;
    if (!id) return;
    const alreadyPinned = chatPrefs.pinnedIds.includes(id);
    updateChatPrefs(prev => ({
      ...prev,
      pinnedIds: alreadyPinned
        ? prev.pinnedIds.filter(x => x !== id)
        : [id, ...prev.pinnedIds],
    }));
    addToast(
      alreadyPinned
        ? isHindi ? 'चैट अनपिन की गई।' : 'Unpinned from top.'
        : isHindi ? 'चैट सबसे ऊपर पिन की गई!' : 'Pinned to top of chats!',
      'success'
    );
  };

  const handleToggleMuteChat = (targetId?: string) => {
    const id = targetId || selectedUserId;
    if (!id) return;
    const alreadyMuted = chatPrefs.mutedIds.includes(id);
    updateChatPrefs(prev => ({
      ...prev,
      mutedIds: alreadyMuted
        ? prev.mutedIds.filter(x => x !== id)
        : [...prev.mutedIds, id],
    }));
    addToast(
      alreadyMuted
        ? isHindi ? 'नोटिफिकेशन चालू किए गए।' : 'Notifications unmuted.'
        : isHindi ? 'नोटिफिकेशन म्यूट किए गए।' : 'Notifications muted.',
      'info'
    );
  };

  const handleToggleShortcutChat = (targetId?: string) => {
    const id = targetId || selectedUserId;
    if (!id) return;
    const exists = chatPrefs.shortcutIds.includes(id);
    updateChatPrefs(prev => ({
      ...prev,
      shortcutIds: exists
        ? prev.shortcutIds.filter(x => x !== id)
        : [...prev.shortcutIds, id],
    }));
    addToast(
      exists
        ? isHindi ? 'शॉर्टकट हटाया गया।' : 'Shortcut removed.'
        : isHindi ? 'त्वरित शॉर्टकट जोड़ा गया!' : 'Shortcut added to quick bar!',
      'success'
    );
  };

  const handleSelectChatBg = (bgValue: string, applyAll: boolean) => {
    if (!selectedUserId && !applyAll) return;
    updateChatPrefs(prev => {
      if (applyAll) {
        return { ...prev, backgrounds: { __default__: bgValue } };
      }
      const nextBgs = { ...prev.backgrounds };
      if (selectedUserId) {
        nextBgs[selectedUserId] = bgValue;
      }
      return { ...prev, backgrounds: nextBgs };
    });
    addToast(
      applyAll
        ? isHindi
          ? 'सभी चैट्स का बैकग्राउंड अपडेट हो गया!'
          : 'Chat background updated for all chats!'
        : isHindi
        ? 'चैट बैकग्राउंड अपडेट हो गया!'
        : 'Chat background updated!',
      'success'
    );
  };

  const getChatShareUrl = () => {
    if (!selectedUser) return window.location.href;
    if (selectedUser.isGroup || selectedUser.isPocket) {
      return `${window.location.origin}/chat/${encodeURIComponent(selectedUser.userId)}`;
    }
    if (selectedUser.username && selectedUser.username !== 'user') {
      return `${window.location.origin}/chat/${encodeURIComponent(selectedUser.userId)}`;
    }
    return `${window.location.origin}/chat/${encodeURIComponent(selectedUser.userId)}`;
  };

  const handleCopyChatLink = async () => {
    const url = getChatShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      addToast(isHindi ? 'लिंक कॉपी हो गया!' : 'Link copied to clipboard!', 'success');
    } catch {
      addToast(isHindi ? 'लिंक कॉपी नहीं हो सका।' : 'Could not copy link.', 'error');
    }
  };

  const handleShareChat = async () => {
    const url = getChatShareUrl();
    const title = selectedUser?.displayName || 'SocialIndia Chat';
    try {
      if (navigator.share) {
        await navigator.share({
          title,
          text: isHindi ? `SocialIndia पर ${title} से जुड़ें` : `Connect with ${title} on SocialIndia`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        addToast(isHindi ? 'शेयर लिंक कॉपी हो गया!' : 'Share link copied to clipboard!', 'success');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      addToast(isHindi ? 'शेयर करने में समस्या आई।' : 'Could not share.', 'error');
    }
  };

  // In-chat Search Matches & Scroll Navigation
  const chatSearchMatches = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!showChatSearch || !q) return [] as string[];
    return messages
      .filter(m => m.text && m.text.toLowerCase().includes(q))
      .map(m => m.id);
  }, [messages, showChatSearch, chatSearchQuery]);

  useEffect(() => {
    setChatSearchMatchIdx(0);
  }, [chatSearchQuery, selectedUserId]);

  useEffect(() => {
    if (!showChatSearch || chatSearchMatches.length === 0) return;
    const safeIdx = Math.min(chatSearchMatchIdx, chatSearchMatches.length - 1);
    const targetId = chatSearchMatches[safeIdx];
    const msgIndex = messages.findIndex(m => m.id === targetId);
    if (msgIndex >= 0) {
      const neededLimit = messages.length - msgIndex;
      if (neededLimit > visibleMessageLimit) {
        setVisibleMessageLimit(neededLimit + 10);
      }
    }
    const timer = window.setTimeout(() => {
      const el = document.querySelector(`[data-msg-id="${targetId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [showChatSearch, chatSearchMatches, chatSearchMatchIdx, messages, visibleMessageLimit]);

  // Instant Send for Sticker or GIF (supports offline pending queue)
  const handleSendStickerOrGif = async (mediaUrl: string, kind: 'sticker' | 'gif') => {
    const senderUid = currentUser?.uid || activeUid;
    if (!senderUid || !isCurrentSession || !selectedUserId || !canSendToActiveChat) return;

    const chatKind: 'direct' | 'group' | 'pocket' = selectedUser?.isPocket
      ? 'pocket'
      : selectedUser?.isGroup
        ? 'group'
        : 'direct';
    const senderName = currentUserProfile?.displayName || currentUser?.displayName || 'You';
    const reply = replyTo
      ? { messageId: replyTo.id, senderId: replyTo.senderId, text: replyTo.text, mediaType: replyTo.mediaType }
      : undefined;

    if (!navigator.onLine) {
      const pendingId = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const pendingMsg = chatService.enqueueOfflineMessage(senderUid, {
        clientTempId: pendingId,
        userId: senderUid,
        targetId: selectedUserId,
        chatKind,
        senderDisplayName: senderName,
        text: '',
        mediaUrl,
        mediaType: kind,
        replyTo: reply,
        createdAt: new Date().toISOString(),
      });
      setMessages(prev => {
        const updated = [...prev, pendingMsg];
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
      setReplyTo(null);
      setSessions(prev => {
        const updated = chatService.applyOutboxToSessions(senderUid, prev);
        chatService.setCachedSessions(senderUid, updated);
        return updated;
      });
      return;
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    pendingSendTempIdsRef.current.add(tempId);

    const optimisticMessage: ChatMessage = {
      id: tempId,
      clientTempId: tempId,
      senderId: senderUid,
      receiverId: selectedUser?.isPocket ? senderUid : selectedUserId,
      groupId: selectedUser?.isGroup ? selectedUserId : undefined,
      senderDisplayName: senderName,
      text: '',
      mediaUrl,
      mediaType: kind,
      replyTo: reply,
      createdAt: new Date().toISOString(),
      read: false,
    };

    setMessages(prev => {
      const updated = [...prev, optimisticMessage];
      chatService.setCachedMessages(senderUid, selectedUserId, updated);
      return updated;
    });
    setReplyTo(null);

    const previewSummary = kind === 'sticker' ? '🌟 Sticker' : '🎞️ GIF';
    setSessions(prev => {
      const updated = prev.map(s =>
        s.userId === selectedUserId
          ? { ...s, lastMessage: previewSummary, lastMessageTime: new Date().toISOString(), lastMessagePending: false }
          : s
      );
      chatService.setCachedSessions(senderUid, updated);
      return updated;
    });

    try {
      let outboundMediaUrl = mediaUrl;
      // Large device-local custom GIFs (>650KB base64) are uploaded for this message delivery
      // while the saved sticker/GIF itself stays strictly on this user's device.
      if (outboundMediaUrl.startsWith('data:') && outboundMediaUrl.length > 650_000) {
        const blob = await fetch(outboundMediaUrl).then(r => r.blob());
        const ext = blob.type === 'image/gif' ? 'gif' : blob.type === 'image/webp' ? 'webp' : 'png';
        const uploadFile = new File([blob], `custom_${kind}_${Date.now()}.${ext}`, {
          type: blob.type || (kind === 'gif' ? 'image/gif' : 'image/webp'),
        });
        const uploaded = await chatService.uploadChatMedia(uploadFile);
        outboundMediaUrl = uploaded.url;
      }

      const sentId = selectedUser?.isPocket
        ? await chatService.sendPocketMessage(senderUid, '', outboundMediaUrl, kind, reply, tempId)
        : selectedUser?.isGroup
          ? await chatService.sendGroupMessage(
              selectedUserId,
              senderUid,
              senderName,
              '',
              outboundMediaUrl,
              kind,
              reply,
              tempId
            )
          : await chatService.sendMessage(
              senderUid,
              selectedUserId,
              '',
              outboundMediaUrl,
              kind,
              reply,
              tempId
            );

      pendingSendTempIdsRef.current.delete(tempId);
      setMessages(prev => {
        const alreadySynced = Boolean(
          sentId &&
          prev.some(
            m => m.id === sentId || (m.id !== tempId && m.clientTempId === tempId)
          )
        );
        const updated = alreadySynced
          ? prev.filter(m => m.id !== tempId)
          : prev.map(m => (m.id === tempId ? { ...m, id: sentId || m.id } : m));
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
    } catch (err) {
      pendingSendTempIdsRef.current.delete(tempId);
      if (chatService.isNetworkOrOfflineError(err)) {
        const pendingMsg = chatService.enqueueOfflineMessage(senderUid, {
          clientTempId: tempId,
          userId: senderUid,
          targetId: selectedUserId,
          chatKind,
          senderDisplayName: senderName,
          text: '',
          mediaUrl,
          mediaType: kind,
          replyTo: reply,
          createdAt: optimisticMessage.createdAt,
        });
        setMessages(prev => prev.map(m => (m.id === tempId ? pendingMsg : m)));
        setSessions(prev => chatService.applyOutboxToSessions(senderUid, prev));
        return;
      }
      console.error(`Failed to send ${kind}:`, err);
      setMessages(prev => {
        const updated = prev.filter(m => m.id !== tempId);
        chatService.setCachedMessages(senderUid, selectedUserId, updated);
        return updated;
      });
      addToast(isHindi ? 'भेजने में त्रुटि हुई।' : `Failed to send ${kind}.`, 'error');
    }
  };

  // Upload a custom .gif file from device and send as GIF message
  const handleUploadGifFile = async (file: File) => {
    if (!currentUser || !isCurrentSession || !selectedUserId || !canSendToActiveChat) return;
    try {
      const res = await chatService.uploadChatMedia(file);
      await handleSendStickerOrGif(res.url, 'gif');
    } catch {
      // Fallback for small GIFs if CDN is unavailable
      if (file.size <= 400 * 1024) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            void handleSendStickerOrGif(reader.result, 'gif');
          }
        };
        reader.readAsDataURL(file);
      } else {
        addToast(isHindi ? 'GIF फ़ाइल बहुत बड़ी है (अधिकतम 400KB बिना CDN)।' : 'Could not upload GIF file.', 'error');
      }
    }
  };

  // Insert a validated link into the chat message composer
  const handleInsertChatLink = () => {
    const normalized = normalizeLinkUrl(chatLinkInput);
    if (!normalized) {
      setChatLinkError(isHindi ? 'कृपया सही लिंक दर्ज करें (उदा. https://example.com)' : 'Please enter a valid link (e.g. https://example.com)');
      return;
    }
    setMessageText((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${normalized}` : normalized;
    });
    setChatLinkInput('');
    setChatLinkError(null);
    setShowLinkInput(false);
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 10);
  };

  // Send Message with optional single/multi Media (up to 5 photos; queues offline with Clock status like WhatsApp)
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const senderUid = currentUser?.uid || activeUid;
    if (!senderUid || !isCurrentSession || !selectedUserId || !canSendToActiveChat) return;

    const trimmedText = messageText.trim();
    const mediaBatchToSend = [...selectedMediaItems];
    if (!trimmedText && mediaBatchToSend.length === 0) return;

    const chatKind: 'direct' | 'group' | 'pocket' = selectedUser?.isPocket
      ? 'pocket'
      : selectedUser?.isGroup
        ? 'group'
        : 'direct';
    const senderName = currentUserProfile?.displayName || currentUser?.displayName || 'You';

    setIsSending(true);
    setShowTray(false);
    setShowAttachMenu(false);

    const content = trimmedText;

    if (editingMessageId) {
      if (!navigator.onLine) {
        addToast(
          isHindi ? 'ऑफ़लाइन होने पर संदेश संपादित नहीं किया जा सकता।' : 'Cannot edit messages while offline.',
          'error'
        );
        setIsSending(false);
        return;
      }
      try {
        const editedAt = selectedUser?.isPocket
          ? await chatService.editPocketMessage(senderUid, editingMessageId, trimmedText)
          : selectedUser?.isGroup
            ? await chatService.editGroupMessage(selectedUserId, editingMessageId, senderUid, trimmedText)
            : await chatService.editMessage(editingMessageId, senderUid, trimmedText);
        setMessages(prev => {
          const updated = prev.map(message =>
            message.id === editingMessageId ? { ...message, text: trimmedText, editedAt } : message
          );
          chatService.setCachedMessages(senderUid, selectedUserId, updated);
          return updated;
        });
        setMessageText('');
        setEditingMessageId(null);
        handleClearMedia();
      } catch (err) {
        console.error('Failed to edit message:', err);
        addToast('Failed to edit message. Please try again.', 'error');
      } finally {
        setIsSending(false);
      }
      return;
    }

    const reply = replyTo
      ? { messageId: replyTo.id, senderId: replyTo.senderId, text: replyTo.text, mediaType: replyTo.mediaType }
      : undefined;

    // Offline queuing path (WhatsApp-style Clock -> auto-send tick on reconnect)
    if (!navigator.onLine) {
      try {
        const entries: Array<{ text: string; mediaDataUrl?: string; mediaType?: 'image' | 'video'; replyTo?: typeof reply }> = [];
        if (mediaBatchToSend.length === 0) {
          entries.push({ text: content, replyTo: reply });
        } else {
          for (let idx = 0; idx < mediaBatchToSend.length; idx++) {
            const item = mediaBatchToSend[idx];
            if (item.file.size > 1.5 * 1024 * 1024) {
              addToast(
                isHindi
                  ? 'ऑफ़लाइन में केवल टेक्स्ट या 1.5MB तक का मीडिया भेजा जा सकता है।'
                  : 'Offline mode supports text or media up to 1.5MB.',
                'error'
              );
              setIsSending(false);
              return;
            }
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('encode failed'));
              reader.onerror = () => reject(new Error('read failed'));
              reader.readAsDataURL(item.file);
            });
            entries.push({
              text: idx === 0 ? content : '',
              mediaDataUrl: dataUrl,
              mediaType: item.type,
              replyTo: idx === 0 ? reply : undefined,
            });
          }
        }

        setMessageText('');
        handleClearMedia(true);
        setReplyTo(null);

        const queuedMsgs: ChatMessage[] = [];
        for (const entry of entries) {
          const pendingId = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const pendingMsg = chatService.enqueueOfflineMessage(senderUid, {
            clientTempId: pendingId,
            userId: senderUid,
            targetId: selectedUserId,
            chatKind,
            senderDisplayName: senderName,
            text: entry.text,
            ...(entry.mediaDataUrl ? { mediaUrl: entry.mediaDataUrl } : {}),
            ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
            replyTo: entry.replyTo,
            createdAt: new Date().toISOString(),
          });
          queuedMsgs.push(pendingMsg);
        }

        setMessages(prev => {
          const updated = [...prev, ...queuedMsgs];
          chatService.setCachedMessages(senderUid, selectedUserId, updated);
          return updated;
        });
        setSessions(prev => {
          const updated = chatService.applyOutboxToSessions(senderUid, prev);
          chatService.setCachedSessions(senderUid, updated);
          return updated;
        });
      } catch {
        addToast(isHindi ? 'संदेश कतार में जोड़ने में त्रुटि हुई।' : 'Could not queue message offline.', 'error');
      } finally {
        setIsSending(false);
      }
      return;
    }

    // Reset input fields immediately for snappy feel
    setMessageText('');
    handleClearMedia(false);
    setReplyTo(null);

    // Build jobs: either 1 text-only message or 1 message per attached media item (caption on first)
    const jobs = mediaBatchToSend.length === 0
      ? [{
          tempId: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          text: content,
          item: null as PendingChatMedia | null,
          reply,
          createdAt: new Date().toISOString(),
        }]
      : mediaBatchToSend.map((item, idx) => ({
          tempId: `temp_${Date.now() + idx}_${Math.random().toString(36).slice(2, 7)}`,
          text: idx === 0 ? content : '',
          item,
          reply: idx === 0 ? reply : undefined,
          createdAt: new Date(Date.now() + idx).toISOString(),
        }));

    const optimisticMessages: ChatMessage[] = jobs.map(job => {
      pendingSendTempIdsRef.current.add(job.tempId);
      return {
        id: job.tempId,
        clientTempId: job.tempId,
        senderId: senderUid,
        receiverId: selectedUser?.isPocket ? senderUid : selectedUserId,
        groupId: selectedUser?.isGroup ? selectedUserId : undefined,
        senderDisplayName: senderName,
        text: job.text,
        mediaUrl: job.item?.previewUrl || undefined,
        mediaType: job.item?.type || undefined,
        replyTo: job.reply,
        deliveryStatus: job.item ? 'uploading' : undefined,
        uploadProgress: job.item ? 0 : undefined,
        createdAt: job.createdAt,
        read: false,
      };
    });

    setMessages(prev => {
      const updated = [...prev, ...optimisticMessages];
      chatService.setCachedMessages(senderUid, selectedUserId, updated);
      return updated;
    });

    // Update local session preview instantly
    const previewSummary =
      content ||
      (mediaBatchToSend.length > 1
        ? `📷 ${mediaBatchToSend.length} Photos`
        : mediaBatchToSend[0]?.type === 'video'
          ? '🎥 Video'
          : '📷 Photo');
    setSessions(prev => {
      const updated = prev.map(s => {
        if (s.userId === selectedUserId) {
          return {
            ...s,
            lastMessage: previewSummary,
            lastMessageTime: new Date().toISOString(),
            lastMessagePending: false,
          };
        }
        return s;
      });
      chatService.setCachedSessions(senderUid, updated);
      return updated;
    });

    const sendSingleJob = async (job: (typeof jobs)[number], optimistic: ChatMessage) => {
      const { tempId, item, text: jobText, reply: jobReply } = job;
      const updatePendingMessage = (updates: Partial<ChatMessage>) => {
        setMessages(prev => {
          const updated = prev.map(message =>
            message.id === tempId ? { ...message, ...updates } : message
          );
          chatService.setCachedMessages(senderUid, selectedUserId, updated);
          return updated;
        });
      };

      try {
        let finalMediaUrl: string | undefined = undefined;
        let finalMediaType: 'image' | 'video' | undefined = undefined;

        if (item) {
          const uploadResult = await chatService.uploadChatMedia(item.file, (pct) => {
            updatePendingMessage({ uploadProgress: pct });
          });
          finalMediaUrl = uploadResult.url;
          finalMediaType = uploadResult.type;
          updatePendingMessage({
            mediaUrl: finalMediaUrl,
            deliveryStatus: 'sending',
            uploadProgress: 100,
          });
        }

        const sentMessageId = selectedUser?.isPocket
          ? await chatService.sendPocketMessage(senderUid, jobText, finalMediaUrl, finalMediaType, jobReply, tempId)
          : selectedUser?.isGroup
            ? await chatService.sendGroupMessage(
              selectedUserId,
              senderUid,
              senderName,
              jobText,
              finalMediaUrl,
              finalMediaType,
              jobReply,
              tempId
            )
            : await chatService.sendMessage(
              senderUid,
              selectedUserId,
              jobText,
              finalMediaUrl,
              finalMediaType,
              jobReply,
              tempId
            );

        pendingSendTempIdsRef.current.delete(tempId);
        setMessages(prev => {
          const alreadySynced = Boolean(
            sentMessageId &&
            prev.some(
              message =>
                message.id === sentMessageId ||
                (message.id !== tempId && message.clientTempId === tempId)
            )
          );
          const updated = alreadySynced
            ? prev.filter(message => message.id !== tempId)
            : prev.map(message =>
                message.id === tempId
                  ? { ...message, id: sentMessageId || message.id, deliveryStatus: undefined, uploadProgress: undefined }
                  : message
              );
          chatService.setCachedMessages(senderUid, selectedUserId, updated);
          return updated;
        });
      } catch (err) {
        pendingSendTempIdsRef.current.delete(tempId);

        if (chatService.isNetworkOrOfflineError(err) && (!item || item.file.size <= 1.5 * 1024 * 1024)) {
          let fallbackDataUrl: string | undefined;
          if (item) {
            fallbackDataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
              reader.onerror = () => resolve('');
              reader.readAsDataURL(item.file);
            }).catch(() => '');
          }
          const pendingMsg = chatService.enqueueOfflineMessage(senderUid, {
            clientTempId: tempId,
            userId: senderUid,
            targetId: selectedUserId,
            chatKind,
            senderDisplayName: senderName,
            text: jobText,
            ...(fallbackDataUrl ? { mediaUrl: fallbackDataUrl } : {}),
            ...(item?.type ? { mediaType: item.type } : {}),
            replyTo: jobReply,
            createdAt: optimistic.createdAt,
          });
          setMessages(prev => prev.map(m => (m.id === tempId ? pendingMsg : m)));
          setSessions(prev => chatService.applyOutboxToSessions(senderUid, prev));
          return;
        }

        console.error('Failed to deliver message:', err);
        setMessages(prev => {
          const updated = prev.filter(message => message.id !== tempId);
          chatService.setCachedMessages(senderUid, selectedUserId, updated);
          return updated;
        });
        addToast('Failed to deliver message. Please try again.', 'error');
      } finally {
        if (item?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
    };

    try {
      if (mediaBatchToSend.length > 0) setIsUploadingMedia(true);
      await Promise.all(jobs.map((job, idx) => sendSingleJob(job, optimisticMessages[idx])));
      // Refresh sessions preview lightly if single failed
    } finally {
      setIsSending(false);
      setIsUploadingMedia(false);
    }
  };

  const handleDeleteConversation = async () => {
    if (!currentUser || !isCurrentSession || !selectedUserId) return;

    const confirmDelete = window.confirm(
      isHindi 
        ? `क्या आप ${selectedUser?.displayName} के साथ बातचीत का इतिहास हटाना चाहते हैं? यह क्रिया वापस नहीं ली जा सकती।` 
        : `Are you sure you want to permanently delete your conversation history with ${selectedUser?.displayName}? This action cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      if (selectedUser?.isPocket) {
        await chatService.clearPocket(currentUser.uid);
      } else {
        await chatService.deleteChatHistory(currentUser.uid, selectedUserId);
      }
      setMessages([]);
      addToast(isHindi ? 'बातचीत का इतिहास साफ़ हो गया।' : 'Conversation cleared successfully.', 'success');
    } catch (err) {
      addToast(isHindi ? 'इतिहास हटाने में विफल।' : 'Failed to delete history.', 'error');
    }
  };

  const handleCreateGroup = async () => {
    if (!currentUser) return;
    if (!groupName.trim()) {
      setGroupError(isHindi ? 'कृपया ग्रुप का नाम लिखें।' : 'Please enter a group name.');
      return;
    }
    if (selectedGroupMembers.length === 0) {
      setGroupError(isHindi ? 'कृपया कम से कम 1 सदस्य चुनें।' : 'Please select at least 1 member to add.');
      return;
    }
    setGroupError(null);
    setIsCreatingGroup(true);
    try {
      let uploadedAvatarUrl = '';
      if (groupAvatarFile) {
        uploadedAvatarUrl = await chatService.uploadGroupAvatar(groupAvatarFile);
      }
      const group = await chatService.createGroup(
        currentUser.uid,
        groupName,
        selectedGroupMembers.map(member => member.uid),
        groupDescription,
        uploadedAvatarUrl
      );
      setSessions(previous => {
        const updated = [group, ...previous.filter(session => session.userId !== group.userId)];
        chatService.setCachedSessions(currentUser.uid, updated);
        return updated;
      });
      setSelectedUserId(group.userId);
      setSelectedUser(group);
      setGroupName('');
      setGroupDescription('');
      if (groupAvatarPreview?.startsWith('blob:')) URL.revokeObjectURL(groupAvatarPreview);
      setGroupAvatarFile(null);
      setGroupAvatarPreview(null);
      setGroupSearch('');
      setSelectedGroupMembers([]);
      setGroupError(null);
      setShowCreateGroup(false);
      addToast(isHindi ? 'ग्रुप बन गया।' : 'Group created.', 'success');
    } catch (error: any) {
      console.error('Failed to create group chat:', error);
      const msg = error?.message || (isHindi ? 'ग्रुप नहीं बन सका। फिर से कोशिश करें।' : 'Could not create the group. Please try again.');
      setGroupError(msg);
      addToast(msg, 'error');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const toggleGroupMember = (member: User) => {
    if (!member?.uid) return;
    setGroupError(null);
    setSelectedGroupMembers(previous => previous.some(item => item.uid === member.uid)
      ? previous.filter(item => item.uid !== member.uid)
      : [...previous, member]);
  };

  const syncGroupSessionPatch = (groupId: string, patch: Partial<ChatSession>) => {
    setSelectedUser(prev => (prev && prev.userId === groupId ? { ...prev, ...patch } : prev));
    setSessions(prev => {
      const updated = prev.map(s => (s.userId === groupId ? { ...s, ...patch } : s));
      if (currentUser?.uid) chatService.setCachedSessions(currentUser.uid, updated);
      return updated;
    });
  };

  const openGroupInfoModal = async () => {
    if (!selectedUser?.isGroup || !selectedUserId) return;
    setShowGroupInfoModal(true);
    setEditingGroupInfo(false);
    setShowAddMembersPicker(false);
    setSelectedNewMemberIds([]);
    setAddMemberSearch('');
    setConfirmLeaveGroup(false);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    setGroupMembersDetails([]);
    setEditGroupNameInput(selectedUser.displayName || '');
    setEditGroupDescInput(selectedUser.description || '');
    setLoadingGroupInfo(true);
    try {
      const details = await chatService.getGroupDetails(selectedUserId, activeUid || undefined);
      syncGroupSessionPatch(selectedUserId, details.group);
      setEditGroupNameInput(details.group.displayName || '');
      setEditGroupDescInput(details.group.description || '');
      setGroupMembersDetails(details.members);
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'ग्रुप जानकारी लोड नहीं हो सकी।' : 'Could not load group details.'));
    } finally {
      setLoadingGroupInfo(false);
    }
  };

  const isCurrentUserGroupAdmin = Boolean(
    currentUser?.uid &&
    selectedUser?.isGroup &&
    (isOfficialCommunity
      ? isOfficialCommunityAdmin
      : selectedUser.createdBy === currentUser.uid ||
        selectedUser.adminIds?.includes(currentUser.uid))
  );

  const handleGroupAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser?.uid || !selectedUserId) return;
    if (!file.type.startsWith('image/')) {
      setGroupInfoError(isHindi ? 'कृपया एक इमेज फ़ाइल चुनें।' : 'Please choose an image file.');
      return;
    }
    setUploadingGroupAvatar(true);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const url = await chatService.uploadGroupAvatar(file);
      const patch = await chatService.updateGroupInfo(selectedUserId, currentUser.uid, { photoURL: url });
      syncGroupSessionPatch(selectedUserId, patch);
      setGroupInfoNotice(isHindi ? 'ग्रुप अवतार अपडेट हो गया।' : 'Group avatar updated.');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'अवतार अपडेट नहीं हो सका।' : 'Could not update group avatar.'));
    } finally {
      setUploadingGroupAvatar(false);
      if (editGroupAvatarInputRef.current) editGroupAvatarInputRef.current.value = '';
    }
  };

  const handleRemoveGroupAvatar = async () => {
    if (!currentUser?.uid || !selectedUserId) return;
    setUploadingGroupAvatar(true);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const patch = await chatService.updateGroupInfo(selectedUserId, currentUser.uid, { photoURL: '' });
      syncGroupSessionPatch(selectedUserId, patch);
      setGroupInfoNotice(isHindi ? 'ग्रुप अवतार हटाया गया।' : 'Group avatar removed.');
    } catch (err: any) {
      setGroupInfoError(err?.message || 'Could not remove avatar.');
    } finally {
      setUploadingGroupAvatar(false);
    }
  };

  const handleSaveGroupDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.uid || !selectedUserId) return;
    if (!editGroupNameInput.trim()) {
      setGroupInfoError(isHindi ? 'ग्रुप का नाम खाली नहीं हो सकता।' : 'Group name cannot be empty.');
      return;
    }
    setSavingGroupInfo(true);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const patch = await chatService.updateGroupInfo(selectedUserId, currentUser.uid, {
        name: editGroupNameInput,
        description: editGroupDescInput
      });
      syncGroupSessionPatch(selectedUserId, patch);
      setEditingGroupInfo(false);
      setGroupInfoNotice(isHindi ? 'ग्रुप विवरण सेव हो गया।' : 'Group info updated.');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'ग्रुप अपडेट करने में त्रुटि।' : 'Could not update group info.'));
    } finally {
      setSavingGroupInfo(false);
    }
  };

  const handleOpenAddMembers = async () => {
    const nextOpen = !showAddMembersPicker;
    setShowAddMembersPicker(nextOpen);
    setSelectedNewMemberIds([]);
    setAddMemberSearch('');
    if (!nextOpen) return;
    setLoadingAddPool(true);
    try {
      const all = await userService.getAllUsers();
      const existing = new Set(selectedUser?.participantIds || []);
      setAddMemberPool(all.filter(u => u.uid && !existing.has(u.uid)));
    } catch {
      setAddMemberPool([]);
    } finally {
      setLoadingAddPool(false);
    }
  };

  const handleConfirmAddMembers = async () => {
    if (!currentUser?.uid || !selectedUserId || selectedNewMemberIds.length === 0) return;
    setAddingMembers(true);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const nextParticipants = await chatService.addGroupMembers(selectedUserId, currentUser.uid, selectedNewMemberIds);
      syncGroupSessionPatch(selectedUserId, { participantIds: nextParticipants });
      const details = await chatService.getGroupDetails(selectedUserId);
      setGroupMembersDetails(details.members);
      setShowAddMembersPicker(false);
      setSelectedNewMemberIds([]);
      setGroupInfoNotice(isHindi ? 'नए सदस्य जोड़े गए।' : 'Members added to group.');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'सदस्य जोड़ने में त्रुटि।' : 'Could not add members.'));
    } finally {
      setAddingMembers(false);
    }
  };

  const handleRemoveGroupMember = async (targetUid: string) => {
    if (!currentUser?.uid || !selectedUserId) return;
    setMemberActionUid(targetUid);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const res = await chatService.removeGroupMember(selectedUserId, currentUser.uid, targetUid);
      syncGroupSessionPatch(selectedUserId, res);
      setGroupMembersDetails(prev => prev.filter(m => m.uid !== targetUid));
      setGroupInfoNotice(isHindi ? 'सदस्य को ग्रुप से हटाया गया।' : 'Member removed from group.');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'सदस्य को हटाने में त्रुटि।' : 'Could not remove member.'));
    } finally {
      setMemberActionUid(null);
    }
  };

  const handleToggleGroupMemberAdmin = async (targetUid: string, makeAdmin: boolean) => {
    if (!currentUser?.uid || !selectedUserId) return;
    setMemberActionUid(targetUid);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const nextAdmins = await chatService.setGroupMemberAdmin(selectedUserId, currentUser.uid, targetUid, makeAdmin);
      syncGroupSessionPatch(selectedUserId, { adminIds: nextAdmins });
      setGroupInfoNotice(
        makeAdmin
          ? (isHindi ? 'सदस्य को ग्रुप एडमिन बनाया गया।' : 'Member is now a group admin.')
          : (isHindi ? 'एडमिन भूमिका हटाई गई।' : 'Admin role removed.')
      );
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'एडमिन बदलने में त्रुटि।' : 'Could not update admin role.'));
    } finally {
      setMemberActionUid(null);
    }
  };

  const handleTransferGroupAdmin = async (targetUid: string) => {
    if (!currentUser?.uid || !selectedUserId) return;
    setMemberActionUid(targetUid);
    setGroupInfoError(null);
    setGroupInfoNotice(null);
    try {
      const nextAdmins = await chatService.transferGroupAdmin(selectedUserId, currentUser.uid, targetUid);
      syncGroupSessionPatch(selectedUserId, { adminIds: nextAdmins });
      setGroupInfoNotice(isHindi ? 'ग्रुप एडमिन सफलतापूर्वक ट्रांसफर किया गया।' : 'Admin role transferred to selected member.');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'एडमिन ट्रांसफर नहीं हो सका।' : 'Could not transfer admin role.'));
    } finally {
      setMemberActionUid(null);
    }
  };

  const handleLeaveGroup = async () => {
    if (!currentUser?.uid || !selectedUserId) return;
    setLeavingGroup(true);
    setGroupInfoError(null);
    try {
      await chatService.leaveGroup(selectedUserId, currentUser.uid);
      const leftGroupId = selectedUserId;
      setShowGroupInfoModal(false);
      setConfirmLeaveGroup(false);
      setSelectedUserId(null);
      setSelectedUser(null);
      setMessages([]);
      setSessions(prev => {
        const updated = prev.filter(s => s.userId !== leftGroupId);
        chatService.setCachedSessions(currentUser.uid, updated);
        return updated;
      });
      addToast(isHindi ? 'आप ग्रुप से बाहर आ गए हैं।' : 'You left the group.', 'info');
    } catch (err: any) {
      setGroupInfoError(err?.message || (isHindi ? 'ग्रुप छोड़ने में त्रुटि।' : 'Could not leave group.'));
    } finally {
      setLeavingGroup(false);
    }
  };

  const handleReplyToMessage = (message: ChatMessage) => {
    if (!canSendToActiveChat) {
      setMessageActionId(null);
      return;
    }
    setReplyTo(message);
    setEditingMessageId(null);
    setMessageActionId(null);
    setTimeout(() => textInputRef.current?.focus(), 0);
  };

  const handleEditMessage = (message: ChatMessage) => {
    if (!canSendToActiveChat || message.senderId !== currentUser?.uid || !message.text) return;
    setMessageText(message.text);
    setEditingMessageId(message.id);
    setReplyTo(null);
    setMessageActionId(null);
    handleClearMedia();
    setTimeout(() => textInputRef.current?.focus(), 0);
  };

  const handleDeleteMessage = async (message: ChatMessage) => {
    const ownerUid = currentUser?.uid || activeUid;
    if (!canSendToActiveChat || !ownerUid || message.senderId !== ownerUid) return;
    const confirmed = window.confirm(isHindi ? 'क्या आप यह संदेश हटाना चाहते हैं?' : 'Delete this message?');
    if (!confirmed) {
      setMessageActionId(null);
      return;
    }

    if (message.deliveryStatus === 'pending' || message.id.startsWith('pending_')) {
      chatService.removeOutboxMessage(ownerUid, message.clientTempId || message.id);
      setMessages(prev => prev.filter(item => item.id !== message.id));
      setMessageActionId(null);
      return;
    }

    try {
      if (selectedUser?.isPocket) {
        await chatService.deletePocketMessage(ownerUid, message.id);
      } else if (selectedUser?.isGroup) {
        await chatService.deleteGroupMessage(selectedUserId || '', message.id, ownerUid);
      } else {
        await chatService.deleteMessage(message.id, ownerUid);
      }
      setMessages(prev => {
        const updated = prev.filter(item => item.id !== message.id);
        chatService.setCachedMessages(ownerUid, selectedUserId || message.receiverId, updated);
        return updated;
      });
    } catch (err) {
      console.error('Failed to delete message:', err);
      addToast(isHindi ? 'संदेश हटाने में विफल। कृपया पुनः प्रयास करें।' : 'Failed to delete message. Please try again.', 'error');
    } finally {
      setMessageActionId(null);
    }
  };

  const handleToggleReaction = async (message: ChatMessage, emoji: string) => {
    const ownerUid = activeUid;
    if (!ownerUid || !message?.id || message.id.startsWith('temp_') || !emoji.trim()) return;

    const prevReactions = message.reactions;
    const nextReactions = computeNextMessageReactions(prevReactions, ownerUid, emoji);
    const addedThisEmoji = Boolean(nextReactions[emoji]?.includes(ownerUid));

    setReactionBarMsgId(null);
    setShowAllReactionEmojis(false);
    setMessageActionId(null);

    if (addedThisEmoji) {
      setReactionBurst({ msgId: message.id, emoji, key: Date.now() });
      if (reactionBurstTimerRef.current !== null) {
        window.clearTimeout(reactionBurstTimerRef.current);
      }
      reactionBurstTimerRef.current = window.setTimeout(() => {
        setReactionBurst(null);
      }, 720);
    }

    setMessages(prev =>
      prev.map(item =>
        item.id === message.id
          ? { ...item, reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined }
          : item
      )
    );

    if (message.deliveryStatus === 'pending' || message.id.startsWith('pending_')) {
      return;
    }

    try {
      await chatService.toggleMessageReaction({
        messageId: message.id,
        userId: ownerUid,
        emoji,
        isPocket: Boolean(selectedUser?.isPocket),
        isGroup: Boolean(selectedUser?.isGroup),
        groupId: selectedUser?.isGroup ? (selectedUserId || message.groupId || message.receiverId) : undefined,
        partnerId: !selectedUser?.isGroup && !selectedUser?.isPocket ? (selectedUserId || undefined) : undefined,
        currentReactions: prevReactions,
      });
    } catch (err) {
      console.error('Failed to update reaction:', err);
      setMessages(prev =>
        prev.map(item =>
          item.id === message.id ? { ...item, reactions: prevReactions } : item
        )
      );
      addToast(
        isHindi ? 'रिएक्शन सेव नहीं हो सका।' : 'Could not save reaction.',
        'error'
      );
    }
  };

  const handleDownloadMessageMedia = async (message: ChatMessage) => {
    if (!message.mediaUrl || (message.mediaType !== 'image' && message.mediaType !== 'video')) return;
    setMessageActionId(null);
    try {
      const mode = await downloadChatMedia({
        url: message.mediaUrl,
        mediaType: message.mediaType,
        id: message.id,
      });
      if (mode === 'direct' || mode === 'bridge') {
        addToast(isHindi ? 'डाउनलोड शुरू हो गया है!' : 'Download started!', 'success');
      } else {
        addToast(
          message.mediaType === 'video'
            ? (isHindi ? 'वीडियो आपके डिवाइस में सेव हो गया!' : 'Video saved to your device!')
            : (isHindi ? 'फ़ोटो आपके डिवाइस में सेव हो गई!' : 'Photo saved to your device!'),
          'success'
        );
      }
    } catch (err) {
      console.error('Failed to download message media:', err);
      addToast(isHindi ? 'डाउनलोड करने में समस्या आई।' : 'Failed to download media.', 'error');
    }
  };

  const handleShareMessage = async (message: ChatMessage) => {
    const shareText = message.text || (isHindi ? 'SocialIndia पर साझा किया गया संदेश' : 'A message shared on SocialIndia');
    try {
      if (message.mediaUrl && (message.mediaType === 'image' || message.mediaType === 'video')) {
        const result = await shareChatMedia({
          url: message.mediaUrl,
          mediaType: message.mediaType,
          text: message.text,
          id: message.id,
          title: isHindi ? 'SocialIndia मीडिया' : 'SocialIndia Media',
        });
        if (result === 'copied') {
          addToast(isHindi ? 'मीडिया लिंक कॉपी किया गया।' : 'Media link copied.', 'success');
        }
      } else if (navigator.share) {
        await navigator.share({
          title: isHindi ? 'SocialIndia संदेश' : 'SocialIndia message',
          text: shareText,
          ...(message.mediaUrl ? { url: message.mediaUrl } : {})
        });
      } else {
        await navigator.clipboard.writeText(
          [shareText, message.mediaUrl].filter(Boolean).join('\n')
        );
        addToast(isHindi ? 'संदेश कॉपी किया गया।' : 'Message copied.', 'success');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.error('Failed to share message:', err);
      addToast(isHindi ? 'संदेश साझा नहीं हो सका।' : 'Could not share message.', 'error');
    } finally {
      setMessageActionId(null);
    }
  };

  const chatMediaItems = useMemo<ChatMediaItem[]>(() => {
    return messages
      .filter(
        (m): m is ChatMessage & { mediaUrl: string } =>
          Boolean(m.mediaUrl) &&
          (m.mediaType === 'image' ||
            m.mediaType === 'video' ||
            (!m.mediaType && isLikelyImageMediaUrl(m.mediaUrl))) &&
          m.deliveryStatus !== 'uploading'
      )
      .map((m) => {
        const isSenderMe = m.senderId === activeUid;
        const senderName = isSenderMe
          ? (currentUserProfile?.displayName || (isHindi ? 'आप' : 'You'))
          : (m.senderDisplayName || selectedUser?.displayName || (isHindi ? 'यूज़र' : 'User'));
        return {
          id: m.id,
          mediaUrl: m.mediaUrl,
          mediaType: m.mediaType === 'video' ? 'video' : 'image',
          senderName,
          createdAt: m.createdAt,
          text: m.text,
        };
      });
  }, [messages, activeUid, currentUserProfile?.displayName, selectedUser?.displayName, isHindi]);

  // Helper format for timestamp
  const formatMsgTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatMsgDay = (isoString: string, prevIso?: string): string | null => {
    try {
      const d = new Date(isoString);
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (prevIso) {
        const p = new Date(prevIso);
        const prevStart = new Date(p.getFullYear(), p.getMonth(), p.getDate()).getTime();
        if (dayStart === prevStart) return null; // same day, no divider
      }
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
      const diff = Math.round((todayStart - dayStart) / 86400000);
      if (diff === 0) return t('chat_today', 'Today');
      if (diff === 1) return t('chat_yesterday', 'Yesterday');
      return d.toLocaleDateString(isHindi ? 'hi-IN' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    } catch { return null; }
  };
  
  const formatSessionTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const now = new Date();
      const date = new Date(isoString);
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return isHindi ? 'अभी' : 'now';
      if (diffMins < 60) return isHindi ? `${diffMins} मि` : `${diffMins} m`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return isHindi ? `${diffHours} घं` : `${diffHours} h`;
      return date.toLocaleDateString(isHindi ? 'hi-IN' : [], { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  // Filter sessions based on search query input and WhatsApp-style category filter
  const activeSessionsList = isCurrentSession ? sessions : [];
  const getSessionUnreadCount = (session: ChatSession): number => {
    if (session.isPocket || session.isGroup) return 0;
    if (selectedUserId === session.userId) return 0;
    return unreadBySender[session.userId] ?? 0;
  };
  const unreadChatsCount = activeSessionsList.filter(s => getSessionUnreadCount(s) > 0).length;
  const groupsCount = activeSessionsList.filter(s => Boolean(s.isGroup)).length;
  const filteredSessions = activeSessionsList.filter(s =>
    s.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.username.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const pocketPreviewMessages = useMemo(() => {
    if (!activeUid) return [];
    if (selectedUser?.isPocket) return messages;
    return chatService.getCachedMessages(activeUid, `pocket_${activeUid}`);
  }, [activeUid, selectedUser?.isPocket, messages]);
  const lastPocketMsg = pocketPreviewMessages[pocketPreviewMessages.length - 1];
  const pocketSession: ChatSession = activeUid ? {
    userId: `pocket_${activeUid}`,
    displayName: isHindi ? 'मेरा Pocket' : 'My Pocket',
    username: isHindi ? 'आपकी निजी जगह' : 'Personal storage',
    isPocket: true,
    lastMessage: lastPocketMsg
      ? (lastPocketMsg.text || (lastPocketMsg.mediaType === 'image' ? (isHindi ? '📷 फ़ोटो' : '📷 Photo') : lastPocketMsg.mediaType === 'video' ? (isHindi ? '🎥 वीडियो' : '🎥 Video') : (isHindi ? 'सिर्फ़ आपके लिए सेव किया गया' : 'Saved just for you')))
      : (isHindi ? 'सिर्फ़ आपके लिए सेव किया गया' : 'Saved just for you'),
    lastMessageTime: lastPocketMsg?.createdAt,
    lastMessagePending: lastPocketMsg?.deliveryStatus === 'pending',
    unreadCount: 0
  } : {
    userId: '',
    displayName: '',
    username: '',
    unreadCount: 0
  };
  const pocketMatchesSearch =
    Boolean(pocketSession.userId) &&
    (pocketSession.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pocketSession.username.toLowerCase().includes(searchQuery.toLowerCase()));

  const visibleSessions = (() => {
    const baseSessions =
      chatFilter === 'unread'
        ? filteredSessions.filter(s => getSessionUnreadCount(s) > 0)
        : chatFilter === 'groups'
          ? filteredSessions.filter(s => Boolean(s.isGroup))
          : chatFilter === 'direct'
            ? filteredSessions.filter(s => !s.isGroup)
            : filteredSessions;

    const includePocket = (chatFilter === 'all' || chatFilter === 'direct') && pocketMatchesSearch;
    const combined = [
      ...(includePocket ? [pocketSession] : []),
      ...baseSessions
    ];
    // Sort pinned chats to top while preserving original relative order
    const pinnedSet = new Set(chatPrefs.pinnedIds);
    return [
      ...combined.filter(s => pinnedSet.has(s.userId)),
      ...combined.filter(s => !pinnedSet.has(s.userId)),
    ];
  })();

  if (appLoading && !activeUid) {
    return (
      <div className="h-[calc(100dvh-56px-env(safe-area-inset-bottom,0px))] md:h-[100dvh] flex bg-[#f4f6f9] dark:bg-[#0b0e14] overflow-hidden animate-pulse">
        <div className="w-full md:w-[340px] lg:w-[360px] bg-white dark:bg-[#0e1116] border-r border-slate-200/80 dark:border-white/[0.07] p-4 space-y-4">
          <div className="h-10 bg-slate-200/80 dark:bg-white/[0.06] rounded-xl w-full" />
          <div className="h-9 bg-slate-100 dark:bg-white/[0.04] rounded-xl w-full" />
          <div className="space-y-3 pt-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-2">
                <div className="w-11 h-11 rounded-full bg-slate-200/80 dark:bg-white/[0.06] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-slate-200/80 dark:bg-white/[0.06] rounded-md w-2/3" />
                  <div className="h-3 bg-slate-100 dark:bg-white/[0.04] rounded-md w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex flex-1 items-center justify-center p-8">
          <div className="w-72 h-44 rounded-2xl bg-white/80 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06]" />
        </div>
      </div>
    );
  }

  if (!activeUid) {
    return (
      <div className="min-h-[calc(100dvh-56px-env(safe-area-inset-bottom,0px))] md:min-h-screen bg-[#f4f6f9] dark:bg-[#0b0e14] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 bg-blue-50 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-500/25 rounded-2xl text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          {isHindi ? 'सुरक्षित संदेश' : 'Secure Messages'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
          {isHindi 
            ? 'सीधे चैट करने, क्रिएटर्स से बात करने और तुरंत एंड-टू-एंड सुरक्षित मैसेज भेजने के लिए कृपया साइन इन करें।' 
            : 'Sign in to access your encrypted messages, creator conversations, and private groups.'}
        </p>
        <button 
          onClick={() => navigate('signin')} 
          className="mt-5 min-h-[42px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
        >
          {t('sign_in', 'Sign In Now')}
        </button>
      </div>
    );
  }

  return (
    <div className={`${isChatThreadActive ? 'h-[100dvh]' : 'h-[calc(100dvh-56px-env(safe-area-inset-bottom,0px))]'} md:h-[100dvh] w-full max-w-full min-w-0 flex bg-[#f4f6f9] dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 overflow-hidden select-none`}>
      
      {/* Hidden File Input for Media Upload (up to 5 photos at once from gallery) */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        onClick={(e) => {
          (e.target as HTMLInputElement).value = '';
        }}
        accept="image/*,video/*"
        multiple
        className="hidden"
      />
      {/* Hidden Camera Capture Input (Android APK only — hidden on Web) */}
      {isAndroidApp && (
        <input
          type="file"
          ref={cameraInputRef}
          onChange={handleFileSelect}
          onClick={(e) => {
            (e.target as HTMLInputElement).value = '';
          }}
          accept="image/*,video/*"
          capture="environment"
          className="hidden"
        />
      )}

      {/* LEFT CHAT DIRECTORY LIST */}
      <div className={`w-full md:w-[340px] lg:w-[360px] shrink-0 overflow-hidden border-r border-slate-200/80 dark:border-white/[0.07] flex flex-col h-full bg-white dark:bg-[#0e1116] ${isCurrentSession && selectedUserId ? 'hidden md:flex' : 'flex'}`}>
        
        {/* Search header bar */}
        <div className="px-3.5 pt-3.5 pb-3 border-b border-slate-200/80 dark:border-white/[0.08] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 flex items-center">
              <SocialIndiaLogo
                onClick={() => navigate('home')}
                forceWhiteText={false}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCreateGroup(true)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-white/[0.09] transition-colors cursor-pointer shrink-0"
              title={isHindi ? 'नया ग्रुप बनाएं' : 'New group'}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isHindi ? 'ग्रुप' : 'Group'}</span>
            </button>
          </div>
          
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t('chat_search_placeholder', 'Search conversations...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-8 bg-slate-100/80 dark:bg-white/[0.05] border border-transparent focus:border-slate-300 dark:focus:border-white/[0.18] rounded-lg text-[13px] text-slate-900 dark:text-white focus:outline-none focus:bg-white dark:focus:bg-[#161b22] placeholder-slate-400 dark:placeholder-slate-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer transition-colors"
                aria-label={isHindi ? 'खोज साफ़ करें' : 'Clear search'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Soft rounded-full pill filter tabs (blue active tint) */}
          <div
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5"
            role="tablist"
            aria-label={isHindi ? 'चैट फ़िल्टर' : 'Chat filters'}
          >
            {(
              [
                { id: 'all', label: isHindi ? 'सभी' : 'All' },
                { id: 'unread', label: isHindi ? 'अपठित' : 'Unread', count: unreadChatsCount, accent: true },
                { id: 'groups', label: isHindi ? 'ग्रुप्स' : 'Groups', count: groupsCount },
                { id: 'direct', label: isHindi ? 'डायरेक्ट' : 'Direct' },
              ] as Array<{ id: 'all' | 'unread' | 'groups' | 'direct'; label: string; count?: number; accent?: boolean }>
            ).map(tab => {
              const active = chatFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setChatFilter(tab.id)}
                  className={`h-8 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] leading-none transition-colors cursor-pointer whitespace-nowrap focus:outline-none ${
                    active
                      ? 'bg-blue-100 text-blue-700 font-semibold dark:bg-blue-500/25 dark:text-blue-300'
                      : 'bg-slate-100 text-slate-600 font-medium hover:bg-slate-200/70 dark:bg-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.13]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && tab.count > 0 && (
                    <span
                      className={`text-[11px] font-semibold tabular-nums leading-none ${
                        active
                          ? 'text-blue-700/80 dark:text-blue-200'
                          : tab.accent
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Shortcuts Strip (populated via 3-dot -> Add shortcut) */}
        {chatPrefs.shortcutIds.length > 0 && (() => {
          const allCandidates = [...(pocketSession.userId ? [pocketSession] : []), ...activeSessionsList];
          const shortcutSessions = chatPrefs.shortcutIds
            .map(id => allCandidates.find(s => s.userId === id))
            .filter((s): s is ChatSession => Boolean(s));
          if (shortcutSessions.length === 0) return null;
          return (
            <div className="px-3.5 py-2.5 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] shrink-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                {isHindi ? 'शॉर्टकट्स' : 'Pinned Shortcuts'}
              </p>
              <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                {shortcutSessions.map(sc => (
                  <div key={sc.userId} className="relative group shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserId(sc.userId);
                        setSelectedUser(sc);
                      }}
                      className="flex flex-col items-center gap-1 w-12 cursor-pointer"
                      title={sc.displayName}
                    >
                      {sc.isPocket ? (
                        <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex items-center justify-center border border-amber-300/60">
                          <HardDrive className="w-4 h-4" />
                        </div>
                      ) : sc.isGroup ? (
                        sc.photoURL ? (
                          <img src={sc.photoURL} alt={sc.displayName} className="w-10 h-10 rounded-full object-cover ring-2 ring-blue-500/35" />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 flex items-center justify-center">
                            <UsersRound className="w-4 h-4" />
                          </div>
                        )
                      ) : (
                        <UserAvatar
                          uid={sc.userId}
                          fallbackPhotoURL={sc.photoURL}
                          fallbackDisplayName={sc.displayName || sc.username}
                          size="sm"
                          className="w-10 h-10 ring-2 ring-blue-500/35"
                        />
                      )}
                      <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-300 truncate w-full text-center">
                        {sc.displayName.split(' ')[0]}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleShortcutChat(sc.userId);
                      }}
                      className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-800 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center text-[9px] cursor-pointer transition-opacity"
                      title={isHindi ? 'हटाएं' : 'Remove shortcut'}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* User directory contacts feed */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.05]">
          {loadingSessions ? (
            <div className="p-8 text-center text-slate-400 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <p className="text-xs font-medium">{t('chat_loading', 'Loading conversations...')}</p>
            </div>
          ) : visibleSessions.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs font-medium">
              {t('chat_no_conversations', 'No matching conversations found')}
            </div>
          ) : (
            visibleSessions.map((s) => {
              const isSelected = selectedUserId === s.userId;
              const rowUnreadCount = getSessionUnreadCount(s);
              const rowPinned = chatPrefs.pinnedIds.includes(s.userId);
              const rowMuted = chatPrefs.mutedIds.includes(s.userId);
              return (
                <button
                  key={s.userId}
                  onClick={() => {
                    setSidebarContextMenu(null);
                    if (route.param) lastAppliedRouteParamRef.current = route.param;
                    if (selectedUserId !== s.userId) {
                      const cached = activeUid
                        ? chatService.mergeMessagesWithOutbox(
                            activeUid,
                            s.userId,
                            chatService.getCachedMessages(activeUid, s.userId)
                          )
                        : [];
                      if (activeUid) {
                        const targetKey = `${activeUid}_${s.userId}`;
                        hydratedChatTargetRef.current = targetKey;
                        setMessagesChatKey(targetKey);
                      } else {
                        setMessagesChatKey('');
                      }
                      setMessages(cached);
                      setLoadingMessages(cached.length === 0 && isOnline);
                      setVisibleMessageLimit(45);
                      shouldInstantScrollRef.current = true;
                      prevMsgCountForScrollRef.current = 0;
                      setShowScrollToBottom(false);
                      setReplyTo(null);
                      setEditingMessageId(null);
                      setMessageActionId(null);
                      setShowChatSearch(false);
                      setChatSearchQuery('');
                      setShowThreeDotMenu(false);
                    }
                    setSelectedUserId(s.userId);
                    setSelectedUser(s);
                    if (currentUser?.uid && !s.isPocket && !s.isGroup && (unreadBySender[s.userId] || 0) > 0) {
                      void chatService.markAsRead(currentUser.uid, s.userId);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowThreeDotMenu(false);
                    setMessageActionId(null);
                    setSidebarContextMenu({ session: s, x: e.clientX, y: e.clientY });
                  }}
                  className={`w-full min-h-[68px] px-3.5 py-3 flex items-center gap-3 transition-colors duration-150 active:scale-[0.99] text-left cursor-pointer ${
                    isSelected 
                      ? 'bg-blue-50/90 dark:bg-blue-500/12' 
                      : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="relative shrink-0">
                    {s.isPocket || s.isGroup ? (
                      s.isGroup && s.photoURL ? (
                        <img
                          src={s.photoURL}
                          alt={s.displayName}
                          className="h-11 w-11 rounded-full object-cover border border-slate-200/80 dark:border-white/10"
                        />
                      ) : (
                        <div className={`flex h-11 w-11 items-center justify-center rounded-full ${
                          s.isPocket
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        }`}>
                          {s.isPocket ? <HardDrive className="h-5 w-5" /> : <UsersRound className="h-5 w-5" />}
                        </div>
                      )
                    ) : (
                      <>
                        <UserAvatar
                          key={s.userId}
                          uid={s.userId}
                          fallbackPhotoURL={s.photoURL}
                          fallbackDisplayName={s.displayName || s.username}
                          size="sm"
                          className="w-11 h-11"
                        />
                        {!isOfficialSocialIndiaAccount(s) && (() => {
                          const p = presenceMap[s.userId];
                          const online = isUserCurrentlyOnline(p?.isOnline ?? s.isOnline, p?.lastSeen ?? s.lastSeen);
                          if (!online) return null;
                          return (
                            <span
                              title={isHindi ? 'ऑनलाइन' : 'Online'}
                              className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-[#0e1116] bg-emerald-500"
                            />
                          );
                        })()}
                      </>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 flex items-center gap-1.5 text-[13px] font-semibold text-slate-900 dark:text-white">
                        <span className="truncate">{s.displayName}</span>
                        {(() => {
                          const livePresence = presenceMap[s.userId];
                          const isRowVerified = isOfficialCreatorCommunity(s)
                            ? true
                            : s.isGroup || s.isPocket
                            ? Boolean(s.isVerified)
                            : livePresence?.isVerified !== undefined
                            ? livePresence.isVerified
                            : Boolean(
                                s.isVerified ||
                                  isUserVerified(s) ||
                                  isUserVerified(userService.getCachedUserProfile(s.userId))
                              );
                          return isRowVerified ? (
                            <span
                              className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white"
                              title={isOfficialCreatorCommunity(s) ? 'Official Community' : 'Verified account'}
                              aria-label={isOfficialCreatorCommunity(s) ? 'Official Community' : 'Verified account'}
                            >
                              <Check className="h-2.5 w-2.5 text-white" stroke="#ffffff" strokeWidth={3.5} />
                            </span>
                          ) : null;
                        })()}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rowMuted && <BellOff className="w-3 h-3 text-slate-400" />}
                        {rowPinned && <Pin className="w-3 h-3 text-blue-600 dark:text-blue-400" />}
                        <span className={`text-[11px] font-medium tabular-nums ${rowUnreadCount > 0 ? 'text-blue-600 dark:text-blue-400 font-semibold' : 'text-slate-400'}`}>
                          {formatSessionTime(s.lastMessageTime)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className={`flex items-center gap-1 min-w-0 text-xs truncate emoji-font ${rowUnreadCount > 0 ? 'font-semibold text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
                        {(s.lastMessagePending || (activeUid && chatService.getOutboxMessages(activeUid, s.userId).length > 0)) && (
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" aria-label={isHindi ? 'प्रतीक्षारत' : 'Pending'} />
                        )}
                        <span className="truncate">
                          <EmojiText
                            text={
                              s.lastMessage ||
                              (isOfficialCreatorCommunity(s)
                                ? (isHindi ? 'ऑफिशियल कम्युनिटी · केवल एडमिन संदेश' : 'Official Community · Admin updates')
                                : s.isGroup
                                ? (isHindi ? 'ग्रुप चैट' : 'Group chat')
                                : `@${s.username}`)
                            }
                          />
                        </span>
                      </p>
                      {rowUnreadCount > 0 && (
                        <span className="shrink-0 min-w-[20px] h-5 px-1.5 bg-blue-600 rounded-md flex items-center justify-center text-[10px] text-white font-bold tabular-nums">
                          {rowUnreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT MESSAGE WORKSPACE PANE */}
      <div className={`flex-1 min-w-0 overflow-hidden flex flex-col h-full bg-[#f4f6f9] dark:bg-[#0b0e14] ${!isCurrentSession || !selectedUserId ? 'hidden md:flex' : 'flex'}`}>
        {isCurrentSession && selectedUserId && selectedUser ? (
          <>
            {/* Header bar */}
            <div
              onContextMenu={(e) => {
                e.preventDefault();
                setMessageActionId(null);
                setSidebarContextMenu(null);
                setThreeDotAnchor(null);
                setShowThreeDotMenu(true);
              }}
              className="relative h-16 w-full min-w-0 shrink-0 bg-white/95 dark:bg-[#0e1116]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.07] px-3 sm:px-4 flex items-center justify-between gap-2 z-20"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {/* Back button on mobile */}
                <button
                  onClick={() => {
                    setSelectedUserId(null);
                    setSelectedUser(null);
                  }}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer md:hidden transition-colors"
                  aria-label={isHindi ? 'वापस' : 'Back'}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div
                  onClick={() => {
                    if (selectedUser.isGroup) {
                      void openGroupInfoModal();
                    } else {
                      setShowChatInfoModal(true);
                    }
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group/hdr"
                  title={selectedUser.isGroup ? (isHindi ? 'ग्रुप जानकारी देखें' : 'Tap for channel/group info') : (isHindi ? 'चैट जानकारी देखें' : 'Tap for chat info')}
                >
                  {selectedUser.isGroup || selectedUser.isPocket ? (
                    selectedUser.isGroup && selectedUser.photoURL ? (
                      <img
                        src={selectedUser.photoURL}
                        alt={selectedUser.displayName}
                        className="h-10 w-10 shrink-0 rounded-full object-cover border border-slate-200/80 dark:border-white/10"
                      />
                    ) : (
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                        selectedUser.isPocket
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      }`}>
                        {selectedUser.isPocket ? <HardDrive className="h-4.5 w-4.5" /> : <UsersRound className="h-4.5 w-4.5" />}
                      </div>
                    )
                  ) : (
                    <div className="relative shrink-0">
                      <UserAvatar
                        key={selectedUser.userId}
                        uid={selectedUser.userId}
                        fallbackPhotoURL={selectedUser.photoURL}
                        fallbackDisplayName={selectedUser.displayName || selectedUser.username}
                        size="sm"
                        className="w-10 h-10"
                      />
                      {!isOfficialSocialIndiaAccount(selectedUser) && (() => {
                        const p = presenceMap[selectedUser.userId];
                        const online = isUserCurrentlyOnline(
                          p?.isOnline ?? selectedUser.isOnline,
                          p?.lastSeen ?? selectedUser.lastSeen
                        );
                        if (!online) return null;
                        return (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#0e1116] bg-emerald-500" />
                        );
                      })()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white group-hover/hdr:text-blue-600 dark:group-hover/hdr:text-blue-400 transition-colors">
                      <span className="truncate">{selectedUser.displayName}</span>
                      {(() => {
                        const livePresence = presenceMap[selectedUser.userId];
                        const isSelectedVerified = isOfficialCommunity
                          ? true
                          : selectedUser.isGroup || selectedUser.isPocket
                          ? Boolean(selectedUser.isVerified)
                          : livePresence?.isVerified !== undefined
                          ? livePresence.isVerified
                          : Boolean(
                              selectedUser.isVerified ||
                                isUserVerified(selectedUser) ||
                                isUserVerified(userService.getCachedUserProfile(selectedUser.userId))
                            );
                        return isSelectedVerified ? (
                          <span
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white"
                            title={isOfficialCommunity ? 'Official Community' : 'Verified account'}
                            aria-label={isOfficialCommunity ? 'Official Community' : 'Verified account'}
                          >
                            <Check className="h-2.5 w-2.5 text-white" stroke="#ffffff" strokeWidth={3.5} />
                          </span>
                        ) : null;
                      })()}
                      {isChatPinned && (
                        <Pin className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" aria-label="Pinned" />
                      )}
                    </p>
                    {selectedUser.isPocket ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {isHindi ? 'आपकी निजी एन्क्रिप्टेड जगह' : 'Private encrypted storage'}
                        </span>
                      </p>
                    ) : isOfficialCommunity ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">
                        {isHindi
                          ? 'ऑफिशियल कम्युनिटी · केवल @socialindia एडमिन संदेश'
                          : 'Official Community · @socialindia admin updates'}
                      </p>
                    ) : selectedUser.isGroup ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate tabular-nums">
                          {`${selectedUser.participantIds?.length || 0} ${isHindi ? 'सदस्य' : 'members'}`}
                          {selectedUser.description ? ` · ${selectedUser.description.replace(/\s+/g, ' ').trim()}` : ` · ${isHindi ? 'एंड-टू-एंड एन्क्रिप्टेड' : 'End-to-end encrypted'}`}
                        </span>
                      </p>
                    ) : isOfficialSocialIndiaAccount(selectedUser) ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>@{selectedUser.username || 'socialindia'} · {isHindi ? 'एन्क्रिप्टेड' : 'Encrypted'}</span>
                      </p>
                    ) : (() => {
                      const p = presenceMap[selectedUser.userId];
                      const status = formatWhatsAppPresence(
                        p?.isOnline ?? selectedUser.isOnline,
                        p?.lastSeen ?? selectedUser.lastSeen,
                        isHindi
                      );
                      return (
                        <p className="text-[11px] truncate flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
                          <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className={status.online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                            {status.label}
                          </span>
                        </p>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Header Right: Search + Mute + 3-Dot Menu */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowChatSearch(prev => {
                      const next = !prev;
                      if (next) {
                        setTimeout(() => chatSearchInputRef.current?.focus(), 40);
                      } else {
                        setChatSearchQuery('');
                      }
                      return next;
                    });
                  }}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    showChatSearch
                      ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                  title={isHindi ? 'चैट में खोजें' : 'Search in chat'}
                  aria-label={isHindi ? 'चैट में खोजें' : 'Search in chat'}
                >
                  <Search className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleMuteChat()}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    isChatMuted
                      ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                  title={isChatMuted ? (isHindi ? 'म्यूट हटाएं' : 'Unmute notifications') : (isHindi ? 'म्यूट करें' : 'Mute notifications')}
                  aria-label={isChatMuted ? 'Unmute' : 'Mute'}
                >
                  {isChatMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                </button>

                <button
                  ref={threeDotButtonRef}
                  type="button"
                  onClick={() => {
                    setThreeDotAnchor(null);
                    setShowThreeDotMenu(prev => !prev);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setMessageActionId(null);
                    setSidebarContextMenu(null);
                    setThreeDotAnchor(null);
                    setShowThreeDotMenu(prev => !prev);
                  }}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-all duration-150 active:scale-90 cursor-pointer ${
                    showThreeDotMenu
                      ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                  title={isHindi ? 'चैट विकल्प' : 'More options'}
                  aria-label={isHindi ? 'चैट विकल्प' : 'More options'}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>

              <ChatThreeDotMenu
                isOpen={showThreeDotMenu}
                onClose={() => {
                  setShowThreeDotMenu(false);
                  setThreeDotAnchor(null);
                }}
                toggleButtonRef={threeDotButtonRef}
                contextAnchor={threeDotAnchor}
                isGroup={isGroup}
                isOfficialCommunity={isOfficialCommunity}
                isPocket={isPocket}
                isPinned={isChatPinned}
                isMuted={isChatMuted}
                hasShortcut={hasChatShortcut}
                isHindi={isHindi}
                onSearch={() => {
                  setShowChatSearch(true);
                  setTimeout(() => chatSearchInputRef.current?.focus(), 40);
                }}
                onOpenInfo={() => {
                  if (selectedUser.isGroup) {
                    void openGroupInfoModal();
                  } else {
                    setShowChatInfoModal(true);
                  }
                }}
                onCopyLink={() => void handleCopyChatLink()}
                onShare={() => void handleShareChat()}
                onTogglePin={() => handleTogglePinChat()}
                onToggleMute={() => handleToggleMuteChat()}
                onOpenBackground={() => setShowBgModal(true)}
                onToggleShortcut={() => handleToggleShortcutChat()}
                onClearHistory={!isGroup ? () => void handleDeleteConversation() : undefined}
                isBlocked={
                  !isGroup && !isPocket && selectedUser?.userId
                    ? blockService.isBlocked(currentUser?.uid, selectedUser.userId)
                    : false
                }
                onToggleBlock={
                  !isGroup && !isPocket && selectedUser?.userId
                    ? () => {
                        if (!currentUser) return;
                        const targetId = selectedUser.userId;
                        if (blockService.isBlocked(currentUser.uid, targetId)) {
                          blockService.unblockUser(currentUser.uid, targetId);
                          addToast(
                            isHindi
                              ? `@${selectedUser.username || 'user'} को अनब्लॉक किया गया।`
                              : `Unblocked @${selectedUser.username || 'user'}.`,
                            'success'
                          );
                        } else {
                          blockService.blockUser(currentUser.uid, {
                            uid: targetId,
                            displayName: selectedUser.displayName,
                            username: selectedUser.username,
                            photoURL: selectedUser.photoURL,
                          });
                          addToast(
                            isHindi
                              ? `@${selectedUser.username || 'user'} को ब्लॉक किया गया।`
                              : `Blocked @${selectedUser.username || 'user'}.`,
                            'info'
                          );
                        }
                      }
                    : undefined
                }
                autoSavePhotos={autoSavePhotos}
                onToggleAutoSavePhotos={() => {
                  const next = !autoSavePhotos;
                  setAutoSavePhotos(next);
                  setChatAutoSaveEnabled(next);
                  addToast(
                    next
                      ? (isHindi
                          ? 'चैट की नई फ़ोटो अपने आप गैलरी में सेव होंगी।'
                          : 'Incoming chat photos will auto-save to your gallery.')
                      : (isHindi
                          ? 'फ़ोटो ऑटो-सेव बंद कर दिया गया है।'
                          : 'Auto-save incoming photos turned off.'),
                    'success'
                  );
                }}
              />
            </div>

            {/* In-Chat Search Bar */}
            {showChatSearch && (
              <div className="shrink-0 bg-white dark:bg-[#0e1116] border-b border-slate-200/80 dark:border-white/[0.07] px-3 sm:px-4 py-2 flex items-center gap-2 wa-reply-slide">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  ref={chatSearchInputRef}
                  type="text"
                  value={chatSearchQuery}
                  onChange={(e) => setChatSearchQuery(e.target.value)}
                  placeholder={isHindi ? 'इस चैट में संदेश खोजें...' : 'Search messages in this chat...'}
                  className="flex-1 min-w-0 bg-slate-100 dark:bg-[#161b22] border border-slate-200/70 dark:border-white/[0.07] rounded-xl px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
                {chatSearchQuery.trim() && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {chatSearchMatches.length > 0
                      ? `${Math.min(chatSearchMatchIdx + 1, chatSearchMatches.length)} / ${chatSearchMatches.length}`
                      : '0 / 0'}
                  </span>
                )}
                <button
                  type="button"
                  disabled={chatSearchMatches.length === 0}
                  onClick={() =>
                    setChatSearchMatchIdx(i => (i - 1 + chatSearchMatches.length) % chatSearchMatches.length)
                  }
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
                  aria-label="Previous match"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={chatSearchMatches.length === 0}
                  onClick={() =>
                    setChatSearchMatchIdx(i => (i + 1) % chatSearchMatches.length)
                  }
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
                  aria-label="Next match"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowChatSearch(false);
                    setChatSearchQuery('');
                  }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  aria-label="Close search"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Scrollable messages bubble board */}
            {(() => {
              const boardBg = resolveChatBoardBackground(activeChatBg);
              return (
                <div className="relative flex-1 min-h-0 flex flex-col">
                  <div
                    ref={messagesBoardRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 220;
                      isNearBottomRef.current = nearBottom;
                      setShowScrollToBottom(!nearBottom && el.scrollHeight > el.clientHeight + 240);
                    }}
                    onContextMenu={(e) => {
                      const target = e.target as HTMLElement | null;
                      if (target?.closest('[data-msg-bubble="true"], input, textarea, a, button, video')) {
                        return;
                      }
                      e.preventDefault();
                      setMessageActionId(null);
                      setSidebarContextMenu(null);
                      setThreeDotAnchor({ x: e.clientX, y: e.clientY });
                      setShowThreeDotMenu(true);
                    }}
                    className={`dm-message-board flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 scrollbar-none ${boardBg.className}`}
                    style={boardBg.style}
                  >
                    <div className="max-w-4xl mx-auto w-full space-y-3">
                      {(() => {
                        const expectedChatKey = activeUid && selectedUserId ? `${activeUid}_${selectedUserId}` : '';
                        const isChatReady = Boolean(expectedChatKey && messagesChatKey === expectedChatKey);
                        if (!isChatReady || (loadingMessages && messages.length === 0)) {
                          return (
                            <div className="dm-loading-state max-w-sm mx-auto space-y-3 py-8" aria-label="Loading messages">
                              <div className="h-12 w-3/4 rounded-2xl bg-white/75 dark:bg-white/[0.08] animate-pulse" />
                              <div className="h-12 w-2/3 ml-auto rounded-2xl bg-blue-600/20 animate-pulse" />
                              <div className="h-12 w-3/4 rounded-2xl bg-white/75 dark:bg-white/[0.08] animate-pulse" />
                            </div>
                          );
                        }
                        if (messages.length === 0) {
                          return (
                            <div className="py-16 text-center max-w-sm mx-auto space-y-3">
                              <div className="w-12 h-12 rounded-2xl bg-white/95 dark:bg-[#161b22] border border-slate-200/80 dark:border-white/[0.08] text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto shadow-xs">
                                <MessageSquare className="w-5 h-5" />
                              </div>
                              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                                {selectedUser
                                  ? (isHindi ? `${selectedUser.displayName} से बातचीत शुरू करें` : `Say hi to ${selectedUser.displayName}`)
                                  : 'No messages yet'}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                {t('chat_empty_desc', 'Send a message, voice note, photo, or sticker to get started.')}
                              </p>
                              {!isOfficialCommunity && (
                                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  <Lock className="w-3 h-3" />
                                  <span>{isHindi ? 'संदेश एंड-टू-एंड एन्क्रिप्टेड हैं' : 'Messages are end-to-end encrypted'}</span>
                                </p>
                              )}
                            </div>
                          );
                        }
                        const hiddenCount = Math.max(0, messages.length - visibleMessageLimit);
                        const displayedMessages = hiddenCount > 0 ? messages.slice(-visibleMessageLimit) : messages;
                        const activeMatchId = chatSearchMatches[chatSearchMatchIdx];
                        return (
                          <>
                            {hiddenCount > 0 && (
                              <div className="flex justify-center pb-2">
                                <button
                                  type="button"
                                  onClick={() => setVisibleMessageLimit(prev => prev + 60)}
                                  className="px-3.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#161b22] text-xs font-semibold text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200/80 dark:border-white/[0.08] hover:bg-white dark:hover:bg-[#1c222b] transition-colors cursor-pointer tabular-nums"
                                >
                                  {isHindi ? `पुराने ${Math.min(60, hiddenCount)} संदेश लोड करें` : `Load earlier messages (${hiddenCount})`}
                                </button>
                              </div>
                            )}
                            {displayedMessages.map((m, idx) => {
                              const isMine = m.senderId === activeUid;
                              const dayLabel = formatMsgDay(m.createdAt, displayedMessages[idx - 1]?.createdAt);
                              const uploadProgressValue = Math.min(100, Math.max(0, m.uploadProgress || 0));
                              const isVideoMessage = Boolean(m.mediaUrl && m.mediaType === 'video');
                              const isStandaloneVideo = isVideoMessage && !m.text && !m.replyTo;
                              const isStickerMessage = Boolean(m.mediaUrl && m.mediaType === 'sticker');
                              const isGifMessage = Boolean(m.mediaUrl && m.mediaType === 'gif');
                              const isSearchActiveMatch = showChatSearch && activeMatchId === m.id;
                              const isSearchHit = showChatSearch && chatSearchMatches.includes(m.id);
                              return (
                                <React.Fragment key={m.id}>
                                  {dayLabel && (
                                    <div className="flex justify-center my-4">
                                      <span className="px-3 py-1 bg-white/90 dark:bg-[#171c25]/90 border border-slate-200/70 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 rounded-md text-[11px] font-medium shadow-xs tabular-nums">
                                        {dayLabel}
                                      </span>
                                    </div>
                                  )}

                                  <div className={`group/msg flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}>
                                    <UserAvatar
                                      key={`${m.id}_${m.senderId}`}
                                      uid={m.senderId}
                                      fallbackPhotoURL={
                                        isMine
                                          ? currentUserProfile?.photoURL
                                          : (!selectedUser.isGroup && m.senderId === selectedUser.userId ? selectedUser.photoURL : undefined)
                                      }
                                      fallbackDisplayName={
                                        isMine
                                          ? (currentUserProfile?.displayName || 'Me')
                                          : (m.senderDisplayName || (m.senderId === selectedUser.userId ? selectedUser.displayName : 'User'))
                                      }
                                      size="xs"
                                      className={`w-7 h-7 shrink-0 ${isMine ? 'order-2' : 'order-1'}`}
                                    />

                                    <div data-msg-id={m.id} className={`relative min-w-0 space-y-1 max-w-[84%] sm:max-w-[70%] ${isMine ? 'order-1 dm-message-mine' : 'order-2 dm-message-theirs'}`}>
                                      {selectedUser.isGroup && (
                                        <p className={`px-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                                          <span>
                                            {isMine
                                              ? (isHindi ? 'आप' : 'You')
                                              : (m.senderDisplayName || (isOfficialCommunity ? 'SocialIndia' : (isHindi ? 'ग्रुप सदस्य' : 'Group member')))}
                                          </span>
                                          {isOfficialCommunity && (
                                            <span className="px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-600 dark:text-blue-400 text-[10px] font-semibold">
                                              {isHindi ? 'एडमिन' : 'Admin'}
                                            </span>
                                          )}
                                        </p>
                                      )}
                                      <div
                                        data-msg-bubble="true"
                                        onDoubleClick={(event) => {
                                          if (m.id.startsWith('temp_') || m.deliveryStatus === 'uploading' || m.deliveryStatus === 'sending') return;
                                          const target = event.target as HTMLElement | null;
                                          if (target?.closest('a, button, input, textarea, audio, video')) return;
                                          event.stopPropagation();
                                          openReactionBarForMessage(m.id);
                                        }}
                                        onContextMenu={(event) => {
                                          event.preventDefault();
                                          event.stopPropagation();
                                          setShowThreeDotMenu(false);
                                          setSidebarContextMenu(null);
                                          setReactionBarMsgId(null);
                                          if (!m.id.startsWith('temp_')) setMessageActionId(m.id);
                                        }}
                                        onTouchStart={() => {
                                          if (!m.id.startsWith('temp_')) startMessageLongPress(m.id);
                                        }}
                                        onTouchEnd={(event) => {
                                          cancelMessageLongPress();
                                          if (m.id.startsWith('temp_') || m.deliveryStatus === 'uploading' || m.deliveryStatus === 'sending') return;
                                          if (event.changedTouches.length !== 1) return;
                                          const target = event.target as HTMLElement | null;
                                          if (target?.closest('a, button, input, textarea, audio, video')) return;
                                          const touch = event.changedTouches[0];
                                          const now = Date.now();
                                          const prev = lastBubbleTapRef.current;
                                          if (
                                            prev &&
                                            prev.msgId === m.id &&
                                            now - prev.time > 25 &&
                                            now - prev.time < 320 &&
                                            Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < 34
                                          ) {
                                            lastBubbleTapRef.current = null;
                                            event.preventDefault();
                                            openReactionBarForMessage(m.id);
                                          } else {
                                            lastBubbleTapRef.current = {
                                              msgId: m.id,
                                              time: now,
                                              x: touch.clientX,
                                              y: touch.clientY,
                                            };
                                          }
                                        }}
                                        onTouchCancel={cancelMessageLongPress}
                                        onTouchMove={cancelMessageLongPress}
                                        className={`select-none sm:select-text transition-transform duration-150 active:scale-[0.985] ${
                                          reactionBurst?.msgId === m.id ? 'wa-react-bubble-nudge' : ''
                                        } ${
                                          isStickerMessage
                                            ? 'p-1 bg-transparent shadow-none'
                                            : isGifMessage
                                            ? `p-1 overflow-hidden rounded-2xl shadow-xs ${
                                                isMine
                                                  ? 'bg-[#2563eb] rounded-br-md'
                                                  : 'bg-white dark:bg-[#1a1f28] border border-slate-200/80 dark:border-white/[0.08] rounded-bl-md'
                                              }`
                                            : isStandaloneVideo
                                            ? `p-0 overflow-hidden rounded-2xl bg-black shadow-xs ${isMine ? 'rounded-br-md' : 'rounded-bl-md'}`
                                            : `${isVideoMessage ? 'p-1' : 'px-3.5 py-2.5'} rounded-2xl text-[13px] font-normal leading-relaxed shadow-xs ${
                                                isMine
                                                  ? 'bg-[#2563eb] text-white rounded-br-md'
                                                  : 'bg-white dark:bg-[#1a1f28] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/[0.08] rounded-bl-md'
                                              }`
                                        }`}
                                        style={
                                          isSearchActiveMatch
                                            ? { outline: '2px solid #2563eb', outlineOffset: '2px' }
                                            : isSearchHit
                                            ? { outline: '1.5px solid rgba(37,99,235,0.55)', outlineOffset: '1px' }
                                            : undefined
                                        }
                                      >
                                        {m.replyTo && (
                                          <div
                                            className={`mb-2 rounded-lg border-l-2 px-2.5 py-1.5 ${isVideoMessage ? 'mx-1 mt-1' : ''} ${
                                              isMine
                                                ? 'border-white/80 bg-white/15 text-white'
                                                : 'border-blue-600 bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200'
                                            }`}
                                          >
                                            <p className={`text-[10px] font-semibold ${isMine ? 'text-blue-100' : 'text-blue-600 dark:text-blue-400'}`}>
                                              {m.replyTo.senderId === activeUid
                                                ? (isHindi ? 'आप' : 'You')
                                                : selectedUser.displayName}
                                            </p>
                                            <p className={`truncate text-[11px] emoji-font ${isMine ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'}`}>
                                              <EmojiText text={m.replyTo.text || (m.replyTo.mediaType === 'image' ? '📷 Photo' : m.replyTo.mediaType === 'video' ? '🎥 Video' : m.replyTo.mediaType === 'audio' ? '🎤 Voice message' : m.replyTo.mediaType === 'sticker' ? '🌟 Sticker' : m.replyTo.mediaType === 'gif' ? '🎞️ GIF' : '')} />
                                            </p>
                                          </div>
                                        )}
                                        {/* Media content: Voice Message */}
                                        {m.mediaType === 'audio' && m.mediaUrl && (
                                          <VoiceMessageBubble message={m} isMine={isMine} />
                                        )}
                                        {/* Media content: Sticker */}
                                        {isStickerMessage && m.mediaUrl && (
                                          <div className="relative inline-block">
                                            <StickerGraphic mediaUrl={m.mediaUrl} className="w-28 h-28 sm:w-32 sm:h-32" />
                                          </div>
                                        )}
                                        {/* Media content: GIF */}
                                        {isGifMessage && m.mediaUrl && (
                                          <div className="relative overflow-hidden rounded-xl">
                                            <GifGraphic mediaUrl={m.mediaUrl} className="w-56 sm:w-64 h-36 sm:h-40" />
                                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold text-white">
                                              GIF
                                            </span>
                                          </div>
                                        )}
                                        {/* Media content: Image */}
                                        {m.mediaUrl && (m.mediaType === 'image' || (!m.mediaType && isLikelyImageMediaUrl(m.mediaUrl))) && (
                                          <ChatImageMessage
                                            mediaUrl={m.mediaUrl}
                                            isUploading={m.deliveryStatus === 'uploading'}
                                            uploadProgress={uploadProgressValue}
                                            isHindi={isHindi}
                                            onOpenLightbox={() => setActiveMediaMessageId(m.id)}
                                            onDownload={() => void handleDownloadMessageMedia({ ...m, mediaType: 'image' })}
                                            onImageLoaded={handleChatImageLoaded}
                                          />
                                        )}

                                        {/* Media content: Video */}
                                        {m.mediaUrl && m.mediaType === 'video' && (
                                          <div
                                            onContextMenu={(e) => e.preventDefault()}
                                            className={`relative group overflow-hidden bg-black cursor-pointer ${
                                              isStandaloneVideo ? 'rounded-2xl' : 'mb-1.5 rounded-xl'
                                            }`}
                                            onClick={() => m.deliveryStatus !== 'uploading' && setActiveMediaMessageId(m.id)}
                                          >
                                            <video
                                              src={m.mediaUrl.startsWith('http') && !m.mediaUrl.includes('#') ? `${m.mediaUrl}#t=0.1` : m.mediaUrl}
                                              muted
                                              playsInline
                                              preload="metadata"
                                              draggable={false}
                                              disablePictureInPicture
                                              disableRemotePlayback
                                              controlsList="nodownload noplaybackrate noremoteplayback"
                                              onContextMenu={(e) => e.preventDefault()}
                                              className="max-h-72 w-full bg-black object-cover pointer-events-none block"
                                            />
                                            {m.deliveryStatus !== 'uploading' && (
                                              <div className="absolute inset-0 bg-transparent group-hover:bg-black/15 transition-colors flex items-center justify-center">
                                                <div className="w-12 h-12 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center shadow-md transition-transform group-hover:scale-105">
                                                  <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                                                </div>
                                              </div>
                                            )}
                                            {isStandaloneVideo && (
                                              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-2.5 pb-1.5 pt-6 text-[10px] leading-none text-white/95 select-none tabular-nums">
                                                {m.editedAt && (
                                                  <span
                                                    className="italic font-medium opacity-85"
                                                    title={formatMsgTime(String(m.editedAt))}
                                                  >
                                                    {isHindi ? 'संशोधित' : 'edited'}
                                                  </span>
                                                )}
                                                <span className="font-medium drop-shadow-xs">{formatMsgTime(m.createdAt)}</span>
                                                {isMine && !isOfficialCommunity && (
                                                  m.deliveryStatus === 'pending' ? (
                                                    <Clock className="inline h-3 w-3 text-white/90" aria-label={isHindi ? 'भेजे जाने की प्रतीक्षा में' : 'Waiting for network'} />
                                                  ) : m.deliveryStatus ? (
                                                    <Loader2 className="inline h-2.5 w-2.5 animate-spin" />
                                                  ) : (
                                                    <span className={m.read && !isGroup && !isPocket ? 'text-sky-300 font-bold' : 'font-semibold text-white/95'}>
                                                      {m.read && !isGroup && !isPocket ? '✓✓' : '✓'}
                                                    </span>
                                                  )
                                                )}
                                              </div>
                                            )}
                                            {m.deliveryStatus === 'uploading' && (
                                              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 text-white">
                                                <Loader2 className="h-6 w-6 animate-spin" />
                                                <span className="text-[11px] font-semibold tabular-nums">
                                                  {isHindi ? `भेजा जा रहा है ${uploadProgressValue}%` : `Sending ${uploadProgressValue}%`}
                                                </span>
                                                <div className="h-1 w-2/3 overflow-hidden rounded-full bg-white/30">
                                                  <div className="h-full bg-white transition-[width]" style={{ width: `${uploadProgressValue}%` }} />
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        {/* Text message with clickable links */}
                                        {m.text && (() => {
                                          const detectedUrls = extractUrlsFromText(m.text);
                                          const primaryLink = detectedUrls[0];
                                          return (
                                            <div className={isVideoMessage ? 'px-2 pt-0.5' : ''}>
                                              <p className="break-words whitespace-pre-wrap emoji-font select-text">
                                                <ChatMessageText text={m.text} isMine={isMine} />
                                              </p>
                                              {primaryLink && (
                                                <a
                                                  href={primaryLink}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  onClick={(e) => e.stopPropagation()}
                                                  className={`mt-2 flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 border transition-colors cursor-pointer ${
                                                    isMine
                                                      ? 'bg-white/12 border-white/20 hover:bg-white/20 text-white'
                                                      : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0">
                                                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                                      isMine
                                                        ? 'bg-white/15 text-white'
                                                        : 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                                                    }`}>
                                                      <Globe className="w-3.5 h-3.5" />
                                                    </div>
                                                    <div className="min-w-0">
                                                      <p className="text-[11px] font-semibold truncate">
                                                        {formatLinkHost(primaryLink)}
                                                      </p>
                                                      <p className={`text-[10px] truncate ${isMine ? 'text-blue-100' : 'text-blue-600 dark:text-blue-400'}`}>
                                                        {primaryLink}
                                                      </p>
                                                    </div>
                                                  </div>
                                                  <ExternalLink className={`w-3.5 h-3.5 shrink-0 ${isMine ? 'text-white/90' : 'text-blue-600 dark:text-blue-400'}`} />
                                                </a>
                                              )}
                                            </div>
                                          );
                                        })()}

                                        {/* Bubble metadata: Edited label + Time + Ticks */}
                                        {!isStandaloneVideo && (
                                          <div className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] leading-none select-none tabular-nums ${
                                            isVideoMessage || isGifMessage ? 'px-2 pb-1' : ''
                                          } ${
                                            isStickerMessage
                                              ? 'px-2 py-1 rounded-md bg-black/55 text-white w-fit ml-auto backdrop-blur-xs'
                                              : isMine
                                              ? 'text-blue-100/90'
                                              : 'text-slate-400 dark:text-slate-400'
                                          }`}>
                                            {m.editedAt && (
                                              <span
                                                className="italic font-medium opacity-85"
                                                title={formatMsgTime(String(m.editedAt))}
                                              >
                                                {isHindi ? 'संशोधित' : 'edited'}
                                              </span>
                                            )}
                                            <span className="font-medium">{formatMsgTime(m.createdAt)}</span>
                                            {isMine && (
                                              m.deliveryStatus === 'pending' ? (
                                                <Clock className={`inline h-3 w-3 ${isStickerMessage ? 'text-white/90' : 'text-blue-100/95'}`} aria-label={isHindi ? 'भेजे जाने की प्रतीक्षा में' : 'Waiting for network'} />
                                              ) : m.deliveryStatus ? (
                                                <Loader2 className="inline h-2.5 w-2.5 animate-spin" />
                                              ) : !isOfficialCommunity ? (
                                                <span className={m.read && !isGroup && !isPocket ? 'text-sky-200 font-bold' : 'font-semibold text-white/90'}>
                                                  {m.read && !isGroup && !isPocket ? '✓✓' : '✓'}
                                                </span>
                                              ) : null
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      {/* Floating Burst Animation when Reacted */}
                                      {reactionBurst?.msgId === m.id && (
                                        <span
                                          key={reactionBurst.key}
                                          aria-hidden="true"
                                          className="pointer-events-none absolute -top-1 left-1/2 z-40 text-3xl sm:text-4xl wa-react-burst emoji-font select-none drop-shadow-md"
                                        >
                                          {reactionBurst.emoji}
                                        </span>
                                      )}

                                      {/* Message Reaction Pills (WhatsApp-style under bubble) */}
                                      {m.reactions && Object.keys(m.reactions).length > 0 && (() => {
                                        const entries = Object.entries(m.reactions)
                                          .filter(([, uids]) => Array.isArray(uids) && uids.length > 0);
                                        if (entries.length === 0) return null;
                                        const totalCount = entries.reduce((sum, [, uids]) => sum + uids.length, 0);
                                        return (
                                          <div
                                            className={`flex flex-wrap items-center gap-1 -mt-0.5 pt-0.5 ${
                                              isMine ? 'justify-end' : 'justify-start'
                                            }`}
                                          >
                                            {entries.map(([emoji, uids]) => {
                                              const iReacted = Boolean(activeUid && uids.includes(activeUid));
                                              return (
                                                <button
                                                  key={`${m.id}_${emoji}_${uids.length}`}
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleToggleReaction(m, emoji);
                                                  }}
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] leading-none shadow-sm border wa-react-badge-pop transition-transform hover:scale-105 active:scale-90 cursor-pointer emoji-font ${
                                                    iReacted
                                                      ? 'bg-blue-50 dark:bg-blue-500/20 border-blue-400/60 dark:border-blue-400/45 text-blue-700 dark:text-blue-200'
                                                      : 'bg-white dark:bg-[#1f242c] border-slate-200/90 dark:border-white/12 text-slate-700 dark:text-slate-200'
                                                  }`}
                                                  title={isHindi ? 'रिएक्शन बदलें या हटाएं' : 'Toggle reaction'}
                                                >
                                                  <span>{emoji}</span>
                                                  {(uids.length > 1 || totalCount > 1) && (
                                                    <span className="text-[11px] font-bold tabular-nums leading-none">
                                                      {uids.length}
                                                    </span>
                                                  )}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        );
                                      })()}

                                      {/* WhatsApp-Style Floating Double-Tap Reaction Picker Bar */}
                                      {reactionBarMsgId === m.id && (() => {
                                        const myCurrentEmoji = m.reactions
                                          ? Object.entries(m.reactions).find(([, uids]) => activeUid && uids.includes(activeUid))?.[0]
                                          : undefined;
                                        const placeBelow = idx === 0 && displayedMessages.length <= 2;
                                        return (
                                          <div
                                            data-msg-react-bar="true"
                                            onClick={(e) => e.stopPropagation()}
                                            className={`absolute z-40 w-max max-w-[calc(100vw-2rem)] ${
                                              placeBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                                            } ${isMine ? 'right-0 origin-bottom-right' : 'left-0 origin-bottom-left'}`}
                                          >
                                            <div className="bg-[#242629] text-white border border-white/12 rounded-full shadow-2xl px-2 py-1.5 flex items-center gap-0.5 sm:gap-1 wa-react-bar-pop">
                                              {QUICK_REACTION_EMOJIS.map((emoji, emojiIdx) => {
                                                const isPicked = myCurrentEmoji === emoji;
                                                return (
                                                  <button
                                                    key={emoji}
                                                    type="button"
                                                    onClick={() => void handleToggleReaction(m, emoji)}
                                                    style={{ animationDelay: `${emojiIdx * 28}ms` }}
                                                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[22px] sm:text-[24px] leading-none wa-react-emoji-pop hover:scale-125 active:scale-90 transition-transform duration-150 cursor-pointer emoji-font ${
                                                      isPicked
                                                        ? 'bg-white/20 ring-1 ring-white/45 scale-105'
                                                        : 'hover:bg-white/10'
                                                    }`}
                                                    aria-label={`React ${emoji}`}
                                                  >
                                                    {emoji}
                                                  </button>
                                                );
                                              })}
                                              <button
                                                type="button"
                                                onClick={() => setShowAllReactionEmojis(prev => !prev)}
                                                style={{ animationDelay: `${QUICK_REACTION_EMOJIS.length * 28}ms` }}
                                                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border flex items-center justify-center wa-react-emoji-pop transition-all active:scale-90 cursor-pointer ${
                                                  showAllReactionEmojis
                                                    ? 'border-white/50 bg-white/20 text-white'
                                                    : 'border-white/25 bg-white/5 hover:bg-white/15 text-white/90'
                                                }`}
                                                aria-label={isHindi ? 'और इमोजी देखें' : 'More emojis'}
                                                title={isHindi ? 'और इमोजी' : 'More emojis'}
                                              >
                                                <MoreHorizontal className="w-4 h-4" />
                                              </button>
                                            </div>

                                            {showAllReactionEmojis && (
                                              <div className="mt-1.5 bg-[#242629] text-white border border-white/12 rounded-2xl shadow-2xl p-2 grid grid-cols-8 gap-1 wa-popover-pop">
                                                {EXTRA_REACTION_EMOJIS.map((emoji, extraIdx) => {
                                                  const isPicked = myCurrentEmoji === emoji;
                                                  return (
                                                    <button
                                                      key={emoji}
                                                      type="button"
                                                      onClick={() => void handleToggleReaction(m, emoji)}
                                                      style={{ animationDelay: `${Math.min(extraIdx, 7) * 18}ms` }}
                                                      className={`w-8 h-8 rounded-full flex items-center justify-center text-lg leading-none wa-react-emoji-pop hover:scale-125 active:scale-90 transition-transform cursor-pointer emoji-font ${
                                                        isPicked
                                                          ? 'bg-white/20 ring-1 ring-white/45'
                                                          : 'hover:bg-white/10'
                                                      }`}
                                                      aria-label={`React ${emoji}`}
                                                    >
                                                      {emoji}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })()}

                                      {!m.id.startsWith('temp_') && (
                                        <div className={`flex items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover/msg:opacity-100 focus-within:opacity-100 ${messageActionId === m.id || reactionBarMsgId === m.id ? '!opacity-100' : ''} ${isMine ? 'justify-end' : 'justify-start'}`}>
                                          <button
                                            data-msg-react-trigger="true"
                                            type="button"
                                            onClick={() => {
                                              if (reactionBarMsgId === m.id) {
                                                setReactionBarMsgId(null);
                                                setShowAllReactionEmojis(false);
                                              } else {
                                                openReactionBarForMessage(m.id);
                                              }
                                            }}
                                            className="inline-flex h-6 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                            aria-label={isHindi ? 'रिएक्ट करें' : 'React to message'}
                                            title={isHindi ? 'डबल टैप या रिएक्ट करें' : 'Double-tap or click to react'}
                                          >
                                            <Smile className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            data-msg-action-trigger="true"
                                            type="button"
                                            onClick={() => setMessageActionId(current => current === m.id ? null : m.id)}
                                            onContextMenu={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setMessageActionId(m.id);
                                            }}
                                            className="inline-flex h-6 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                            aria-label={isHindi ? 'संदेश विकल्प' : 'Message options'}
                                          >
                                            <MoreHorizontal className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      )}
                                      {messageActionId === m.id && (
                                        <div
                                          data-msg-action-bar="true"
                                          className={`absolute bottom-full z-30 mb-1 flex items-center gap-0.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1a1f28] p-1 shadow-xl wa-popover-pop ${
                                            isMine ? 'right-0 origin-bottom-right' : 'left-0 origin-bottom-left'
                                          }`}
                                        >
                                          <button
                                            data-msg-react-trigger="true"
                                            type="button"
                                            onClick={() => openReactionBarForMessage(m.id)}
                                            className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                          >
                                            <Smile className="h-3.5 w-3.5" /> {isHindi ? 'रिएक्ट' : 'React'}
                                          </button>
                                          {canSendToActiveChat && (
                                            <button
                                              type="button"
                                              onClick={() => handleReplyToMessage(m)}
                                              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              <Reply className="h-3.5 w-3.5" /> {isHindi ? 'जवाब' : 'Reply'}
                                            </button>
                                          )}
                                          {canSendToActiveChat && isMine && m.text && m.deliveryStatus !== 'pending' && (
                                            <button
                                              type="button"
                                              onClick={() => handleEditMessage(m)}
                                              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              <Edit2 className="h-3.5 w-3.5" /> {isHindi ? 'बदलें' : 'Edit'}
                                            </button>
                                          )}
                                          {canSendToActiveChat && isMine && (
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteMessage(m)}
                                              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" /> {isHindi ? 'हटाएं' : 'Delete'}
                                            </button>
                                          )}
                                          {m.mediaUrl && (m.mediaType === 'image' || m.mediaType === 'video') && (
                                            <button
                                              type="button"
                                              onClick={() => void handleDownloadMessageMedia(m)}
                                              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              <Download className="h-3.5 w-3.5" /> {isHindi ? 'डाउनलोड' : 'Download'}
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => void handleShareMessage(m)}
                                            className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                          >
                                            <Share2 className="h-3.5 w-3.5" /> {isHindi ? 'शेयर' : 'Share'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </React.Fragment>
                              );
                            })}
                          </>
                        );
                      })()}
                      <div ref={messagesEndRef} />
                    </div>
                  </div>

                  {showScrollToBottom && messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                      className="absolute bottom-4 right-4 z-20 w-10 h-10 rounded-full bg-white dark:bg-[#1a1f28] border border-slate-200/80 dark:border-white/[0.1] shadow-lg text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                      aria-label={isHindi ? 'नवीनतम संदेश पर जाएं' : 'Scroll to latest messages'}
                      title={isHindi ? 'नीचे जाएं' : 'Jump to latest'}
                    >
                      <ChevronDown className="w-5 h-5" />
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Input message form bar (hidden for non-admin users in Official Creator Community) */}
            {canSendToActiveChat && (
            <div className="px-2.5 py-2.5 sm:px-6 sm:py-3 bg-white/95 dark:bg-[#0e1116]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-white/[0.07] shrink-0">
              <div className="max-w-4xl mx-auto w-full relative">

              {/* Attachment Tools Popover */}
              {showAttachMenu && (
                <div
                  ref={attachMenuRef}
                  className="absolute bottom-full right-14 mb-2 z-50 w-56 rounded-2xl bg-white dark:bg-[#161920] border border-slate-200/80 dark:border-white/[0.08] shadow-2xl p-2 grid grid-cols-2 gap-1.5 wa-attach-pop"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-semibold">{isHindi ? 'फ़ोटो/वीडियो' : 'Gallery'}</span>
                  </button>

                  {isAndroidApp && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachMenu(false);
                        cameraInputRef.current?.click();
                      }}
                      className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                    >
                      <div className="w-9 h-9 rounded-full bg-rose-500/12 text-rose-500 flex items-center justify-center">
                        <Camera className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-semibold">{isHindi ? 'कैमरा' : 'Camera'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowLinkInput(prev => !prev);
                      setShowTray(false);
                      setChatLinkError(null);
                    }}
                    className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-semibold">{isHindi ? 'लिंक' : 'Add Link'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setTrayTab('sticker');
                      setShowTray(true);
                    }}
                    className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                      <StickerIcon className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-semibold">{isHindi ? 'स्टिकर्स' : 'Stickers'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setTrayTab('gif');
                      setShowTray(true);
                    }}
                    className={`${isAndroidApp ? 'col-span-2 flex items-center justify-center gap-2 py-2 px-3' : 'flex flex-col items-center gap-1.5 p-2.5'} rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors`}
                  >
                    <div className={isAndroidApp ? '' : 'w-9 h-9 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center'}>
                      <Film className={`w-4 h-4 ${isAndroidApp ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                    </div>
                    <span className="text-[11px] font-semibold">{isHindi ? 'GIF भेजें' : 'Send GIF'}</span>
                  </button>
                </div>
              )}

              {/* Media Attachment Preview Bar (supports up to 5 photos at once) */}
              {selectedMediaItems.length > 0 && (
                <div className="mb-2.5 p-2.5 bg-slate-50 dark:bg-[#161b22] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] space-y-2 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      {selectedMediaItems[0].type === 'video'
                        ? `${selectedMediaItems[0].file.name} · ${(selectedMediaItems[0].file.size / 1024 / 1024).toFixed(2)} MB`
                        : isHindi
                          ? `${selectedMediaItems.length}/${MAX_CHAT_PHOTOS} फ़ोटो चुनी गईं`
                          : `${selectedMediaItems.length}/${MAX_CHAT_PHOTOS} photos selected`}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleClearMedia()}
                      className="text-[11px] font-semibold text-slate-500 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer transition-colors"
                    >
                      {selectedMediaItems.length > 1
                        ? (isHindi ? 'सभी हटाएं' : 'Clear all')
                        : (isHindi ? 'हटाएं' : 'Remove')}
                    </button>
                  </div>

                  {selectedMediaItems[0].type === 'video' ? (
                    <div className="flex items-center gap-3">
                      <video
                        src={selectedMediaItems[0].previewUrl}
                        muted
                        playsInline
                        preload="metadata"
                        aria-label={isHindi ? 'वीडियो पूर्वावलोकन' : 'Video preview'}
                        className="w-16 h-16 rounded-xl object-cover border border-slate-200/80 dark:border-white/10 shrink-0"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
                      {selectedMediaItems.map((item, idx) => (
                        <div key={item.id} className="relative shrink-0 group">
                          <img
                            src={item.previewUrl}
                            alt={`Selected photo ${idx + 1}`}
                            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-200/80 dark:border-white/10"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMediaItem(item.id)}
                            aria-label={isHindi ? `फ़ोटो ${idx + 1} हटाएं` : `Remove photo ${idx + 1}`}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900/85 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                      {selectedMediaItems.length < MAX_CHAT_PHOTOS && (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          aria-label={isHindi ? 'और फ़ोटो जोड़ें' : 'Add more photos'}
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/20 hover:border-blue-500 dark:hover:border-blue-400 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          <span className="text-[9px] font-semibold tabular-nums">
                            {MAX_CHAT_PHOTOS - selectedMediaItems.length}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {mediaNotice && (
                    <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 px-0.5">
                      {mediaNotice}
                    </p>
                  )}
                </div>
              )}

              {(replyTo || editingMessageId) && (
                <div className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-blue-200/70 dark:border-blue-800/40 bg-blue-50/85 dark:bg-blue-950/30 px-3 py-2 wa-reply-slide">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {editingMessageId
                        ? (isHindi ? 'संदेश बदल रहे हैं' : 'Editing message')
                        : `${isHindi ? 'जवाब' : 'Replying to'} ${replyTo?.senderId === activeUid ? (isHindi ? 'आप' : 'yourself') : selectedUser.displayName}`}
                    </p>
                    <p className="truncate text-xs text-slate-600 dark:text-slate-300 emoji-font">
                      <EmojiText
                        text={editingMessageId
                          ? messageText
                          : (replyTo?.text || (replyTo?.mediaType === 'image' ? '📷 Photo' : replyTo?.mediaType === 'video' ? '🎥 Video' : replyTo?.mediaType === 'audio' ? '🎤 Voice message' : replyTo?.mediaType === 'sticker' ? '🌟 Sticker' : replyTo?.mediaType === 'gif' ? '🎞️ GIF' : ''))}
                      />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMessageId(null);
                      setMessageText('');
                    }}
                    className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-blue-100 dark:hover:bg-blue-900/40 cursor-pointer transition-colors"
                    aria-label={isHindi ? 'बंद करें' : 'Cancel'}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Add Link Quick Bar */}
              {showLinkInput && (
                <div className="mb-2.5 p-2.5 bg-slate-50 dark:bg-[#161b22] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 ml-1" />
                    <input
                      type="text"
                      value={chatLinkInput}
                      onChange={(e) => {
                        setChatLinkInput(e.target.value);
                        if (chatLinkError) setChatLinkError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleInsertChatLink();
                        }
                      }}
                      placeholder={isHindi ? 'https://example.com या कोई भी लिंक पेस्ट करें' : 'Paste or type a URL (e.g. https://example.com)'}
                      className="flex-1 min-w-0 bg-white dark:bg-[#0e1116] border border-slate-200/80 dark:border-white/[0.08] rounded-xl px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleInsertChatLink}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                    >
                      {isHindi ? 'जोड़ें' : 'Add'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkInput(false);
                        setChatLinkInput('');
                        setChatLinkError(null);
                      }}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
                      aria-label={isHindi ? 'बंद करें' : 'Close'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {chatLinkError && (
                    <p className="text-[11px] font-medium text-rose-500 px-1">{chatLinkError}</p>
                  )}
                </div>
              )}

              {/* Web Microphone Off / Blocked Alert Banner */}
              {micNotice && (
                <div className="mb-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3 py-2.5 flex items-start gap-2.5 wa-reply-slide">
                  <div className="w-7 h-7 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                    <MicOff className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      {micNotice.title}
                    </p>
                    <p className="text-[11px] font-medium text-rose-600/90 dark:text-rose-300/85 mt-0.5 leading-snug">
                      {micNotice.detail}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleMicButtonClick()}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                    >
                      {isHindi ? 'फिर जांचें' : 'Retry'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMicNotice(null)}
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-200/60 dark:hover:bg-rose-900/40 cursor-pointer"
                      aria-label={isHindi ? 'बंद करें' : 'Dismiss'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Composer Bar OR Voice Note Recorder */}
              {isVoiceRecording ? (
                <VoiceRecorderBar
                  isHindi={isHindi}
                  onCancel={() => setIsVoiceRecording(false)}
                  onSendVoiceNote={handleSendVoiceNote}
                  onError={(msg) => {
                    addToast(msg, 'error');
                    void inspectWebMicAvailability().then((status) => {
                      setWebMicStatus(status);
                      setMicNotice(
                        buildMicNotice(
                          status === 'ready' ? 'denied' : status,
                          msg
                        )
                      );
                    });
                  }}
                />
              ) : (
                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 flex items-center gap-1 rounded-2xl bg-slate-100 dark:bg-[#171a21] border border-slate-200/80 dark:border-white/[0.08] px-2 py-1 focus-within:bg-white dark:focus-within:bg-[#1b2029] focus-within:border-blue-500/70 focus-within:ring-2 focus-within:ring-blue-600/15 transition-colors">
                    {/* Left: Emoji <-> Keyboard Toggle */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachMenu(false);
                        setShowLinkInput(false);
                        if (showTray) {
                          setShowTray(false);
                          setTimeout(() => textInputRef.current?.focus(), 20);
                        } else {
                          setShowTray(true);
                        }
                      }}
                      className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl cursor-pointer transition-colors shrink-0 ${
                        showTray
                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                          : 'text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white'
                      }`}
                      title={showTray ? (isHindi ? 'कीबोर्ड' : 'Keyboard') : (isHindi ? 'इमोजी, स्टिकर और GIF' : 'Emojis, Stickers & GIFs')}
                      aria-label={showTray ? 'Keyboard' : 'Emojis, Stickers & GIFs'}
                    >
                      {showTray ? <Keyboard className="w-5 h-5" /> : <Smile className="w-5 h-5" />}
                    </button>

                    {/* Center: Message / Broadcast Input */}
                    <input
                      ref={textInputRef}
                      type="text"
                      placeholder={
                        editingMessageId
                          ? (isHindi ? 'संदेश बदलें...' : 'Edit message...')
                          : selectedMediaFile
                            ? (isHindi ? 'कैप्शन जोड़ें...' : 'Add a caption...')
                            : isGroup
                              ? (isHindi ? 'ब्रॉडकास्ट / संदेश...' : 'Message group...')
                              : (isHindi ? 'संदेश लिखें...' : 'Write a message...')
                      }
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      onPaste={handlePaste}
                      className="flex-1 min-w-0 px-1.5 py-2 bg-transparent border-0 text-[13px] font-medium text-slate-900 dark:text-white focus:outline-none placeholder-slate-400 dark:placeholder-slate-500 emoji-font"
                    />

                    {/* Right Inside Bar: Paperclip Attachment Menu */}
                    <button
                      ref={attachBtnRef}
                      type="button"
                      onClick={() => setShowAttachMenu(prev => !prev)}
                      className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl cursor-pointer transition-colors shrink-0 ${
                        showAttachMenu || selectedMediaFile
                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                          : 'text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white'
                      }`}
                      title={isHindi ? 'अटैचमेंट टूल्स' : 'Attach media, link, or stickers'}
                      aria-label={isHindi ? 'अटैचमेंट टूल्स' : 'Attach'}
                    >
                      <Paperclip className="w-5 h-5" />
                    </button>

                    {/* Right Inside Bar: Camera Capture (Android APK only) */}
                    {isAndroidApp && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          cameraInputRef.current?.click();
                        }}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white cursor-pointer transition-colors shrink-0"
                        title={isHindi ? 'कैमरा फ़ोटो / वीडियो' : 'Camera photo or video'}
                        aria-label={isHindi ? 'कैमरा' : 'Camera'}
                      >
                        <Camera className="w-5 h-5" />
                      </button>
                    )}
                  </div>

                  {/* Right Outside Bar: Primary Mic / Send Action Button */}
                  {messageText.trim() || selectedMediaFile ? (
                    <button
                      key="send-action-btn"
                      type="submit"
                      disabled={isSending || isUploadingMedia}
                      className="w-11 h-11 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center justify-center disabled:opacity-50 shrink-0 cursor-pointer transition-all active:scale-95 wa-send-pop"
                      aria-label="Send Message"
                    >
                      {isSending || isUploadingMedia ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                    </button>
                  ) : (
                    <button
                      key="mic-action-btn"
                      type="button"
                      onClick={() => void handleMicButtonClick()}
                      className={`w-11 h-11 rounded-2xl text-white shadow-sm flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95 wa-send-pop ${
                        !isAndroidApp && webMicStatus !== 'ready'
                          ? 'bg-rose-600 hover:bg-rose-700 ring-2 ring-rose-300 dark:ring-rose-800'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                      title={
                        !isAndroidApp && webMicStatus !== 'ready'
                          ? isHindi
                            ? 'माइक्रोफ़ोन बंद है — जानकारी के लिए दबाएं'
                            : 'Microphone is off or blocked — click for details'
                          : isHindi
                            ? 'वॉइस मैसेज रिकॉर्ड करें'
                            : 'Record voice message'
                      }
                      aria-label={
                        !isAndroidApp && webMicStatus !== 'ready'
                          ? 'Microphone is off'
                          : 'Record voice message'
                      }
                    >
                      {!isAndroidApp && webMicStatus !== 'ready' ? (
                        <MicOff className="w-5 h-5" />
                      ) : (
                        <Mic className="w-5 h-5" />
                      )}
                    </button>
                  )}
                </form>
              )}
              </div>
            </div>
            )}

            {/* Docked Emoji / Sticker / GIF Tray */}
            {canSendToActiveChat && showTray && (
              <ChatTray
                activeUid={activeUid}
                activeTab={trayTab}
                onTabChange={setTrayTab}
                onSelectEmoji={handleInsertEmoji}
                onSelectSticker={(url) => void handleSendStickerOrGif(url, 'sticker')}
                onSelectGif={(url) => void handleSendStickerOrGif(url, 'gif')}
                onUploadGifFile={(file) => void handleUploadGifFile(file)}
                onClose={() => setShowTray(false)}
                isHindi={isHindi}
                onToast={addToast}
              />
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center select-none">
            <div className="max-w-sm w-full rounded-2xl bg-white/90 dark:bg-[#11151d] border border-slate-200/80 dark:border-white/[0.08] p-7 shadow-xs space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-500/25 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'SocialIndia संदेश' : 'SocialIndia Messages'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'बातचीत शुरू करने के लिए बाईं ओर से कोई चैट चुनें या नया ग्रुप बनाएं।'
                    : 'Select a conversation from the sidebar to read and reply, or start a new private group.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {pocketSession.userId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUserId(pocketSession.userId);
                      setSelectedUser(pocketSession);
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{isHindi ? 'मेरा Pocket' : 'Open My Pocket'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया ग्रुप' : 'New Group'}</span>
                </button>
              </div>
              <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 pt-1">
                <Lock className="w-3 h-3" />
                <span>{isHindi ? 'एंड-टू-एंड एन्क्रिप्टेड चैट्स' : 'End-to-end encrypted messaging'}</span>
              </p>
            </div>
          </div>
        )}
      </div>

      {showCreateGroup && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => setShowCreateGroup(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-chat-group-title"
            className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#12151c]"
            onClick={event => event.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-white/[0.07]">
              <div>
                <h2 id="create-chat-group-title" className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                  {isHindi ? 'नया ग्रुप बनाएं' : 'Create a group'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isHindi ? 'दोस्तों को जोड़कर साथ में चैट करें।' : 'Add people and start chatting together.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateGroup(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                aria-label={isHindi ? 'बंद करें' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="space-y-3.5 overflow-y-auto p-5">
              {groupError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  {groupError}
                </div>
              )}
              <div className="flex items-center gap-3">
                <input
                  ref={createGroupAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (!f || !f.type.startsWith('image/')) return;
                    if (groupAvatarPreview?.startsWith('blob:')) URL.revokeObjectURL(groupAvatarPreview);
                    setGroupAvatarFile(f);
                    setGroupAvatarPreview(URL.createObjectURL(f));
                  }}
                />
                <button
                  type="button"
                  onClick={() => createGroupAvatarInputRef.current?.click()}
                  className="relative h-12 w-12 shrink-0 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-dashed border-blue-300 dark:border-blue-500/40 flex items-center justify-center overflow-hidden text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
                  title={isHindi ? 'ग्रुप अवतार चुनें (वैकल्पिक)' : 'Set group avatar (optional)'}
                >
                  {groupAvatarPreview ? (
                    <img src={groupAvatarPreview} alt="Group avatar preview" className="h-full w-full object-cover" />
                  ) : (
                    <Camera className="h-5 w-5" />
                  )}
                </button>
                <div className="flex-1 space-y-2 min-w-0">
                  <input
                    value={groupName}
                    onChange={event => {
                      setGroupName(event.target.value);
                      if (groupError) setGroupError(null);
                    }}
                    maxLength={80}
                    placeholder={isHindi ? 'ग्रुप का नाम' : 'Group name'}
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white"
                  />
                  <input
                    value={groupDescription}
                    onChange={event => setGroupDescription(event.target.value)}
                    maxLength={300}
                    placeholder={isHindi ? 'ग्रुप विवरण (वैकल्पिक)' : 'Group description (optional)'}
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white"
                  />
                </div>
              </div>
              <input
                value={groupSearch}
                onChange={event => setGroupSearch(event.target.value)}
                placeholder={isHindi ? 'यूज़र खोजें...' : 'Search people to add...'}
                className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white"
              />
              {selectedGroupMembers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedGroupMembers.map(member => (
                    <button
                      key={member.uid}
                      type="button"
                      onClick={() => toggleGroupMember(member)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
                    >
                      {member.displayName || member.username}
                      <X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/80 dark:divide-white/[0.06] dark:border-white/[0.08]">
                {(() => {
                  const trimmedQuery = groupSearch.trim().toLowerCase().replace(/^@/, '');
                  const listToShow = trimmedQuery.length >= 2
                    ? groupResults
                    : trimmedQuery.length === 1
                      ? suggestedGroupContacts.filter(u =>
                          (u.displayName || '').toLowerCase().includes(trimmedQuery) ||
                          (u.username || '').toLowerCase().includes(trimmedQuery)
                        )
                      : suggestedGroupContacts;

                  if (loadingGroupContacts && listToShow.length === 0) {
                    return (
                      <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                        {isHindi ? 'सदस्य लोड हो रहे हैं...' : 'Loading people...'}
                      </p>
                    );
                  }
                  if (listToShow.length === 0) {
                    return (
                      <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                        {isHindi ? 'कोई यूज़र नहीं मिला।' : 'No people found.'}
                      </p>
                    );
                  }
                  return listToShow.map(member => {
                    const isSelected = selectedGroupMembers.some(item => item.uid === member.uid);
                    return (
                      <button
                        key={member.uid}
                        type="button"
                        onClick={() => toggleGroupMember(member)}
                        className="flex w-full min-h-[48px] items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                      >
                        <UserAvatar
                          key={member.uid}
                          uid={member.uid}
                          fallbackPhotoURL={member.photoURL}
                          fallbackDisplayName={member.displayName || member.username}
                          size="xs"
                          className="h-8 w-8"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{member.displayName || member.username}</span>
                          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">@{member.username}</span>
                        </span>
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${isSelected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-transparent dark:border-white/20'}`}>
                          ✓
                        </span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-200/80 px-5 py-3.5 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => {
                  setGroupError(null);
                  setShowCreateGroup(false);
                }}
                className="min-h-[38px] rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleCreateGroup()}
                disabled={isCreatingGroup}
                className="min-h-[38px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isCreatingGroup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isHindi ? 'ग्रुप बनाएं' : 'Create group'}
              </button>
            </footer>
          </section>
        </div>
      )}

      {/* Group Info, Admin Controls & Leave Group Modal */}
      {showGroupInfoModal && selectedUser?.isGroup && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-sm"
          onClick={() => setShowGroupInfoModal(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-info-modal-title"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#12151c]"
            onClick={event => event.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <UsersRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 id="group-info-modal-title" className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                  {isOfficialCommunity
                    ? (isHindi ? 'कम्युनिटी जानकारी' : 'Community Info')
                    : (isHindi ? 'ग्रुप जानकारी' : 'Group Info')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupInfoModal(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                aria-label={isHindi ? 'बंद करें' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {groupInfoError && (
                <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{groupInfoError}</span>
                </div>
              )}
              {groupInfoNotice && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{groupInfoNotice}</span>
                </div>
              )}

              {/* Group Avatar + Name + Description Card */}
              <div className="flex flex-col items-center text-center space-y-3 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-5">
                <div className="relative">
                  <input
                    ref={editGroupAvatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void handleGroupAvatarChange(e)}
                  />
                  <div className="h-24 w-24 rounded-full overflow-hidden bg-blue-100 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center ring-4 ring-white dark:ring-[#12151c] shadow-sm">
                    {uploadingGroupAvatar ? (
                      <Loader2 className="h-7 w-7 animate-spin" />
                    ) : selectedUser.photoURL ? (
                      <img
                        src={selectedUser.photoURL}
                        alt={selectedUser.displayName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UsersRound className="h-10 w-10" />
                    )}
                  </div>
                  {isCurrentUserGroupAdmin && (
                    <button
                      type="button"
                      disabled={uploadingGroupAvatar}
                      onClick={() => editGroupAvatarInputRef.current?.click()}
                      className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#12151c] cursor-pointer disabled:opacity-50 transition-colors"
                      title={isHindi ? 'ग्रुप अवतार बदलें' : 'Change group avatar'}
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {isCurrentUserGroupAdmin && selectedUser.photoURL && !uploadingGroupAvatar && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveGroupAvatar()}
                    className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                  >
                    {isHindi ? 'अवतार हटाएं' : 'Remove avatar'}
                  </button>
                )}

                {!editingGroupInfo ? (
                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white break-words">
                        {selectedUser.displayName}
                      </h3>
                      {(isOfficialCommunity || selectedUser.isVerified) && (
                        <span
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white"
                          title={isOfficialCommunity ? 'Official Community' : 'Verified account'}
                          aria-label={isOfficialCommunity ? 'Official Community' : 'Verified account'}
                        >
                          <Check className="h-2.5 w-2.5 text-white" stroke="#ffffff" strokeWidth={3.5} />
                        </span>
                      )}
                      {isCurrentUserGroupAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditGroupNameInput(selectedUser.displayName || '');
                            setEditGroupDescInput(selectedUser.description || '');
                            setEditingGroupInfo(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15 transition-colors cursor-pointer"
                          title={isHindi ? 'नाम और विवरण बदलें' : 'Edit name & description'}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className={`text-xs text-slate-500 dark:text-slate-400 break-words max-w-sm mx-auto ${
                      isOfficialCommunity ? 'whitespace-pre-line text-left rounded-xl bg-white/90 dark:bg-[#12151c] p-3 border border-slate-200/80 dark:border-white/[0.07] leading-relaxed' : ''
                    }`}>
                      {selectedUser.description
                        ? selectedUser.description
                        : (isCurrentUserGroupAdmin
                            ? (isHindi ? 'ग्रुप विवरण जोड़ने के लिए एडिट बटन दबाएं' : 'Tap edit to add a group description')
                            : (isHindi ? 'कोई ग्रुप विवरण नहीं' : 'No group description'))}
                    </p>
                    <p className="text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                      {isOfficialCommunity
                        ? isOfficialCommunityAdmin
                          ? `${isHindi ? 'ऑफिशियल कम्युनिटी' : 'Official Community'} · ${groupMembersDetails.length || selectedUser.participantIds?.length || 0} ${isHindi ? 'सदस्य (सभी यूज़र्स)' : 'members (all platform users)'}`
                          : (isHindi ? 'ऑफिशियल कम्युनिटी · SocialIndia Creators' : 'Official Community · SocialIndia Creators')
                        : `${isHindi ? 'ग्रुप' : 'Group'} · ${groupMembersDetails.length || selectedUser.participantIds?.length || 0} ${isHindi ? 'सदस्य' : 'members'}`}
                    </p>
                    {isOfficialCommunity && (
                      <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowGroupInfoModal(false);
                            navigate('@socialindia');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer transition-colors"
                        >
                          <span>{isHindi ? 'एडमिन: @socialindia' : 'Admin: @socialindia'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <form onSubmit={e => void handleSaveGroupDetails(e)} className="w-full space-y-2.5 text-left">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {isOfficialCommunity ? (isHindi ? 'कम्युनिटी का नाम' : 'Community Name') : (isHindi ? 'ग्रुप का नाम' : 'Group Name')}
                      </label>
                      <input
                        value={editGroupNameInput}
                        onChange={e => setEditGroupNameInput(e.target.value)}
                        maxLength={80}
                        required
                        className="w-full rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#12151c] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {isOfficialCommunity ? (isHindi ? 'कम्युनिटी विवरण' : 'Community Description') : (isHindi ? 'ग्रुप विवरण' : 'Group Description')}
                      </label>
                      <textarea
                        value={editGroupDescInput}
                        onChange={e => setEditGroupDescInput(e.target.value)}
                        maxLength={isOfficialCommunity ? 600 : 300}
                        rows={isOfficialCommunity ? 5 : 2}
                        placeholder={isHindi ? 'विवरण लिखें...' : 'Write description...'}
                        className="w-full rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#12151c] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-none"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingGroupInfo(false)}
                        className="min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        {isHindi ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        disabled={savingGroupInfo}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {savingGroupInfo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {isHindi ? 'सेव करें' : 'Save'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Members Header + Add Members button for Admins */}
              {(!isOfficialCommunity || isOfficialCommunityAdmin) && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {groupMembersDetails.length || selectedUser.participantIds?.length || 0} {isHindi ? 'सदस्य' : 'Participants'}
                  </h4>
                  {isOfficialCommunity ? (
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {isHindi ? 'सभी यूज़र्स स्वतः शामिल हैं' : 'All users auto-included'}
                    </span>
                  ) : isCurrentUserGroupAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleOpenAddMembers()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{isHindi ? 'सदस्य जोड़ें' : 'Add members'}</span>
                    </button>
                  )}
                </div>

                {/* Add Members Picker */}
                {showAddMembersPicker && isCurrentUserGroupAdmin && (
                  <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/[0.06] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                        {isHindi ? 'ग्रुप में जोड़ने के लिए यूज़र चुनें' : 'Select users to add to group'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddMembersPicker(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        {isHindi ? 'बंद करें' : 'Close'}
                      </button>
                    </div>
                    <input
                      value={addMemberSearch}
                      onChange={e => setAddMemberSearch(e.target.value)}
                      placeholder={isHindi ? 'नाम या @यूज़रनेम खोजें...' : 'Search by name or @username...'}
                      className="w-full rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#12151c] px-3 py-2 text-xs font-medium outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    />
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#12151c]">
                      {loadingAddPool ? (
                        <div className="p-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{isHindi ? 'लोड हो रहा है...' : 'Loading users...'}</span>
                        </div>
                      ) : (() => {
                        const q = addMemberSearch.trim().toLowerCase().replace(/^@/, '');
                        const pool = q
                          ? addMemberPool.filter(u =>
                              (u.displayName || '').toLowerCase().includes(q) ||
                              (u.username || '').toLowerCase().includes(q)
                            )
                          : addMemberPool;
                        if (pool.length === 0) {
                          return (
                            <p className="p-4 text-center text-xs text-slate-400">
                              {isHindi ? 'जोड़ने के लिए कोई अन्य यूज़र नहीं मिला।' : 'No more users found to add.'}
                            </p>
                          );
                        }
                        return pool.slice(0, 30).map(u => {
                          const checked = selectedNewMemberIds.includes(u.uid);
                          return (
                            <button
                              key={u.uid}
                              type="button"
                              onClick={() =>
                                setSelectedNewMemberIds(prev =>
                                  prev.includes(u.uid) ? prev.filter(id => id !== u.uid) : [...prev, u.uid]
                                )
                              }
                              className="flex w-full min-h-[46px] items-center gap-3 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                            >
                              <UserAvatar
                                uid={u.uid}
                                fallbackPhotoURL={u.photoURL}
                                fallbackDisplayName={u.displayName || u.username}
                                size="xs"
                                className="h-8 w-8"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{u.displayName || u.username}</p>
                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">@{u.username}</p>
                              </div>
                              <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${
                                checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-transparent dark:border-white/20'
                              }`}>
                                ✓
                              </span>
                            </button>
                          );
                        });
                      })()}
                    </div>
                    {selectedNewMemberIds.length > 0 && (
                      <button
                        type="button"
                        disabled={addingMembers}
                        onClick={() => void handleConfirmAddMembers()}
                        className="w-full min-h-[38px] py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {addingMembers && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span className="tabular-nums">
                          {isHindi
                            ? `${selectedNewMemberIds.length} सदस्य जोड़ें`
                            : `Add ${selectedNewMemberIds.length} member${selectedNewMemberIds.length > 1 ? 's' : ''}`}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Member List */}
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-2xl border border-slate-200/80 dark:border-white/[0.07] overflow-hidden">
                  {loadingGroupInfo && groupMembersDetails.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      <span>{isHindi ? 'सदस्य लोड हो रहे हैं...' : 'Loading members...'}</span>
                    </div>
                  ) : (
                    groupMembersDetails.map(member => {
                      const isSelf = member.uid === activeUid;
                      const isCreator = selectedUser.createdBy === member.uid;
                      const isMemberAdmin = isCreator || Boolean(selectedUser.adminIds?.includes(member.uid));
                      const isBusy = memberActionUid === member.uid;

                      return (
                        <div
                          key={member.uid}
                          className="p-3 bg-white dark:bg-[#12151c] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              uid={member.uid}
                              fallbackPhotoURL={member.photoURL}
                              fallbackDisplayName={member.displayName || member.username}
                              size="sm"
                              className="h-9 w-9 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {member.displayName || member.username}
                                  {isSelf ? (isHindi ? ' (आप)' : ' (You)') : ''}
                                </p>
                                {isCreator && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                                    {isHindi ? 'निर्माता' : 'Creator'}
                                  </span>
                                )}
                                {isMemberAdmin && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                    <Shield className="h-2.5 w-2.5" />
                                    {isHindi ? 'एडमिन' : 'Admin'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">@{member.username}</p>
                            </div>
                          </div>

                          {!isOfficialCommunity && isCurrentUserGroupAdmin && !isSelf && (
                            <div className="flex items-center gap-1.5 flex-wrap shrink-0 pl-12 sm:pl-0">
                              {isBusy ? (
                                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleGroupMemberAdmin(member.uid, !isMemberAdmin)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                                    title={isMemberAdmin ? 'Dismiss as Admin' : 'Make Admin'}
                                  >
                                    {isMemberAdmin
                                      ? (isHindi ? 'एडमिन हटाएं' : 'Dismiss Admin')
                                      : (isHindi ? 'एडमिन बनाएं' : 'Make Admin')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleTransferGroupAdmin(member.uid)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
                                    title={isHindi ? 'अपना एडमिन अधिकार इन्हें दें' : 'Transfer admin to this member'}
                                  >
                                    {isHindi ? 'एडमिन दें' : 'Transfer Admin'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveGroupMember(member.uid)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition-colors cursor-pointer"
                                    title={isHindi ? 'ग्रुप से हटाएं' : 'Remove from group'}
                                  >
                                    <UserMinus className="h-3 w-3" />
                                    <span>{isHindi ? 'हटाएं' : 'Remove'}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
              )}

              {/* Leave Group Action */}
              {!isOfficialCommunity && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.07]">
                {!confirmLeaveGroup ? (
                  <button
                    type="button"
                    onClick={() => setConfirmLeaveGroup(true)}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{isHindi ? 'ग्रुप छोड़ें' : 'Leave Group'}</span>
                  </button>
                ) : (
                  <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 text-center">
                      {isHindi
                        ? `क्या आप "${selectedUser.displayName}" ग्रुप छोड़ना चाहते हैं?`
                        : `Leave "${selectedUser.displayName}" group?`}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={leavingGroup}
                        onClick={() => setConfirmLeaveGroup(false)}
                        className="flex-1 min-h-[38px] py-2 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {isHindi ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={leavingGroup}
                        onClick={() => void handleLeaveGroup()}
                        className="flex-1 min-h-[38px] py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {leavingGroup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{isHindi ? 'हाँ, छोड़ें' : 'Leave'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Sidebar Chat Row Right-Click Context Menu */}
      {sidebarContextMenu && (() => {
        const ctxSession = sidebarContextMenu.session;
        const ctxPinned = chatPrefs.pinnedIds.includes(ctxSession.userId);
        const ctxMuted = chatPrefs.mutedIds.includes(ctxSession.userId);
        const ctxShortcut = chatPrefs.shortcutIds.includes(ctxSession.userId);
        const left = typeof window !== 'undefined'
          ? Math.max(8, Math.min(sidebarContextMenu.x, window.innerWidth - 224))
          : sidebarContextMenu.x;
        const top = typeof window !== 'undefined'
          ? Math.max(8, Math.min(sidebarContextMenu.y, window.innerHeight - 230))
          : sidebarContextMenu.y;
        return (
          <div
            data-sidebar-context-menu="true"
            role="menu"
            style={{ position: 'fixed', left, top }}
            className="z-[110] w-52 rounded-2xl bg-white dark:bg-[#171b24] border border-slate-200/80 dark:border-white/[0.08] shadow-2xl py-1.5 text-slate-900 dark:text-white wa-context-pop"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSidebarContextMenu(null);
                handleTogglePinChat(ctxSession.userId);
              }}
              className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              {ctxPinned ? <PinOff className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <Pin className="w-4 h-4 text-slate-500 dark:text-slate-400" />}
              <span>{ctxPinned ? (isHindi ? 'चैट अनपिन करें' : 'Unpin chat') : (isHindi ? 'चैट पिन करें' : 'Pin chat')}</span>
            </button>

            {!ctxSession.isPocket && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSidebarContextMenu(null);
                  handleToggleMuteChat(ctxSession.userId);
                }}
                className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {ctxMuted ? <BellOff className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400" />}
                <span>{ctxMuted ? (isHindi ? 'म्यूट हटाएं' : 'Unmute notifications') : (isHindi ? 'म्यूट करें' : 'Mute notifications')}</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSidebarContextMenu(null);
                setSelectedUserId(ctxSession.userId);
                setSelectedUser(ctxSession);
                setShowBgModal(true);
              }}
              className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Palette className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>{isHindi ? 'चैट बैकग्राउंड' : 'Chat background'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSidebarContextMenu(null);
                handleToggleShortcutChat(ctxSession.userId);
              }}
              className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <BookmarkPlus className={`w-4 h-4 ${ctxShortcut ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`} />
              <span>{ctxShortcut ? (isHindi ? 'शॉर्टकट हटाएं' : 'Remove shortcut') : (isHindi ? 'शॉर्टकट जोड़ें' : 'Add shortcut')}</span>
            </button>
          </div>
        );
      })()}

      {/* Chat Background / Wallpaper Modal */}
      <ChatBackgroundModal
        isOpen={showBgModal}
        onClose={() => setShowBgModal(false)}
        currentBg={activeChatBg}
        onSelectBg={handleSelectChatBg}
        isHindi={isHindi}
      />

      {/* Direct Chat / Pocket Info Modal */}
      {selectedUser && (
        <ChatInfoModal
          isOpen={showChatInfoModal}
          onClose={() => setShowChatInfoModal(false)}
          session={{
            ...selectedUser,
            isVerified: isOfficialCommunity
              ? true
              : presenceMap[selectedUser.userId]?.isVerified !== undefined
              ? presenceMap[selectedUser.userId]?.isVerified
              : Boolean(
                  selectedUser.isVerified ||
                    isUserVerified(selectedUser) ||
                    isUserVerified(userService.getCachedUserProfile(selectedUser.userId))
                )
          }}
          messages={messages}
          isMuted={isChatMuted}
          isPinned={isChatPinned}
          isHindi={isHindi}
          onToggleMute={() => handleToggleMuteChat()}
          onTogglePin={() => handleTogglePinChat()}
          onOpenBackground={() => setShowBgModal(true)}
          onClearHistory={() => void handleDeleteConversation()}
          onViewProfile={(username) => navigate(`@${username}`)}
        />
      )}

      {/* WhatsApp-style Fullscreen Image Viewer & Custom Video Player */}
      {activeMediaMessageId && chatMediaItems.length > 0 && (
        <ChatMediaLightbox
          items={chatMediaItems}
          initialMessageId={activeMediaMessageId}
          isHindi={isHindi}
          onClose={() => setActiveMediaMessageId(null)}
          onReplyMessage={(msgId) => {
            const target = messages.find((item) => item.id === msgId);
            if (target) handleReplyToMessage(target);
          }}
          onToast={addToast}
        />
      )}

    </div>
  );
};
