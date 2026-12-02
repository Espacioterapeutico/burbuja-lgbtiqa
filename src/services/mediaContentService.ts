import { supabase } from '../lib/supabase';
import type { CommunityPost, StoryItem } from '../types';

export interface MusicSearchResult {
  trackId: number;
  trackName: string;
  artistName: string;
  previewUrl: string;
  artworkUrl: string;
}

const POST_PREFIX = 'post_';
const STORY_PREFIX = 'story_24h_';
const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export const mediaContentService = {
  /**
   * Busca previews gratuitos de 30s usando la API pública de iTunes (sin API key)
   */
  async searchMusicPreviews(query: string): Promise<MusicSearchResult[]> {
    const clean = query.trim();
    if (!clean) return [];
    try {
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&media=music&entity=song&limit=8`
      );
      if (!res.ok) return [];
      const json = await res.json();
      return (json.results || [])
        .filter((r: any) => r.previewUrl)
        .map((r: any) => ({
          trackId: r.trackId,
          trackName: r.trackName,
          artistName: r.artistName,
          previewUrl: r.previewUrl,
          artworkUrl: r.artworkUrl60 || r.artworkUrl100 || ''
        }));
    } catch {
      return [];
    }
  },

  /**
   * Guarda una publicación de comunidad en Supabase (usando tabla chat_messages con prefijo post_)
   * y en caché local para respuesta instantánea.
   */
  async publishCommunityPost(post: CommunityPost): Promise<void> {
    const storageKey = `burbuja_posts_${post.communityId}`;
    try {
      const existing: CommunityPost[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      localStorage.setItem(storageKey, JSON.stringify([post, ...existing.filter(p => p.id !== post.id)]));
    } catch {}

    try {
      await supabase.from('chat_messages').insert([{
        id: post.id,
        community_id: `${POST_PREFIX}${post.communityId}`,
        sender_name: post.creatorName,
        sender_avatar: post.creatorAvatar || '/logo.svg',
        sender_pronouns: post.creatorPin,
        text: JSON.stringify(post),
        image_url: post.mediaUrl || post.videoUrl || null,
        audio_url: post.audioUrl || post.musicPreviewUrl || null,
        audio_duration_seconds: post.audioDurationSeconds || null
      }]);
    } catch (err) {
      console.warn('No se pudo guardar el post en Supabase:', err);
    }
  },

  /**
   * Carga publicaciones reales de una comunidad desde Supabase + caché local
   */
  async fetchCommunityPosts(communityId: string): Promise<CommunityPost[]> {
    const storageKey = `burbuja_posts_${communityId}`;
    let localPosts: CommunityPost[] = [];
    try {
      localPosts = JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch {}

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('community_id', `${POST_PREFIX}${communityId}`)
        .order('created_at', { ascending: false })
        .limit(60);

      if (!error && data && data.length > 0) {
        const parsed: CommunityPost[] = [];
        for (const row of data) {
          try {
            const p = JSON.parse(row.text) as CommunityPost;
            if (p && p.id) {
              parsed.push({
                ...p,
                createdAt: p.createdAt || row.created_at
              });
            }
          } catch {}
        }
        if (parsed.length > 0) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(parsed));
          } catch {}
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Error cargando posts de comunidad:', err);
    }

    return localPosts;
  },

  /**
   * Publica una Historia (24h) en Supabase y LocalStorage
   */
  async publishStory(ownerPin: string, ownerName: string, ownerAvatar: string, story: StoryItem): Promise<void> {
    const cleanPin = ownerPin.toUpperCase().trim();
    const fullStory: StoryItem = {
      ...story,
      createdAt: story.createdAt || new Date().toISOString()
    };

    try {
      await supabase.from('chat_messages').insert([{
        id: fullStory.id,
        community_id: `${STORY_PREFIX}${cleanPin}`,
        sender_name: ownerName,
        sender_avatar: ownerAvatar || '/logo.svg',
        sender_pronouns: cleanPin,
        text: JSON.stringify(fullStory),
        image_url: fullStory.mediaUrl || fullStory.videoUrl || null,
        audio_url: fullStory.audioUrl || fullStory.musicPreviewUrl || null,
        audio_duration_seconds: fullStory.audioDurationSeconds || null
      }]);
    } catch (err) {
      console.warn('No se pudo guardar historia en Supabase:', err);
    }
  },

  /**
   * Carga las historias activas (últimas 24h) de un conjunto de PINs
   */
  async fetchActiveStoriesByPins(pins: string[]): Promise<Record<string, StoryItem[]>> {
    const result: Record<string, StoryItem[]> = {};
    if (pins.length === 0) return result;

    const cleanPins = Array.from(new Set(pins.map(p => p.toUpperCase().trim()).filter(Boolean)));
    const communityIds = cleanPins.map(p => `${STORY_PREFIX}${p}`);
    const cutoff = Date.now() - STORY_TTL_MS;

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .in('community_id', communityIds)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && data) {
        for (const row of data) {
          const createdMs = row.created_at ? new Date(row.created_at).getTime() : Date.now();
          if (createdMs < cutoff) continue;

          const pin = (row.community_id || '').replace(STORY_PREFIX, '').toUpperCase().trim();
          try {
            const story = JSON.parse(row.text) as StoryItem;
            if (story && story.id) {
              if (!result[pin]) result[pin] = [];
              if (!result[pin].some(s => s.id === story.id)) {
                result[pin].push(story);
              }
            }
          } catch {}
        }
      }
    } catch (err) {
      console.warn('Error cargando historias 24h:', err);
    }

    return result;
  }
};
