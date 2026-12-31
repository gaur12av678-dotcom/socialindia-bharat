export interface User {
  uid: string;
  username: string;
  email?: string;
  emailVerified?: boolean;
  displayName: string;
  bio?: string;
  photoURL?: string;
  bannerURL?: string;
  followersCount: number;
  followingCount: number;
  videosCount: number;
  role: 'user' | 'creator' | 'moderator' | 'admin';
  status: 'active' | 'suspended';
  onboardingCompleted?: boolean;
  
  // PlayTube Extended Settings & Rewards Fields
  points?: number;
  dailyPointsDate?: string;
  dailyPointsEarned?: number;
  dailyMissionDate?: string;
  dailyMissionClaims?: string[];
  walletBalance?: number; // Used for shopping / website purchases
  mainBalance?: number;   // Balance available for withdraw (formerly withdrawable / earnings)
  bonusBalance?: number;
  isPro?: boolean;
  isVerified?: boolean;
  verified?: boolean;
  gender?: string;
  country?: string;
  detectedCountry?: string;
  detectedCountryCode?: string;
  detectedRegion?: string;
  detectedCity?: string;
  detectedTimezone?: string;
  locationUpdatedAt?: string;
  age?: string;
  paypalEmail?: string;
  upiId?: string;
  isMonetized?: boolean;
  monetizationStatus?: 'not_eligible' | 'eligible' | 'requested' | 'approved' | 'rejected';
  monetizationRequestedAt?: string;
  monetizationRequestId?: string;
  monetizationRejectionReason?: string;
  verificationStatus?: 'none' | 'pending' | 'approved' | 'rejected';
  verificationRequestedAt?: string;
  verificationRequestId?: string;
  lastPasswordChangedAt?: string;
  newsletter?: boolean;
  allowComments?: boolean;
  isOnline?: boolean;
  lastSeen?: string;
  lastClientPlatform?: 'android_apk' | 'pwa' | 'web';
  lastDeviceType?: 'android' | 'ios' | 'desktop';
  hasInstalledApp?: boolean;
  hasAndroidApk?: boolean;
  hasPwaInstalled?: boolean;
  appVersionName?: string;
  appVersionCode?: number;
  firstAppSeenAt?: string;
  lastAppSeenAt?: string;
  apkDownloadedAt?: string;

  socialLinks?: {
    instagram?: string;
    twitter?: string;
    youtube?: string;
    website?: string;
    telegram?: string;
  };
  createdAt: any; // Firestore Timestamp or Date string
  updatedAt: any;
}

export interface NewsletterCampaign {
  id: string;
  title: string;
  message: string;
  recipientCount: number;
  sentAt: string;
  sentBy?: string;
  senderName: string;
  targetMode?: 'all' | 'single';
  targetUserId?: string;
  targetUsername?: string;
  targetDisplayName?: string;
}

export interface VerificationRequest {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  userPhotoURL?: string;
  userEmail?: string;
  fullName: string;
  channelName: string;
  category: string;
  documentType: string;
  documentNumberOrLink: string;
  socialLinks?: string;
  reason: string;
  contactPhone?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  adminNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
  updatedAt: string;
}

export type MonetizationEligibilityPath = 'watch_hours_12m' | 'clips_views_90d';

export interface WatchTelemetryEntry {
  entryId: string;
  dateKey: string;
  creatorId: string;
  videoId: string;
  viewerKey: string;
  viewerUid?: string;
  isAuthenticated: boolean;
  videoDuration: number;
  rawSeconds: number;
  validSeconds: number;
  suspiciousSeconds: number;
  heartbeatCount: number;
  isSuspicious: boolean;
  suspicionReasons: string[];
  recordedAtMs: number;
  updatedAtMs: number;
}

export interface MonetizationEligibilitySummary {
  followersCount: number;
  followersMet: boolean;
  validWatchSeconds12m: number;
  validWatchHours12m: number;
  watchHoursMet: boolean;
  validClipsViews90d: number;
  clipsViewsMet: boolean;
  path1Met: boolean;
  path2Met: boolean;
  anyEligibilityPathMet: boolean;
  qualifiedPath?: MonetizationEligibilityPath;
  isAccountVerified: boolean;
  hasSeriousViolations: boolean;
  removedVideosCount: number;
  hasSuspiciousManipulation: boolean;
  commonCriteriaMet: boolean;
  canApply: boolean;
  adminAudit: {
    rawWatchSeconds12m: number;
    suspiciousWatchSeconds12m: number;
    flaggedAccountsCount: number;
    anomalyFlags: string[];
    uniqueWatchersCount: number;
    clips90dCount: number;
  };
}

export interface MonetizationRequest {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  userPhotoURL?: string;
  userEmail?: string;
  selectedPath: MonetizationEligibilityPath;
  followersSnapshot: number;
  validWatchHoursSnapshot: number;
  validClipsViewsSnapshot: number;
  isAccountVerifiedSnapshot: boolean;
  removedVideosSnapshot: number;
  confirmedOriginalContent: boolean;
  creatorNotes?: string;
  auditSummary?: {
    rawWatchSeconds12m: number;
    suspiciousWatchSeconds12m: number;
    flaggedAccountsCount: number;
    anomalyFlags: string[];
    uniqueWatchersCount: number;
    clips90dCount: number;
  };
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  adminNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
  updatedAt: string;
}

export interface PrivateUserInfo {
  email: string;
  theme: 'light' | 'dark' | 'system';
  language?: 'en' | 'hi';
  allowNotificationLikes?: boolean;
  allowNotificationComments?: boolean;
  allowNotificationFollowers?: boolean;
  allowNotificationUploads?: boolean;
  twoFactorEnabled?: boolean;
  socialIndiaDefaultSubbed?: boolean;
}

export interface Video {
  videoId: string;
  title: string;
  description: string;
  videoUrl: string;
  videoParts?: string[]; // Ordered Cloudinary URLs when >100MB video is split for Free Plan
  videoPartDurations?: number[]; // Duration in seconds of each part
  fallbackVideoUrl?: string; // Remote HTTPS fallback when an offline blob URL fails to decode
  fallbackVideoParts?: string[];
  fallbackVideoPartDurations?: number[];
  thumbnailUrl: string;
  duration: number; // in seconds
  fileSizeBytes?: number; // real uploaded media size in bytes
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorPhotoURL?: string;
  category: string;
  tags: string[];
  visibility: 'public' | 'unlisted' | 'private';
  commentsMode?: 'allow' | 'hold' | 'disabled';
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  isShort: boolean;
  status: 'published' | 'processing' | 'hidden' | 'removed';
  
  // Live Stream Broadcast properties
  isLive?: boolean;
  liveViewers?: number;
  
  // Sound Library Track metadata
  soundId?: string;
  soundTitle?: string;
  soundArtist?: string;
  soundCoverUrl?: string;
  soundAudioUrl?: string;

  // Monetization & Ad Revenue
  isMonetized?: boolean;
  estimatedEarnings?: number;

  // Paid Video Exclusive Access (In INR ₹)
  isPaid?: boolean;
  price?: number;
  paidSalesCount?: number;
  paidEarnings?: number;

  // Captions & Subtitles with timestamps (YouTube Studio Style)
  captions?: CaptionCue[];
  subtitleDone?: boolean;
  subtitleDoneAt?: string;

  createdAt: any;
  updatedAt: any;
}

export interface CaptionCue {
  id: string;
  start: number; // in seconds (e.g. 5.5)
  end: number;   // in seconds (e.g. 10.2)
  text: string;  // Subtitle text
}

export interface VideoPurchase {
  purchaseId: string;
  videoId: string;
  videoTitle: string;
  videoThumbnailUrl?: string;
  creatorId: string;
  creatorUsername: string;
  userId: string;
  username: string;
  userDisplayName?: string;
  amount: number;
  paidWith?: 'wallet' | 'bonus' | 'hybrid';
  createdAt: any;
}

export interface SoundTrack {
  soundId: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  category: string;
  duration: number; // in seconds
  usesCount?: number; // Calculated dynamically from real videos count
  isOriginalSound?: boolean;
  creatorUid?: string;
  createdAt?: any;
}

export interface Playlist {
  playlistId: string;
  title: string;
  description: string;
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorPhotoURL?: string;
  videoIds: string[];
  isPrivate: boolean;
  thumbnailUrl?: string;
  createdAt: any;
  updatedAt: any;
}

export interface AdCampaign {
  adId: string;
  sponsorName: string;
  sponsorLogo: string;
  headline: string;
  description: string;
  ctaText: string;
  ctaUrl: string;
  videoUrl?: string;
  bannerUrl?: string;
  duration: number; // e.g. 15s
  skipAfter: number; // e.g. 5s
  cpm: number; // CPM rate in INR or USD
  
  // Extended Ad Management Fields
  name?: string;
  title?: string;
  targetAudience?: string;
  pricingType?: 'click' | 'view';
  placement?: string;
  dailyLimit?: number;
  totalLimit?: number;
  spent?: number;
  impressions?: number;
  clicks?: number;
  results?: number;
  status?: 'active' | 'paused' | 'ended';
  creatorUid?: string;
  creatorUsername?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VideoAdsConfig {
  enabled: boolean;
  preRollEnabled: boolean;
  midRollEnabled: boolean;
  midRollIntervalSeconds: number;
  skipAfterSeconds: number;
  nativeOverlayDurationSeconds?: number;
  adNetworkMode: 'vast_first' | 'campaigns_only' | 'adsense_display';
  vastTagUrl: string;
  adsensePublisherId: string;
  adsenseBannerSlotId: string;
  creatorSharePercent: number;
  skipForGoPro: boolean;
  platformFallbackSponsor?: {
    enabled: boolean;
    sponsorName: string;
    headline: string;
    description: string;
    ctaText: string;
    ctaUrl: string;
    mediaUrl: string;
    mediaType: 'video' | 'image';
  };
  updatedAt?: string;
}

export interface PlayableVideoAd {
  id: string;
  source: 'vast' | 'campaign' | 'platform_sponsor';
  campaignId?: string;
  sponsorName: string;
  sponsorLogo?: string;
  headline: string;
  description?: string;
  ctaText: string;
  ctaUrl: string;
  mediaUrl: string;
  mediaType: 'video' | 'image';
  durationSeconds: number;
  skipAfterSeconds: number;
  impressionUrls?: string[];
  targetSocialVideoId?: string;
}

export interface Comment {
  commentId: string;
  videoId: string;
  uid: string;
  username: string;
  displayName: string;
  photoURL?: string;
  text: string;
  status?: 'published' | 'pending';
  likesCount: number;
  dislikesCount?: number;
  hasCreatorHeart?: boolean;
  heartedAt?: any;
  parentCommentId?: string; // For replies
  isPinned?: boolean; // Pinned by video creator
  pinnedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface Like {
  uid: string;
  videoId: string;
  createdAt: any;
}

export interface Subscription {
  subscriberId: string;
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorPhotoURL?: string;
  createdAt: any;
}

export interface Notification {
  notificationId: string;
  recipientId: string;
  actorId: string;
  actorUsername: string;
  actorDisplayName: string;
  actorPhotoURL?: string;
  type: 'like' | 'comment' | 'follow' | 'upload' | 'system';
  videoId?: string;
  videoTitle?: string;
  commentId?: string;
  title?: string;
  message: string;
  read: boolean;
  createdAt: any;
}

export interface HistoryItem {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  creatorUsername: string;
  creatorDisplayName: string;
  watchedAt: any;
  progressSeconds?: number;
}

export interface SavedVideo {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  creatorUsername: string;
  creatorDisplayName: string;
  savedAt: any;
}

export type ReportCategory = 
  | 'copyright' 
  | 'harassment' 
  | 'impersonation' 
  | 'illegal' 
  | 'privacy' 
  | 'spam' 
  | 'child_safety' 
  | 'misleading'
  | 'inappropriate'
  | 'sensitive_24h' 
  | 'other';

export type ModerationAction = 
  | 'no_violation' 
  | 'warning' 
  | 'content_removed' 
  | 'account_restricted' 
  | 'account_suspended';

export interface Report {
  reportId: string;
  reporterId: string;
  reporterUsername?: string;
  targetType: 'video' | 'comment' | 'creator' | 'post';
  targetId: string;
  targetTitle?: string;
  targetCreatorId?: string;
  targetCreatorUsername?: string;
  reason: ReportCategory;
  details?: string;
  isUrgent24h?: boolean; // IT Rules emergency 24-hr takedown request (intimate/impersonation/child safety)
  createdAt: any;
  status: 'pending' | 'reviewed' | 'resolved' | 'appealed';
  actionTaken?: ModerationAction;
  actionReason?: string;
  adminResponse?: string;
  actionTakenAt?: any;
  actionTakenBy?: string;
  appealStatus?: 'pending' | 'approved' | 'rejected';
  appealReason?: string;
}

export interface ContentAppeal {
  appealId: string;
  reportId: string;
  userId: string;
  username: string;
  targetType: 'video' | 'comment' | 'creator' | 'post';
  targetId: string;
  actionReceived: ModerationAction;
  appealReason: string;
  evidenceText?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminDecisionNotes?: string;
  decidedAt?: any;
  decidedBy?: string;
  createdAt: any;
}

export interface TrashItem {
  id: string; // trash doc id
  itemId: string; // original videoId or uid
  itemType: 'video' | 'short' | 'user';
  title: string;
  subtitle?: string; // username or category
  thumbnailUrl?: string;
  photoURL?: string;
  deletedAt: string; // ISO timestamp
  scheduledPurgeDate: string; // ISO timestamp (180 days after deletion)
  deletedBy: string; // UID or 'admin' / 'user'
  deletedByName?: string;
  status: 'trashed' | 'restored' | 'purged';
  details?: string;
  dataSnapshot: any; // Complete original document for 100% loss-free restore
}

export interface DownloadedVideo {
  videoId: string;
  title: string;
  description?: string;
  videoBlob: Blob;
  thumbnailBlob?: Blob;
  thumbnailUrl?: string;
  duration: number;
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorPhotoURL?: string;
  isShort: boolean;
  category?: string;
  sizeBytes: number;
  downloadedAt: string;
  videoUrl?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  groupId?: string;
  senderDisplayName?: string;
  text: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio';
  mediaDuration?: number;
  waveform?: number[];
  replyTo?: {
    messageId: string;
    senderId: string;
    text: string;
    mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio';
  };
  deliveryStatus?: 'uploading' | 'sending' | 'pending';
  uploadProgress?: number;
  clientTempId?: string;
  createdAt: any;
  editedAt?: string;
  read: boolean;
  reactions?: Record<string, string[]>;
}

export interface ChatSession {
  userId: string;
  displayName: string;
  username: string;
  photoURL?: string;
  description?: string;
  createdBy?: string;
  adminIds?: string[];
  isVerified?: boolean;
  isOnline?: boolean;
  lastSeen?: string;
  isGroup?: boolean;
  isPocket?: boolean;
  isOfficialCommunity?: boolean;
  adminOnlyMessaging?: boolean;
  participantIds?: string[];
  lastMessage?: string;
  lastMessageTime?: any;
  lastMessagePending?: boolean;
  unreadCount: number;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  userEmail?: string;
  userPhotoURL?: string;
  amount: number;
  upiId: string;
  accountHolderName?: string;
  phone?: string;
  status: 'pending' | 'completed' | 'rejected';
  adminNotes?: string;
  paidAt?: string;
  rejectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PostType = 'text' | 'image' | 'video' | 'poll';

export interface PollOption {
  id: string;
  text: string;
  votesCount: number;
}

export interface PostPoll {
  options: PollOption[];
  totalVotes: number;
  voters?: Record<string, string>; // uid -> optionId
}

export interface CommunityPost {
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorPhotoURL?: string;
  authorRole?: string;
  authorIsVerified?: boolean;
  content: string;
  postType: PostType;
  images?: string[];
  videoUrl?: string;
  videoThumbnailUrl?: string;
  linkUrl?: string;
  linkTitle?: string;
  sharedVideoId?: string;
  sharedMediaType?: 'video' | 'clip';
  originalCreatorUsername?: string;
  originalCreatorDisplayName?: string;
  poll?: PostPoll;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  sharesCount: number;
  isPinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  commentId: string;
  postId: string;
  uid: string;
  username: string;
  displayName: string;
  photoURL?: string;
  text: string;
  likesCount: number;
  createdAt: string;
}
