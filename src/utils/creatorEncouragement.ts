import { User } from '../types';
import { userService } from '../services/userService';
import { notificationService } from '../services/notificationService';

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

export async function ensureFirstVideoWelcomeNotification(
  profile: User | null | undefined,
  isHindi: boolean
): Promise<void> {
  if (!profile?.uid || (profile.videosCount ?? 0) > 0) return;
  const key = `si_welcome_creator_notif_${profile.uid}`;
  try {
    if (typeof window !== 'undefined' && localStorage.getItem(key) === '1') {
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
