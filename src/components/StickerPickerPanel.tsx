import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Volume2, X, Sparkles } from 'lucide-react';
import { stickerService, type LocalSticker } from '../services/stickerService';

interface StickerPickerPanelProps {
  isOpen: boolean;
  refreshKey: number;
  onClose: () => void;
  onOpenCreator: () => void;
  onSelectSticker: (sticker: LocalSticker) => void;
}

export const StickerPickerPanel: React.FC<StickerPickerPanelProps> = ({
  isOpen,
  refreshKey,
  onClose,
  onOpenCreator,
  onSelectSticker
}) => {
  const [stickers, setStickers] = useState<(LocalSticker & { objectUrl: string })[]>([]);
  const [isManageMode, setIsManageMode] = useState(false);

  const loadStickers = async () => {
    const list = await stickerService.listFavoriteStickers();
    setStickers(list);
  };

  useEffect(() => {
    if (isOpen) {
      loadStickers();
    }
  }, [isOpen, refreshKey]);

  if (!isOpen) return null;

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await stickerService.deleteSticker(id);
    setStickers(prev => prev.filter(s => s.id !== id));
  };

  return (
    <div
      className="studio-dark-canvas border-t border-slate-800 p-3 space-y-2.5 animate-in slide-in-from-bottom-3 duration-150 shrink-0"
      style={{ backgroundColor: '#0f172a', color: '#ffffff' }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-pink-400" />
          <span className="text-xs font-black" style={{ color: '#ffffff' }}>
            Mis Stickers ({stickers.length})
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800" style={{ color: '#94a3b8' }}>
            Caché Local
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {stickers.length > 0 && (
            <button
              type="button"
              onClick={() => setIsManageMode(prev => !prev)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                isManageMode ? 'bg-rose-600' : 'bg-slate-800'
              }`}
              style={{ color: '#ffffff' }}
            >
              {isManageMode ? 'Listo' : 'Borrar'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreator}
            className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-pink-600 to-purple-600 text-[11px] font-black flex items-center gap-1 cursor-pointer shadow"
            style={{ color: '#ffffff' }}
          >
            <Plus className="w-3.5 h-3.5" /> Crear
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-slate-800 cursor-pointer"
            style={{ color: '#cbd5e1' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {stickers.length === 0 ? (
        <div className="py-5 text-center space-y-2">
          <p className="text-xs" style={{ color: '#94a3b8' }}>
            Crea tus propios stickers de imagen o video (3–5 seg con o sin audio). Se guardan en tu teléfono por ID.
          </p>
          <button
            type="button"
            onClick={onOpenCreator}
            className="px-4 py-2 rounded-xl bg-pink-600 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            style={{ color: '#ffffff' }}
          >
            <Plus className="w-4 h-4" /> Crear mi primer sticker
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-0.5">
          {stickers.map((stk) => (
            <div
              key={stk.id}
              onClick={() => {
                if (!isManageMode) onSelectSticker(stk);
              }}
              className="relative aspect-square rounded-2xl bg-slate-950 border border-slate-800 hover:border-pink-500/60 overflow-hidden flex items-center justify-center cursor-pointer active:scale-95 transition-transform p-1"
            >
              {stk.kind === 'video' ? (
                <video
                  src={stk.objectUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover rounded-xl"
                />
              ) : (
                <img src={stk.objectUrl} alt="Sticker" className="w-full h-full object-contain" />
              )}

              {stk.kind === 'video' && (
                <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/70 text-[8px] font-bold flex items-center gap-0.5" style={{ color: '#ffffff' }}>
                  {stk.hasAudio ? <Volume2 className="w-2.5 h-2.5 text-pink-400" /> : 'GIF'}
                </span>
              )}

              {isManageMode && (
                <button
                  type="button"
                  onClick={(e) => handleDelete(e, stk.id)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-rose-600 shadow cursor-pointer"
                  style={{ color: '#ffffff' }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
