import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  updateDoc, 
  deleteDoc, 
  arrayUnion, 
  arrayRemove 
} from 'firebase/firestore';
import { db } from '../firebase';
import { Playlist, Video } from '../types';
import { videoService } from './videoService';

const inFlightUserPlaylists = new Map<string, Promise<Playlist[]>>();

function emitPlaylistChanged(playlistId: string, playlist?: Playlist | null, deleted = false): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent('socialindia:playlist_changed', {
        detail: { playlistId, playlist: playlist || null, deleted }
      })
    );
  } catch {}
}

function updatePlaylistInUserListsCache(playlist: Playlist): void {
  if (typeof window === 'undefined' || !playlist?.playlistId) return;
  try {
    if (playlist.creatorId) {
      const key = `socialindia_playlists_${playlist.creatorId}`;
      const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
      const idx = list.findIndex(p => p.playlistId === playlist.playlistId);
      if (idx !== -1) {
        list[idx] = playlist;
      } else {
        list.unshift(playlist);
      }
      localStorage.setItem(key, JSON.stringify(list));
      return;
    }

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('socialindia_playlists_')) {
        const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
        const idx = list.findIndex(p => p.playlistId === playlist.playlistId);
        if (idx !== -1) {
          list[idx] = playlist;
          localStorage.setItem(key, JSON.stringify(list));
          break;
        }
      }
    }
  } catch {}
}

function pickCanonicalSavedPlaylist(list: Playlist[]): Playlist | undefined {
  const savedMatches = list.filter(p => (p.title || '').trim().toLowerCase() === 'saved videos');
  if (savedMatches.length === 0) return undefined;
  return [...savedMatches].sort((a, b) => {
    const aCount = Array.isArray(a.videoIds) ? a.videoIds.length : 0;
    const bCount = Array.isArray(b.videoIds) ? b.videoIds.length : 0;
    if (aCount !== bCount) return bCount - aCount;
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
  })[0];
}

function deduplicateDefaultSavedPlaylists(list: Playlist[]): Playlist[] {
  const savedMatches = list.filter(p => (p.title || '').trim().toLowerCase() === 'saved videos');
  if (savedMatches.length <= 1) return list;
  const canonical = pickCanonicalSavedPlaylist(savedMatches);
  if (!canonical) return list;

  return list.filter(p => {
    if ((p.title || '').trim().toLowerCase() !== 'saved videos') return true;
    if (p.playlistId === canonical.playlistId) return true;
    // Hide empty auto-created duplicate "Saved Videos" playlists so user sees their real one cleanly
    const isEmptyAutoDuplicate =
      (!p.videoIds || p.videoIds.length === 0) &&
      (p.description || '').trim().toLowerCase() === 'your default private saved videos playlist';
    return !isEmptyAutoDuplicate;
  });
}

export const playlistService = {
  generateId(): string {
    return 'pl_' + Math.random().toString(36).substring(2, 11);
  },

  // Instant synchronous cache retrieval for 0ms initial render
  getCachedPlaylist(playlistId: string): Playlist | null {
    if (typeof window === 'undefined' || !playlistId) return null;
    try {
      const direct = localStorage.getItem(`si_playlist_${playlistId}`);
      if (direct) {
        return JSON.parse(direct);
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const match = list.find(p => p.playlistId === playlistId);
          if (match) return match;
        }
      }
    } catch {}
    return null;
  },

  // Cache playlist item synchronously across both per-playlist and user-list keys
  cachePlaylist(playlist: Playlist): void {
    if (typeof window === 'undefined' || !playlist?.playlistId) return;
    try {
      localStorage.setItem(`si_playlist_${playlist.playlistId}`, JSON.stringify(playlist));
      updatePlaylistInUserListsCache(playlist);
    } catch {}
  },

  // Create a new playlist
  async createPlaylist(data: {
    title: string;
    description?: string;
    creatorId: string;
    creatorUsername: string;
    creatorDisplayName: string;
    creatorPhotoURL?: string;
    isPrivate?: boolean;
    initialVideoId?: string;
    thumbnailUrl?: string;
  }): Promise<Playlist> {
    const playlistId = this.generateId();
    const now = new Date().toISOString();

    const newPlaylist: Playlist = {
      playlistId,
      title: data.title.trim(),
      description: data.description?.trim() || '',
      creatorId: data.creatorId,
      creatorUsername: data.creatorUsername,
      creatorDisplayName: data.creatorDisplayName,
      creatorPhotoURL: data.creatorPhotoURL || '',
      videoIds: data.initialVideoId ? [data.initialVideoId] : [],
      isPrivate: !!data.isPrivate,
      thumbnailUrl: data.thumbnailUrl || '',
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(doc(db, 'playlists', playlistId), newPlaylist);
    this.cachePlaylist(newPlaylist);
    emitPlaylistChanged(playlistId, newPlaylist);

    return newPlaylist;
  },

  // Synchronous 0ms retrieval of cached user playlists
  getCachedUserPlaylists(creatorId: string): Playlist[] {
    if (typeof window === 'undefined' || !creatorId) return [];
    try {
      const raw = localStorage.getItem(`socialindia_playlists_${creatorId}`);
      if (raw) {
        const list = JSON.parse(raw) as Playlist[];
        if (Array.isArray(list)) {
          return deduplicateDefaultSavedPlaylists(list).sort(
            (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
          );
        }
      }
    } catch {}
    return [];
  },

  // Get user playlists (automatically creates default "Saved Videos" playlist if missing, deduplicated in-flight)
  async getUserPlaylists(creatorId: string, creatorUsername?: string, creatorDisplayName?: string): Promise<Playlist[]> {
    if (!creatorId) return [];

    const existingPromise = inFlightUserPlaylists.get(creatorId);
    if (existingPromise) {
      return existingPromise;
    }

    const cacheKey = `socialindia_playlists_${creatorId}`;
    const getLocalFallback = (): Playlist[] => {
      try {
        const raw = localStorage.getItem(cacheKey);
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    };

    const loadPromise = (async (): Promise<Playlist[]> => {
      try {
        const q = query(
          collection(db, 'playlists'),
          where('creatorId', '==', creatorId)
        );
        const snap = await getDocs(q);
        const list: Playlist[] = [];
        snap.forEach((d) => {
          const data = d.data() as Playlist;
          if (data) {
            list.push({
              ...data,
              playlistId: data.playlistId || d.id,
              videoIds: Array.isArray(data.videoIds) ? data.videoIds : [],
            });
          }
        });

        // Check if default "Saved Videos" playlist exists
        const hasSavedPlaylist = list.some(p => (p.title || '').trim().toLowerCase() === 'saved videos');

        if (!hasSavedPlaylist && creatorId) {
          try {
            const defaultPlaylist = await this.createPlaylist({
              title: 'Saved Videos',
              description: 'Your default private saved videos playlist',
              creatorId,
              creatorUsername: creatorUsername || 'user',
              creatorDisplayName: creatorDisplayName || 'User',
              isPrivate: true
            });
            list.unshift(defaultPlaylist);
          } catch (e) {
            console.warn('Could not auto-create Saved Videos playlist:', e);
          }
        }

        const cleanedList = deduplicateDefaultSavedPlaylists(list);

        // Sync individual and list caches
        try {
          cleanedList.forEach(p => {
            if (p?.playlistId) {
              localStorage.setItem(`si_playlist_${p.playlistId}`, JSON.stringify(p));
            }
          });
          localStorage.setItem(cacheKey, JSON.stringify(cleanedList));
        } catch {}

        // Sort by updatedAt descending
        return cleanedList.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
      } catch (err) {
        console.warn('Could not fetch playlists from Firestore, falling back to local cache:', err);
        const fallbackList = deduplicateDefaultSavedPlaylists(getLocalFallback());
        return fallbackList.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
      } finally {
        inFlightUserPlaylists.delete(creatorId);
      }
    })();

    inFlightUserPlaylists.set(creatorId, loadPromise);
    return loadPromise;
  },

  // Get single playlist by ID (supports forceRefresh to avoid stale localStorage reads)
  async getPlaylistById(playlistId: string, forceRefresh = false): Promise<Playlist | null> {
    if (!playlistId) return null;
    const cached = this.getCachedPlaylist(playlistId);

    if (cached && !forceRefresh) {
      // Revalidate in background without blocking caller
      getDoc(doc(db, 'playlists', playlistId)).then(snap => {
        if (snap.exists()) {
          const raw = snap.data() as Playlist;
          const fresh: Playlist = {
            ...raw,
            playlistId: raw.playlistId || snap.id,
            videoIds: Array.isArray(raw.videoIds) ? raw.videoIds : [],
          };
          this.cachePlaylist(fresh);
        }
      }).catch(console.warn);
      return cached;
    }

    try {
      const snap = await getDoc(doc(db, 'playlists', playlistId));
      if (snap.exists()) {
        const raw = snap.data() as Playlist;
        const pData: Playlist = {
          ...raw,
          playlistId: raw.playlistId || snap.id,
          videoIds: Array.isArray(raw.videoIds) ? raw.videoIds : [],
        };
        this.cachePlaylist(pData);
        return pData;
      }
    } catch (err) {
      console.warn(`Could not fetch playlist ${playlistId} from Firestore:`, err);
    }

    if (cached) return cached;

    // Fallback: search localStorage
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const match = list.find(p => p.playlistId === playlistId);
          if (match) {
            this.cachePlaylist(match);
            return match;
          }
        }
      }
    } catch {}

    return null;
  },

  // Add video to playlist
  async addVideoToPlaylist(playlistId: string, videoId: string, thumbnailUrl?: string): Promise<void> {
    if (!playlistId || !videoId) return;
    const docRef = doc(db, 'playlists', playlistId);
    const now = new Date().toISOString();
    const cachedBefore = this.getCachedPlaylist(playlistId);
    const nextThumb = thumbnailUrl || cachedBefore?.thumbnailUrl || '';

    const updates = {
      videoIds: arrayUnion(videoId),
      updatedAt: now,
      ...(nextThumb && !cachedBefore?.thumbnailUrl ? { thumbnailUrl: nextThumb } : (thumbnailUrl ? { thumbnailUrl } : {}))
    };

    try {
      await updateDoc(docRef, updates);
    } catch (err: any) {
      if (err?.code === 'not-found' && cachedBefore) {
        const mergedIds = Array.from(new Set([...(cachedBefore.videoIds || []), videoId]));
        await setDoc(docRef, {
          ...cachedBefore,
          playlistId,
          videoIds: mergedIds,
          thumbnailUrl: nextThumb,
          updatedAt: now,
        }, { merge: true });
      } else {
        throw err;
      }
    }

    // Update local cache & notify subscribers
    let updatedPlaylist: Playlist | null = null;
    try {
      const cached = this.getCachedPlaylist(playlistId);
      if (cached) {
        const cIds = Array.isArray(cached.videoIds) ? cached.videoIds : [];
        if (!cIds.includes(videoId)) cached.videoIds = [...cIds, videoId];
        if (thumbnailUrl) cached.thumbnailUrl = thumbnailUrl;
        cached.updatedAt = now;
        this.cachePlaylist(cached);
        updatedPlaylist = cached;
      }

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const idx = list.findIndex(p => p.playlistId === playlistId);
          if (idx !== -1) {
            const currentIds = Array.isArray(list[idx].videoIds) ? list[idx].videoIds : [];
            if (!currentIds.includes(videoId)) {
              list[idx].videoIds = [...currentIds, videoId];
            }
            if (thumbnailUrl) list[idx].thumbnailUrl = thumbnailUrl;
            list[idx].updatedAt = now;
            localStorage.setItem(key, JSON.stringify(list));
            if (!updatedPlaylist) updatedPlaylist = list[idx];
            break;
          }
        }
      }
    } catch {}

    emitPlaylistChanged(playlistId, updatedPlaylist);
  },

  // Remove video from playlist
  async removeVideoFromPlaylist(playlistId: string, videoId: string): Promise<void> {
    if (!playlistId || !videoId) return;
    const docRef = doc(db, 'playlists', playlistId);
    const now = new Date().toISOString();
    await updateDoc(docRef, {
      videoIds: arrayRemove(videoId),
      updatedAt: now
    });

    // Update local cache & notify subscribers
    let updatedPlaylist: Playlist | null = null;
    try {
      const cached = this.getCachedPlaylist(playlistId);
      if (cached) {
        cached.videoIds = (cached.videoIds || []).filter(id => id !== videoId);
        cached.updatedAt = now;
        this.cachePlaylist(cached);
        updatedPlaylist = cached;
      }

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const idx = list.findIndex(p => p.playlistId === playlistId);
          if (idx !== -1) {
            list[idx].videoIds = (list[idx].videoIds || []).filter(id => id !== videoId);
            list[idx].updatedAt = now;
            localStorage.setItem(key, JSON.stringify(list));
            if (!updatedPlaylist) updatedPlaylist = list[idx];
            break;
          }
        }
      }
    } catch {}

    emitPlaylistChanged(playlistId, updatedPlaylist);
  },

  // Keep user's default private "Saved Videos" playlist synced with Watch Later / Save button
  async syncVideoInSavedPlaylist(
    creatorId: string,
    video: Pick<Video, 'videoId'> & Partial<Pick<Video, 'thumbnailUrl'>>,
    shouldBeSaved: boolean,
    creatorUsername?: string,
    creatorDisplayName?: string
  ): Promise<void> {
    if (!creatorId || !video?.videoId) return;
    try {
      const playlists = await this.getUserPlaylists(creatorId, creatorUsername, creatorDisplayName);
      const savedPlaylists = playlists.filter(
        p => (p.title || '').trim().toLowerCase() === 'saved videos'
      );
      if (savedPlaylists.length === 0) return;

      if (shouldBeSaved) {
        const target = pickCanonicalSavedPlaylist(savedPlaylists) || savedPlaylists[0];
        if (target && !(target.videoIds || []).includes(video.videoId)) {
          await this.addVideoToPlaylist(target.playlistId, video.videoId, video.thumbnailUrl);
        }
      } else {
        await Promise.all(
          savedPlaylists
            .filter(p => (p.videoIds || []).includes(video.videoId))
            .map(p => this.removeVideoFromPlaylist(p.playlistId, video.videoId))
        );
      }
    } catch (err) {
      console.warn('Could not sync Saved Videos playlist:', err);
    }
  },

  // Update playlist metadata (title, description, isPrivate)
  async updatePlaylist(playlistId: string, updates: { title?: string; description?: string; isPrivate?: boolean }): Promise<void> {
    const docRef = doc(db, 'playlists', playlistId);
    const now = new Date().toISOString();
    try {
      await updateDoc(docRef, { ...updates, updatedAt: now });
    } catch (err) {
      console.warn(`Firestore updateDoc failed for playlist ${playlistId}:`, err);
    }

    let updatedPlaylist: Playlist | null = null;
    try {
      const cached = this.getCachedPlaylist(playlistId);
      if (cached) {
        Object.assign(cached, updates, { updatedAt: now });
        this.cachePlaylist(cached);
        updatedPlaylist = cached;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const idx = list.findIndex(p => p.playlistId === playlistId);
          if (idx !== -1) {
            Object.assign(list[idx], updates, { updatedAt: now });
            localStorage.setItem(key, JSON.stringify(list));
            if (!updatedPlaylist) updatedPlaylist = list[idx];
            break;
          }
        }
      }
    } catch {}

    emitPlaylistChanged(playlistId, updatedPlaylist);
  },

  // Delete a playlist
  async deletePlaylist(playlistId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'playlists', playlistId));
    } catch (err) {
      console.warn(`Firestore deleteDoc failed for playlist ${playlistId}:`, err);
    }

    // Remove from local cache
    try {
      localStorage.removeItem(`si_playlist_${playlistId}`);
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('socialindia_playlists_')) {
          const list: Playlist[] = JSON.parse(localStorage.getItem(key) || '[]');
          const filtered = list.filter(p => p.playlistId !== playlistId);
          if (filtered.length !== list.length) {
            localStorage.setItem(key, JSON.stringify(filtered));
            break;
          }
        }
      }
    } catch {}

    emitPlaylistChanged(playlistId, null, true);
  },

  // Fetch playlist along with populated video objects (fresh playlist check + parallel video fetch)
  async getPlaylistWithVideos(
    playlistId: string,
    forceRefresh = true
  ): Promise<{ playlist: Playlist | null; videos: Video[] }> {
    const playlist = await this.getPlaylistById(playlistId, forceRefresh);
    if (!playlist || !playlist.videoIds || playlist.videoIds.length === 0) {
      return { playlist, videos: [] };
    }

    const uniqueIds: string[] = Array.from(
      new Set(playlist.videoIds.filter((id): id is string => typeof id === 'string' && Boolean(id)))
    );

    // PARALLEL PROMISE RESOLUTION with instant cache check: 0ms for cached, parallel for network
    const videoPromises = uniqueIds.map(async (vidId) => {
      const cached = videoService.getCachedVideo(vidId);
      if (cached) return cached;
      try {
        return await videoService.getVideo(vidId);
      } catch (err) {
        console.warn(`Could not load playlist video ${vidId}:`, err);
        return null;
      }
    });

    const results = await Promise.all(videoPromises);
    const videos: Video[] = results.filter((v): v is Video => v !== null && v !== undefined);

    return { playlist, videos };
  }
};
