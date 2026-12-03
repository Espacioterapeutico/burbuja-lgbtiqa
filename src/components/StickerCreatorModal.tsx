import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Image as ImageIcon,
  Video,
  Upload,
  Sparkles,
  Volume2,
  VolumeX,
  Scissors,
  Check,
  Loader2,
  Type,
  Crop
} from 'lucide-react';
import { stickerService, type LocalSticker } from '../services/stickerService';
import { useBackHandler } from '../utils/navigationManager';
import { ImageCropModal } from './ImageCropModal';

interface StickerCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (sticker: LocalSticker) => void;
}

type StickerShape = 'rounded' | 'circle' | 'square';

export const StickerCreatorModal: React.FC<StickerCreatorModalProps> = ({
  isOpen,
  onClose,
  onCreated
}) => {
  const [kind, setKind] = useState<'image' | 'video'>('image');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Image sticker state
  const [rawImgSrc, setRawImgSrc] = useState<string | null>(null);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [shape, setShape] = useState<StickerShape>('rounded');
  const [withWhiteBorder, setWithWhiteBorder] = useState(true);
  const [stickerText, setStickerText] = useState('');
  const [stickerTextColor, setStickerTextColor] = useState('#ffffff');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  // Video sticker state (3 a 5 segundos, con o sin audio)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(5);
  const [trimStart, setTrimStart] = useState(0);
  const [clipLength, setClipLength] = useState<3 | 4 | 5>(4);
  const [hasAudio, setHasAudio] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useBackHandler('sticker-creator-modal', isOpen, onClose, 45);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setRawImgSrc(null);
      setIsCropOpen(false);
      setStickerText('');
      setVideoFile(null);
      setVideoUrl(null);
      setTrimStart(0);
      setHasAudio(false);
    }
  }, [isOpen]);

  const drawImageSticker = () => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;

    const size = 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);

    const pad = withWhiteBorder ? 14 : 0;
    const inner = size - pad * 2;

    const buildPath = (offset: number, dim: number) => {
      ctx.beginPath();
      if (shape === 'circle') {
        ctx.arc(size / 2, size / 2, dim / 2, 0, Math.PI * 2);
      } else if (shape === 'rounded') {
        ctx.roundRect(offset, offset, dim, dim, 88);
      } else {
        ctx.rect(offset, offset, dim, dim);
      }
      ctx.closePath();
    };

    if (withWhiteBorder) {
      ctx.save();
      buildPath(4, size - 8);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    buildPath(pad, inner);
    ctx.clip();

    // Center crop cuadrado (cover)
    const iw = img.naturalWidth || size;
    const ih = img.naturalHeight || size;
    const scale = Math.max(inner / iw, inner / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (size - dw) / 2;
    const dy = (size - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();

    // Texto tipo meme sticker abajo
    if (stickerText.trim()) {
      ctx.save();
      ctx.font = '900 48px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(stickerText.trim(), size / 2, size - 56, size - 48);
      ctx.fillStyle = stickerTextColor;
      ctx.fillText(stickerText.trim(), size / 2, size - 56, size - 48);
      ctx.restore();
    }
  };

  useEffect(() => {
    if (rawImgSrc && loadedImgRef.current) {
      drawImageSticker();
    }
  }, [rawImgSrc, shape, withWhiteBorder, stickerText, stickerTextColor]);

  const handleSelectImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target?.result as string;
      setRawImgSrc(src);
      const img = new Image();
      img.onload = () => {
        loadedImgRef.current = img;
        drawImageSticker();
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSelectVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('El video para sticker debe pesar menos de 15 MB.');
      return;
    }
    setErrorMsg(null);
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setTrimStart(0);
    e.target.value = '';
  };

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const end = Math.min(videoDuration, trimStart + clipLength);
    if (v.currentTime < trimStart || v.currentTime >= end) {
      v.currentTime = trimStart;
    }
  };

  const handleCreateSticker = async () => {
    setErrorMsg(null);
    setIsSaving(true);

    try {
      const stickerId = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      if (kind === 'image') {
        if (!rawImgSrc || !canvasRef.current) {
          setErrorMsg('Elige una imagen de tu galería primero.');
          setIsSaving(false);
          return;
        }
        const blob: Blob = await new Promise((resolve, reject) => {
          canvasRef.current?.toBlob(
            b => (b ? resolve(b) : reject(new Error('Error creando sticker WebP'))),
            'image/webp',
            0.85
          );
        });

        const newSticker: LocalSticker = {
          id: stickerId,
          kind: 'image',
          blob,
          hasAudio: false,
          isFavorite: true,
          createdAt: Date.now()
        };
        await stickerService.saveStickerLocal(newSticker);
        onCreated(newSticker);
        onClose();
      } else {
        if (!videoFile) {
          setErrorMsg('Selecciona un video corto para crear tu sticker animado.');
          setIsSaving(false);
          return;
        }
        const trimEnd = Math.min(videoDuration || clipLength, trimStart + clipLength);
        const newSticker: LocalSticker = {
          id: stickerId,
          kind: 'video',
          blob: videoFile,
          hasAudio,
          trimStart,
          trimEnd,
          isFavorite: true,
          createdAt: Date.now()
        };
        await stickerService.saveStickerLocal(newSticker);
        onCreated(newSticker);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo guardar el sticker.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="studio-dark-canvas fixed inset-0 z-[90] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 animate-in fade-in duration-150">
      <div
        className="w-full max-w-sm rounded-3xl border border-slate-700 overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]"
        style={{ backgroundColor: '#0f172a', color: '#ffffff' }}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-400" />
            <h3 className="text-sm font-black" style={{ color: '#ffffff' }}>Crear Sticker Local</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-slate-800 cursor-pointer"
            style={{ color: '#ffffff' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector Imagen vs Video (3-5s) */}
        <div className="p-3 grid grid-cols-2 gap-2 border-b border-slate-800">
          <button
            type="button"
            onClick={() => {
              setKind('image');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
              kind === 'image' ? 'bg-pink-600 border-pink-400' : 'bg-slate-950 border-slate-800'
            }`}
            style={{ color: '#ffffff' }}
          >
            <ImageIcon className="w-4 h-4" /> Imagen
          </button>
          <button
            type="button"
            onClick={() => {
              setKind('video');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
              kind === 'video' ? 'bg-purple-600 border-purple-400' : 'bg-slate-950 border-slate-800'
            }`}
            style={{ color: '#ffffff' }}
          >
            <Video className="w-4 h-4" /> Video (3–5s)
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-950/90 border border-rose-500/40 text-xs font-bold" style={{ color: '#fecdd3' }}>
              ⚠️ {errorMsg}
            </div>
          )}

          <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleSelectImage} />
          <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleSelectVideo} />

          {kind === 'image' ? (
            !rawImgSrc ? (
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="w-full aspect-square max-h-56 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-pink-500 transition-colors"
              >
                <Upload className="w-8 h-8 text-pink-400" />
                <span className="text-xs font-bold" style={{ color: '#ffffff' }}>Elegir imagen de galería</span>
                <span className="text-[10px]" style={{ color: '#94a3b8' }}>Se guarda en tu teléfono (512×512 WebP)</span>
              </button>
            ) : (
              <>
                <div className="flex justify-center p-3 rounded-2xl bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:12px_12px] bg-slate-950 border border-slate-800">
                  <canvas ref={canvasRef} className="w-44 h-44 object-contain" />
                </div>

                {/* Forma y borde */}
                <div className="flex items-center justify-between gap-1.5">
                  {([
                    { id: 'rounded', label: 'Suave' },
                    { id: 'circle', label: 'Burbuja' },
                    { id: 'square', label: 'Cuadro' }
                  ] as const).map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setShape(s.id)}
                      className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                        shape === s.id ? 'bg-pink-600 border-pink-400' : 'bg-slate-950 border-slate-800'
                      }`}
                      style={{ color: '#ffffff' }}
                    >
                      {s.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setWithWhiteBorder(prev => !prev)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                      withWhiteBorder ? 'bg-cyan-600 border-cyan-400' : 'bg-slate-950 border-slate-800'
                    }`}
                    style={{ color: '#ffffff' }}
                  >
                    Borde
                  </button>
                </div>

                {/* Texto opcional encima del sticker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold flex items-center gap-1" style={{ color: '#94a3b8' }}>
                      <Type className="w-3 h-3" /> Texto en el sticker (opcional)
                    </span>
                    <div className="flex gap-1">
                      {['#ffffff', '#fde047', '#f472b6', '#38bdf8'].map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setStickerTextColor(c)}
                          className={`w-4 h-4 rounded-full border cursor-pointer ${stickerTextColor === c ? 'border-pink-400 scale-125' : 'border-slate-600'}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    maxLength={28}
                    value={stickerText}
                    onChange={(e) => setStickerText(e.target.value)}
                    placeholder="Ej: ¡JAJAJA!, Obvio 💅..."
                    className="w-full px-3 py-2 rounded-xl text-xs focus:outline-none"
                    style={{ backgroundColor: '#020617', color: '#ffffff', border: '1px solid #334155' }}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCropOpen(true)}
                    className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-pink-500/40 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{ color: '#f9a8d4' }}
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Recortar imagen
                  </button>
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="flex-1 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-cyan-400 cursor-pointer"
                  >
                    Cambiar imagen
                  </button>
                </div>
              </>
            )
          ) : (
            !videoUrl ? (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="w-full aspect-square max-h-56 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-purple-500 transition-colors"
              >
                <Video className="w-8 h-8 text-purple-400" />
                <span className="text-xs font-bold" style={{ color: '#ffffff' }}>Elegir video corto</span>
                <span className="text-[10px]" style={{ color: '#94a3b8' }}>Recorta de 3 a 5 seg • Con o sin audio</span>
              </button>
            ) : (
              <>
                <div className="flex justify-center p-2 rounded-2xl bg-slate-950 border border-slate-800">
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    autoPlay
                    loop
                    playsInline
                    muted={!hasAudio}
                    onLoadedMetadata={(e) => {
                      const d = Math.max(1, Math.floor(e.currentTarget.duration || 5));
                      setVideoDuration(d);
                      setTrimStart(0);
                    }}
                    onTimeUpdate={handleVideoTimeUpdate}
                    className="w-44 h-44 rounded-2xl object-cover border-2 border-white/20"
                  />
                </div>

                {/* Duración 3s / 4s / 5s */}
                <div className="space-y-2 p-3 rounded-2xl bg-slate-950 border border-slate-800">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="flex items-center gap-1" style={{ color: '#cbd5e1' }}>
                      <Scissors className="w-3.5 h-3.5 text-purple-400" /> Duración del sticker
                    </span>
                    <div className="flex gap-1">
                      {([3, 4, 5] as const).map(sec => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setClipLength(sec)}
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black cursor-pointer ${
                            clipLength === sec ? 'bg-purple-600' : 'bg-slate-800'
                          }`}
                          style={{ color: '#ffffff' }}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {videoDuration > clipLength && (
                    <div>
                      <label className="text-[10px]" style={{ color: '#94a3b8' }}>
                        Inicio del recorte: {trimStart}s → {Math.min(videoDuration, trimStart + clipLength)}s
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, videoDuration - clipLength)}
                        value={trimStart}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTrimStart(val);
                          if (videoRef.current) videoRef.current.currentTime = val;
                        }}
                        className="w-full accent-purple-500"
                      />
                    </div>
                  )}

                  {/* Switch Con Audio / Sin Audio */}
                  <button
                    type="button"
                    onClick={() => setHasAudio(prev => !prev)}
                    className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer ${
                      hasAudio ? 'bg-pink-600/20 border-pink-500/50' : 'bg-slate-900 border-slate-800'
                    }`}
                    style={{ color: '#ffffff' }}
                  >
                    <span className="flex items-center gap-2">
                      {hasAudio ? <Volume2 className="w-4 h-4 text-pink-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                      {hasAudio ? 'Sticker CON audio' : 'Sticker SIN audio (silencioso)'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/40">
                      {hasAudio ? 'Activo' : 'Mute'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="w-full py-1.5 text-[11px] font-bold text-cyan-400 cursor-pointer"
                >
                  Cambiar video
                </button>
              </>
            )
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-800">
          <button
            type="button"
            disabled={isSaving || (kind === 'image' ? !rawImgSrc : !videoFile)}
            onClick={handleCreateSticker}
            className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 disabled:opacity-40 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
            style={{ color: '#ffffff' }}
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{isSaving ? 'Guardando en tu teléfono...' : 'Guardar en Mis Stickers'}</span>
          </button>
        </div>
      </div>

      <ImageCropModal
        isOpen={isCropOpen}
        imageSrc={rawImgSrc}
        defaultAspect="1:1"
        title="Recortar Sticker"
        onCancel={() => setIsCropOpen(false)}
        onApply={(croppedDataUrl) => {
          setIsCropOpen(false);
          setRawImgSrc(croppedDataUrl);
          const img = new Image();
          img.onload = () => {
            loadedImgRef.current = img;
            drawImageSticker();
          };
          img.src = croppedDataUrl;
        }}
      />
    </div>
  );
};
