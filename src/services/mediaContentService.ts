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
const POST_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días máximos por publicación en comunidad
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
   * y en caché local para respuesta instantánea. Duración máxima: 7 días.
   */
  async publishCommunityPost(post: CommunityPost): Promise<void> {
    const storageKey = `burbuja_posts_${post.communityId}`;
    const cutoff = Date.now() - POST_TTL_MS;
    const postWithDate: CommunityPost = {
      ...post,
      createdAt: post.createdAt || new Date().toISOString()
    };

    try {
      const existing: CommunityPost[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const fresh = existing.filter(
        p => p.id !== postWithDate.id && (!p.createdAt || new Date(p.createdAt).getTime() > cutoff)
      );
      localStorage.setItem(storageKey, JSON.stringify([postWithDate, ...fresh]));
    } catch {}

    try {
      await supabase.from('chat_messages').insert([{
        id: postWithDate.id,
        community_id: `${POST_PREFIX}${postWithDate.communityId}`,
        sender_name: postWithDate.creatorName,
        sender_avatar: postWithDate.creatorAvatar || '/logo.svg',
        sender_pronouns: postWithDate.creatorPin,
        text: JSON.stringify(postWithDate),
        image_url: postWithDate.mediaUrl || postWithDate.videoUrl || null,
        audio_url: postWithDate.audioUrl || postWithDate.musicPreviewUrl || null,
        audio_duration_seconds: postWithDate.audioDurationSeconds || null
      }]);
    } catch (err) {
      console.warn('No se pudo guardar el post en Supabase:', err);
    }
  },

  /**
   * Carga publicaciones activas (últimos 7 días) de una comunidad y purga automáticamente las vencidas
   */
  async fetchCommunityPosts(communityId: string): Promise<CommunityPost[]> {
    const storageKey = `burbuja_posts_${communityId}`;
    const cutoffMs = Date.now() - POST_TTL_MS;
    const cutoffIso = new Date(cutoffMs).toISOString();

    let localPosts: CommunityPost[] = [];
    try {
      const raw: CommunityPost[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      localPosts = raw.filter(p => !p.createdAt || new Date(p.createdAt).getTime() > cutoffMs);
      localStorage.setItem(storageKey, JSON.stringify(localPosts));
    } catch {}

    // Purga automática en segundo plano de publicaciones con más de 7 días para liberar memoria/BD
    supabase
      .from('chat_messages')
      .delete()
      .eq('community_id', `${POST_PREFIX}${communityId}`)
      .lt('created_at', cutoffIso)
      .then(() => {});

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('community_id', `${POST_PREFIX}${communityId}`)
        .gte('created_at', cutoffIso)
        .order('created_at', { ascending: false })
        .limit(60);

      if (!error && data) {
        const parsed: CommunityPost[] = [];
        for (const row of data) {
          try {
            const p = JSON.parse(row.text) as CommunityPost;
            if (p && p.id) {
              const createdAt = p.createdAt || row.created_at;
              if (!createdAt || new Date(createdAt).getTime() > cutoffMs) {
                parsed.push({
                  ...p,
                  createdAt
                });
              }
            }
          } catch {}
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(parsed));
        } catch {}
        return parsed;
      }
    } catch (err) {
      console.warn('Error cargando posts de comunidad:', err);
    }

    return localPosts;
  },

  /**
   * Elimina una publicación de comunidad de Supabase y LocalStorage
   */
  async deleteCommunityPost(postId: string, communityId: string): Promise<void> {
    if (!postId) return;
    const storageKey = `burbuja_posts_${communityId}`;
    try {
      const existing: CommunityPost[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      localStorage.setItem(storageKey, JSON.stringify(existing.filter(p => p.id !== postId)));
    } catch {}
    try {
      await supabase.from('chat_messages').delete().eq('id', postId);
    } catch (err) {
      console.warn('Error eliminando post de comunidad:', err);
    }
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
   * Elimina una Historia de Supabase inmediatamente
   */
  async deleteStory(storyId: string): Promise<void> {
    if (!storyId) return;
    try {
      await supabase.from('chat_messages').delete().eq('id', storyId);
    } catch (err) {
      console.warn('Error eliminando historia de Supabase:', err);
    }
  },

  /**
   * Carga las historias activas (últimas 24h) de un conjunto de PINs y purga automáticamente las vencidas
   */
  async fetchActiveStoriesByPins(pins: string[]): Promise<Record<string, StoryItem[]>> {
    const result: Record<string, StoryItem[]> = {};
    if (pins.length === 0) return result;

    const cleanPins = Array.from(new Set(pins.map(p => p.toUpperCase().trim()).filter(Boolean)));
    const communityIds = cleanPins.map(p => `${STORY_PREFIX}${p}`);
    const cutoff = Date.now() - STORY_TTL_MS;
    const cutoffIso = new Date(cutoff).toISOString();

    // Purga automática en segundo plano de historias vencidas (>24h) para liberar BD
    supabase
      .from('chat_messages')
      .delete()
      .in('community_id', communityIds)
      .lt('created_at', cutoffIso)
      .then(() => {});

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .in('community_id', communityIds)
        .gte('created_at', cutoffIso)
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
                result[pin].push({
                  ...story,
                  createdAt: story.createdAt || row.created_at
                });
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
