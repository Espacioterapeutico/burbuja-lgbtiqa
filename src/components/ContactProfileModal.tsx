import React, { useState, useEffect } from 'react';
import { X, MessageCircle, MapPin, Music, Sparkles, ShieldCheck, QrCode, Copy, Check } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Contact } from '../types';
import { getStatusConfig } from './StatusBadge';
import { SUPERADMIN_PIN } from '../services/authService';
import { useBackHandler } from '../utils/navigationManager';

interface ContactProfileModalProps {
  contact: Contact | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenChat?: (contact: Contact) => void;
  onViewStory?: (contact: Contact) => void;
}

export const ContactProfileModal: React.FC<ContactProfileModalProps> = ({
  contact,
  isOpen,
  onClose,
  onOpenChat,
  onViewStory,
}) => {
  const [showQr, setShowQr] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setShowQr(false);
      setCopiedPin(false);
    }
  }, [isOpen, contact?.id]);

  useBackHandler('contact-profile-modal', isOpen, onClose, 35);

  if (!isOpen || !contact) return null;

  const stConf = getStatusConfig(
    contact.status,
    contact.customStatusLabel,
    contact.customStatusColor
  );
  const isOfficial =
    contact.id === 'superadmin-root' ||
    contact.pin === SUPERADMIN_PIN ||
    contact.name === 'Burbuja LGBTIQ';
  const hasStories = (contact.stories?.length || 0) > 0;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner superior */}
        <div className="relative h-24 bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar perfil"
            className="keep-white absolute top-3 right-3 p-2 rounded-full bg-black/35 hover:bg-black/55 text-white backdrop-blur-sm transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Avatar grande superpuesto */}
        <div className="px-5 pb-5 -mt-12 relative">
          <div className="flex items-end justify-between gap-3">
            <div className="relative">
              <img
                src={contact.avatar}
                alt={contact.name}
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/logo.svg';
                }}
                className="w-24 h-24 rounded-3xl object-cover border-4 border-white dark:border-slate-900 shadow-xl bg-slate-100 dark:bg-slate-800"
              />
              <span
                className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 ${
                  stConf.dotColor || ''
                }`}
                style={stConf.customColor ? { backgroundColor: stConf.customColor } : undefined}
              />
            </div>

            {isOfficial && (
              <span className="keep-white mb-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                <ShieldCheck className="w-3 h-3" />
                Oficial
              </span>
            )}
          </div>

          {/* Nombre, pronombres y PIN */}
          <div className="mt-3">
            <h3 className="text-lg font-black text-slate-900 dark:text-white leading-tight">
              {contact.name}
            </h3>
            <div className="flex items-center flex-wrap gap-2 mt-1">
              {contact.pronouns && (
                <span className="text-xs font-bold text-pink-600 dark:text-pink-400">
                  {contact.pronouns}
                </span>
              )}
              {contact.pin && (
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {contact.pin}
                </span>
              )}
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30">
                {stConf.label}
              </span>
            </div>
          </div>

          {/* Frase personal */}
          {contact.personalMessage && (
            <div className="mt-3.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
              <p className="text-xs text-slate-700 dark:text-slate-200 italic leading-relaxed">
                “{contact.personalMessage}”
              </p>
            </div>
          )}

          {/* Detalles extra: ciudad y canción */}
          <div className="mt-3 space-y-1.5">
            {contact.city && (
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                <span>{contact.city}</span>
              </div>
            )}
            {contact.currentSong && (
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Music className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span className="truncate">{contact.currentSong}</span>
              </div>
            )}
          </div>

          {/* Panel desplegable de QR del contacto para mostrar a otra persona */}
          {showQr && contact.pin && (
            <div className="mt-3.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-pink-200 dark:border-pink-500/40 text-center space-y-2 animate-in fade-in zoom-in-95 duration-150">
              <p className="text-[11px] font-black text-pink-600 dark:text-pink-400">
                Escanea para agregar a {contact.name}
              </p>
              <div className="inline-block p-2.5 bg-white rounded-2xl border border-slate-200 shadow-sm">
                <QRCodeSVG
                  value={`https://burbuja-lgbtiqa.vercel.app/?pin=${encodeURIComponent(contact.pin)}`}
                  size={148}
                  level="H"
                  includeMargin={false}
                />
              </div>
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs font-mono font-black text-slate-900 dark:text-white tracking-widest">
                  {contact.pin}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(contact.pin);
                    setCopiedPin(true);
                    setTimeout(() => setCopiedPin(false), 1800);
                  }}
                  className="p-1 rounded-lg bg-pink-600 text-white cursor-pointer"
                  title="Copiar PIN"
                >
                  {copiedPin ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>
          )}

          {/* Botones de acción */}
          <div className="mt-4 flex items-center gap-2">
            {onOpenChat && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChat(contact);
                }}
                className="keep-white flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 hover:brightness-110 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Enviar mensaje</span>
              </button>
            )}
            {contact.pin && (
              <button
                type="button"
                onClick={() => setShowQr((prev) => !prev)}
                className={`py-2.5 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer ${
                  showQr
                    ? 'bg-pink-600 border-pink-500 text-white keep-white'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white'
                }`}
                title="Mostrar código QR de este perfil"
              >
                <QrCode className="w-4 h-4" />
                <span>QR</span>
              </button>
            )}
            {hasStories && onViewStory && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewStory(contact);
                }}
                className="py-2.5 px-3.5 rounded-2xl bg-pink-50 hover:bg-pink-100 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-500/40 text-pink-700 dark:text-pink-300 text-xs font-bold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Historia</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
