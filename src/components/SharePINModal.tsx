import React, { useState, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  X,
  Copy,
  Check,
  Share2,
  ShieldCheck,
  Sparkles,
  MessageCircle,
  Download,
  Image as ImageIcon,
  Loader2,
  Link as LinkIcon
} from 'lucide-react';
import type { UserProfile } from '../types';
import { useBackHandler } from '../utils/navigationManager';

interface SharePINModalProps {
  user: UserProfile;
  isOpen: boolean;
  onClose: () => void;
}

const APP_ORIGIN = 'https://burbuja-lgbtiqa.vercel.app';

export const SharePINModal: React.FC<SharePINModalProps> = ({ user, isOpen, onClose }) => {
  const [copied, setCopied] = useState<'none' | 'pin' | 'link'>('none');
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);

  useBackHandler('share-pin-modal', isOpen, onClose, 42);

  if (!isOpen) return null;

  const joinLink = `${APP_ORIGIN}/?pin=${encodeURIComponent(user.pin)}`;
  const shareText = `🫧 ¡Agrégame en Burbuja LGBTIQA+!\n\n👤 ${user.name}\n🔑 Mi PIN: ${user.pin}\n🔗 ${joinLink}`;
  const whatsappMessage = encodeURIComponent(
    `🌈 ¡Hola! Te invito a conectar conmigo en *Burbuja LGBTIQA+*, una red comunitaria segura.\n\n👤 Perfil: *${user.name}*\n🔑 Mi PIN personal: *${user.pin}*\n🔗 Entra aquí para agregarme: ${joinLink}`
  );

  const handleCopyPin = () => {
    navigator.clipboard?.writeText(user.pin);
    setCopied('pin');
    setTimeout(() => setCopied('none'), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(joinLink);
    setCopied('link');
    setTimeout(() => setCopied('none'), 2000);
  };

  const handleWhatsAppShare = () => {
    window.open(`https://wa.me/?text=${whatsappMessage}`, '_blank');
  };

  const loadImgSafe = (src: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  /**
   * Genera una tarjeta PNG HD (1080×1350) lista para compartir por WhatsApp, Facebook, Instagram, etc.
   * Incluye avatar, nombre, pronombres, QR escaneable, PIN grande y enlace real de la app.
   */
  const generateProfileCardPng = async (): Promise<Blob | null> => {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Fondo claro elegante con destellos iridiscentes de burbuja
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#fdf2f8');
    bgGrad.addColorStop(0.45, '#ffffff');
    bgGrad.addColorStop(1, '#ecfeff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Burbujas decorativas suaves de fondo
    const drawSoftBubble = (cx: number, cy: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawSoftBubble(150, 180, 260, 'rgba(236, 72, 153, 0.18)');
    drawSoftBubble(940, 240, 280, 'rgba(56, 189, 248, 0.18)');
    drawSoftBubble(880, 1180, 300, 'rgba(168, 85, 247, 0.16)');
    drawSoftBubble(160, 1200, 240, 'rgba(244, 114, 182, 0.15)');

    // 2. Tarjeta central blanca con borde degradado
    const cardX = 76;
    const cardY = 82;
    const cardW = W - 152;
    const cardH = H - 164;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 56);
    ctx.fill();
    ctx.restore();

    const borderGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
    borderGrad.addColorStop(0, '#ec4899');
    borderGrad.addColorStop(0.5, '#a855f7');
    borderGrad.addColorStop(1, '#06b6d4');
    ctx.lineWidth = 6;
    ctx.strokeStyle = borderGrad;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 56);
    ctx.stroke();

    // 3. Encabezado de marca: Burbuja LGBTIQA+
    ctx.textAlign = 'center';
    ctx.fillStyle = '#db2777';
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.fillText('🫧 BURBUJA LGBTIQA+', W / 2, 174);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('CREANDO ESPACIOS SEGUROS', W / 2, 212);

    // 4. Avatar circular con anillo Pride
    const avatarCenterY = 335;
    const avatarRadius = 82;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, avatarCenterY, avatarRadius + 9, 0, Math.PI * 2);
    ctx.fillStyle = borderGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, avatarCenterY, avatarRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(W / 2 - avatarRadius, avatarCenterY - avatarRadius, avatarRadius * 2, avatarRadius * 2);

    const avatarImg = user.avatar ? await loadImgSafe(user.avatar) : null;
    if (avatarImg) {
      const iw = avatarImg.naturalWidth || 1;
      const ih = avatarImg.naturalHeight || 1;
      const scale = Math.max((avatarRadius * 2) / iw, (avatarRadius * 2) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(avatarImg, W / 2 - dw / 2, avatarCenterY - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = '#db2777';
      ctx.font = '900 68px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText((user.name || 'B').slice(0, 1).toUpperCase(), W / 2, avatarCenterY + 4);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    // 5. Nombre y pronombres
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 48px system-ui, -apple-system, sans-serif';
    ctx.fillText((user.name || 'Mi Perfil').slice(0, 26), W / 2, 480);

    if (user.pronouns) {
      ctx.fillStyle = '#db2777';
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(user.pronouns, W / 2, 520);
    }

    // 6. Código QR en alta resolución desde el SVG renderizado
    const qrBoxSize = 420;
    const qrBoxX = (W - qrBoxSize) / 2;
    const qrBoxY = 555;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(qrBoxX - 24, qrBoxY - 24, qrBoxSize + 48, qrBoxSize + 48, 36);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const svgEl = qrContainerRef.current?.querySelector('svg');
    if (svgEl) {
      const serializer = new XMLSerializer();
      let svgString = serializer.serializeToString(svgEl);
      if (!svgString.includes('xmlns=')) {
        svgString = svgString.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      const qrImg = await loadImgSafe(svgUrl);
      URL.revokeObjectURL(svgUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
      }
    }

    // 7. Caja de PIN gigante de alto contraste
    const pinBoxW = 620;
    const pinBoxH = 122;
    const pinBoxX = (W - pinBoxW) / 2;
    const pinBoxY = 1025;

    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(pinBoxX, pinBoxY, pinBoxW, pinBoxH, 28);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#f472b6';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('MI PIN PERSONAL DE BURBUJA', W / 2, pinBoxY + 40);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(user.pin, W / 2, pinBoxY + 100);

    // 8. Link de la página para agregarse
    ctx.fillStyle = '#475569';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('Escanea el QR o entra para agregarme:', W / 2, 1192);

    ctx.fillStyle = '#db2777';
    ctx.font = '800 26px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`burbuja-lgbtiqa.vercel.app/?pin=${user.pin}`, W / 2, 1230);

    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
    });
  };

  const triggerPngDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `burbuja-perfil-${user.pin}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleSharePng = async () => {
    setIsExportingPng(true);
    setShareFeedback(null);
    try {
      const blob = await generateProfileCardPng();
      if (!blob) {
        setShareFeedback('No se pudo generar la imagen PNG.');
        return;
      }

      const file = new File([blob], `burbuja-perfil-${user.pin}.png`, { type: 'image/png' });
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        'share' in navigator &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: `Perfil de ${user.name} en Burbuja LGBTIQA+`,
          text: shareText
        });
        setShareFeedback('¡Tarjeta PNG compartida! 🫧');
      } else {
        triggerPngDownload(blob);
        setShareFeedback('Imagen PNG descargada. ¡Compártela en WhatsApp o Facebook! 🖼️');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        const blob = await generateProfileCardPng();
        if (blob) {
          triggerPngDownload(blob);
          setShareFeedback('Imagen PNG descargada en tu dispositivo 🖼️');
        }
      }
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadPng = async () => {
    setIsExportingPng(true);
    setShareFeedback(null);
    try {
      const blob = await generateProfileCardPng();
      if (blob) {
        triggerPngDownload(blob);
        setShareFeedback('¡Imagen PNG guardada en tu galería/descargas! 📥');
      }
    } finally {
      setIsExportingPng(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 p-5 shadow-2xl text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Decorative Top Glow */}
        <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-48 bg-gradient-to-r from-pink-500/25 via-purple-500/25 to-sky-500/25 blur-3xl pointer-events-none rounded-full" />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-full bg-slate-100 dark:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center justify-center gap-1.5 mb-1 text-pink-600 dark:text-pink-400 font-semibold text-xs tracking-wider uppercase">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Compartir Mi Perfil</span>
        </div>
        <h3 className="text-lg font-black text-slate-900 dark:text-white mb-0.5">{user.name}</h3>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4 max-w-[270px] mx-auto">
          Envía tu tarjeta PNG con QR, PIN y enlace por WhatsApp, Facebook o Instagram.
        </p>

        {/* QR Card */}
        <div
          ref={qrContainerRef}
          className="inline-block p-3.5 bg-white rounded-2xl shadow-md border border-slate-200 mb-3.5"
        >
          <QRCodeSVG
            value={joinLink}
            size={164}
            level="H"
            includeMargin={false}
          />
        </div>

        {/* PIN Display with Copy Button (Alto Contraste Permanente) */}
        <div
          className="flex items-center justify-between rounded-2xl p-3 mb-2.5 border-2 shadow-md"
          style={{ backgroundColor: '#090d16', borderColor: '#334155' }}
        >
          <div className="text-left pl-1">
            <span className="text-[10px] text-pink-400 uppercase tracking-widest block font-bold">
              Tu PIN Personal
            </span>
            <span
              className="text-lg font-mono font-black tracking-widest block select-all"
              style={{ color: '#ffffff', textShadow: '0 0 10px rgba(236,72,153,0.3)' }}
            >
              {user.pin}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyPin}
            className="keep-white flex items-center gap-1.5 px-3 py-1.5 bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md cursor-pointer"
          >
            {copied === 'pin' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-200" />
                <span>¡Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </>
            )}
          </button>
        </div>

        {/* Enlace directo clickable / copiable */}
        <button
          type="button"
          onClick={handleCopyLink}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 mb-3.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-pink-400 transition-colors cursor-pointer"
          title="Copiar enlace de tu perfil"
        >
          <span className="flex items-center gap-1.5 truncate">
            <LinkIcon className="w-3.5 h-3.5 text-pink-500 shrink-0" />
            <span className="truncate">burbuja-lgbtiqa.vercel.app/?pin={user.pin}</span>
          </span>
          <span className="text-[10px] font-sans font-bold text-pink-600 dark:text-pink-400 shrink-0">
            {copied === 'link' ? '✓ Copiado' : 'Copiar'}
          </span>
        </button>

        {/* Reputation Badge */}
        <div className="flex items-center justify-center gap-2 text-xs text-purple-800 dark:text-slate-300 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/40 rounded-xl py-2 px-3 mb-4">
          <ShieldCheck className="w-4 h-4 text-purple-500 dark:text-purple-400 shrink-0" />
          <span>
            Tienes <strong className="text-purple-700 dark:text-purple-300 font-bold">{user.invitationsRemaining} pases</strong> de invitación disponibles.
          </span>
        </div>

        {shareFeedback && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            {shareFeedback}
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={isExportingPng}
            onClick={handleSharePng}
            className="keep-white w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 hover:brightness-110 disabled:opacity-60 text-white font-black text-xs shadow-lg transition-all active:scale-[0.98] cursor-pointer"
          >
            {isExportingPng ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
            <span>{isExportingPng ? 'Generando imagen PNG...' : 'Compartir Tarjeta PNG (WhatsApp, FB, IG)'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isExportingPng}
              onClick={handleDownloadPng}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-pink-500" />
              <span>Descargar PNG</span>
            </button>

            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="keep-white flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow transition-colors cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Enviar texto WA</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (navigator.share) {
                navigator.share({
                  title: `Únete a Burbuja LGBTIQA+ con ${user.name}`,
                  text: shareText,
                  url: joinLink,
                }).catch(() => {});
              } else {
                handleCopyLink();
              }
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white font-semibold text-[11px] transition-colors cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Compartir solo enlace</span>
          </button>
        </div>
      </div>
    </div>
  );
};
