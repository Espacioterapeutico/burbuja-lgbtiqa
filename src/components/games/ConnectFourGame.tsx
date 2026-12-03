import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Flame, Trophy } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

type CellVal = 0 | 1 | 2;

interface C4Seat {
  pin: string;
  name: string;
  avatar: string;
}

interface C4RoomState {
  board: CellVal[][]; // 6 rows x 7 cols
  p1: C4Seat | null;
  p2: C4Seat | null;
  turn: 1 | 2;
  winner: 0 | 1 | 2 | 'draw';
  winCells: [number, number][];
  lastCell: [number, number] | null;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface ConnectFourGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const ROWS = 6;
const COLS = 7;

function createEmptyBoard(): CellVal[][] {
  return Array.from({ length: ROWS }, () => Array<CellVal>(COLS).fill(0));
}

function checkWinner(board: CellVal[][]): { winner: 0 | 1 | 2 | 'draw'; winCells: [number, number][] } {
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const val = board[r][c];
      if (!val) continue;
      for (const [dr, dc] of dirs) {
        const cells: [number, number][] = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr][nc] === val) {
            cells.push([nr, nc]);
          } else {
            break;
          }
        }
        if (cells.length === 4) {
          return { winner: val, winCells: cells };
        }
      }
    }
  }
  const isFull = board[0].every((v) => v !== 0);
  return { winner: isFull ? 'draw' : 0, winCells: [] };
}

export const ConnectFourGame: React.FC<ConnectFourGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_c4_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<C4RoomState>(() => ({
    board: createEmptyBoard(),
    p1: null,
    p2: null,
    turn: 1,
    winner: 0,
    winCells: [],
    lastCell: null,
    updatedAt: 0
  }));
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myPlayer: 1 | 2 | null =
    roomState.p1?.pin === myPin ? 1 : roomState.p2?.pin === myPin ? 2 : null;
  const isSpectator = !myPlayer && !!roomState.p1 && !!roomState.p2;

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
          const parsed = JSON.parse(data.text) as C4RoomState;
          if (parsed?.board) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`c4_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'c4_state' }, ({ payload }: any) => {
        if (payload?.board) {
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

  const publishState = (next: C4RoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'c4_state',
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

  const [turnHint, setTurnHint] = useState<string | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const showHint = (msg: string) => {
    setTurnHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setTurnHint(null), 2400);
  };

  const hasMoves = roomState.board.some((row) => row.some((c) => c !== 0));
  const isInProgress = hasMoves && roomState.winner === 0;

  const handleSit = (slot: 1 | 2) => {
    if (isInProgress && myPlayer && myPlayer !== slot) {
      showHint('No puedes cambiar de color en medio de la partida.');
      return;
    }
    const existing = slot === 1 ? roomState.p1 : roomState.p2;
    if (existing && existing.pin !== myPin) {
      showHint(`Esa ficha ya la tiene ${existing.name}.`);
      return;
    }
    const seat: C4Seat = {
      pin: myPin,
      name: currentUser.name,
      avatar: currentUser.avatar || '/logo.svg'
    };
    publishState({
      ...roomState,
      p1: slot === 1 ? seat : roomState.p1?.pin === myPin ? null : roomState.p1,
      p2: slot === 2 ? seat : roomState.p2?.pin === myPin ? null : roomState.p2,
      updatedAt: Date.now()
    });
  };

  const handleDropInCol = (col: number) => {
    if (roomState.winner !== 0) return;
    if (!myPlayer) {
      showHint('Elige Ficha Roja 🔴 o Ficha Amarilla 🟡 arriba antes de jugar.');
      return;
    }
    if (myPlayer !== roomState.turn) {
      const turnSeat = roomState.turn === 1 ? roomState.p1 : roomState.p2;
      showHint(
        turnSeat
          ? `Es turno de ${turnSeat.name} (${roomState.turn === 1 ? '🔴' : '🟡'}).`
          : `Esperando al jugador ${roomState.turn === 1 ? 'Rojo 🔴' : 'Amarillo 🟡'}.`
      );
      return;
    }

    let targetRow = -1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (roomState.board[r][col] === 0) {
        targetRow = r;
        break;
      }
    }
    if (targetRow === -1) return;

    const nextBoard = roomState.board.map((row) => [...row]) as CellVal[][];
    nextBoard[targetRow][col] = roomState.turn;

    const { winner, winCells } = checkWinner(nextBoard);
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;

    if (winner === 1 || winner === 2) {
      confetti({ particleCount: 60, spread: 75, origin: { y: 0.6 } });
      if (!resultRecorded) {
        const winSeat = winner === 1 ? roomState.p1 : roomState.p2;
        nextStats = recordGameWin(
          nextStats,
          winSeat ? { pin: winSeat.pin, name: winSeat.name } : { pin: myPin, name: currentUser.name }
        );
        resultRecorded = true;
      }
    } else if (winner === 'draw' && !resultRecorded) {
      nextStats = recordGameWin(nextStats, null);
      resultRecorded = true;
    }

    const nextTurn: 1 | 2 = roomState.turn === 1 ? 2 : 1;
    publishState({
      ...roomState,
      board: nextBoard,
      turn: nextTurn,
      winner,
      winCells,
      lastCell: [targetRow, col],
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });
    const nextSeat = nextTurn === 1 ? roomState.p1 : roomState.p2;
    notifyOpponentGameMove({
      targetPin: nextSeat?.pin,
      actorPin: myPin,
      actorName: currentUser.name,
      gameName: 'Conecta 4',
      emoji: '🔴',
      roomId
    });
  };

  const handleReset = () => {
    publishState({
      board: createEmptyBoard(),
      p1: roomState.p1,
      p2: roomState.p2,
      turn: 1,
      winner: 0,
      winCells: [],
      lastCell: null,
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - (roomState.p1 ? 1 : 0) - (roomState.p2 ? 1 : 0));
  const statusText = (() => {
    if (roomState.winner === 1) return `🏆 ¡Ganó ${roomState.p1?.name || 'Rojo'}!`;
    if (roomState.winner === 2) return `🏆 ¡Ganó ${roomState.p2?.name || 'Amarillo'}!`;
    if (roomState.winner === 'draw') return '🤝 ¡Empate!';
    return roomState.turn === 1
      ? `Turno de ${roomState.p1?.name || 'Rojo'} 🔴`
      : `Turno de ${roomState.p2?.name || 'Amarillo'} 🟡`;
  })();

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
          {roomState.winner !== 0 && roomState.winner !== 'draw' && <Crown className="w-4 h-4 text-amber-500" />}
          <span>{statusText}</span>
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {isCommunity && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
              <Eye className="w-3 h-3" />
              {spectatorCount}
            </span>
          )}
          {isSpectator && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 text-[10px] font-black">
              Espectador
            </span>
          )}
        </div>
      </div>

      {/* Asientos + Marcador */}
      <div className="w-full grid grid-cols-2 gap-2">
        {([1, 2] as const).map((slot) => {
          const seat = slot === 1 ? roomState.p1 : roomState.p2;
          const isTurn = roomState.winner === 0 && roomState.turn === slot;
          const seatWins = seat ? roomState.stats?.winsByPin?.[seat.pin]?.wins || 0 : 0;
          const isMeSeat = seat?.pin === myPin;
          return (
            <div
              key={slot}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                isTurn
                  ? 'bg-pink-50 dark:bg-pink-950/30 border-pink-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 h-5 rounded-full shrink-0 border-2 border-white shadow ${
                    slot === 1 ? 'bg-rose-500' : 'bg-amber-400'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>{slot === 1 ? 'Ficha Roja' : 'Ficha Amarilla'}</span>
                    {isMeSeat && (
                      <span className="px-1 rounded bg-pink-500/15 text-pink-600 dark:text-pink-300 text-[9px] font-black">
                        Tú
                      </span>
                    )}
                  </p>
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                    {seat ? seat.name : 'Disponible'}
                  </p>
                </div>
              </div>
              {seat ? (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black shrink-0">
                  <Trophy className="w-3 h-3" />
                  {seatWins}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSit(slot)}
                  className="keep-white px-2.5 py-1 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-3 h-3" />
                  Jugar
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Racha + aviso de turno */}
      {((roomState.stats?.gamesPlayed || 0) > 0 || turnHint) && (
        <div className="w-full flex flex-wrap items-center justify-center gap-2">
          {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}{' '}
              {roomState.stats.streakCount === 1 ? 'victoria' : 'seguidas'}
            </span>
          )}
          {roomState.stats && roomState.stats.draws > 0 && (
            <span className="px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
              🤝 {roomState.stats.draws} {roomState.stats.draws === 1 ? 'empate' : 'empates'}
            </span>
          )}
          {turnHint && (
            <span className="w-full text-center px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 text-[11px] font-bold animate-in fade-in duration-150">
              {turnHint}
            </span>
          )}
        </div>
      )}

      {/* Tablero 7x6 */}
      <div className="w-full max-w-[360px] p-2.5 rounded-3xl bg-gradient-to-b from-indigo-600 to-indigo-800 border-4 border-indigo-900 shadow-2xl select-none">
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}
        >
          {roomState.board.map((row, rIdx) =>
            row.map((cell, cIdx) => {
              const isWin = roomState.winCells.some(([wr, wc]) => wr === rIdx && wc === cIdx);
              const isLast = roomState.lastCell?.[0] === rIdx && roomState.lastCell?.[1] === cIdx;
              return (
                <button
                  key={`${rIdx}-${cIdx}`}
                  type="button"
                  onClick={() => handleDropInCol(cIdx)}
                  aria-label={`Columna ${cIdx + 1}`}
                  className="aspect-square rounded-full bg-indigo-950/80 p-0.5 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                >
                  <div
                    className={`w-full h-full rounded-full transition-all duration-200 ${
                      cell === 1
                        ? 'bg-gradient-to-br from-rose-400 to-rose-600 shadow-inner'
                        : cell === 2
                        ? 'bg-gradient-to-br from-amber-300 to-amber-500 shadow-inner'
                        : 'bg-slate-900/70'
                    } ${
                      isWin
                        ? 'ring-3 ring-white scale-105 animate-pulse'
                        : isLast
                        ? 'ring-2 ring-cyan-300'
                        : ''
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>
      </div>

      <p className="text-[10px] text-slate-500 dark:text-slate-400">
        Toca cualquier columna para dejar caer tu ficha
      </p>

      {/* Reiniciar / Revancha */}
      <button
        type="button"
        onClick={handleReset}
        className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {roomState.winner !== 0 ? 'Revancha' : 'Reiniciar tablero'}
      </button>
    </div>
  );
};
