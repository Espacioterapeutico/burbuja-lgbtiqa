import React from 'react';
import { Gamepad2, Check, X } from 'lucide-react';
import type { ParsedGameInvite, GameInviteStatus } from '../../utils/gameInvite';
import type { BurbujaGameType } from './GameRoomModal';

interface GameInviteBubbleCardProps {
  invite: ParsedGameInvite;
  isMe: boolean;
  timestamp: string;
  onRespond: (status: GameInviteStatus) => void;
  onEnterGame: (gameId: BurbujaGameType) => void;
}

export const GameInviteBubbleCard: React.FC<GameInviteBubbleCardProps> = ({
  invite,
  isMe,
  timestamp,
  onRespond,
  onEnterGame
}) => {
  return (
    <div
      className="keep-white max-w-[82%] min-w-[235px] rounded-2xl p-3.5 shadow-lg border border-cyan-300/40 text-white space-y-2.5"
      style={{
        background:
          invite.status === 'declined'
            ? 'linear-gradient(135deg, #334155 0%, #1e293b 100%)'
            : 'linear-gradient(135deg, #4338ca 0%, #6d28d9 52%, #0891b2 100%)'
      }}
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[9px] font-black uppercase tracking-wider text-cyan-100">
          <Gamepad2 className="w-3 h-3" />
          Invitación a Jugar
        </span>
        <span className="text-[9px] font-mono text-white/75">{timestamp}</span>
      </div>

      {/* Info del juego */}
      <div className="flex items-center gap-2.5">
        <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-2xl shrink-0 shadow-inner">
          {invite.emoji}
        </div>
        <div className="min-w-0 flex-1 text-left">
          <p className="text-xs font-black text-white leading-tight truncate">
            {invite.gameName}
          </p>
          <p className="text-[11px] text-cyan-100/90 leading-snug mt-0.5">
            {isMe
              ? `Abriste una mesa de ${invite.gameName}`
              : `${invite.hostName} te invitó a jugar`}
          </p>
        </div>
      </div>

      {/* Estado y botones interactivos */}
      {invite.status === 'pending' && !isMe && (
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onRespond('accepted')}
            className="keep-white py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black flex items-center justify-center gap-1 shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Aceptar
          </button>
          <button
            type="button"
            onClick={() => onRespond('declined')}
            className="keep-white py-2 px-3 rounded-xl bg-rose-500/85 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-1 shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Rechazar
          </button>
        </div>
      )}

      {invite.status === 'pending' && isMe && (
        <div className="space-y-1.5 pt-0.5">
          <p className="text-[10px] font-bold text-cyan-100/80 text-center">
            ⏳ Esperando respuesta...
          </p>
          <button
            type="button"
            onClick={() => onEnterGame(invite.gameId)}
            className="keep-white w-full py-2 px-3 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            Entrar a la mesa
          </button>
        </div>
      )}

      {invite.status === 'accepted' && (
        <div className="space-y-1.5 pt-0.5">
          <div className="text-center text-[10px] font-black text-emerald-200">
            ✅ ¡Invitación aceptada!
          </div>
          <button
            type="button"
            onClick={() => onEnterGame(invite.gameId)}
            className="keep-white w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
          >
            <Gamepad2 className="w-4 h-4" />
            Entrar al juego
          </button>
        </div>
      )}

      {invite.status === 'declined' && (
        <div className="py-1.5 px-3 rounded-xl bg-black/25 text-center text-[11px] font-bold text-slate-300">
          ✖ Invitación rechazada
        </div>
      )}
    </div>
  );
};
