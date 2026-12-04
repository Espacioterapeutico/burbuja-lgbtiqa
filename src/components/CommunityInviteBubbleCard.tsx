import React from 'react';
import { Check, X, ArrowRight, Users, Clock } from 'lucide-react';
import type {
  ParsedCommunityChatInvite,
  CommunityChatInviteStatus
} from '../utils/communityInvite';

interface CommunityInviteBubbleCardProps {
  invite: ParsedCommunityChatInvite;
  isMe: boolean;
  timestamp: string;
  onRespond: (status: CommunityChatInviteStatus) => void;
  onEnterCommunity: (communityId: string) => void;
}

export const CommunityInviteBubbleCard: React.FC<CommunityInviteBubbleCardProps> = ({
  invite,
  isMe,
  timestamp,
  onRespond,
  onEnterCommunity
}) => {
  const isImageIcon =
    invite.communityIcon?.startsWith('data:') ||
    invite.communityIcon?.startsWith('http') ||
    invite.communityIcon?.startsWith('/');

  return (
    <div className="keep-white max-w-[84%] sm:max-w-[300px] rounded-3xl overflow-hidden bg-gradient-to-br from-purple-700 via-fuchsia-700 to-pink-600 text-white shadow-xl border border-pink-300/35 p-3.5 space-y-2.5">
      {/* Cabecera */}
      <div className="flex items-center gap-2.5">
        <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
          {isImageIcon ? (
            <img
              src={invite.communityIcon}
              alt={invite.communityName}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-2xl leading-none">{invite.communityIcon || '🫧'}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-pink-200">
            <Users className="w-3 h-3" />
            Invitación a comunidad
          </span>
          <h4 className="text-sm font-black text-white truncate leading-tight">
            {invite.communityName}
          </h4>
        </div>
      </div>

      {/* Mensaje */}
      <p className="text-[11px] text-pink-100 leading-snug">
        {isMe
          ? `Invitaste a unirse a la comunidad «${invite.communityName}».`
          : `${invite.inviterName} te invita a unirte a «${invite.communityName}» 🫧`}
      </p>

      {/* Acciones según estado */}
      {invite.status === 'pending' && !isMe && (
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onRespond('accepted')}
            className="keep-white flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Aceptar</span>
          </button>
          <button
            type="button"
            onClick={() => onRespond('rejected')}
            className="keep-white flex-1 py-2 px-3 rounded-xl bg-white/15 hover:bg-rose-500/80 text-white border border-white/25 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Rechazar</span>
          </button>
        </div>
      )}

      {invite.status === 'pending' && isMe && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/20 text-[11px] font-semibold text-pink-100">
          <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>Esperando respuesta...</span>
        </div>
      )}

      {invite.status === 'accepted' && (
        <div className="space-y-2 pt-0.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/25 border border-emerald-300/35 text-[11px] font-bold text-emerald-100">
            <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{isMe ? '¡Aceptó tu invitación!' : '¡Te uniste a la comunidad!'}</span>
          </div>
          <button
            type="button"
            onClick={() => onEnterCommunity(invite.communityId)}
            className="keep-white w-full py-2 px-3 rounded-xl bg-white text-purple-800 hover:bg-pink-50 text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
            style={{ color: '#6b21a8' }}
          >
            <span>Entrar a la comunidad</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {invite.status === 'rejected' && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/25 text-[11px] font-semibold text-pink-200/90">
          <X className="w-3.5 h-3.5 text-rose-300 shrink-0" />
          <span>Invitación rechazada</span>
        </div>
      )}

      <div className="text-[9px] text-right text-pink-200/80 font-mono">{timestamp}</div>
    </div>
  );
};
