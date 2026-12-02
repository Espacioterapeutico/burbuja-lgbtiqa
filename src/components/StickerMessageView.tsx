import React, { useEffect, useState, useRef } from 'react';
import { Volume2, VolumeX, Star, Check } from 'lucide-react';
import { stickerService, type StickerMessageMeta } from '../services/stickerService';

interface StickerMessageViewProps {
  meta: StickerMessageMeta;
  isMe: boolean;
  onSavedToFavorites?: () => void;
}

export const StickerMessageView: React.FC<StickerMessageViewProps> = ({
  meta,
  isMe,
  onSavedToFavorites
}) => {
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [justSaved, setJustSaved] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    stickerService.resolveStickerUrl(meta).then((res) => {
      if (!active) return;
      setLocalUrl(res.url);
      setIsFavorite(res.isFavorite);
    });
    return () => {
      active = false;
    };
  }, [meta.id, meta.remoteUrl]);

  const handleSaveFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await stickerService.saveReceivedAsFavorite(meta);
    if (ok) {
      setIsFavorite(true);
      setJustSaved(true);
      onSavedToFavorites?.();
      setTimeout(() => setJustSaved(false), 1800);
    }
  };

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    if (meta.trimStart !== undefined && meta.trimEnd !== undefined && meta.trimEnd > meta.trimStart) {
      if (v.currentTime < meta.trimStart || v.currentTime >= meta.trimEnd) {
        v.currentTime = meta.trimStart;
      }
    }
  };

  return (
    <div className="relative group inline-block">
      {!localUrl ? (
        <div className="w-36 h-36 rounded-2xl bg-slate-800/70 animate-pulse flex items-center justify-center text-[10px] text-slate-400">
          🫧 Sticker...
        </div>
      ) : meta.kind === 'video' ? (
        <div
          onClick={() => {
            if (meta.hasAudio) setIsMuted(prev => !prev);
          }}
          className="relative w-40 h-40 rounded-2xl overflow-hidden shadow-lg cursor-pointer"
        >
          <video
            ref={videoRef}
            src={localUrl}
            autoPlay
            loop
            playsInline
            muted={!meta.hasAudio || isMuted}
            onTimeUpdate={handleVideoTimeUpdate}
            className="w-full h-full object-cover"
          />
          {meta.hasAudio && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMuted(prev => !prev);
              }}
              className="absolute bottom-2 left-2 p-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 cursor-pointer"
              style={{ color: '#ffffff' }}
              title={isMuted ? 'Activar audio del sticker' : 'Silenciar sticker'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-pink-400" />}
            </button>
          )}
        </div>
      ) : (
        <img
          src={localUrl}
          alt="Sticker"
          className="w-40 h-40 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)] select-none"
        />
      )}

      {/* Botón rápido para guardar en "Mis Stickers" (almacenamiento local IndexedDB) */}
      {!isMe && !isFavorite && localUrl && (
        <button
          type="button"
          onClick={handleSaveFavorite}
          className="absolute top-1.5 right-1.5 px-2 py-1 rounded-full bg-black/75 hover:bg-pink-600 border border-white/20 text-[10px] font-bold flex items-center gap-1 shadow-md transition-colors cursor-pointer"
          style={{ color: '#ffffff' }}
          title="Guardar en Mis Stickers locales"
        >
          <Star className="w-3 h-3 text-amber-300" />
          <span>Guardar</span>
        </button>
      )}

      {justSaved && (
        <div className="absolute top-1.5 right-1.5 px-2 py-1 rounded-full bg-emerald-600 text-[10px] font-bold flex items-center gap-1 shadow-md" style={{ color: '#ffffff' }}>
          <Check className="w-3 h-3" /> Guardado
        </div>
      )}
    </div>
  );
};
