import React, { useState, useEffect, useRef } from 'react';
import { Dices, RotateCcw, Eye, Crown, UserPlus, Play } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';

type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

interface LudoSeat {
  pin: string;
  name: string;
  avatar: string;
}

interface LudoRoomState {
  seats: Record<LudoColor, LudoSeat | null>;
  tokens: Record<LudoColor, [number, number, number, number]>; // -1 yard, 0..50 track, 51..55 home lane, 56 goal
  started: boolean;
  turn: LudoColor;
  dice: number | null;
  mustMove: boolean;
  winner: LudoColor | null;
  lastLog: string;
  updatedAt: number;
}

interface LudoBoardGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

const COLOR_META: Record<
  LudoColor,
  { label: string; bg: string; lightBg: string; border: string; text: string; startOffset: number }
> = {
  red: { label: 'Rojo', bg: '#e11d48', lightBg: '#ffe4e6', border: '#fb7185', text: '#be123c', startOffset: 0 },
  green: { label: 'Verde', bg: '#16a34a', lightBg: '#dcfce7', border: '#4ade80', text: '#15803d', startOffset: 13 },
  yellow: { label: 'Amarillo', bg: '#eab308', lightBg: '#fef9c3', border: '#facc15', text: '#a16207', startOffset: 26 },
  blue: { label: 'Azul', bg: '#2563eb', lightBg: '#dbeafe', border: '#60a5fa', text: '#1d4ed8', startOffset: 39 }
};

// 52 casillas del recorrido exterior en cuadrícula 15x15 [row, col]
const TRACK_COORDS: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const HOME_LANES: Record<LudoColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

const YARD_SLOTS: Record<LudoColor, [number, number][]> = {
  red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
  green: [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
  yellow: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
  blue: [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]]
};

const GOAL_SLOTS: Record<LudoColor, [number, number]> = {
  red: [7, 6.2],
  green: [6.2, 7],
  yellow: [7, 7.8],
  blue: [7.8, 7]
};

const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

function createInitialState(): LudoRoomState {
  return {
    seats: { red: null, green: null, yellow: null, blue: null },
    tokens: {
      red: [-1, -1, -1, -1],
      green: [-1, -1, -1, -1],
      yellow: [-1, -1, -1, -1],
      blue: [-1, -1, -1, -1]
    },
    started: false,
    turn: 'red',
    dice: null,
    mustMove: false,
    winner: null,
    lastLog: 'Únanse a la mesa (2 a 4 jugadores) y toquen Iniciar 🎲',
    updatedAt: 0
  };
}

function getTokenCoord(color: LudoColor, pos: number, tokenIdx: number): [number, number] {
  if (pos === -1) return YARD_SLOTS[color][tokenIdx];
  if (pos >= 56) return GOAL_SLOTS[color];
  if (pos >= 51) return HOME_LANES[color][pos - 51];
  const globalIdx = (COLOR_META[color].startOffset + pos) % 52;
  return TRACK_COORDS[globalIdx];
}

function canTokenMove(pos: number, dice: number): boolean {
  if (pos === 56) return false;
  if (pos === -1) return dice === 6;
  return pos + dice <= 56;
}

export const LudoBoardGame: React.FC<LudoBoardGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_ludo_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<LudoRoomState>(createInitialState);
  const [isRolling, setIsRolling] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myColor: LudoColor | null =
    COLORS.find((c) => roomState.seats[c]?.pin === myPin) || null;
  const seatedColors = COLORS.filter((c) => !!roomState.seats[c]);
  const isSpectator = !myColor && (roomState.started || seatedColors.length >= (isCommunity ? 4 : 2));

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
          const parsed = JSON.parse(data.text) as LudoRoomState;
          if (parsed?.seats && parsed?.tokens) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`ludo_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'ludo_state' }, ({ payload }: any) => {
        if (payload?.seats && payload?.tokens) {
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

  const publishState = (next: LudoRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'ludo_state',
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

  const getNextTurnColor = (current: LudoColor, seats: Record<LudoColor, LudoSeat | null>): LudoColor => {
    const active = COLORS.filter((c) => !!seats[c]);
    if (active.length === 0) return current;
    const idx = active.indexOf(current);
    return active[(idx + 1) % active.length];
  };

  const handleJoinSeat = (preferred?: LudoColor) => {
    if (myColor || roomState.started) return;
    // En 1 a 1 preferimos esquinas opuestas (Rojo vs Amarillo)
    const order: LudoColor[] = isCommunity ? ['red', 'green', 'yellow', 'blue'] : ['red', 'yellow'];
    const slot = preferred && !roomState.seats[preferred]
      ? preferred
      : order.find((c) => !roomState.seats[c]);
    if (!slot) return;

    const nextSeats = {
      ...roomState.seats,
      [slot]: { pin: myPin, name: currentUser.name, avatar: currentUser.avatar || '/logo.svg' }
    };
    const count = COLORS.filter((c) => !!nextSeats[c]).length;
    publishState({
      ...roomState,
      seats: nextSeats,
      lastLog: `${currentUser.name} se sentó en ${COLOR_META[slot].label} (${count} en mesa)`,
      updatedAt: Date.now()
    });
  };

  const handleStartMatch = () => {
    if (seatedColors.length < 2) return;
    publishState({
      ...roomState,
      started: true,
      turn: seatedColors[0],
      dice: null,
      mustMove: false,
      winner: null,
      lastLog: `¡Partida iniciada! Turno de ${roomState.seats[seatedColors[0]]?.name} (${COLOR_META[seatedColors[0]].label})`,
      updatedAt: Date.now()
    });
  };

  const handleResetMatch = () => {
    const fresh = createInitialState();
    fresh.seats = roomState.seats;
    fresh.updatedAt = Date.now();
    publishState(fresh);
  };

  const isMyTurn = roomState.started && !roomState.winner && myColor === roomState.turn;

  const handleRollDice = () => {
    if (!isMyTurn || roomState.mustMove || isRolling) return;
    setIsRolling(true);

    window.setTimeout(() => {
      setIsRolling(false);
      const rolled = Math.floor(Math.random() * 6) + 1;
      const myTokens = roomState.tokens[roomState.turn];
      const movableIndices = myTokens
        .map((pos, idx) => (canTokenMove(pos, rolled) ? idx : -1))
        .filter((idx) => idx !== -1);

      if (movableIndices.length === 0) {
        const nextTurn = getNextTurnColor(roomState.turn, roomState.seats);
        publishState({
          ...roomState,
          dice: rolled,
          mustMove: false,
          turn: nextTurn,
          lastLog: `${currentUser.name} sacó ${rolled} (sin jugadas). Turno de ${roomState.seats[nextTurn]?.name || COLOR_META[nextTurn].label}`,
          updatedAt: Date.now()
        });
      } else {
        publishState({
          ...roomState,
          dice: rolled,
          mustMove: true,
          lastLog: `${currentUser.name} sacó ${rolled} 🎲 — toca una ficha brillante para mover`,
          updatedAt: Date.now()
        });
      }
    }, 360);
  };

  const handleMoveToken = (tokenIdx: number) => {
    if (!isMyTurn || !roomState.mustMove || !roomState.dice || !myColor) return;
    const dice = roomState.dice;
    const currentPos = roomState.tokens[myColor][tokenIdx];
    if (!canTokenMove(currentPos, dice)) return;

    const nextTokens: Record<LudoColor, [number, number, number, number]> = {
      red: [...roomState.tokens.red] as [number, number, number, number],
      green: [...roomState.tokens.green] as [number, number, number, number],
      yellow: [...roomState.tokens.yellow] as [number, number, number, number],
      blue: [...roomState.tokens.blue] as [number, number, number, number]
    };

    const newPos = currentPos === -1 ? 0 : currentPos + dice;
    nextTokens[myColor][tokenIdx] = newPos;

    let capturedName: string | null = null;
    // Verificar captura si cayó en el recorrido exterior y NO es casilla segura
    if (newPos >= 0 && newPos <= 50) {
      const landedGlobal = (COLOR_META[myColor].startOffset + newPos) % 52;
      if (!SAFE_TRACK_INDICES.has(landedGlobal)) {
        COLORS.forEach((otherColor) => {
          if (otherColor === myColor) return;
          nextTokens[otherColor] = nextTokens[otherColor].map((oppPos) => {
            if (oppPos >= 0 && oppPos <= 50) {
              const oppGlobal = (COLOR_META[otherColor].startOffset + oppPos) % 52;
              if (oppGlobal === landedGlobal) {
                capturedName = roomState.seats[otherColor]?.name || COLOR_META[otherColor].label;
                return -1;
              }
            }
            return oppPos;
          }) as [number, number, number, number];
        });
      }
    }

    const won = nextTokens[myColor].every((p) => p === 56);
    if (won) {
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
    }

    const getsExtraTurn = !won && (dice === 6 || !!capturedName || newPos === 56);
    const nextTurn = getsExtraTurn ? myColor : getNextTurnColor(myColor, roomState.seats);

    const logMsg = won
      ? `🏆 ¡${currentUser.name} (${COLOR_META[myColor].label}) ganó la partida de Ludo!`
      : capturedName
      ? `💥 ¡${currentUser.name} comió una ficha de ${capturedName} y repite turno!`
      : newPos === 56
      ? `⭐ ¡${currentUser.name} coronó una ficha y repite turno!`
      : dice === 6
      ? `🎲 ${currentUser.name} sacó 6 y repite turno`
      : `Turno de ${roomState.seats[nextTurn]?.name || COLOR_META[nextTurn].label}`;

    publishState({
      ...roomState,
      tokens: nextTokens,
      turn: nextTurn,
      dice: null,
      mustMove: false,
      winner: won ? myColor : null,
      lastLog: logMsg,
      updatedAt: Date.now()
    });
    if (!won && nextTurn !== myColor) {
      notifyOpponentGameMove({
        targetPin: roomState.seats[nextTurn]?.pin,
        actorPin: myPin,
        actorName: currentUser.name,
        gameName: 'Ludo',
        emoji: '🎲',
        roomId
      });
    }
  };

  const spectatorCount = Math.max(0, onlineCount - seatedColors.length);

  // Construir mapa rápido de celdas para renderizar el tablero 15x15
  const getCellStyle = (r: number, c: number) => {
    // 4 esquinas (casas 6x6)
    if (r < 6 && c < 6) return { bg: COLOR_META.red.bg, isYard: true };
    if (r < 6 && c > 8) return { bg: COLOR_META.green.bg, isYard: true };
    if (r > 8 && c > 8) return { bg: COLOR_META.yellow.bg, isYard: true };
    if (r > 8 && c < 6) return { bg: COLOR_META.blue.bg, isYard: true };

    // Centro 3x3 (meta)
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return { bg: '#0f172a', isCenter: true };

    // Pasillos de casa
    if (r === 7 && c >= 1 && c <= 5) return { bg: COLOR_META.red.lightBg, accent: COLOR_META.red.bg };
    if (c === 7 && r >= 1 && r <= 5) return { bg: COLOR_META.green.lightBg, accent: COLOR_META.green.bg };
    if (r === 7 && c >= 9 && c <= 13) return { bg: COLOR_META.yellow.lightBg, accent: COLOR_META.yellow.bg };
    if (c === 7 && r >= 9 && r <= 13) return { bg: COLOR_META.blue.lightBg, accent: COLOR_META.blue.bg };

    // Salidas de color
    if (r === 6 && c === 1) return { bg: COLOR_META.red.bg, isSafe: true };
    if (r === 1 && c === 8) return { bg: COLOR_META.green.bg, isSafe: true };
    if (r === 8 && c === 13) return { bg: COLOR_META.yellow.bg, isSafe: true };
    if (r === 13 && c === 6) return { bg: COLOR_META.blue.bg, isSafe: true };

    // Estrellas seguras adicionales
    const idx = TRACK_COORDS.findIndex(([tr, tc]) => tr === r && tc === c);
    if (idx !== -1 && SAFE_TRACK_INDICES.has(idx)) {
      return { bg: '#f1f5f9', isSafe: true };
    }

    return { bg: '#ffffff' };
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2.5 p-3">
      {/* Estado superior + Espectadores */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5 min-w-0">
          {roomState.winner && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
          <span className="truncate">{roomState.lastLog}</span>
        </span>
        {isCommunity && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold shrink-0">
            <Eye className="w-3 h-3" />
            {spectatorCount}
          </span>
        )}
      </div>

      {/* Asientos de jugadores */}
      <div className={`w-full grid gap-1.5 ${isCommunity ? 'grid-cols-2' : 'grid-cols-2'}`}>
        {(isCommunity ? COLORS : (['red', 'yellow'] as LudoColor[])).map((color) => {
          const seat = roomState.seats[color];
          const meta = COLOR_META[color];
          const isCurrentTurn = roomState.started && !roomState.winner && roomState.turn === color;
          return (
            <div
              key={color}
              className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition-all ${
                isCurrentTurn
                  ? 'ring-2 ring-pink-500 bg-pink-50/70 dark:bg-pink-950/30 border-pink-400'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow" style={{ backgroundColor: meta.bg }} />
                <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                  {seat ? seat.name : meta.label}
                </span>
              </div>
              {!seat && !roomState.started && !myColor && (
                <button
                  type="button"
                  onClick={() => handleJoinSeat(color)}
                  className="keep-white px-2 py-0.5 rounded-lg bg-pink-600 text-white text-[10px] font-black flex items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-2.5 h-2.5" />
                  Unirme
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Botón iniciar partida cuando hay >= 2 jugadores */}
      {!roomState.started && (
        <div className="w-full flex items-center justify-center gap-2">
          {!myColor && seatedColors.length < (isCommunity ? 4 : 2) && (
            <button
              type="button"
              onClick={() => handleJoinSeat()}
              className="keep-white px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Unirme a la mesa
            </button>
          )}
          {seatedColors.length >= 2 && myColor && (
            <button
              type="button"
              onClick={handleStartMatch}
              className="keep-white px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg animate-pulse"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Iniciar Partida ({seatedColors.length} jugadores)
            </button>
          )}
        </div>
      )}

      {/* Tablero 15x15 interactivo */}
      <div className="relative w-full aspect-square max-w-[352px] rounded-2xl overflow-hidden border-4 border-slate-800 shadow-2xl bg-white select-none">
        <div
          className="w-full h-full grid"
          style={{
            gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(15, minmax(0, 1fr))'
          }}
        >
          {Array.from({ length: 15 * 15 }).map((_, idx) => {
            const r = Math.floor(idx / 15);
            const c = idx % 15;
            const st = getCellStyle(r, c);
            return (
              <div
                key={idx}
                style={{ backgroundColor: st.bg }}
                className="border-[0.5px] border-slate-300/60 flex items-center justify-center text-[9px]"
              >
                {st.isSafe && <span className="opacity-70">★</span>}
                {r === 7 && c === 7 && <span className="text-sm">🏆</span>}
              </div>
            );
          })}
        </div>

        {/* Capa de fichas (posicionadas en porcentaje sobre 15x15) */}
        {COLORS.map((color) => {
          if (!roomState.seats[color] && roomState.started) return null;
          return roomState.tokens[color].map((pos, tIdx) => {
            const [r, c] = getTokenCoord(color, pos, tIdx);
            const movable =
              isMyTurn &&
              roomState.mustMove &&
              myColor === color &&
              !!roomState.dice &&
              canTokenMove(pos, roomState.dice);

            // Pequeño desplazamiento si varias fichas comparten casilla
            const jitterX = (tIdx % 2 === 0 ? -1 : 1) * (pos >= 0 && pos < 56 ? 0.14 : 0);
            const jitterY = (tIdx < 2 ? -1 : 1) * (pos >= 0 && pos < 56 ? 0.14 : 0);

            return (
              <button
                key={`${color}-${tIdx}`}
                type="button"
                onClick={() => handleMoveToken(tIdx)}
                disabled={!movable}
                style={{
                  top: `${((r + 0.5 + jitterY) / 15) * 100}%`,
                  left: `${((c + 0.5 + jitterX) / 15) * 100}%`,
                  backgroundColor: COLOR_META[color].bg
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.6%] h-[5.6%] min-w-[18px] min-h-[18px] rounded-full border-2 border-white shadow-md transition-all duration-300 flex items-center justify-center ${
                  movable
                    ? 'z-30 scale-125 ring-3 ring-pink-400 animate-bounce cursor-pointer'
                    : 'z-10 pointer-events-none'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white/80" />
              </button>
            );
          });
        })}
      </div>

      {/* Controles de Dado + Reiniciar */}
      <div className="w-full flex items-center justify-between gap-2 px-1">
        {roomState.started && !roomState.winner ? (
          <button
            type="button"
            disabled={!isMyTurn || roomState.mustMove || isRolling}
            onClick={handleRollDice}
            className="keep-white flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
          >
            <Dices className={`w-4 h-4 ${isRolling ? 'animate-spin' : ''}`} />
            <span>
              {isRolling
                ? 'Lanzando dado...'
                : isSpectator
                ? 'Modo Espectador 👁️'
                : isMyTurn
                ? roomState.mustMove && roomState.dice
                  ? `Sacaste ${DICE_FACES[roomState.dice - 1]} (${roomState.dice}) · Toca tu ficha`
                  : 'Lanzar Dado 🎲'
                : `Esperando a ${roomState.seats[roomState.turn]?.name || COLOR_META[roomState.turn].label}...`}
            </span>
          </button>
        ) : (
          <div className="flex-1 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {roomState.winner ? '¡Partida terminada!' : 'Esperando jugadores...'}
          </div>
        )}

        <button
          type="button"
          onClick={handleResetMatch}
          className="p-2.5 rounded-2xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white cursor-pointer shrink-0"
          title="Reiniciar mesa"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
