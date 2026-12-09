import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query, 
  where, 
  deleteDoc, 
  updateDoc 
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SoundTrack, Video } from '../types';

const isPresetAiSound = (track?: Partial<SoundTrack> | null): boolean => {
  if (!track) return false;
  const id = String(track.soundId || '').trim();
  const audioUrl = String(track.audioUrl || '').toLowerCase();
  if (audioUrl.includes('soundhelix.com')) return true;
  if (/^sound_([1-9]|[12]\d|30)$/.test(id)) return true;
  return false;
};

export const DEFAULT_SOUNDS: SoundTrack[] = [];

export const soundService = {
  // Calculate REAL usages count dynamically from videos in Firestore
  async getRealUsesCount(soundId: string): Promise<number> {
    try {
      const q = query(
        collection(db, 'videos'),
        where('soundId', '==', soundId)
      );
      const snap = await getDocs(q);
      return snap.size;
    } catch (err) {
      console.warn('Failed to compute real sound usage:', err);
      return 0;
    }
  },

  // Get all sound tracks (combining admin library + user original sounds)
  async getSounds(category?: string): Promise<SoundTrack[]> {
    try {
      const snap = await getDocs(collection(db, 'sound_tracks'));
      let tracks: SoundTrack[] = [];

      if (!snap.empty) {
        snap.forEach((d) => {
          const item = d.data() as SoundTrack;
          if (!isPresetAiSound(item)) {
            tracks.push(item);
          }
        });
      }

      // Filter by category if specified with smart synonyms (Popular, Funny, Latest, Lo-Fi, etc.)
      if (category && category !== 'All') {
        const catLower = category.toLowerCase().trim();
        tracks = tracks.filter(t => {
          const tCat = (t.category || '').toLowerCase();
          if (catLower === 'popular') {
            return tCat.includes('popular') || tCat.includes('trending') || tCat.includes('viral');
          }
          if (catLower === 'funny') {
            return tCat.includes('funny') || tCat.includes('comedy') || tCat.includes('meme');
          }
          if (catLower === 'latest') {
            return tCat.includes('latest') || tCat.includes('new');
          }
          if (catLower === 'lo-fi' || catLower === 'lofi') {
            return tCat.includes('lo-fi') || tCat.includes('lofi') || tCat.includes('chill');
          }
          if (catLower === 'romantic') {
            return tCat.includes('romantic') || tCat.includes('acoustic');
          }
          return tCat.includes(catLower);
        });
      }

      // Compute REAL uses count for each sound dynamically!
      const videosSnap = await getDocs(collection(db, 'videos'));
      const soundCounts: Record<string, number> = {};
      
      videosSnap.forEach((vDoc) => {
        const v = vDoc.data() as Video;
        if (v.soundId) {
          soundCounts[v.soundId] = (soundCounts[v.soundId] || 0) + 1;
        }
      });

      tracks = tracks.map(tr => ({
        ...tr,
        usesCount: soundCounts[tr.soundId] || 0
      }));

      // Sort by real uses count descending
      return tracks.sort((a, b) => (b.usesCount || 0) - (a.usesCount || 0));

    } catch (err) {
      console.warn('Failed to fetch sound tracks from Firestore:', err);
      return [];
    }
  },

  // Get single sound by ID with real uses count & videos using it
  async getSoundWithVideos(soundId: string): Promise<{ sound: SoundTrack | null; videos: Video[] }> {
    try {
      let sound: SoundTrack | null = null;
      
      // Try fetching sound doc
      const sSnap = await getDoc(doc(db, 'sound_tracks', soundId));
      if (sSnap.exists()) {
        const data = sSnap.data() as SoundTrack;
        if (!isPresetAiSound(data)) {
          sound = data;
        }
      }

      // Fetch real videos using this sound ID
      const q = query(
        collection(db, 'videos'),
        where('soundId', '==', soundId)
      );
      const vSnap = await getDocs(q);
      const videos: Video[] = [];
      vSnap.forEach(d => videos.push(d.data() as Video));

      if (sound) {
        sound.usesCount = videos.length;
      }

      return { sound, videos };
    } catch (err) {
      console.error('Error fetching sound with videos:', err);
      return { sound: null, videos: [] };
    }
  },

  // Register an Original User Sound (e.g. "Original Sound - Username (Title)")
  async createOriginalSound(data: {
    soundId: string;
    title: string;
    artist: string;
    coverUrl: string;
    audioUrl: string;
    category?: string;
    duration?: number;
    creatorUid?: string;
  }): Promise<SoundTrack> {
    const soundTrack: SoundTrack = {
      soundId: data.soundId,
      title: data.title,
      artist: data.artist,
      coverUrl: data.coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80',
      audioUrl: data.audioUrl,
      category: data.category || 'Original Sound',
      duration: data.duration || 30,
      isOriginalSound: true,
      creatorUid: data.creatorUid || '',
      createdAt: new Date().toISOString()
    };

    try {
      await setDoc(doc(db, 'sound_tracks', data.soundId), soundTrack);
      return soundTrack;
    } catch (err) {
      console.warn('Failed to save original sound to library:', err);
      return soundTrack;
    }
  },

  // Admin: Add new song to sound library
  async addSoundTrack(soundData: Omit<SoundTrack, 'soundId'>): Promise<SoundTrack> {
    const soundId = 'sound_' + Math.random().toString(36).substring(2, 11);
    const newSound: SoundTrack = {
      soundId,
      title: soundData.title.trim(),
      artist: soundData.artist.trim(),
      coverUrl: soundData.coverUrl.trim() || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80',
      audioUrl: soundData.audioUrl.trim(),
      category: soundData.category || 'Trending Viral',
      duration: soundData.duration || 30,
      createdAt: new Date().toISOString()
    };

    try {
      await setDoc(doc(db, 'sound_tracks', soundId), newSound);
      return newSound;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `sound_tracks/${soundId}`);
      throw err;
    }
  },

  // Admin: Update existing sound track details
  async updateSoundTrack(soundId: string, data: Partial<SoundTrack>): Promise<void> {
    try {
      const docRef = doc(db, 'sound_tracks', soundId);
      await updateDoc(docRef, {
        ...data,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sound_tracks/${soundId}`);
      throw err;
    }
  },

  // Admin: Delete sound track
  async deleteSoundTrack(soundId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'sound_tracks', soundId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sound_tracks/${soundId}`);
      throw err;
    }
  },

  // Search sound tracks
  async searchSounds(queryStr: string): Promise<SoundTrack[]> {
    const q = queryStr.toLowerCase().trim();
    const all = await this.getSounds();
    if (!q) return all;
    return all.filter(s => 
      s.title.toLowerCase().includes(q) || 
      s.artist.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q)
    );
  }
};
