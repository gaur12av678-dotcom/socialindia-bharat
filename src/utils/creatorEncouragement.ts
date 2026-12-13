import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { User } from '../types';
import { userService } from '../services/userService';
import { notificationService } from '../services/notificationService';
import { videoService } from '../services/videoService';

export const STANDARD_UPLOAD_POINTS = 20;
export const FIRST_VIDEO_BONUS_POINTS = 50;
export const FIRST_VIDEO_TOTAL_POINTS = STANDARD_UPLOAD_POINTS + FIRST_VIDEO_BONUS_POINTS;

export interface CreatorStarterIdea {
  id: string;
  labelEn: string;
  labelHi: string;
  hintEn: string;
  hintHi: string;
  mode: 'video' | 'short';
  category: string;
  titlePrefixEn: string;
  titlePrefixHi: string;
}

export interface CreatorUploadStatus {
  hasUploaded: boolean;
  verifiedCount: number | null;
}

export const CREATOR_STARTER_IDEAS: CreatorStarterIdea[] = [
  {
    id: 'intro-clip',
    labelEn: 'Intro Clip (30s)',
    labelHi: 'परिचय क्लिप (30s)',
    hintEn: 'Say hello & introduce yourself',
    hintHi: 'अपना छोटा परिचय दें',
    mode: 'short',
    category: 'People & Blogs',
    titlePrefixEn: 'Hi SocialIndia! Meet ',
    titlePrefixHi: 'नमस्ते SocialIndia! मिलिए ',
  },
  {
    id: 'local-spot',
    labelEn: 'City / Food Reel',
    labelHi: 'शहर / फ़ूड रील',
    hintEn: 'Show a favorite local place or dish',
    hintHi: 'अपने शहर की खास जगह या खाना दिखाएं',
    mode: 'short',
    category: 'Travel',
    titlePrefixEn: 'Exploring ',
    titlePrefixHi: 'देखिए आज की सैर: ',
  },
  {
    id: 'quick-tip',
    labelEn: 'Quick Tip / Tech',
    labelHi: 'आसान टिप / टेक',
    hintEn: 'Share 1 useful trick in 60 seconds',
    hintHi: '1 काम की ट्रिक साझा करें',
    mode: 'video',
    category: 'Education',
    titlePrefixEn: '3 Quick Tips for ',
    titlePrefixHi: '3 आसान टिप्स: ',
  },
  {
    id: 'talent-reel',
    labelEn: 'Comedy / Talent',
    labelHi: 'कॉमेडी / टैलेंट',
    hintEn: 'Music, art, cricket or funny skit',
    hintHi: 'संगीत, कला, क्रिकेट या मज़ेदार क्लिप',
    mode: 'short',
    category: 'Entertainment',
    titlePrefixEn: 'Watch till the end! ',
    titlePrefixHi: 'आखिर तक ज़रूर देखें! ',
  },
];

export function getFirstVideoDismissKey(uid: string): string {
  return `si_first_video_nudge_dismissed_${uid}`;
}

export function getHasUploadedMediaKey(uid: string): string {
  return `si_has_uploaded_media_${uid}`;
}

export function hasCreatorUploadedLocally(uid?: string | null): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    return (
      localStorage.getItem(getHasUploadedMediaKey(uid)) === '1' ||
      localStorage.getItem(`si_first_video_bonus_awarded_${uid}`) === '1'
    );
  } catch {
    return false;
  }
}

export function markCreatorHasUploaded(uid?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getHasUploadedMediaKey(uid), '1');
    localStorage.setItem(`si_welcome_creator_notif_${uid}`, '1');
  } catch {}
}

export function markOnboardingPending(uid?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`si_onboarding_done_${uid}`);
    localStorage.setItem(`si_needs_onboarding_${uid}`, '1');
  } catch {}
}

export function markOnboardingCompletedLocally(uid?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`si_needs_onboarding_${uid}`);
    localStorage.setItem(`si_onboarding_done_${uid}`, '1');
  } catch {}
}

export function needsUserOnboarding(profile?: Partial<User> | null): boolean {
  if (!profile?.uid) return false;
  if (profile.onboardingCompleted === true) return false;
  try {
    if (typeof window !== 'undefined') {
      if (localStorage.getItem(`si_onboarding_done_${profile.uid}`) === '1') {
        return false;
      }
      if (localStorage.getItem(`si_needs_onboarding_${profile.uid}`) === '1') {
        return true;
      }
    }
  } catch {}
  return profile.onboardingCompleted === false;
}

export function isFirstVideoWelcomeNotification(
  n: { type?: string; title?: string } | null | undefined
): boolean {
  if (!n || n.type !== 'system') return false;
  const titleLower = (n.title || '').toLowerCase();
  return (
    titleLower.includes('first video') ||
    titleLower.includes('starter points') ||
    (n.title || '').includes('पहला वीडियो') ||
    (n.title || '').includes('अपना पहला वीडियो')
  );
}

export function isFirstVideoNudgeDismissed(uid?: string | null): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(getFirstVideoDismissKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function dismissFirstVideoNudge(uid?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getFirstVideoDismissKey(uid), '1');
  } catch {}
}

const inFlightCreatorUploadChecks = new Map<string, Promise<CreatorUploadStatus>>();

export async function verifyCreatorUploadStatus(
  uid: string,
  username?: string,
  profileVideosCount?: number
): Promise<CreatorUploadStatus> {
  if (!uid) {
    return { hasUploaded: false, verifiedCount: null };
  }

  if ((profileVideosCount ?? 0) > 0) {
    markCreatorHasUploaded(uid);
    return { hasUploaded: true, verifiedCount: profileVideosCount ?? 1 };
  }

  if (hasCreatorUploadedLocally(uid)) {
    return { hasUploaded: true, verifiedCount: null };
  }

  try {
    const cachedCreatorVideos = videoService.getCachedVideos({
      creatorId: uid,
      creatorUsername: username,
    });
    if (cachedCreatorVideos.length > 0) {
      markCreatorHasUploaded(uid);
      return { hasUploaded: true, verifiedCount: cachedCreatorVideos.length };
    }
  } catch {}

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { hasUploaded: false, verifiedCount: null };
  }

  const existing = inFlightCreatorUploadChecks.get(uid);
  if (existing) {
    return existing;
  }

  const checkPromise = (async (): Promise<CreatorUploadStatus> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'videos'), where('creatorId', '==', uid), limit(100))
      );
      const docs = snap.docs.filter((d) => {
        const data = d.data() as { videoId?: string };
        return data?.videoId !== 'live_XGym1ByjKHw' && data?.videoId !== 'XGym1ByjKHw';
      });
      if (docs.length > 0) {
        markCreatorHasUploaded(uid);
        if ((profileVideosCount ?? 0) === 0) {
          userService.updateProfile(uid, { videosCount: docs.length }).catch(() => {});
        }
        return { hasUploaded: true, verifiedCount: docs.length };
      }

      if (username && username.trim()) {
        const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
        if (cleanUsername) {
          try {
            const byUsernameSnap = await getDocs(
              query(
                collection(db, 'videos'),
                where('creatorUsername', '==', cleanUsername),
                where('visibility', '==', 'public'),
                limit(25)
              )
            );
            const usernameDocs = byUsernameSnap.docs.filter((d) => {
              const data = d.data() as { videoId?: string };
              return data?.videoId !== 'live_XGym1ByjKHw' && data?.videoId !== 'XGym1ByjKHw';
            });
            if (usernameDocs.length > 0) {
              markCreatorHasUploaded(uid);
              if ((profileVideosCount ?? 0) === 0) {
                userService.updateProfile(uid, { videosCount: usernameDocs.length }).catch(() => {});
              }
              return { hasUploaded: true, verifiedCount: usernameDocs.length };
            }
          } catch {}
        }
      }

      return { hasUploaded: false, verifiedCount: 0 };
    } catch {
      return { hasUploaded: false, verifiedCount: null };
    } finally {
      inFlightCreatorUploadChecks.delete(uid);
    }
  })();

  inFlightCreatorUploadChecks.set(uid, checkPromise);
  return checkPromise;
}

export async function ensureFirstVideoWelcomeNotification(
  profile: User | null | undefined,
  isHindi: boolean
): Promise<void> {
  if (!profile?.uid || (profile.videosCount ?? 0) > 0 || hasCreatorUploadedLocally(profile.uid)) {
    return;
  }
  const key = `si_welcome_creator_notif_${profile.uid}`;
  try {
    if (typeof window !== 'undefined' && localStorage.getItem(key) === '1') {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    const uploadStatus = await verifyCreatorUploadStatus(
      profile.uid,
      profile.username,
      profile.videosCount
    );
    if (uploadStatus.hasUploaded || uploadStatus.verifiedCount === null || uploadStatus.verifiedCount > 0) {
      return;
    }

    const existingNotifications = await notificationService.getNotifications(profile.uid);
    if (existingNotifications.some((n) => isFirstVideoWelcomeNotification(n))) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(key, '1');
      }
      return;
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem(key, '1');
    }
    const title = isHindi
      ? 'अपना पहला वीडियो अपलोड करें (+70 पॉइंट्स पाएं)'
      : 'Post Your First Video (+70 Starter Points)';
    const message = isHindi
      ? 'SocialIndia पर आपका स्वागत है! अपना पहला वीडियो या क्लिप अपलोड करें और तुरंत +70 पॉइंट्स (+50 फर्स्ट क्रिएटर बोनस) पाएं।'
      : 'Welcome to SocialIndia! Upload your first video or Clip today to earn +70 Points (+50 First Creator Bonus) and launch your channel.';
    await notificationService.sendSystemNotification(profile.uid, title, message);
  } catch (err) {
    console.warn('Could not send first-video welcome notification:', err);
  }
}

export async function rewardVideoUploadPoints(params: {
  uid: string;
  currentVideosCount?: number;
  isShort?: boolean;
  videoId?: string;
  videoTitle?: string;
  isHindi?: boolean;
}): Promise<{ pointsAwarded: number; isFirstVideo: boolean }> {
  const { uid, currentVideosCount, isShort, videoTitle, isHindi } = params;
  if (!uid) return { pointsAwarded: 0, isFirstVideo: false };

  const bonusKey = `si_first_video_bonus_awarded_${uid}`;
  let alreadyAwardedLocal = false;
  try {
    if (typeof window !== 'undefined') {
      alreadyAwardedLocal = localStorage.getItem(bonusKey) === '1';
    }
  } catch {}

  const isFirstVideo = (currentVideosCount ?? 0) === 0 && !alreadyAwardedLocal;
  const pointsAwarded = isFirstVideo ? FIRST_VIDEO_TOTAL_POINTS : STANDARD_UPLOAD_POINTS;

  markCreatorHasUploaded(uid);

  if (isFirstVideo && typeof window !== 'undefined') {
    try {
      localStorage.setItem(bonusKey, '1');
    } catch {}
  }

  try {
    await userService.awardPoints(uid, pointsAwarded);
  } catch (err) {
    console.error('Could not award upload points:', err);
  }

  if (isFirstVideo) {
    const mediaLabelEn = isShort ? 'Clip' : 'video';
    const mediaLabelHi = isShort ? 'क्लिप' : 'वीडियो';
    const title = isHindi
      ? `🎉 पहले ${mediaLabelHi} की बधाई! +${pointsAwarded} पॉइंट्स मिले`
      : `🎉 Congrats on your 1st ${mediaLabelEn}! +${pointsAwarded} Points earned`;
    const message = isHindi
      ? `आपका पहला ${mediaLabelHi}${videoTitle ? ` ("${videoTitle}")` : ''} सोशलइंडिया पर लाइव हो गया है। आपको ${STANDARD_UPLOAD_POINTS} अपलोड पॉइंट्स + ${FIRST_VIDEO_BONUS_POINTS} फर्स्ट क्रिएटर बोनस मिले हैं!`
      : `Your first ${mediaLabelEn}${videoTitle ? ` ("${videoTitle}")` : ''} is now live on SocialIndia. You earned ${STANDARD_UPLOAD_POINTS} upload points + ${FIRST_VIDEO_BONUS_POINTS} First Creator Bonus!`;
    notificationService.sendSystemNotification(uid, title, message).catch((err) => {
      console.warn('Could not send first-video celebration notification:', err);
    });
  }

  return { pointsAwarded, isFirstVideo };
}
