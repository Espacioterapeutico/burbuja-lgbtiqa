import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Play, Layers } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';

type UnoColor = 'red' | 'blue' | 'green' | 'yellow';
type UnoValue = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

interface UnoCard {
  id: string;
  color: UnoColor | 'wild';
  value: UnoValue;
}

interface UnoPlayer {
  pin: string;
  name: string;
  avatar: string;
}

interface UnoRoomState {
  players: UnoPlayer[];
  hands: Record<string, UnoCard[]>; // keyed by pin
  deck: UnoCard[];
  discard: UnoCard[];
  activeColor: UnoColor;
  turnIndex: number;
  direction: 1 | -1;
  started: boolean;
  winnerPin: string | null;
  lastLog: string;
  updatedAt: number;
}

interface UnoCardGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const UNO_COLORS: UnoColor[] = ['red', 'blue', 'green', 'yellow'];

const COLOR_STYLES: Record<UnoColor | 'wild', { bg: string; label: string; border: string }> = {
  red: { bg: '#e11d48', label: 'Rojo', border: '#fda4af' },
  blue: { bg: '#2563eb', label: 'Azul', border: '#93c5fd' },
  green: { bg: '#16a34a', label: 'Verde', border: '#86efac' },
  yellow: { bg: '#eab308', label: 'Amarillo', border: '#fde047' },
  wild: { bg: '#0f172a', label: 'Comodín', border: '#f472b6' }
};

function cardSymbol(v: UnoValue): string {
  if (v === 'skip') return '🚫';
  if (v === 'reverse') return '🔁';
  if (v === 'draw2') return '+2';
  if (v === 'wild') return '🌈';
  if (v === 'wild4') return '+4';
  return v;
}

function buildShuffledDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  UNO_COLORS.forEach((color) => {
    deck.push({ id: `c-${seq++}`, color, value: '0' });
    const nums: UnoValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
    nums.forEach((value) => {
      deck.push({ id: `c-${seq++}`, color, value });
      deck.push({ id: `c-${seq++}`, color, value });
    });
  });
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `c-${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `c-${seq++}`, color: 'wild', value: 'wild4' });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function canPlayCard(card: UnoCard, topCard: UnoCard | undefined, activeColor: UnoColor): boolean {
  if (!topCard) return true;
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function createInitialState(): UnoRoomState {
  return {
    players: [],
    hands: {},
    deck: [],
    discard: [],
    activeColor: 'red',
    turnIndex: 0,
    direction: 1,
    started: false,
    winnerPin: null,
    lastLog: 'Únanse a la mesa (2 a 4 jugadores) y toquen Repartir 🃏',
    updatedAt: 0
  };
}

export const UnoCardGame: React.FC<UnoCardGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_uno_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;
  const maxPlayers = isCommunity ? 4 : 2;

  const [roomState, setRoomState] = useState<UnoRoomState>(createInitialState);
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myPlayerIdx = roomState.players.findIndex((p) => p.pin === myPin);
  const isSeated = myPlayerIdx !== -1;
  const isSpectator = !isSeated && (roomState.started || roomState.players.length >= maxPlayers);
  const isMyTurn = roomState.started && !roomState.winnerPin && myPlayerIdx === roomState.turnIndex;
  const topDiscard = roomState.discard[roomState.discard.length - 1];
  const myHand = roomState.hands[myPin] || [];

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('chat_messages')
      .select('text')
      .eq('id', stateRowId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data?.text) return;
        try {
          const parsed = JSON.parse(data.text) as UnoRoomState;
          if (Array.isArray(parsed?.players)) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`uno_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'uno_state' }, ({ payload }: any) => {
        if (Array.isArray(payload?.players)) {
          setRoomState((prev) => (payload.updatedAt >= prev.updatedAt ? payload : prev));
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineCount(Math.max(1, Object.keys(state).length));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          channelRef.current = channel;
          await channel.track({ pin: myPin, name: currentUser.name });
        }
      });

    return () => {
      cancelled = true;
      if (channelRef.current === channel) channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [roomId, stateRowId, myPin, currentUser.id, currentUser.name]);

  const publishState = (next: UnoRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'uno_state',
      payload: next
    });
    supabase
      .from('chat_messages')
      .upsert(
        {
          id: stateRowId,
          community_id: stateChannelId,
          sender_name: currentUser.name,
          sender_avatar: currentUser.avatar || '/logo.svg',
          sender_pronouns: myPin,
          text: JSON.stringify(next)
        },
        { onConflict: 'id' }
      )
      .then(() => {});
  };

  const handleJoin = () => {
    if (isSeated || roomState.started || roomState.players.length >= maxPlayers) return;
    const nextPlayers = [
      ...roomState.players,
      { pin: myPin, name: currentUser.name, avatar: currentUser.avatar || '/logo.svg' }
    ];
    publishState({
      ...roomState,
      players: nextPlayers,
      lastLog: `${currentUser.name} entró a la mesa (${nextPlayers.length}/${maxPlayers})`,
      updatedAt: Date.now()
    });
  };

  const handleStart = () => {
    if (roomState.players.length < 2) return;
    const deck = buildShuffledDeck();
    const hands: Record<string, UnoCard[]> = {};
    roomState.players.forEach((p) => {
      hands[p.pin] = deck.splice(0, 7);
    });

    // Primera carta boca arriba (no comodín)
    let firstIdx = deck.findIndex((c) => c.color !== 'wild');
    if (firstIdx === -1) firstIdx = 0;
    const [firstCard] = deck.splice(firstIdx, 1);
    const activeColor: UnoColor = firstCard.color === 'wild' ? 'red' : firstCard.color;

    publishState({
      players: roomState.players,
      hands,
      deck,
      discard: [firstCard],
      activeColor,
      turnIndex: 0,
      direction: 1,
      started: true,
      winnerPin: null,
      lastLog: `¡Cartas repartidas! Turno de ${roomState.players[0].name} 🃏`,
      updatedAt: Date.now()
    });
  };

  const handleReset = () => {
    setPendingWildCard(null);
    publishState({
      ...createInitialState(),
      players: roomState.players,
      lastLog: 'Mesa reiniciada. Toca Repartir para nueva partida 🃏',
      updatedAt: Date.now()
    });
  };

  const drawCardsFromDeck = (deck: UnoCard[], discard: UnoCard[], count: number) => {
    const nextDeck = [...deck];
    const nextDiscard = [...discard];
    const drawn: UnoCard[] = [];

    for (let i = 0; i < count; i++) {
      if (nextDeck.length === 0 && nextDiscard.length > 1) {
        const top = nextDiscard.pop()!;
        const recycled = [...nextDiscard];
        for (let k = recycled.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          [recycled[k], recycled[j]] = [recycled[j], recycled[k]];
        }
        nextDeck.push(...recycled);
        nextDiscard.length = 0;
        nextDiscard.push(top);
      }
      const card = nextDeck.shift();
      if (card) drawn.push(card);
    }

    return { drawn, nextDeck, nextDiscard };
  };

  const executePlayCard = (card: UnoCard, chosenColor?: UnoColor) => {
    if (!isMyTurn) return;
    const n = roomState.players.length;
    const nextHands: Record<string, UnoCard[]> = {};
    Object.keys(roomState.hands).forEach((k) => {
      nextHands[k] = [...roomState.hands[k]];
    });

    nextHands[myPin] = (nextHands[myPin] || []).filter((c) => c.id !== card.id);
    const nextDiscard = [...roomState.discard, card];
    let nextDeck = [...roomState.deck];
    let nextDirection = roomState.direction;
    const nextColor: UnoColor = card.color === 'wild' ? (chosenColor || 'red') : card.color;

    const won = nextHands[myPin].length === 0;
    if (won) {
      confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
      publishState({
        ...roomState,
        hands: nextHands,
        deck: nextDeck,
        discard: nextDiscard,
        activeColor: nextColor,
        winnerPin: myPin,
        lastLog: `🏆 ¡${currentUser.name} ganó la partida de UNO!`,
        updatedAt: Date.now()
      });
      return;
    }

    let step = 1;
    let actionNote = '';
    if (card.value === 'reverse') {
      if (n === 2) {
        step = 2;
        actionNote = '🔁 Reversa (salta turno)';
      } else {
        nextDirection = (roomState.direction * -1) as 1 | -1;
        actionNote = '🔁 Cambió el sentido';
      }
    } else if (card.value === 'skip') {
      step = 2;
      actionNote = '🚫 Saltó al siguiente jugador';
    } else if (card.value === 'draw2' || card.value === 'wild4') {
      const penalty = card.value === 'wild4' ? 4 : 2;
      const victimIdx = (roomState.turnIndex + nextDirection + n) % n;
      const victim = roomState.players[victimIdx];
      const { drawn, nextDeck: d2, nextDiscard: dis2 } = drawCardsFromDeck(nextDeck, nextDiscard, penalty);
      nextDeck = d2;
      nextDiscard.splice(0, nextDiscard.length, ...dis2);
      nextHands[victim.pin] = [...(nextHands[victim.pin] || []), ...drawn];
      step = 2;
      actionNote = `${victim.name} roba +${penalty} cartas`;
    }

    const nextTurnIndex = (roomState.turnIndex + nextDirection * step + n * 4) % n;
    const unoShout = nextHands[myPin].length === 1 ? ' · 🔥 ¡UNO!' : '';
    const nextPlayerName = roomState.players[nextTurnIndex]?.name || 'Siguiente';

    publishState({
      ...roomState,
      hands: nextHands,
      deck: nextDeck,
      discard: nextDiscard,
      activeColor: nextColor,
      direction: nextDirection,
      turnIndex: nextTurnIndex,
      lastLog: `${currentUser.name} jugó ${cardSymbol(card.value)} (${COLOR_STYLES[nextColor].label})${actionNote ? ` · ${actionNote}` : ''}${unoShout} → Turno de ${nextPlayerName}`,
      updatedAt: Date.now()
    });
    notifyOpponentGameMove({
      targetPin: roomState.players[nextTurnIndex]?.pin,
      actorPin: myPin,
      actorName: currentUser.name,
      gameName: 'UNO',
      emoji: '🃏',
      roomId
    });
  };

  const handleCardTap = (card: UnoCard) => {
    if (!isMyTurn) return;
    if (!canPlayCard(card, topDiscard, roomState.activeColor)) return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
    } else {
      executePlayCard(card);
    }
  };

  const handleDrawCard = () => {
    if (!isMyTurn) return;
    const { drawn, nextDeck, nextDiscard } = drawCardsFromDeck(roomState.deck, roomState.discard, 1);
    const nextHands: Record<string, UnoCard[]> = { ...roomState.hands };
    nextHands[myPin] = [...(nextHands[myPin] || []), ...drawn];
    const n = roomState.players.length;
    const nextTurnIndex = (roomState.turnIndex + roomState.direction + n) % n;

    publishState({
      ...roomState,
      hands: nextHands,
      deck: nextDeck,
      discard: nextDiscard,
      turnIndex: nextTurnIndex,
      lastLog: `${currentUser.name} robó 1 carta → Turno de ${roomState.players[nextTurnIndex]?.name}`,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - roomState.players.length);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Estado + Espectadores */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5 min-w-0">
          {roomState.winnerPin && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
          <span className="truncate">{roomState.lastLog}</span>
        </span>
        {isCommunity && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold shrink-0">
            <Eye className="w-3 h-3" />
            {spectatorCount}
          </span>
        )}
      </div>

      {/* Jugadores en mesa */}
      <div className="w-full grid grid-cols-2 gap-1.5">
        {roomState.players.map((p, idx) => {
          const isTurn = roomState.started && !roomState.winnerPin && roomState.turnIndex === idx;
          const count = (roomState.hands[p.pin] || []).length;
          return (
            <div
              key={p.pin}
              className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-1.5 ${
                isTurn
                  ? 'ring-2 ring-pink-500 bg-pink-50 dark:bg-pink-950/30 border-pink-400'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <img
                  src={p.avatar}
                  alt={p.name}
                  className="w-6 h-6 rounded-full object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/logo.svg';
                  }}
                />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {p.name}
                </span>
              </div>
              {roomState.started && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                    count === 1
                      ? 'keep-white bg-rose-600 text-white animate-pulse'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {count === 1 ? '¡UNO!' : `${count} 🃏`}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Lobby antes de iniciar */}
      {!roomState.started && (
        <div className="w-full flex items-center justify-center gap-2 py-2">
          {!isSeated && roomState.players.length < maxPlayers && (
            <button
              type="button"
              onClick={handleJoin}
              className="keep-white px-4 py-2.5 rounded-2xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <UserPlus className="w-4 h-4" />
              Unirme a la mesa ({roomState.players.length}/{maxPlayers})
            </button>
          )}
          {roomState.players.length >= 2 && isSeated && (
            <button
              type="button"
              onClick={handleStart}
              className="keep-white px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg animate-pulse"
            >
              <Play className="w-4 h-4 fill-current" />
              Repartir Cartas ({roomState.players.length} jugadores)
            </button>
          )}
        </div>
      )}

      {/* Mesa central: Mazo + Carta actual + Color activo */}
      {roomState.started && (
        <div className="w-full p-4 rounded-3xl bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 border border-purple-500/30 shadow-xl flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-200">
            <span>Color activo:</span>
            <span
              className="keep-white px-2.5 py-0.5 rounded-full text-white text-[10px] font-black shadow"
              style={{ backgroundColor: COLOR_STYLES[roomState.activeColor].bg }}
            >
              {COLOR_STYLES[roomState.activeColor].label}
            </span>
            <span className="text-slate-400">{roomState.direction === 1 ? '↻' : '↺'}</span>
          </div>

          <div className="flex items-center justify-center gap-6">
            {/* Mazo para robar */}
            <button
              type="button"
              disabled={!isMyTurn}
              onClick={handleDrawCard}
              className={`keep-white w-20 h-28 rounded-2xl bg-gradient-to-br from-pink-600 via-purple-700 to-slate-900 border-2 border-white/70 shadow-xl flex flex-col items-center justify-center gap-1 text-white transition-transform ${
                isMyTurn ? 'cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-cyan-400' : 'opacity-65'
              }`}
              title="Robar carta del mazo"
            >
              <Layers className="w-5 h-5" />
              <span className="text-[10px] font-black">ROBAR</span>
              <span className="text-[9px] text-pink-200">{roomState.deck.length}</span>
            </button>

            {/* Carta superior del descarte */}
            {topDiscard && (
              <div
                style={{
                  backgroundColor: COLOR_STYLES[topDiscard.color === 'wild' ? roomState.activeColor : topDiscard.color].bg,
                  borderColor: '#ffffff'
                }}
                className="keep-white w-22 h-30 rounded-2xl border-3 shadow-2xl flex flex-col items-center justify-center text-white relative"
              >
                <span className="absolute top-1.5 left-2 text-xs font-black">{cardSymbol(topDiscard.value)}</span>
                <span className="text-3xl font-black drop-shadow">{cardSymbol(topDiscard.value)}</span>
                <span className="absolute bottom-1.5 right-2 text-xs font-black">{cardSymbol(topDiscard.value)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selector de color al jugar Comodín / +4 */}
      {pendingWildCard && (
        <div className="w-full p-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-pink-400 shadow-lg space-y-2 text-center animate-in zoom-in-95">
          <p className="text-xs font-black text-slate-900 dark:text-white">
            Elige el nuevo color para {cardSymbol(pendingWildCard.value)}:
          </p>
          <div className="grid grid-cols-4 gap-2">
            {UNO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  const cardToPlay = pendingWildCard;
                  setPendingWildCard(null);
                  executePlayCard(cardToPlay, c);
                }}
                style={{ backgroundColor: COLOR_STYLES[c].bg }}
                className="keep-white py-2.5 rounded-xl text-white text-xs font-black shadow active:scale-95 cursor-pointer"
              >
                {COLOR_STYLES[c].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tu mano de cartas (solo visible para ti) */}
      {roomState.started && isSeated && (
        <div className="w-full space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
              Tus cartas ({myHand.length}) {isMyTurn ? '· ¡Tu turno!' : ''}
            </span>
            {isMyTurn && (
              <span className="text-[10px] font-bold text-pink-600 dark:text-pink-400">
                Toca una carta brillante o roba
              </span>
            )}
          </div>

          <div className="flex items-end gap-1.5 overflow-x-auto pb-2 pt-3 px-1">
            {myHand.map((card) => {
              const playable = isMyTurn && canPlayCard(card, topDiscard, roomState.activeColor);
              const style = COLOR_STYLES[card.color];
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={!playable}
                  onClick={() => handleCardTap(card)}
                  style={{ backgroundColor: style.bg, borderColor: style.border }}
                  className={`keep-white w-14 h-20 rounded-xl border-2 text-white flex flex-col items-center justify-center shrink-0 relative shadow-md transition-all ${
                    playable
                      ? '-translate-y-2 ring-2 ring-pink-400 cursor-pointer hover:scale-105 active:scale-95'
                      : 'opacity-60'
                  }`}
                >
                  <span className="absolute top-1 left-1.5 text-[10px] font-black">{cardSymbol(card.value)}</span>
                  <span className="text-xl font-black drop-shadow">{cardSymbol(card.value)}</span>
                  <span className="absolute bottom-1 right-1.5 text-[10px] font-black">{cardSymbol(card.value)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {roomState.started && isSpectator && (
        <p className="text-xs font-bold text-purple-600 dark:text-purple-400">
          👁️ Estás viendo esta partida como espectador
        </p>
      )}

      <button
        type="button"
        onClick={handleReset}
        className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {roomState.winnerPin ? 'Nueva partida' : 'Reiniciar mesa'}
      </button>
    </div>
  );
};
