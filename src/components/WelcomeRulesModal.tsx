import React, { useState } from 'react';
import {
  Users,
  Sparkles,
  Radar,
  HeartHandshake,
  ShieldCheck,
  Ban,
  CheckCircle2,
  X
} from 'lucide-react';
import { Logo } from './Logo';

interface WelcomeRulesModalProps {
  isOpen: boolean;
  userName: string;
  isFirstLogin?: boolean;
  onAccept: () => void;
  onClose?: () => void;
}

const RULES = [
  {
    icon: Users,
    color: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.14)',
    title: 'Haz amigos y trae a los tuyos',
    desc: 'Conecta con nuevas personas, invita a tu círculo de confianza, comparte historias 24h y chatea con cifrado 1 a 1.'
  },
  {
    icon: Sparkles,
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    title: 'Crea comunidades y construye sus reglas',
    desc: 'Forma espacios abiertos o cerrados según tus intereses, diseña tus propias normas y configura palabras vetadas.'
  },
  {
    icon: Radar,
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.14)',
    title: 'Conoce personas cerca con el Radar de Burbuja',
    desc: 'Activa tu Burbuja Activa cuando quieras descubrir personas cercanas y apágala en un toque cuando prefieras privacidad.'
  },
  {
    icon: HeartHandshake,
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.14)',
    title: 'Responsabilidad afectiva: nada de bloquear y desaparecer',
    desc: 'No puedes bloquear o denunciar y desaparecer sin explicación. Siempre se solicita un motivo claro para cuidar la salud emocional de todxs.'
  },
  {
    icon: ShieldCheck,
    color: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.14)',
    title: 'Acceso solo por invitación y red trazable',
    desc: 'Solo entran personas referidas por alguien dentro de Burbuja, y siempre sabemos quién recomendó a quién para garantizar un espacio seguro.'
  },
  {
    icon: Ban,
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.14)',
    title: 'Cero acoso y cero pornografía',
    desc: 'Está prohibido el contenido sexualmente explícito o el acoso. Los grupos de temas sensibles (+18) son siempre cerrados y cualquier publicación reportada se oculta automáticamente mientras se evalúa.'
  }
];

export const WelcomeRulesModal: React.FC<WelcomeRulesModalProps> = ({
  isOpen,
  userName,
  isFirstLogin = true,
  onAccept,
  onClose
}) => {
  const [accepted, setAccepted] = useState(!isFirstLogin);

  if (!isOpen) return null;

  const firstName = (userName || 'Bienvenidx').split(' ')[0];

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={!isFirstLogin && onClose ? onClose : undefined}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-in zoom-in-95 duration-200"
        style={{
          backgroundColor: '#0f172a',
          borderColor: '#334155',
          color: '#ffffff'
        }}
      >
        {/* Cabecera */}
        <div
          className="px-5 pt-5 pb-4 shrink-0 relative"
          style={{
            background:
              'linear-gradient(135deg, rgba(236,72,153,0.22) 0%, rgba(168,85,247,0.2) 55%, rgba(6,182,212,0.18) 100%)',
            borderBottom: '1px solid #1e293b'
          }}
        >
          {!isFirstLogin && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-full cursor-pointer"
              style={{ backgroundColor: 'rgba(15,23,42,0.75)', color: '#ffffff' }}
              title="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-lg"
              style={{ backgroundColor: 'rgba(15,23,42,0.85)', border: '1px solid rgba(255,255,255,0.12)' }}
            >
              <Logo className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: '#f9a8d4' }}>
                {isFirstLogin ? `¡Bienvenidx, ${firstName}!` : 'Pacto de Convivencia'}
              </p>
              <h2 className="text-base font-black leading-tight" style={{ color: '#ffffff' }}>
                Reglas y Condiciones de Burbuja LGBTIQ+
              </h2>
            </div>
          </div>
          <p className="text-[11px] mt-2 leading-relaxed" style={{ color: '#cbd5e1' }}>
            Antes de empezar, conoce cómo cuidamos nuestra red de confianza para que siempre sea un espacio seguro y auténtico.
          </p>
        </div>

        {/* Lista de reglas */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-2.5">
          {RULES.map((rule, index) => {
            const Icon = rule.icon;
            return (
              <div
                key={index}
                className="p-3 rounded-2xl border flex items-start gap-3"
                style={{
                  backgroundColor: '#1e293b',
                  borderColor: '#334155'
                }}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: rule.bg, color: rule.color }}
                >
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-extrabold leading-snug" style={{ color: '#ffffff' }}>
                    {rule.title}
                  </h3>
                  <p className="text-[11px] leading-relaxed mt-0.5" style={{ color: '#cbd5e1' }}>
                    {rule.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pie con aceptación */}
        <div
          className="px-5 py-4 shrink-0 space-y-3"
          style={{ backgroundColor: '#0b1220', borderTop: '1px solid #1e293b' }}
        >
          {isFirstLogin ? (
            <>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-pink-500 cursor-pointer shrink-0"
                />
                <span className="text-[11px] leading-snug" style={{ color: '#e2e8f0' }}>
                  He leído y acepto las <strong>Reglas y Condiciones</strong> de Burbuja LGBTIQ+, comprometiéndome a cuidar este espacio seguro.
                </span>
              </label>

              <button
                type="button"
                disabled={!accepted}
                onClick={onAccept}
                className="w-full py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-lg"
                style={{
                  background: 'linear-gradient(90deg, #ec4899 0%, #9333ea 55%, #06b6d4 100%)',
                  color: '#ffffff'
                }}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Acepto y entro a mi Burbuja</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose || onAccept}
              className="w-full py-2.5 rounded-2xl font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
              style={{
                background: 'linear-gradient(90deg, #ec4899 0%, #9333ea 55%, #06b6d4 100%)',
                color: '#ffffff'
              }}
            >
              <span>Entendido</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
