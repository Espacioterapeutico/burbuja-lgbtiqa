import React, { useState, useEffect, useRef } from 'react';
import { X, Check, RotateCw, ZoomIn, ZoomOut, RotateCcw, Crop } from 'lucide-react';

export type CropAspectPreset = 'original' | '1:1' | '4:5' | '9:16' | '16:9';

interface ImageCropModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  defaultAspect?: CropAspectPreset;
  title?: string;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void;
}

const ASPECT_OPTIONS: { id: CropAspectPreset; label: string; ratio?: number }[] = [
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 }
];

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  imageSrc,
  defaultAspect = 'original',
  title = 'Recortar imagen',
  onCancel,
  onApply
}) => {
  const [aspect, setAspect] = useState<CropAspectPreset>(defaultAspect);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgMeta, setImgMeta] = useState<{ w: number; h: number } | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 280, h: 280 });

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0
  });

  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    setAspect(defaultAspect);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setImgMeta({ w: img.naturalWidth || 800, h: img.naturalHeight || 800 });
    };
    img.src = imageSrc;
  }, [isOpen, imageSrc, defaultAspect]);

  // Dimensiones efectivas de la imagen tomando en cuenta rotación 90/270
  const effW = imgMeta ? (rotation === 90 || rotation === 270 ? imgMeta.h : imgMeta.w) : 800;
  const effH = imgMeta ? (rotation === 90 || rotation === 270 ? imgMeta.w : imgMeta.h) : 800;

  const targetRatio = (() => {
    const found = ASPECT_OPTIONS.find((a) => a.id === aspect);
    if (found?.ratio) return found.ratio;
    return effW / Math.max(1, effH);
  })();

  // Recalcular tamaño del marco de recorte según el espacio disponible
  useEffect(() => {
    if (!isOpen) return;
    const computeBox = () => {
      const stage = stageRef.current;
      const maxW = Math.min((stage?.clientWidth || window.innerWidth) - 32, 360);
      const maxH = Math.min((stage?.clientHeight || window.innerHeight * 0.55) - 24, 380);
      let w = maxW;
      let h = w / targetRatio;
      if (h > maxH) {
        h = maxH;
        w = h * targetRatio;
      }
      setBoxSize({ w: Math.max(120, Math.round(w)), h: Math.max(120, Math.round(h)) });
    };
    computeBox();
    window.addEventListener('resize', computeBox);
    return () => window.removeEventListener('resize', computeBox);
  }, [isOpen, targetRatio]);

  // Escala mínima (cover) para que la imagen siempre llene el marco de recorte
  const baseScale = Math.max(boxSize.w / Math.max(1, effW), boxSize.h / Math.max(1, effH));
  const totalScale = baseScale * zoom;
  const renderedW = effW * totalScale;
  const renderedH = effH * totalScale;

  const clampOffset = (x: number, y: number, rW = renderedW, rH = renderedH) => {
    const maxX = Math.max(0, (rW - boxSize.w) / 2);
    const maxY = Math.max(0, (rH - boxSize.h) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y))
    };
  };

  // Mantener offset dentro de límites al cambiar zoom/aspect/rotation
  useEffect(() => {
    setOffset((prev) => clampOffset(prev.x, prev.y));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, aspect, rotation, boxSize.w, boxSize.h, effW, effH]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleApplyCrop = () => {
    const img = imgRef.current;
    if (!img || !imgMeta) return;

    // 1. Si hay rotación, dibujamos la imagen rotada en un canvas auxiliar
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = effW;
    srcCanvas.height = effH;
    const sCtx = srcCanvas.getContext('2d');
    if (!sCtx) return;

    sCtx.save();
    sCtx.translate(effW / 2, effH / 2);
    sCtx.rotate((rotation * Math.PI) / 180);
    sCtx.drawImage(img, -imgMeta.w / 2, -imgMeta.h / 2, imgMeta.w, imgMeta.h);
    sCtx.restore();

    // 2. Calcular qué rectángulo de srcCanvas está visible dentro de boxSize
    const cropW = boxSize.w / totalScale;
    const cropH = boxSize.h / totalScale;
    const cropX = (effW - cropW) / 2 - offset.x / totalScale;
    const cropY = (effH - cropH) / 2 - offset.y / totalScale;

    const clampedX = Math.max(0, Math.min(effW - 1, cropX));
    const clampedY = Math.max(0, Math.min(effH - 1, cropY));
    const clampedW = Math.max(1, Math.min(effW - clampedX, cropW));
    const clampedH = Math.max(1, Math.min(effH - clampedY, cropH));

    // 3. Exportar en HD (máximo 1440px por lado)
    const maxDim = 1440;
    let outW = Math.round(clampedW);
    let outH = Math.round(clampedH);
    if (outW > maxDim || outH > maxDim) {
      if (outW >= outH) {
        outH = Math.round((outH * maxDim) / outW);
        outW = maxDim;
      } else {
        outW = Math.round((outW * maxDim) / outH);
        outH = maxDim;
      }
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const oCtx = outCanvas.getContext('2d');
    if (!oCtx) return;
    oCtx.drawImage(srcCanvas, clampedX, clampedY, clampedW, clampedH, 0, 0, outW, outH);

    const dataUrl = outCanvas.toDataURL('image/webp', 0.92);
    onApply(dataUrl);
  };

  if (!isOpen || !imageSrc) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-slate-950/95 backdrop-blur-md animate-in fade-in duration-150"
      style={{ color: '#ffffff' }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900">
        <button
          type="button"
          onClick={onCancel}
          className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 cursor-pointer"
          style={{ color: '#ffffff' }}
          title="Cancelar"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-1.5">
          <Crop className="w-4 h-4 text-pink-400" />
          <span className="text-sm font-black">{title}</span>
        </div>
        <button
          type="button"
          onClick={handleApplyCrop}
          className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 text-xs font-black flex items-center gap-1 shadow-lg active:scale-95 cursor-pointer"
          style={{ color: '#ffffff' }}
        >
          <Check className="w-3.5 h-3.5" />
          <span>Aplicar</span>
        </button>
      </div>

      {/* Stage interactivo */}
      <div
        ref={stageRef}
        className="flex-1 relative flex items-center justify-center overflow-hidden p-4 select-none"
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative overflow-hidden rounded-2xl border-2 border-pink-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.72)] touch-none cursor-grab active:cursor-grabbing bg-black"
          style={{ width: boxSize.w, height: boxSize.h }}
        >
          {/* Imagen posicionable */}
          <img
            src={imageSrc}
            alt="Recorte"
            draggable={false}
            className="pointer-events-none select-none max-w-none absolute top-1/2 left-1/2"
            style={{
              width: imgMeta ? imgMeta.w * totalScale : boxSize.w,
              height: imgMeta ? imgMeta.h * totalScale : boxSize.h,
              transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg)`
            }}
          />

          {/* Cuadrícula regla de tercios */}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-white/25" />
            ))}
          </div>
        </div>

        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/70 border border-white/15 text-[10px] font-bold pointer-events-none text-slate-200">
          Arrastra la imagen para encuadrar
        </div>
      </div>

      {/* Controles inferiores */}
      <div className="p-4 bg-slate-900 border-t border-slate-800 space-y-3 shrink-0">
        {/* Zoom + Rotar */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            style={{ color: '#ffffff' }}
            title="Alejar"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={1}
            max={3.5}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-pink-500"
          />
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.2).toFixed(2))))}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            style={{ color: '#ffffff' }}
            title="Acercar"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            style={{ color: '#ffffff' }}
            title="Rotar 90°"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
              setOffset({ x: 0, y: 0 });
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            style={{ color: '#cbd5e1' }}
            title="Restablecer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Relación de aspecto */}
        <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar">
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAspect(opt.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border shrink-0 cursor-pointer transition-colors ${
                aspect === opt.id
                  ? 'bg-pink-600 border-pink-400 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
