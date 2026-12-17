import { AdCampaign, PlayableVideoAd, User, Video, VideoAdsConfig } from '../types';
import { adService } from './adService';
import { adminService } from './adminService';
import { PUBLIC_ADS_DISABLED } from '../config/adsConfig';

const VIDEO_AD_MEDIA_EXT_REGEX = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;

const isDirectVideoUrl = (url?: string): boolean => {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be') || lower.includes('/watch/')) {
    return false;
  }
  return (
    VIDEO_AD_MEDIA_EXT_REGEX.test(lower) ||
    lower.includes('/video/upload/') ||
    (lower.includes('res.cloudinary.com') && !lower.includes('/image/upload/'))
  );
};

const extractSocialVideoId = (url?: string): string | undefined => {
  if (!url) return undefined;
  if (url.includes('/watch/')) {
    return url.split('/watch/')[1]?.split(/[?#]/)[0] || undefined;
  }
  if (url.startsWith('video_')) {
    return url;
  }
  return undefined;
};

const parseVastDurationSeconds = (raw?: string | null): number => {
  if (!raw) return 15;
  const parts = raw.trim().split(':').map((p) => Number(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return Math.max(5, Math.min(60, Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])));
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(5, Math.min(60, Math.round(parsed))) : 15;
};

const fireTrackingBeacons = (urls?: string[]) => {
  if (!urls || urls.length === 0) return;
  urls.forEach((rawUrl) => {
    const clean = (rawUrl || '').trim();
    if (!clean || !clean.startsWith('http')) return;
    try {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = clean;
    } catch {
      // Ignore pixel beacon failures
    }
  });
};

const fetchVastAd = async (vastTagUrl: string, skipAfterSeconds: number): Promise<PlayableVideoAd | null> => {
  const cleanUrl = vastTagUrl.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(cleanUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const xmlText = await res.text();
    if (!xmlText || !xmlText.includes('<VAST')) return null;

    const parser = new DOMParser();
    const xml = parser.parseFromString(xmlText, 'text/xml');
    const mediaFiles = Array.from(xml.querySelectorAll('MediaFile'));
    const mp4Media =
      mediaFiles.find((el) => (el.getAttribute('type') || '').toLowerCase().includes('mp4')) ||
      mediaFiles.find((el) => (el.getAttribute('type') || '').toLowerCase().includes('webm')) ||
      mediaFiles[0];

    const mediaUrl = mp4Media?.textContent?.trim();
    if (!mediaUrl || !mediaUrl.startsWith('http')) return null;

    const clickThrough =
      xml.querySelector('VideoClicks > ClickThrough')?.textContent?.trim() ||
      xml.querySelector('ClickThrough')?.textContent?.trim() ||
      '';
    const adTitle = xml.querySelector('AdTitle')?.textContent?.trim() || 'Sponsored';
    const advertiser = xml.querySelector('Advertiser')?.textContent?.trim() || adTitle;
    const durationRaw = xml.querySelector('Linear > Duration')?.textContent?.trim();
    const skipOffsetRaw = xml.querySelector('Linear')?.getAttribute('skipoffset');
    const impressionUrls = Array.from(xml.querySelectorAll('Impression'))
      .map((el) => el.textContent?.trim() || '')
      .filter(Boolean);

    return {
      id: `vast_${Date.now()}`,
      source: 'vast',
      sponsorName: advertiser,
      headline: adTitle,
      ctaText: 'Visit site',
      ctaUrl: clickThrough,
      mediaUrl,
      mediaType: 'video',
      durationSeconds: parseVastDurationSeconds(durationRaw),
      skipAfterSeconds: skipOffsetRaw ? Math.min(10, parseVastDurationSeconds(skipOffsetRaw)) : skipAfterSeconds,
      impressionUrls,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
};

const pickCampaignAd = (campaigns: AdCampaign[], skipAfterSeconds: number): PlayableVideoAd | null => {
  const playable = campaigns.filter((ad) => {
    if (ad.status && ad.status !== 'active') return false;
    if (ad.totalLimit && ad.spent && ad.spent >= ad.totalLimit) return false;
    return Boolean(ad.videoUrl || ad.bannerUrl);
  });
  if (playable.length === 0) return null;

  const videoCampaigns = playable.filter((ad) => isDirectVideoUrl(ad.videoUrl));
  const pool = videoCampaigns.length > 0 ? videoCampaigns : playable;
  const picked = pool[Math.floor(Math.random() * pool.length)];

  const directVid = isDirectVideoUrl(picked.videoUrl);
  const mediaUrl = directVid ? (picked.videoUrl || '') : (picked.bannerUrl || picked.videoUrl || '');
  if (!mediaUrl) return null;

  return {
    id: `camp_${picked.adId}`,
    source: 'campaign',
    campaignId: picked.adId,
    sponsorName: picked.sponsorName || picked.name || (picked.creatorUsername ? `@${picked.creatorUsername}` : 'Sponsored'),
    sponsorLogo: picked.sponsorLogo,
    headline: picked.headline || picked.title || picked.name || 'Sponsored Promotion',
    description: picked.description,
    ctaText: picked.ctaText || 'Learn More',
    ctaUrl: picked.ctaUrl || `#/ad-info/${picked.adId}`,
    mediaUrl,
    mediaType: directVid ? 'video' : 'image',
    durationSeconds: Math.max(5, Math.min(30, Number(picked.duration) || 15)),
    skipAfterSeconds: Math.max(3, Math.min(15, Number(picked.skipAfter) || skipAfterSeconds || 5)),
    targetSocialVideoId: extractSocialVideoId(picked.ctaUrl) || extractSocialVideoId(picked.videoUrl),
  };
};

export const videoAdEngine = {
  async getConfig(): Promise<VideoAdsConfig> {
    return adminService.getVideoAdsConfig();
  },

  async resolvePreRollAd(
    video: Video,
    viewerProfile?: User | null,
    existingCampaigns?: AdCampaign[]
  ): Promise<{ ad: PlayableVideoAd | null; config: VideoAdsConfig }> {
    const config = await adminService.getVideoAdsConfig();

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (PUBLIC_ADS_DISABLED || isOffline || !config.enabled || !config.preRollEnabled) {
      return { ad: null, config };
    }
    if (video.isLive) {
      return { ad: null, config };
    }
    if (config.skipForGoPro && viewerProfile?.isPro) {
      return { ad: null, config };
    }

    if (config.adNetworkMode === 'vast_first' && config.vastTagUrl?.trim()) {
      const vastAd = await fetchVastAd(config.vastTagUrl, config.skipAfterSeconds);
      if (vastAd) {
        return { ad: vastAd, config };
      }
    }

    const campaigns = existingCampaigns && existingCampaigns.length > 0
      ? existingCampaigns
      : await adService.getActiveAds(15);

    const campaignAd = pickCampaignAd(campaigns, config.skipAfterSeconds);
    if (campaignAd) {
      return { ad: campaignAd, config };
    }

    const fallback = config.platformFallbackSponsor;
    if (fallback?.enabled && fallback.mediaUrl?.trim()) {
      const isVid = fallback.mediaType === 'video' || isDirectVideoUrl(fallback.mediaUrl);
      return {
        ad: {
          id: `platform_sponsor_${video.videoId}`,
          source: 'platform_sponsor',
          sponsorName: fallback.sponsorName?.trim() || 'SocialIndia Sponsor',
          headline: fallback.headline?.trim() || 'Featured Partner',
          description: fallback.description?.trim() || '',
          ctaText: fallback.ctaText?.trim() || 'Learn More',
          ctaUrl: fallback.ctaUrl?.trim() || '',
          mediaUrl: fallback.mediaUrl.trim(),
          mediaType: isVid ? 'video' : 'image',
          durationSeconds: 15,
          skipAfterSeconds: config.skipAfterSeconds || 5,
        },
        config,
      };
    }

    return { ad: null, config };
  },

  async resolveMidRollAd(
    video: Video,
    viewerProfile?: User | null,
    existingCampaigns?: AdCampaign[]
  ): Promise<PlayableVideoAd | null> {
    if (PUBLIC_ADS_DISABLED) {
      return null;
    }
    const config = await adminService.getVideoAdsConfig();
    if (
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      !config.enabled ||
      !config.midRollEnabled ||
      video.isLive ||
      (config.skipForGoPro && viewerProfile?.isPro)
    ) {
      return null;
    }

    if (config.adNetworkMode === 'vast_first' && config.vastTagUrl?.trim()) {
      const vastAd = await fetchVastAd(config.vastTagUrl, config.skipAfterSeconds);
      if (vastAd) return vastAd;
    }

    const campaigns = existingCampaigns && existingCampaigns.length > 0
      ? existingCampaigns
      : await adService.getActiveAds(15);

    const campaignAd = pickCampaignAd(campaigns, config.skipAfterSeconds);
    if (campaignAd) return campaignAd;

    const fallback = config.platformFallbackSponsor;
    if (fallback?.enabled && fallback.mediaUrl?.trim()) {
      const isVid = fallback.mediaType === 'video' || isDirectVideoUrl(fallback.mediaUrl);
      return {
        id: `platform_midroll_${Date.now()}`,
        source: 'platform_sponsor',
        sponsorName: fallback.sponsorName?.trim() || 'SocialIndia Sponsor',
        headline: fallback.headline?.trim() || 'Featured Partner',
        description: fallback.description?.trim() || '',
        ctaText: fallback.ctaText?.trim() || 'Learn More',
        ctaUrl: fallback.ctaUrl?.trim() || '',
        mediaUrl: fallback.mediaUrl.trim(),
        mediaType: isVid ? 'video' : 'image',
        durationSeconds: 15,
        skipAfterSeconds: config.skipAfterSeconds || 5,
      };
    }

    return null;
  },

  recordAdStart(ad: PlayableVideoAd) {
    if (ad.source === 'campaign' && ad.campaignId) {
      adService.recordAdImpression(ad.campaignId).catch(() => {});
    }
    if (ad.impressionUrls && ad.impressionUrls.length > 0) {
      fireTrackingBeacons(ad.impressionUrls);
    }
  },

  recordAdClick(ad: PlayableVideoAd) {
    if (ad.source === 'campaign' && ad.campaignId) {
      adService.recordAdClick(ad.campaignId).catch(() => {});
    }
  },
};
