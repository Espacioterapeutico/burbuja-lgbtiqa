import { storageService } from './storageService';

export type StickerKind = 'image' | 'video';

export interface LocalSticker {
  id: string;
  kind: StickerKind;
  blob: Blob;
  hasAudio: boolean;
  trimStart?: number;
  trimEnd?: number;
  remoteUrl?: string;
  isFavorite: boolean;
  createdAt: number;
}

export interface StickerMessageMeta {
  id: string;
  kind: StickerKind;
  hasAudio: boolean;
  trimStart?: number;
  trimEnd?: number;
  remoteUrl: string;
}

const DB_NAME = 'burbuja_stickers_vault';
const DB_VERSION = 1;
const STORE_NAME = 'stickers';
const STICKER_PREFIX = '[BURBUJA_STICKER]';

function openStickerDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Caché en memoria de ObjectURLs para 0ms en renders repetidos
const memoryUrlCache = new Map<string, string>();

export const stickerService = {
  /**
   * Serializa metadatos de sticker en texto compatible con chat_messages sin tocar el esquema SQL
   */
  encodeStickerMessage(meta: StickerMessageMeta): string {
    return `${STICKER_PREFIX}${JSON.stringify(meta)}`;
  },

  /**
   * Detecta y decodifica un mensaje de sticker
   */
  parseStickerMessage(text?: string | null): StickerMessageMeta | null {
    if (!text || !text.startsWith(STICKER_PREFIX)) return null;
    try {
      const parsed = JSON.parse(text.slice(STICKER_PREFIX.length)) as StickerMessageMeta;
      if (parsed && parsed.id && parsed.remoteUrl) return parsed;
    } catch {}
    return null;
  },

  /**
   * Guarda o actualiza un sticker en IndexedDB (almacenamiento local del teléfono)
   */
  async saveStickerLocal(sticker: LocalSticker): Promise<void> {
    const db = await openStickerDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(sticker);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (!memoryUrlCache.has(sticker.id)) {
      memoryUrlCache.set(sticker.id, URL.createObjectURL(sticker.blob));
    }
  },

  /**
   * Obtiene un sticker desde IndexedDB por su ID
   */
  async getStickerById(id: string): Promise<LocalSticker | null> {
    try {
      const db = await openStickerDB();
      return await new Promise<LocalSticker | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve((req.result as LocalSticker) || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  },

  /**
   * Lista todos los stickers guardados en "Mis Stickers" (isFavorite = true)
   */
  async listFavoriteStickers(): Promise<(LocalSticker & { objectUrl: string })[]> {
    try {
      const db = await openStickerDB();
      const all = await new Promise<LocalSticker[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as LocalSticker[]) || []);
        req.onerror = () => reject(req.error);
      });

      return all
        .filter(s => s.isFavorite)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(s => {
          let url = memoryUrlCache.get(s.id);
          if (!url) {
            url = URL.createObjectURL(s.blob);
            memoryUrlCache.set(s.id, url);
          }
          return { ...s, objectUrl: url };
        });
    } catch {
      return [];
    }
  },

  /**
   * Elimina un sticker de "Mis Stickers"
   */
  async deleteSticker(id: string): Promise<void> {
    try {
      const db = await openStickerDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      const existingUrl = memoryUrlCache.get(id);
      if (existingUrl) {
        URL.revokeObjectURL(existingUrl);
        memoryUrlCache.delete(id);
      }
    } catch {}
  },

  /**
   * Asegura que el sticker tenga una URL de tránsito para enviarse al otro teléfono.
   * Si ya fue subido antes, reutiliza su remoteUrl sin volver a subir nada.
   */
  async ensureRemoteUrl(sticker: LocalSticker): Promise<string> {
    if (sticker.remoteUrl) return sticker.remoteUrl;

    const ext = sticker.kind === 'video'
      ? (sticker.blob.type.includes('mp4') ? 'mp4' : 'webm')
      : 'webp';
    const file = new File([sticker.blob], `${sticker.id}.${ext}`, {
      type: sticker.blob.type || (sticker.kind === 'video' ? 'video/webm' : 'image/webp')
    });

    const folder = sticker.kind === 'video' ? 'videos' : 'stories';
    const uploaded = await storageService.uploadMedia(file, folder);

    const updated: LocalSticker = { ...sticker, remoteUrl: uploaded.url };
    await this.saveStickerLocal(updated);
    return uploaded.url;
  },

  /**
   * Resuelve un sticker recibido por su ID:
   * 1. Si ya está en IndexedDB -> 0 ms, sin descargar de internet.
   * 2. Si es la primera vez -> descarga 1 sola vez, guarda en IndexedDB por ID y devuelve URL local.
   */
  async resolveStickerUrl(meta: StickerMessageMeta): Promise<{ url: string; isFavorite: boolean }> {
    const cachedUrl = memoryUrlCache.get(meta.id);
    const localRecord = await this.getStickerById(meta.id);

    if (localRecord) {
      const url = cachedUrl || URL.createObjectURL(localRecord.blob);
      memoryUrlCache.set(meta.id, url);
      return { url, isFavorite: !!localRecord.isFavorite };
    }

    // Primera vez que este teléfono ve este Sticker ID -> descargar y cachear en IndexedDB
    try {
      const resp = await fetch(meta.remoteUrl);
      if (resp.ok) {
        const blob = await resp.blob();
        const record: LocalSticker = {
          id: meta.id,
          kind: meta.kind,
          blob,
          hasAudio: meta.hasAudio,
          trimStart: meta.trimStart,
          trimEnd: meta.trimEnd,
          remoteUrl: meta.remoteUrl,
          isFavorite: false,
          createdAt: Date.now()
        };
        await this.saveStickerLocal(record);
        const url = memoryUrlCache.get(meta.id) || URL.createObjectURL(blob);
        memoryUrlCache.set(meta.id, url);
        return { url, isFavorite: false };
      }
    } catch (err) {
      console.warn('[stickerService] Fallback directo a remoteUrl:', err);
    }

    return { url: meta.remoteUrl, isFavorite: false };
  },

  /**
   * Guarda un sticker recibido en la bandeja de "Mis Stickers" (favorito local)
   */
  async saveReceivedAsFavorite(meta: StickerMessageMeta): Promise<boolean> {
    const existing = await this.getStickerById(meta.id);
    if (existing) {
      await this.saveStickerLocal({ ...existing, isFavorite: true });
      return true;
    }
    await this.resolveStickerUrl(meta);
    const loaded = await this.getStickerById(meta.id);
    if (loaded) {
      await this.saveStickerLocal({ ...loaded, isFavorite: true });
      return true;
    }
    return false;
  }
};
