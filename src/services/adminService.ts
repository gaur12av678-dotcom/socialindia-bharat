import { collection, getDocs, onSnapshot, doc, getDoc, setDoc, updateDoc, deleteDoc, query, orderBy, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { User, Video, Report, VideoAdsConfig } from '../types';
import { userService } from './userService';
import { getCloudinaryConfig, setCloudinaryConfig } from './videoService';
import { trashService } from './trashService';
import { parseDateMs } from '../utils/videoUtils';

export const adminService = {
  // Get Global Storage / Cloudinary Configuration
  async getStorageConfig(): Promise<{ cloudName: string; uploadPreset: string; updatedAt?: string }> {
    try {
      const snap = await getDoc(doc(db, 'system_settings', 'cloudinary'));
      if (snap.exists()) {
        const data = snap.data();
        if (data?.cloudName || data?.uploadPreset) {
          const cfg = {
            cloudName: data.cloudName || '',
            uploadPreset: data.uploadPreset || '',
            updatedAt: data.updatedAt
          };
          setCloudinaryConfig(cfg.cloudName, cfg.uploadPreset);
          return cfg;
        }
      }
    } catch (err) {
      console.warn('Failed to load storage config from Firestore:', err);
    }
    const local = getCloudinaryConfig();
    return {
      cloudName: local.cloudName || '',
      uploadPreset: local.preset || ''
    };
  },

  // Save Global Storage / Cloudinary Configuration for all users
  async saveStorageConfig(cloudName: string, uploadPreset: string): Promise<void> {
    try {
      await setDoc(doc(db, 'system_settings', 'cloudinary'), {
        cloudName: cloudName.trim(),
        uploadPreset: uploadPreset.trim(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      
      setCloudinaryConfig(cloudName, uploadPreset);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'system_settings/cloudinary');
      throw err;
    }
  },

  // Fetch all users for administrative overview (sorted newest first)
  async getAllUsers(): Promise<User[]> {
    try {
      const snap = await getDocs(collection(db, 'users'));
      const usersList = snap.docs.map(d => {
        const data = d.data() as User;
        return {
          ...data,
          uid: data.uid || d.id,
        };
      });
      return usersList.sort((a, b) => {
        const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        const updatedDiff = parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
        if (updatedDiff !== 0) return updatedDiff;
        return (a.username || '').localeCompare(b.username || '');
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
      return [];
    }
  },

  // Real-time subscription to all users for live Online/Offline presence on Admin Dashboard
  subscribeAllUsers(
    callback: (users: User[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    return onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const usersList = snap.docs.map(d => {
          const data = d.data() as User;
          return {
            ...data,
            uid: data.uid || d.id,
          };
        });
        usersList.sort((a, b) => {
          const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
          if (createdDiff !== 0) return createdDiff;
          const updatedDiff = parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
          if (updatedDiff !== 0) return updatedDiff;
          return (a.username || '').localeCompare(b.username || '');
        });
        callback(usersList);
      },
      (err) => {
        console.warn('Real-time users subscription error:', err);
        if (onError) onError(err);
      }
    );
  },

  // Fetch all videos for administrative control
  async getAllVideos(): Promise<Video[]> {
    try {
      const snap = await getDocs(collection(db, 'videos'));
      return snap.docs.map(d => d.data() as Video);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'videos');
      return [];
    }
  },

  // Fetch all reports submitted by users
  async getAllReports(): Promise<Report[]> {
    try {
      const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as Report);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'reports');
      return [];
    }
  },

  // Update a report's resolution status
  async updateReportStatus(
    reportId: string,
    status: Report['status'],
    adminResponse?: string
  ): Promise<void> {
    try {
      await updateDoc(doc(db, 'reports', reportId), { 
        status,
        ...(adminResponse !== undefined ? { adminResponse: adminResponse.trim() } : {}),
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
      throw err;
    }
  },

  // Update user status (e.g., active, suspended)
  async updateUserStatus(uid: string, status: User['status']): Promise<void> {
    try {
      await updateDoc(doc(db, 'users', uid), { 
        status,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  },

  // Update user role (e.g., user, creator, moderator, admin)
  async updateUserRole(uid: string, role: User['role']): Promise<void> {
    try {
      await updateDoc(doc(db, 'users', uid), {
        role,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      throw err;
    }
  },

  // Update user verified blue tick status
  async updateUserVerification(uid: string, isVerified: boolean): Promise<void> {
    try {
      await updateDoc(doc(db, 'users', uid), {
        isVerified,
        verified: isVerified,
        verificationStatus: isVerified ? 'approved' : 'none',
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      throw err;
    }
  },

  // Update user Pro status
  async updateUserProStatus(uid: string, isPro: boolean): Promise<void> {
    try {
      await updateDoc(doc(db, 'users', uid), {
        isPro,
        isVerified: isPro,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      throw err;
    }
  },

  // Update video status (e.g., published, hidden, removed)
  async updateVideoStatus(videoId: string, status: Video['status']): Promise<void> {
    try {
      await updateDoc(doc(db, 'videos', videoId), { 
        status,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `videos/${videoId}`);
    }
  },

  // Directly edit video document in Firestore (views, likes, comments, shares, title, thumbnail, etc.)
  async updateVideoDetails(
    videoId: string, 
    data: {
      viewsCount?: number;
      likesCount?: number;
      commentsCount?: number;
      sharesCount?: number;
      title?: string;
      thumbnailUrl?: string;
      category?: string;
      visibility?: Video['visibility'];
      status?: Video['status'];
      isShort?: boolean;
      description?: string;
    }
  ): Promise<void> {
    try {
      const updates: any = {
        updatedAt: new Date().toISOString()
      };
      if (typeof data.viewsCount === 'number' && !isNaN(data.viewsCount)) {
        updates.viewsCount = Math.max(0, Math.floor(data.viewsCount));
      }
      if (typeof data.likesCount === 'number' && !isNaN(data.likesCount)) {
        updates.likesCount = Math.max(0, Math.floor(data.likesCount));
      }
      if (typeof data.commentsCount === 'number' && !isNaN(data.commentsCount)) {
        updates.commentsCount = Math.max(0, Math.floor(data.commentsCount));
      }
      if (typeof data.sharesCount === 'number' && !isNaN(data.sharesCount)) {
        updates.sharesCount = Math.max(0, Math.floor(data.sharesCount));
      }
      if (data.title !== undefined && data.title.trim() !== '') {
        updates.title = data.title.trim();
      }
      if (data.thumbnailUrl !== undefined && data.thumbnailUrl.trim() !== '') {
        updates.thumbnailUrl = data.thumbnailUrl.trim();
      }
      if (data.category !== undefined) {
        updates.category = data.category;
      }
      if (data.visibility !== undefined) {
        updates.visibility = data.visibility;
      }
      if (data.status !== undefined) {
        updates.status = data.status;
      }
      if (data.isShort !== undefined) {
        updates.isShort = Boolean(data.isShort);
      }
      if (data.description !== undefined) {
        updates.description = data.description;
      }

      await updateDoc(doc(db, 'videos', videoId), updates);

      // Invalidate client caches so the website reflects real Firestore changes instantly
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('si_cached_public_videos');
          localStorage.removeItem('si_cached_public_videos');
          sessionStorage.removeItem('si_cached_public_shorts');
          localStorage.removeItem('si_cached_public_shorts');
          window.dispatchEvent(new CustomEvent('socialindia:videos_updated', { detail: { videoId, updates } }));
        } catch (_) {}
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `videos/${videoId}`);
      throw err;
    }
  },

  // Delete a video (Safely archives to 180-Day Compliance Trash Vault before removal)
  async deleteVideo(videoId: string, creatorId?: string, adminUid?: string): Promise<void> {
    try {
      const videoSnap = await getDoc(doc(db, 'videos', videoId));
      if (videoSnap.exists()) {
        const videoData = videoSnap.data() as Video;
        await trashService.moveToTrash({
          itemId: videoId,
          itemType: videoData.isShort ? 'short' : 'video',
          title: videoData.title,
          subtitle: `@${videoData.creatorUsername} • ${videoData.category}`,
          thumbnailUrl: videoData.thumbnailUrl,
          deletedBy: adminUid || 'admin',
          deletedByName: 'Administrator',
          details: `Admin deleted video "${videoData.title}". Retained in 180-day compliance vault.`,
          dataSnapshot: videoData
        });
      }

      await deleteDoc(doc(db, 'videos', videoId));
      if (creatorId) {
        try {
          await userService.incrementVideoCount(creatorId, -1);
        } catch (e) {
          console.warn('Could not decrement video count:', e);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${videoId}`);
      throw err;
    }
  },

  // Delete / Archive a User (Safely archives to 180-Day Compliance Trash Vault)
  async deleteUser(uid: string, adminUid?: string): Promise<void> {
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const userData = userSnap.data() as User;
        await trashService.moveToTrash({
          itemId: uid,
          itemType: 'user',
          title: userData.displayName || userData.username,
          subtitle: `@${userData.username} • ${userData.role}`,
          photoURL: userData.photoURL,
          deletedBy: adminUid || 'admin',
          deletedByName: 'Administrator',
          details: `User account @${userData.username} archived to 180-day compliance vault.`,
          dataSnapshot: userData
        });
      }

      await deleteDoc(doc(db, 'users', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
      throw err;
    }
  },

  // Delete a report
  async deleteReport(reportId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'reports', reportId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reports/${reportId}`);
    }
  },

  // Get Site-wide Broadcast Announcement
  async getAnnouncement(): Promise<{ active: boolean; message: string; type: 'info' | 'alert' | 'success'; linkText?: string; linkUrl?: string }> {
    try {
      const snap = await getDoc(doc(db, 'system_settings', 'announcement'));
      if (snap.exists()) {
        return snap.data() as any;
      }
    } catch (err) {
      console.warn('Failed to load announcement:', err);
    }
    return {
      active: false,
      message: '',
      type: 'info'
    };
  },

  // Fetch all Ad Campaigns across the platform for admin overview
  async getAllAdCampaigns(): Promise<any[]> {
    try {
      const snap = await getDocs(collection(db, 'ad_campaigns'));
      return snap.docs.map(d => d.data());
    } catch (err) {
      console.warn('Failed to load ad campaigns:', err);
      return [];
    }
  },

  // Save Site-wide Broadcast Announcement
  async saveAnnouncement(announcement: { active: boolean; message: string; type: 'info' | 'alert' | 'success'; linkText?: string; linkUrl?: string }): Promise<void> {
    try {
      await setDoc(doc(db, 'system_settings', 'announcement'), {
        ...announcement,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'system_settings/announcement');
      throw err;
    }
  },

  // Get Monetization & Payout Configuration
  async getMonetizationConfig(): Promise<{ payPerView: string; goproPrice: string; payoutUpiVpa: string }> {
    try {
      const snap = await getDoc(doc(db, 'system_settings', 'monetization'));
      if (snap.exists()) {
        const d = snap.data();
        return {
          payPerView: d.payPerView || '0.50',
          goproPrice: d.goproPrice || '199.00',
          payoutUpiVpa: d.payoutUpiVpa || 'finance@socialindia.upi'
        };
      }
    } catch (err) {
      console.warn('Failed to load monetization config:', err);
    }
    return {
      payPerView: '0.50',
      goproPrice: '199.00',
      payoutUpiVpa: 'finance@socialindia.upi'
    };
  },

  // Save Monetization & Payout Configuration
  async saveMonetizationConfig(config: { payPerView: string; goproPrice: string; payoutUpiVpa: string }): Promise<void> {
    try {
      await setDoc(doc(db, 'system_settings', 'monetization'), {
        ...config,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'system_settings/monetization');
      throw err;
    }
  },

  // Default Platform Video Ads Config (YouTube-style Pre-Roll / Mid-Roll / VAST / AdSense)
  getDefaultVideoAdsConfig(): VideoAdsConfig {
    return {
      enabled: true,
      preRollEnabled: true,
      midRollEnabled: false,
      midRollIntervalSeconds: 300,
      skipAfterSeconds: 5,
      nativeOverlayDurationSeconds: 5,
      adNetworkMode: 'vast_first',
      vastTagUrl: '',
      adsensePublisherId: 'ca-pub-8758374442417722',
      adsenseBannerSlotId: '3854157394',
      creatorSharePercent: 55,
      skipForGoPro: true,
      platformFallbackSponsor: {
        enabled: false,
        sponsorName: 'SocialIndia Sponsor',
        headline: '',
        description: '',
        ctaText: 'Learn More',
        ctaUrl: '',
        mediaUrl: '',
        mediaType: 'video',
      },
    };
  },

  async getVideoAdsConfig(): Promise<VideoAdsConfig> {
    const defaults = this.getDefaultVideoAdsConfig();
    try {
      const snap = await getDoc(doc(db, 'adminSettings', 'video_ads'));
      if (snap.exists()) {
        const data = snap.data() as Partial<VideoAdsConfig>;
        const merged: VideoAdsConfig = {
          ...defaults,
          ...data,
          adsensePublisherId: (data.adsensePublisherId || '').trim() || defaults.adsensePublisherId,
          adsenseBannerSlotId: (data.adsenseBannerSlotId || '').trim() || defaults.adsenseBannerSlotId,
          platformFallbackSponsor: {
            ...defaults.platformFallbackSponsor!,
            ...(data.platformFallbackSponsor || {}),
          },
        };
        try {
          localStorage.setItem('si_video_ads_config_cache', JSON.stringify(merged));
        } catch {}
        return merged;
      }
    } catch (err) {
      console.warn('Failed to load video ads config from Firestore:', err);
      try {
        const cached = localStorage.getItem('si_video_ads_config_cache');
        if (cached) {
          return { ...defaults, ...JSON.parse(cached) };
        }
      } catch {}
    }
    return defaults;
  },

  async saveVideoAdsConfig(config: VideoAdsConfig): Promise<void> {
    try {
      const payload: VideoAdsConfig = {
        ...this.getDefaultVideoAdsConfig(),
        ...config,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'adminSettings', 'video_ads'), payload, { merge: true });
      try {
        localStorage.setItem('si_video_ads_config_cache', JSON.stringify(payload));
      } catch {}
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'adminSettings/video_ads');
      throw err;
    }
  }
};
