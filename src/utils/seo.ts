export const SITE_URL = 'https://socialindia.web.app';
export const SITE_NAME = 'SocialIndia';
export const DEFAULT_IMAGE = `${SITE_URL}/socialindia-logo.png`;

export const DEFAULT_TITLE = 'SocialIndia – India’s Own Social Media & Video Platform';
export const DEFAULT_DESCRIPTION =
  'SocialIndia is India’s own social media platform. Watch videos, explore Clips, discover creators, share photos and videos, and connect and chat with people.';

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath?: string;
  noIndex?: boolean;
}

export const ROUTE_SEO_META: Record<string, RouteSeoMeta> = {
  home: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    canonicalPath: '',
  },
  trending: {
    title: 'Trending Videos & Clips in India – SocialIndia',
    description:
      'Watch trending videos, viral Clips, music, entertainment, and top Indian creators across SocialIndia today.',
    canonicalPath: 'trending',
  },
  shorts: {
    title: 'Explore Clips & Short Videos – SocialIndia',
    description:
      'Explore fast, entertaining Clips and short videos on SocialIndia. Watch Indian creators, like, comment, and share moments across Bharat.',
    canonicalPath: 'clips',
  },
  clips: {
    title: 'Explore Clips & Short Videos – SocialIndia',
    description:
      'Explore fast, entertaining Clips and short videos on SocialIndia. Watch Indian creators, like, comment, and share moments across Bharat.',
    canonicalPath: 'clips',
  },
  community: {
    title: 'Explore – Posts, Photos & Polls – SocialIndia',
    description:
      'Explore photos, videos, updates, and polls on SocialIndia. Follow creators, join discussions, and connect with people across India.',
    canonicalPath: 'explore',
  },
  explore: {
    title: 'Explore – Posts, Photos & Polls – SocialIndia',
    description:
      'Explore photos, videos, updates, and polls on SocialIndia. Follow creators, join discussions, and connect with people across India.',
    canonicalPath: 'explore',
  },
  posts: {
    title: 'Explore – Posts, Photos & Polls – SocialIndia',
    description:
      'Explore photos, videos, updates, and polls on SocialIndia. Follow creators, join discussions, and connect with people across India.',
    canonicalPath: 'explore',
  },
  search: {
    title: 'Search Videos, Clips & Creators – SocialIndia',
    description:
      'Search videos, viral Clips, creator channels, community posts, and trending hashtags across India on SocialIndia.',
    canonicalPath: 'search',
  },
  studio: {
    title: 'Creator Studio – Upload & Grow on SocialIndia',
    description:
      'Upload videos and Clips, manage your channel, view analytics, and track monetization milestones in SocialIndia Creator Studio.',
    canonicalPath: 'studio',
  },
  about: {
    title: 'About SocialIndia – India’s Own Social Platform',
    description:
      'Learn about SocialIndia, built by Bharat for Indian creators and communities to watch videos, explore Clips, share photos, and connect.',
    canonicalPath: 'about',
  },
  help: {
    title: 'Help Center & Guides – SocialIndia',
    description:
      'Get help with your SocialIndia account, video and Clip uploads, community posts, Creator Studio, and monetization.',
    canonicalPath: 'help',
  },
  faq: {
    title: 'Frequently Asked Questions (FAQ) – SocialIndia',
    description:
      'Find answers about SocialIndia reward points, wallet balance, creator monetization, video uploads, and account safety.',
    canonicalPath: 'faq',
  },
  contact: {
    title: 'Contact Us – SocialIndia Support',
    description:
      'Contact SocialIndia for general support, creator questions, feedback, partnerships, and platform inquiries.',
    canonicalPath: 'contact',
  },
  grievance: {
    title: 'Grievance Redressal & Support – SocialIndia',
    description:
      'Submit a formal content, privacy, or safety grievance to the SocialIndia Grievance & Support Team and receive a tracking ID.',
    canonicalPath: 'grievance',
  },
  'delete-account': {
    title: 'Delete Account & Data – SocialIndia',
    description:
      'Request permanent deletion of your SocialIndia account, profile, uploaded videos, Clips, and associated data.',
    canonicalPath: 'delete-account',
  },
  'account-deletion': {
    title: 'Delete Account & Data – SocialIndia',
    description:
      'Request permanent deletion of your SocialIndia account, profile, uploaded videos, Clips, and associated data.',
    canonicalPath: 'delete-account',
  },
  downloads: {
    title: 'Download SocialIndia App – Android APK & PWA',
    description:
      'Download the SocialIndia Android app (APK) or install the fast PWA to watch videos, explore Clips, and chat on mobile.',
    canonicalPath: 'downloads',
  },
  'download-app': {
    title: 'Download SocialIndia App for Android (APK)',
    description:
      'Download the official SocialIndia Android APK. Watch videos, explore Clips, connect with creators, and chat across India.',
    canonicalPath: 'download-app',
  },
  'get-app': {
    title: 'Download SocialIndia App for Android (APK)',
    description:
      'Download the official SocialIndia Android APK. Watch videos, explore Clips, connect with creators, and chat across India.',
    canonicalPath: 'download-app',
  },
  apk: {
    title: 'Download SocialIndia App for Android (APK)',
    description:
      'Download the official SocialIndia Android APK. Watch videos, explore Clips, connect with creators, and chat across India.',
    canonicalPath: 'download-app',
  },
  app: {
    title: 'Download SocialIndia App for Android (APK)',
    description:
      'Download the official SocialIndia Android APK. Watch videos, explore Clips, connect with creators, and chat across India.',
    canonicalPath: 'download-app',
  },
  guidelines: {
    title: 'Community Guidelines & Safety – SocialIndia',
    description:
      'Read SocialIndia Community Guidelines on respectful conduct, copyright, originality, and keeping the platform safe for everyone.',
    canonicalPath: 'guidelines',
  },
  privacy: {
    title: 'Privacy Policy – SocialIndia',
    description:
      'Read the SocialIndia Privacy Policy to learn how account, video, community, and messaging data is processed and protected.',
    canonicalPath: 'privacy',
  },
  terms: {
    title: 'Terms of Service – SocialIndia',
    description:
      'Review the SocialIndia Terms of Service covering user content, creator responsibilities, prohibited conduct, and account rules.',
    canonicalPath: 'terms',
  },
  language: {
    title: 'Language Settings – SocialIndia',
    description: 'Choose your preferred display language across SocialIndia.',
    canonicalPath: 'language',
  },
  // Authenticated / Private routes
  admin: {
    title: 'Super Admin Workspace – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'admin',
    noIndex: true,
  },
  settings: {
    title: 'Account Settings – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'settings',
    noIndex: true,
  },
  history: {
    title: 'Watch History – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'history',
    noIndex: true,
  },
  saved: {
    title: 'Saved Videos – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'saved',
    noIndex: true,
  },
  liked: {
    title: 'Liked Videos – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'liked',
    noIndex: true,
  },
  'liked-videos': {
    title: 'Liked Videos – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'liked',
    noIndex: true,
  },
  playlists: {
    title: 'My Playlists – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'playlists',
    noIndex: true,
  },
  playlist: {
    title: 'Playlist – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'playlists',
    noIndex: true,
  },
  subscriptions: {
    title: 'Subscriptions – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'subscriptions',
    noIndex: true,
  },
  upload: {
    title: 'Upload Video or Clip – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'upload',
    noIndex: true,
  },
  feedback: {
    title: 'Send Feedback – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'feedback',
    noIndex: true,
  },
  chat: {
    title: 'Chat & Messages – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'chat',
    noIndex: true,
  },
  messages: {
    title: 'Chat & Messages – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'chat',
    noIndex: true,
  },
  notifications: {
    title: 'Notifications – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'notifications',
    noIndex: true,
  },
  notification: {
    title: 'Notifications – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'notifications',
    noIndex: true,
  },
  'profile-menu': {
    title: 'Account Menu – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'profile-menu',
    noIndex: true,
  },
  login: {
    title: 'Sign In – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'signin',
    noIndex: true,
  },
  signin: {
    title: 'Sign In – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'signin',
    noIndex: true,
  },
  signup: {
    title: 'Create Account – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'signup',
    noIndex: true,
  },
  register: {
    title: 'Create Account – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'register',
    noIndex: true,
  },
  'create-account': {
    title: 'Create Account – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'register',
    noIndex: true,
  },
  'forgot-password': {
    title: 'Reset Password – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'forgot-password',
    noIndex: true,
  },
  'reset-password': {
    title: 'Reset Password – SocialIndia',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: 'reset-password',
    noIndex: true,
  },
  // Removed routes (ensure crawlers receive noindex, nofollow after hydration)
  adinfo: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'adinfo',
    noIndex: true,
  },
  'ad-info': {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'ad-info',
    noIndex: true,
  },
  advertising: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'advertising',
    noIndex: true,
  },
  gopro: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'gopro',
    noIndex: true,
  },
  pro: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'pro',
    noIndex: true,
  },
  refund: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'refund',
    noIndex: true,
  },
  developers: {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    canonicalPath: 'developers',
    noIndex: true,
  },
};

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export interface SeoApplyOptions {
  title?: string;
  description?: string;
  canonicalUrl?: string;
  image?: string;
  imageAlt?: string;
  ogType?: string;
  noIndex?: boolean;
}

export function applySeoMetadata(opts: SeoApplyOptions) {
  if (typeof document === 'undefined') return;

  const title = opts.title || DEFAULT_TITLE;
  const description = opts.description || DEFAULT_DESCRIPTION;
  const canonicalUrl = opts.canonicalUrl || `${SITE_URL}/`;
  const image = opts.image || DEFAULT_IMAGE;
  const imageAlt = opts.imageAlt || title;
  const ogType = opts.ogType || 'website';
  const robotsValue = opts.noIndex ? 'noindex, nofollow' : 'index, follow';
  const googlebotValue = opts.noIndex
    ? 'noindex, nofollow'
    : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

  document.title = title;
  upsertCanonical(canonicalUrl);
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', robotsValue);
  upsertMeta('name', 'googlebot', googlebotValue);

  upsertMeta('property', 'og:type', ogType);
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', image);
  upsertMeta('property', 'og:image:secure_url', image);
  upsertMeta('property', 'og:image:alt', imageAlt);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', image);
  upsertMeta('name', 'twitter:image:alt', imageAlt);
}

export function truncateSeoDescription(raw: string | undefined | null, fallback = DEFAULT_DESCRIPTION): string {
  if (!raw) return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || /^watch on socialindia\.?$/i.test(cleaned)) return fallback;
  if (cleaned.length <= 158) return cleaned;
  return `${cleaned.slice(0, 155).trimEnd()}...`;
}
