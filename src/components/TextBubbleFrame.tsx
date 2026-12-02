import React from 'react';

interface TextBubbleFrameProps {
  children: React.ReactNode;
  isShortText?: boolean;
  frame?: 'bubble' | 'none';
}

/**
 * Marco de burbuja de jabón translúcida iridiscente para publicaciones e historias de Texto.
 * - Textos cortos: forma circular / ovalada tipo burbuja flotante
 * - Textos largos: burbuja orgánica redondeada para que nunca se corte el texto
 */
export const TextBubbleFrame: React.FC<TextBubbleFrameProps> = ({
  children,
  isShortText = true,
  frame = 'bubble'
}) => {
  if (frame === 'none') {
    return <div className="w-full max-w-xs flex flex-col items-center justify-center text-center">{children}</div>;
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center text-center backdrop-blur-md transition-all duration-300 shadow-[0_14px_40px_rgba(0,0,0,0.35),inset_0_0_28px_rgba(255,255,255,0.28)] ${
        isShortText
          ? 'w-72 min-h-[270px] rounded-full px-9 py-10'
          : 'w-full max-w-[320px] rounded-[44px] px-7 py-8'
      }`}
      style={{
        background:
          'radial-gradient(circle at 28% 22%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 40%, rgba(15,23,42,0.28) 100%)',
        border: '2px solid rgba(255,255,255,0.52)',
        boxShadow:
          '0 18px 45px rgba(0,0,0,0.35), inset 0 0 26px rgba(255,255,255,0.25), 0 0 24px rgba(236,72,153,0.28), 0 0 36px rgba(56,189,248,0.22)'
      }}
    >
      {/* Brillo especular curvo superior izquierdo (estilo burbuja de jabón) */}
      <div
        className="pointer-events-none absolute top-4 left-7 w-14 h-5 rounded-full bg-white/55 blur-[1px] -rotate-25"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-10 left-5 w-3 h-3 rounded-full bg-white/60"
        aria-hidden="true"
      />
      {/* Reflejo inferior derecho iridiscente */}
      <div
        className="pointer-events-none absolute bottom-4 right-7 w-10 h-3 rounded-full bg-cyan-200/35 blur-[2px] -rotate-20"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full flex flex-col items-center justify-center">
        {children}
      </div>
    </div>
  );
};
