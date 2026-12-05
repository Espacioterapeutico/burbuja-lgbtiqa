import React, { useState, useEffect } from 'react';
import { X, Gamepad2, ArrowLeft, Sparkles, Users, Send, Check } from 'lucide-react';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { SUPERADMIN_PIN } from '../../services/authService';
import { useBackHandler } from '../../utils/navigationManager';
import { encodeGameInvite } from '../../utils/gameInvite';
import { encryptChatText } from '../../utils/chatCrypto';
import { pushNotificationService } from '../../services/pushNotificationService';
import { ChessBoardGame } from './ChessBoardGame';
import { LudoBoardGame } from './LudoBoardGame';
import { ConnectFourGame } from './ConnectFourGame';
import { UnoCardGame } from './UnoCardGame';
import { TicTacToeGame } from './TicTacToeGame';
import { BattleshipGame } from './BattleshipGame';
import { HangmanGame } from './HangmanGame';
import { DominoGame } from './DominoGame';
import { SplendorGame } from './SplendorGame';
import { CatanGame } from './CatanGame';
import { CheckersGame } from './CheckersGame';
import { StopGame } from './StopGame';
import { FloatingGameChatBubble } from './FloatingGameChatBubble';

export type BurbujaGameType = 'chess' | 'ludo' | 'connect4' | 'uno' | 'tictactoe' | 'battleship' | 'hangman' | 'domino' | 'splendor' | 'catan' | 'checkers' | 'stop';

interface GameRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string; // directChatId (dm_...) o community.id
  chatChannelId: string; // canal donde corre la burbuja flotante de chat
  roomTitle: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
  initialGame?: BurbujaGameType | null;
}

const GAME_CATALOG: {
  id: BurbujaGameType;
  name: string;
  emoji: string;
  players: string;
  desc: string;
  gradient: string;
}[] = [
  {
    id: 'chess',
    name: 'Ajedrez',
    emoji: '♟️',
    players: '2 jugadores + espectadores',
    desc: 'Reglas completas, jaque, enroque y revancha instantánea.',
    gradient: 'from-purple-600 via-fuchsia-600 to-pink-600'
  },
  {
    id: 'ludo',
    name: 'Ludo (Parchís)',
    emoji: '🎲',
    players: '2 a 4 jugadores + espectadores',
    desc: 'Lanza el dado, saca fichas con 6, come rivales y llega a la meta.',
    gradient: 'from-pink-600 via-amber-500 to-cyan-500'
  },
  {
    id: 'connect4',
    name: 'Conecta 4',
    emoji: '🔴',
    players: '2 jugadores + espectadores',
    desc: 'Partidas rápidas: alinea 4 fichas seguidas antes que tu rival.',
    gradient: 'from-rose-600 via-indigo-600 to-amber-500'
  },
  {
    id: 'uno',
    name: 'UNO (Cartas de Colores)',
    emoji: '🃏',
    players: '2 a 4 jugadores + espectadores',
    desc: 'Cartas +2, +4, reversa, salta turno y comodines en vivo.',
    gradient: 'from-rose-600 via-emerald-500 to-blue-600'
  },
  {
    id: 'tictactoe',
    name: 'La Vieja (Tres en Raya)',
    emoji: '⭕',
    players: '2 jugadores + espectadores',
    desc: 'Partidas rápidas de ❌ vs ⭕ con marcador y racha de victorias.',
    gradient: 'from-pink-600 via-fuchsia-600 to-cyan-500'
  },
  {
    id: 'battleship',
    name: 'Batalla Naval',
    emoji: '🚢',
    players: '2 jugadores + espectadores',
    desc: 'Coloca tu flota en el mar 8×8 y hunde los barcos rivales por turnos.',
    gradient: 'from-sky-600 via-blue-700 to-indigo-800'
  },
  {
    id: 'hangman',
    name: 'Ahorcado',
    emoji: '🔤',
    players: '2+ jugadores (ideal comunidades)',
    desc: 'Pon una palabra secreta con pista o juega al azar y adivinen letra a letra.',
    gradient: 'from-amber-500 via-orange-600 to-rose-600'
  },
  {
    id: 'domino',
    name: 'Dominó Clásico (Doble 6)',
    emoji: '🀄',
    players: '2 a 4 jugadores + espectadores',
    desc: '28 fichas clásicas con pozo, tranca, conteo de puntos y racha en vivo.',
    gradient: 'from-emerald-600 via-teal-600 to-cyan-700'
  },
  {
    id: 'splendor',
    name: 'Esplendor (Gemas Reales)',
    emoji: '💎',
    players: '2 a 4 jugadores + espectadores',
    desc: 'Reúne gemas, compra cartas de desarrollo, conquista nobles y llega a 15 pts.',
    gradient: 'from-fuchsia-600 via-purple-600 to-indigo-700'
  },
  {
    id: 'catan',
    name: 'Isla Catán (Colonos)',
    emoji: '🏝️',
    players: '2 a 4 jugadores + espectadores',
    desc: 'Mapa hexagonal de 19 losetas, dados, recursos, caminos, poblados y ciudades.',
    gradient: 'from-amber-600 via-emerald-600 to-sky-700'
  },
  {
    id: 'checkers',
    name: 'Damas Clásicas',
    emoji: '⚫',
    players: '2 jugadores + espectadores',
    desc: 'Tablero 8×8 con capturas múltiples en cadena, coronación 👑 y racha.',
    gradient: 'from-rose-600 via-slate-800 to-slate-950'
  },
  {
    id: 'stop',
    name: 'Stop (Tutti Frutti)',
    emoji: '📝',
    players: '2+ jugadores (ideal comunidades)',
    desc: 'Letra al azar, 60 segundos, 5 categorías y puntuación automática al gritar ¡STOP!.',
    gradient: 'from-orange-500 via-pink-600 to-purple-600'
  }
];

export const GameRoomModal: React.FC<GameRoomModalProps> = ({
  isOpen,
  onClose,
  roomId,
  chatChannelId,
  roomTitle,
  currentUser,
  isCommunity = false,
  initialGame = null
}) => {
  const [activeGame, setActiveGame] = useState<BurbujaGameType | null>(initialGame);
  const [notifiedRoom, setNotifiedRoom] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isOpen) {
      setActiveGame(initialGame || null);
      (window as any).__burbujaActiveGameRoomId = roomId;
    } else if ((window as any).__burbujaActiveGameRoomId === roomId) {
      (window as any).__burbujaActiveGameRoomId = null;
    }
    return () => {
      if ((window as any).__burbujaActiveGameRoomId === roomId) {
        (window as any).__burbujaActiveGameRoomId = null;
      }
    };
  }, [isOpen, initialGame, roomId]);

  useBackHandler('game-room-modal', isOpen, () => {
    if (activeGame) {
      setActiveGame(null);
      return;
    }
    onClose();
  }, 55);

  if (!isOpen) return null;

  const handleSelectGame = (gameId: BurbujaGameType) => {
    // Solo abrir la vista del juego sin crear mesa ni enviar invitación automáticamente
    setActiveGame(gameId);
  };

  const handleSendInvite = (gameId: BurbujaGameType) => {
    const notifyKey = `${roomId}_${gameId}`;
    if (notifiedRoom[notifyKey] || !chatChannelId) return;

    setNotifiedRoom((prev) => ({ ...prev, [notifyKey]: true }));
    const gameMeta = GAME_CATALOG.find((g) => g.id === gameId);
    const isFounder =
      currentUser.pin === SUPERADMIN_PIN ||
      currentUser.id === 'superadmin-root' ||
      (currentUser.name || '').includes('Fundador');

    const inviteEncoded = encodeGameInvite({
      gameId,
      gameName: gameMeta?.name || 'Juego',
      emoji: gameMeta?.emoji || '🎮',
      status: 'pending',
      hostName: currentUser.name
    });

    encryptChatText(chatChannelId, inviteEncoded).then((encInvite) => {
      supabase
        .from('chat_messages')
        .insert({
          id: `game-inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          community_id: chatChannelId,
          sender_name: isFounder ? 'Burbuja LGBTIQ' : currentUser.name,
          sender_avatar: isFounder ? '/logo.svg' : (currentUser.avatar || '/logo.svg'),
          sender_pronouns: isFounder ? 'Oficial' : (currentUser.pronouns || ''),
          text: encInvite
        })
        .then(() => {});
    });

    const myPin = (currentUser.pin || '').toUpperCase().trim();
    if (isCommunity) {
      pushNotificationService.sendBackgroundPush({
        targetCommunityId: chatChannelId,
        excludePin: myPin,
        title: `🎮 Partida en ${roomTitle}`,
        body: `${currentUser.name} ha empezado una partida de ${gameMeta?.emoji || '🎮'} ${gameMeta?.name || 'Juego'}. ¡Únete!`,
        type: 'community_message',
        communityId: chatChannelId,
        senderPin: myPin,
        tag: `game-invite-${roomId}-${gameId}`
      });
    } else if (chatChannelId.startsWith('dm_')) {
      const dmParts = chatChannelId.replace(/^dm_/i, '').split('_');
      const peerPin = dmParts
        .map((p) => p.toUpperCase().trim())
        .find((p) => p && p !== myPin && p !== myPin.replace(/[^A-Z0-9]/g, ''));
      if (peerPin) {
        pushNotificationService.sendBackgroundPush({
          targetPins: [peerPin],
          excludePin: myPin,
          title: '🎮 Invitación a jugar',
          body: `${currentUser.name} te ha invitado a jugar ${gameMeta?.emoji || '🎮'} ${gameMeta?.name || 'Juego'}.`,
          type: 'direct_message',
          senderPin: myPin,
          tag: `game-invite-${roomId}-${gameId}`
        });
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[115] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white animate-in fade-in duration-150">
      {/* Header */}
      <div className="px-3.5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 pt-[max(env(safe-area-inset-top,0px),0.65rem)]">
        <div className="flex items-center gap-2 min-w-0">
          {activeGame ? (
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-white cursor-pointer"
              title="Cambiar de juego"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-8 h-8 rounded-2xl bg-gradient-to-tr from-pink-600 via-purple-600 to-cyan-500 flex items-center justify-center text-white keep-white shrink-0">
              <Gamepad2 className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-black truncate text-slate-900 dark:text-white">
              {activeGame
                ? `${GAME_CATALOG.find((g) => g.id === activeGame)?.emoji} ${GAME_CATALOG.find((g) => g.id === activeGame)?.name}`
                : 'Salón de Juegos Burbuja'}
            </h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {roomTitle} • {isCommunity ? 'Mesa comunitaria con espectadores' : 'Partida privada 1 a 1'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeGame && chatChannelId && (
            <button
              type="button"
              disabled={!!notifiedRoom[`${roomId}_${activeGame}`]}
              onClick={() => handleSendInvite(activeGame)}
              className={`keep-white px-3 py-1.5 rounded-full text-[11px] font-black flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer disabled:cursor-default ${
                notifiedRoom[`${roomId}_${activeGame}`]
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white'
              }`}
              title={
                isCommunity
                  ? 'Enviar invitación al chat de la comunidad'
                  : 'Enviar solicitud de partida al chat privado'
              }
            >
              {notifiedRoom[`${roomId}_${activeGame}`] ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Invitado</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{isCommunity ? 'Invitar sala' : 'Invitar'}</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-white cursor-pointer shrink-0"
            title="Salir del juego"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cuerpo */}
      <div className="flex-1 overflow-y-auto pb-20">
        {!activeGame ? (
          <div className="max-w-md mx-auto p-4 space-y-4">
            <div className="p-4 rounded-3xl bg-gradient-to-br from-pink-500/10 via-purple-500/10 to-cyan-500/10 border border-pink-300/40 dark:border-pink-500/30 space-y-1">
              <p className="text-xs font-black text-pink-600 dark:text-pink-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Juega en vivo sin salir del chat
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Explora cualquier juego libremente. Cuando quieras jugar, toca el botón <strong>Invitar</strong> arriba para enviar la solicitud al chat.
                {isCommunity ? ' Si la mesa se llena, los demás miembros pueden entrar a ver en vivo.' : ''}
              </p>
            </div>

            <div className="space-y-3">
              {GAME_CATALOG.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSelectGame(g.id)}
                  className="w-full text-left p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-pink-400 shadow-sm hover:shadow-md transition-all active:scale-[0.98] flex items-center gap-3.5 cursor-pointer"
                >
                  <div
                    className={`keep-white w-14 h-14 rounded-2xl bg-gradient-to-br ${g.gradient} flex items-center justify-center text-3xl shadow-lg shrink-0`}
                  >
                    {g.emoji}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">{g.name}</h4>
                      <span className="keep-white px-2.5 py-0.5 rounded-full bg-pink-600 text-white text-[10px] font-black">
                        Abrir
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {g.desc}
                    </p>
                    <p className="text-[10px] font-bold text-purple-600 dark:text-purple-400 mt-1 flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {g.players}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : activeGame === 'chess' ? (
          <ChessBoardGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'ludo' ? (
          <LudoBoardGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'connect4' ? (
          <ConnectFourGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'uno' ? (
          <UnoCardGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'tictactoe' ? (
          <TicTacToeGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'battleship' ? (
          <BattleshipGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'hangman' ? (
          <HangmanGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'domino' ? (
          <DominoGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'splendor' ? (
          <SplendorGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'catan' ? (
          <CatanGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : activeGame === 'checkers' ? (
          <CheckersGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        ) : (
          <StopGame roomId={roomId} currentUser={currentUser} isCommunity={isCommunity} />
        )}
      </div>

      {/* Burbuja flotante de chat estilo Messenger (abierta/cerrable sin salir del juego) */}
      <FloatingGameChatBubble
        chatChannelId={chatChannelId}
        chatTitle={roomTitle}
        currentUser={currentUser}
      />
    </div>
  );
};
