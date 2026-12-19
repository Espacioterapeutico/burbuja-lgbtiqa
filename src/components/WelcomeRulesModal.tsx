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
    color: '#db2777',
    bg: '#fce7f3',
    title: 'Haz amigos y trae a los tuyos',
    desc: 'Conecta con nuevas personas, invita a tu círculo de confianza, comparte historias 24h y chatea con cifrado 1 a 1.'
  },
  {
    icon: Sparkles,
    color: '#0284c7',
    bg: '#e0f2fe',
    title: 'Crea comunidades y construye sus reglas',
    desc: 'Forma espacios abiertos o cerrados según tus intereses, diseña tus propias normas y configura palabras vetadas.'
  },
  {
    icon: Radar,
    color: '#059669',
    bg: '#d1fae5',
    title: 'Conoce personas cerca con el Radar de Burbuja',
    desc: 'Activa tu Burbuja Activa cuando quieras descubrir personas cercanas y apágala en un toque cuando prefieras privacidad.'
  },
  {
    icon: HeartHandshake,
    color: '#d97706',
    bg: '#fef3c7',
    title: 'Responsabilidad afectiva: nada de bloquear y desaparecer',
    desc: 'No puedes bloquear o denunciar y desaparecer sin explicación. Siempre se solicita un motivo claro para cuidar la salud emocional de todxs.'
  },
  {
    icon: ShieldCheck,
    color: '#7c3aed',
    bg: '#ede9fe',
    title: 'Acceso solo por invitación y red trazable',
    desc: 'Solo entran personas referidas por alguien dentro de Burbuja, y siempre sabemos quién recomendó a quién para garantizar un espacio seguro.'
  },
  {
    icon: Ban,
    color: '#e11d48',
    bg: '#ffe4e6',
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
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-slate-900/55 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={!isFirstLogin && onClose ? onClose : undefined}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-in zoom-in-95 duration-200"
        style={{
          backgroundColor: '#ffffff',
          borderColor: '#e2e8f0',
          color: '#0f172a'
        }}
      >
        {/* Cabecera luminosa y amigable */}
        <div
          className="px-5 pt-5 pb-4 shrink-0 relative"
          style={{
            background:
              'linear-gradient(135deg, #fdf2f8 0%, #f5f3ff 52%, #ecfeff 100%)',
            borderBottom: '1px solid #f1f5f9'
          }}
        >
          {!isFirstLogin && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-full cursor-pointer shadow-sm"
              style={{ backgroundColor: '#ffffff', color: '#475569', border: '1px solid #e2e8f0' }}
              title="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-3 pr-6">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm"
              style={{ backgroundColor: '#ffffff', border: '1px solid #f1f5f9' }}
            >
              <img
                src="/logo.svg"
                alt="Burbuja"
                className="w-8 h-8 object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p
                className="text-[11px] font-black uppercase tracking-wider"
                style={{ color: '#db2777' }}
              >
                {isFirstLogin ? `¡Bienvenidx, ${firstName}! ✨` : 'Pacto de Convivencia ✨'}
              </p>
              <h2
                className="text-base font-black leading-snug"
                style={{ color: '#0f172a' }}
              >
                Reglas y Condiciones de Burbuja LGBTIQ+
              </h2>
            </div>
          </div>
          <p className="text-xs mt-2.5 leading-relaxed" style={{ color: '#475569' }}>
            Antes de empezar, conoce cómo cuidamos nuestra red de confianza para que siempre sea un espacio seguro, cálido y auténtico.
          </p>
        </div>

        {/* Lista de reglas sobre fondo claro */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-2.5"
          style={{ backgroundColor: '#ffffff' }}
        >
          {RULES.map((rule, index) => {
            const Icon = rule.icon;
            return (
              <div
                key={index}
                className="p-3 rounded-2xl border flex items-start gap-3"
                style={{
                  backgroundColor: '#f8fafc',
                  borderColor: '#e2e8f0'
                }}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: rule.bg, color: rule.color }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3
                    className="text-xs font-extrabold leading-snug"
                    style={{ color: '#0f172a' }}
                  >
                    {rule.title}
                  </h3>
                  <p
                    className="text-[11px] leading-relaxed mt-0.5"
                    style={{ color: '#475569' }}
                  >
                    {rule.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pie luminoso con aceptación */}
        <div
          className="px-5 py-4 shrink-0 space-y-3"
          style={{ backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}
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
                <span className="text-[11px] leading-snug" style={{ color: '#334155' }}>
                  He leído y acepto las <strong style={{ color: '#0f172a' }}>Reglas y Condiciones</strong> de Burbuja LGBTIQ+, comprometiéndome a cuidar este espacio seguro.
                </span>
              </label>

              <button
                type="button"
                disabled={!accepted}
                onClick={onAccept}
                className="keep-white w-full py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shadow-md"
                style={{
                  background: 'linear-gradient(90deg, #ec4899 0%, #9333ea 55%, #06b6d4 100%)',
                  color: '#ffffff'
                }}
              >
                <CheckCircle2 className="w-4 h-4" style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>Acepto y entro a mi Burbuja</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose || onAccept}
              className="keep-white w-full py-2.5 rounded-2xl font-black text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md"
              style={{
                background: 'linear-gradient(90deg, #ec4899 0%, #9333ea 55%, #06b6d4 100%)',
                color: '#ffffff'
              }}
            >
              <span style={{ color: '#ffffff' }}>Entendido</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
