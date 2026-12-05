import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Flame, Trophy, ArrowLeftRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

type Mark = '' | 'X' | 'O';

interface TTTSeat {
  pin: string;
  name: string;
  avatar: string;
}

interface TTTRoomState {
  board: Mark[]; // 9 cells
  xSeat: TTTSeat | null;
  oSeat: TTTSeat | null;
  turn: 'X' | 'O';
  winner: '' | 'X' | 'O' | 'draw';
  winLine: number[];
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface TicTacToeGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function checkBoardWinner(board: Mark[]): { winner: '' | 'X' | 'O' | 'draw'; winLine: number[] } {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], winLine: line };
    }
  }
  if (board.every((cell) => cell !== '')) {
    return { winner: 'draw', winLine: [] };
  }
  return { winner: '', winLine: [] };
}

export const TicTacToeGame: React.FC<TicTacToeGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_ttt_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<TTTRoomState>({
    board: Array(9).fill(''),
    xSeat: null,
    oSeat: null,
    turn: 'X',
    winner: '',
    winLine: [],
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });
  const [onlineCount, setOnlineCount] = useState(1);
  const [turnHint, setTurnHint] = useState<string | null>(null);
  const channelRef = useRef<any>(null);
  const hintTimerRef = useRef<number | null>(null);

  const showHint = (msg: string) => {
    setTurnHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setTurnHint(null), 2400);
  };

  const myMark: 'X' | 'O' | null =
    roomState.xSeat?.pin === myPin ? 'X' : roomState.oSeat?.pin === myPin ? 'O' : null;
  const isSpectator = !myMark && !!roomState.xSeat && !!roomState.oSeat;
  const hasMoves = roomState.board.some((c) => c !== '');
  const isInProgress = hasMoves && !roomState.winner;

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
          const parsed = JSON.parse(data.text) as TTTRoomState;
          if (Array.isArray(parsed?.board) && parsed.board.length === 9) {
            setRoomState(parsed);
          }
        } catch {}
      });

    const channel = supabase.channel(`ttt_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'ttt_state' }, ({ payload }: any) => {
        if (Array.isArray(payload?.board)) {
          setRoomState((prev) => (payload.updatedAt >= prev.updatedAt ? payload : prev));
        }
      })
      .on('presence', { event: 'sync' }, () => {
        setOnlineCount(Math.max(1, Object.keys(channel.presenceState()).length));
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

  const publishState = (next: TTTRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'ttt_state',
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

  const handleSit = (mark: 'X' | 'O') => {
    if (isInProgress && myMark && myMark !== mark) {
      showHint('No puedes cambiar de ficha en medio de la partida.');
      return;
    }
    const existing = mark === 'X' ? roomState.xSeat : roomState.oSeat;
    if (existing && existing.pin !== myPin) {
      showHint(`Esa ficha ya la ocupa ${existing.name}.`);
      return;
    }
    const seat: TTTSeat = {
      pin: myPin,
      name: currentUser.name,
      avatar: currentUser.avatar || '/logo.svg'
    };
    publishState({
      ...roomState,
      xSeat: mark === 'X' ? seat : roomState.xSeat?.pin === myPin ? null : roomState.xSeat,
      oSeat: mark === 'O' ? seat : roomState.oSeat?.pin === myPin ? null : roomState.oSeat,
      updatedAt: Date.now()
    });
  };

  const handleCellClick = (idx: number) => {
    if (roomState.winner || roomState.board[idx]) return;
    if (!myMark) {
      showHint('Elige ❌ o ⭕ arriba antes de jugar.');
      return;
    }
    if (myMark !== roomState.turn) {
      const turnSeat = roomState.turn === 'X' ? roomState.xSeat : roomState.oSeat;
      showHint(
        turnSeat
          ? `Es turno de ${turnSeat.name} (${roomState.turn === 'X' ? '❌' : '⭕'}).`
          : `Esperando a que alguien tome ${roomState.turn === 'X' ? '❌' : '⭕'}.`
      );
      return;
    }

    const nextBoard = [...roomState.board];
    nextBoard[idx] = roomState.turn;
    const { winner, winLine } = checkBoardWinner(nextBoard);
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;

    if (winner === 'X' || winner === 'O') {
      confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
      if (!resultRecorded) {
        const winSeat = winner === 'X' ? roomState.xSeat : roomState.oSeat;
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

    const nextTurn: 'X' | 'O' = roomState.turn === 'X' ? 'O' : 'X';
    publishState({
      ...roomState,
      board: nextBoard,
      turn: nextTurn,
      winner,
      winLine,
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });

    const nextSeat = nextTurn === 'X' ? roomState.xSeat : roomState.oSeat;
    notifyOpponentGameMove({
      targetPin: nextSeat?.pin,
      actorPin: myPin,
      actorName: currentUser.name,
      gameName: 'La Vieja',
      emoji: '⭕',
      roomId
    });
  };

  const handleReset = (swapSides = false) => {
    publishState({
      board: Array(9).fill(''),
      xSeat: swapSides ? roomState.oSeat : roomState.xSeat,
      oSeat: swapSides ? roomState.xSeat : roomState.oSeat,
      turn: 'X',
      winner: '',
      winLine: [],
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - (roomState.xSeat ? 1 : 0) - (roomState.oSeat ? 1 : 0));
  const statusText = (() => {
    if (roomState.winner === 'X') return `🏆 ¡Ganó ${roomState.xSeat?.name || 'X'} (❌)!`;
    if (roomState.winner === 'O') return `🏆 ¡Ganó ${roomState.oSeat?.name || 'O'} (⭕)!`;
    if (roomState.winner === 'draw') return '🤝 ¡Empate!';
    return roomState.turn === 'X'
      ? `Turno de ${roomState.xSeat?.name || 'X'} ❌`
      : `Turno de ${roomState.oSeat?.name || 'O'} ⭕`;
  })();

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
          {roomState.winner && roomState.winner !== 'draw' && <Crown className="w-4 h-4 text-amber-500" />}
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

      {/* Asientos ❌ vs ⭕ + Marcador */}
      <div className="w-full grid grid-cols-2 gap-2">
        {(['X', 'O'] as const).map((mark) => {
          const seat = mark === 'X' ? roomState.xSeat : roomState.oSeat;
          const isTurn = !roomState.winner && roomState.turn === mark;
          const wins = seat ? roomState.stats?.winsByPin?.[seat.pin]?.wins || 0 : 0;
          const isMeSeat = seat?.pin === myPin;
          return (
            <div
              key={mark}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                isTurn
                  ? 'bg-pink-50 dark:bg-pink-950/30 border-pink-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg leading-none">{mark === 'X' ? '❌' : '⭕'}</span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>{mark === 'X' ? 'Equis' : 'Círculo'}</span>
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
                  {wins}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSit(mark)}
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

      {/* Tablero 3x3 */}
      <div className="w-full max-w-[300px] aspect-square grid grid-cols-3 gap-2.5 p-3 rounded-3xl bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 border-4 border-purple-500/40 shadow-2xl select-none">
        {roomState.board.map((cell, idx) => {
          const isWinCell = roomState.winLine.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              className={`rounded-2xl flex items-center justify-center text-4xl sm:text-5xl font-black transition-all cursor-pointer active:scale-95 ${
                isWinCell
                  ? 'bg-emerald-500/30 border-2 border-emerald-400 shadow-lg shadow-emerald-500/30 scale-[1.03]'
                  : 'bg-slate-800/80 hover:bg-slate-800 border border-white/10'
              }`}
            >
              {cell === 'X' ? (
                <span className="text-pink-400 drop-shadow-[0_0_10px_rgba(244,114,182,0.7)] animate-in zoom-in-75 duration-150">
                  ✕
                </span>
              ) : cell === 'O' ? (
                <span className="text-cyan-400 drop-shadow-[0_0_10px_rgba(34,211,238,0.7)] animate-in zoom-in-75 duration-150">
                  ○
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Controles inferiores */}
      <div className="w-full flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => handleReset(false)}
          className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {roomState.winner ? 'Revancha' : 'Reiniciar tablero'}
        </button>
        {roomState.winner && roomState.xSeat && roomState.oSeat && (
          <button
            type="button"
            onClick={() => handleReset(true)}
            className="keep-white px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Alternar ❌/⭕
          </button>
        )}
      </div>
    </div>
  );
};
