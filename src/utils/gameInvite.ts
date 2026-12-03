import type { BurbujaGameType } from '../components/games/GameRoomModal';
import { pushNotificationService } from '../services/pushNotificationService';

export type GameInviteStatus = 'pending' | 'accepted' | 'declined';

export interface ParsedGameInvite {
  gameId: BurbujaGameType;
  gameName: string;
  emoji: string;
  status: GameInviteStatus;
  hostName: string;
}

export function notifyOpponentGameMove(params: {
  targetPin?: string | null;
  actorPin: string;
  actorName: string;
  gameName: string;
  emoji: string;
  roomId: string;
}): void {
  const cleanTarget = (params.targetPin || '').toUpperCase().trim();
  const cleanActor = (params.actorPin || '').toUpperCase().trim();
  if (!cleanTarget || cleanTarget === cleanActor) return;

  pushNotificationService.sendBackgroundPush({
    targetPins: [cleanTarget],
    excludePin: cleanActor,
    title: 'Burbuja LGBTIQA+ 🎮',
    body: `${params.actorName} ha hecho una jugada en ${params.emoji} ${params.gameName}. ¡Vuelve a la sala!`,
    type: 'general',
    icon: '/bubble-icon-192.png',
    tag: `game-move-${params.roomId}`,
    senderPin: cleanActor
  });
}

export function encodeGameInvite(invite: ParsedGameInvite): string {
  return `[GAME_INVITE:${invite.gameId}|${encodeURIComponent(invite.gameName)}|${encodeURIComponent(invite.emoji)}|${invite.status}|${encodeURIComponent(invite.hostName)}]`;
}

export function parseGameInvite(rawText?: string | null): ParsedGameInvite | null {
  if (!rawText || !rawText.startsWith('[GAME_INVITE:')) return null;
  const endIdx = rawText.indexOf(']');
  if (endIdx === -1) return null;
  const parts = rawText.slice(13, endIdx).split('|');
  if (parts.length < 5) return null;
  try {
    const gameId = parts[0] as BurbujaGameType;
    const gameName = decodeURIComponent(parts[1]);
    const emoji = decodeURIComponent(parts[2]);
    const status = (parts[3] as GameInviteStatus) || 'pending';
    const hostName = decodeURIComponent(parts[4]);
    return { gameId, gameName, emoji, status, hostName };
  } catch {
    return null;
  }
}
