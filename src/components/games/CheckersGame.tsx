import React, { useState, useEffect, useRef, useMemo } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Flame, Trophy, ArrowLeftRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

type PieceColor = 'r' | 'b';
interface CheckersPiece {
  color: PieceColor;
  king: boolean;
}

interface CheckersSeat {
  pin: string;
  name: string;
  avatar: string;
}

interface CheckersRoomState {
  board: (CheckersPiece | null)[][]; // 8x8
  red: CheckersSeat | null;
  black: CheckersSeat | null;
  turn: PieceColor;
  winner: PieceColor | null;
  lastMove?: { from: [number, number]; to: [number, number] } | null;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface CheckersGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

interface MoveOption {
  toR: number;
  toC: number;
  captured?: [number, number];
}

function createInitialBoard(): (CheckersPiece | null)[][] {
  const b: (CheckersPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) b[r][c] = { color: 'b', king: false };
        else if (r > 4) b[r][c] = { color: 'r', king: false };
      }
    }
  }
  return b;
}

function getPieceMoves(board: (CheckersPiece | null)[][], r: number, c: number): MoveOption[] {
  const p = board[r][c];
  if (!p) return [];
  const dirs: [number, number][] = p.king
    ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
    : p.color === 'r'
    ? [[-1, -1], [-1, 1]]
    : [[1, -1], [1, 1]];

  const jumps: MoveOption[] = [];
  const steps: MoveOption[] = [];

  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
    const target = board[nr][nc];
    if (!target) {
      steps.push({ toR: nr, toC: nc });
    } else if (target.color !== p.color) {
      const jr = nr + dr;
      const jc = nc + dc;
      if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && !board[jr][jc]) {
        jumps.push({ toR: jr, toC: jc, captured: [nr, nc] });
      }
    }
  }

  return jumps.length > 0 ? jumps : steps;
}

function hasAnyMoves(board: (CheckersPiece | null)[][], color: PieceColor): boolean {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.color === color && getPieceMoves(board, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

export const CheckersGame: React.FC<CheckersGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_checkers_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<CheckersRoomState>(() => ({
    board: createInitialBoard(),
    red: null,
    black: null,
    turn: 'r',
    winner: null,
    lastMove: null,
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  }));

  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const [turnHint, setTurnHint] = useState<string | null>(null);
  const channelRef = useRef<any>(null);
  const hintTimerRef = useRef<number | null>(null);

  const showHint = (msg: string) => {
    setTurnHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setTurnHint(null), 2400);
  };

  const myColor: PieceColor | null =
    roomState.red?.pin === myPin ? 'r' : roomState.black?.pin === myPin ? 'b' : null;
  const isSpectator = !myColor && !!roomState.red && !!roomState.black;
  const flipped = myColor === 'b';
  const isInProgress = !!roomState.lastMove && !roomState.winner;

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
          const parsed = JSON.parse(data.text) as CheckersRoomState;
          if (Array.isArray(parsed?.board) && parsed.board.length === 8) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`checkers_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'checkers_state' }, ({ payload }: any) => {
        if (Array.isArray(payload?.board)) {
          setRoomState((prev) => (payload.updatedAt >= prev.updatedAt ? payload : prev));
          setSelected(null);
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

  const publishState = (next: CheckersRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'checkers_state',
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

  const handleSit = (color: PieceColor) => {
    if (isInProgress && myColor && myColor !== color) {
      showHint('No puedes cambiar de color en medio de la partida.');
      return;
    }
    const existing = color === 'r' ? roomState.red : roomState.black;
    if (existing && existing.pin !== myPin) {
      showHint(`Ese bando ya lo ocupa ${existing.name}.`);
      return;
    }
    const seat: CheckersSeat = {
      pin: myPin,
      name: currentUser.name,
      avatar: currentUser.avatar || '/logo.svg'
    };
    publishState({
      ...roomState,
      red: color === 'r' ? seat : roomState.red?.pin === myPin ? null : roomState.red,
      black: color === 'b' ? seat : roomState.black?.pin === myPin ? null : roomState.black,
      updatedAt: Date.now()
    });
  };

  const selectedMoves = useMemo(() => {
    if (!selected) return [];
    return getPieceMoves(roomState.board, selected[0], selected[1]);
  }, [roomState.board, selected]);

  const handleCellClick = (r: number, c: number) => {
    if (roomState.winner) return;
    if (!myColor) {
      showHint('Elige Rojas 🔴 o Negras ⚫ arriba antes de mover.');
      return;
    }
    if (myColor !== roomState.turn) {
      const turnSeat = roomState.turn === 'r' ? roomState.red : roomState.black;
      showHint(
        turnSeat
          ? `Es turno de ${turnSeat.name} (${roomState.turn === 'r' ? '🔴' : '⚫'}).`
          : `Esperando al jugador ${roomState.turn === 'r' ? 'Rojo 🔴' : 'Negro ⚫'}.`
      );
      return;
    }

    if (selected) {
      const chosen = selectedMoves.find((m) => m.toR === r && m.toC === c);
      if (chosen) {
        const nextBoard = roomState.board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
        const moving = nextBoard[selected[0]][selected[1]]!;
        nextBoard[selected[0]][selected[1]] = null;
        if (chosen.captured) {
          nextBoard[chosen.captured[0]][chosen.captured[1]] = null;
        }
        if ((moving.color === 'r' && r === 0) || (moving.color === 'b' && r === 7)) {
          moving.king = true;
        }
        nextBoard[r][c] = moving;

        // Verificar si puede seguir comiendo en cadena (multi-captura)
        const followUpJumps = chosen.captured
          ? getPieceMoves(nextBoard, r, c).filter((m) => !!m.captured)
          : [];

        const enemyColor: PieceColor = roomState.turn === 'r' ? 'b' : 'r';
        const enemyHasPieces = nextBoard.some((row) => row.some((cell) => cell?.color === enemyColor));
        const enemyCanMove = enemyHasPieces && hasAnyMoves(nextBoard, enemyColor);

        let nextWinner: PieceColor | null = null;
        let nextStats = roomState.stats || createEmptyGameStats();
        let resultRecorded = !!roomState.resultRecorded;

        if (!enemyCanMove) {
          nextWinner = roomState.turn;
          confetti({ particleCount: 65, spread: 75, origin: { y: 0.6 } });
          if (!resultRecorded) {
            const winSeat = roomState.turn === 'r' ? roomState.red : roomState.black;
            nextStats = recordGameWin(
              nextStats,
              winSeat ? { pin: winSeat.pin, name: winSeat.name } : { pin: myPin, name: currentUser.name }
            );
            resultRecorded = true;
          }
        }

        const nextTurn: PieceColor =
          nextWinner || followUpJumps.length > 0 ? roomState.turn : enemyColor;

        setSelected(followUpJumps.length > 0 && !nextWinner ? [r, c] : null);
        publishState({
          ...roomState,
          board: nextBoard,
          turn: nextTurn,
          winner: nextWinner,
          lastMove: { from: selected, to: [r, c] },
          stats: nextStats,
          resultRecorded,
          updatedAt: Date.now()
        });

        if (!nextWinner && nextTurn !== roomState.turn) {
          const nextSeat = nextTurn === 'r' ? roomState.red : roomState.black;
          notifyOpponentGameMove({
            targetPin: nextSeat?.pin,
            actorPin: myPin,
            actorName: currentUser.name,
            gameName: 'Damas',
            emoji: '⚫',
            roomId
          });
        }
        return;
      }
    }

    const piece = roomState.board[r][c];
    if (piece && piece.color === myColor) {
      setSelected(selected && selected[0] === r && selected[1] === c ? null : [r, c]);
    } else {
      setSelected(null);
    }
  };

  const handleReset = (swapColors = false) => {
    setSelected(null);
    publishState({
      board: createInitialBoard(),
      red: swapColors ? roomState.black : roomState.red,
      black: swapColors ? roomState.red : roomState.black,
      turn: 'r',
      winner: null,
      lastMove: null,
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const spectatorCount = Math.max(0, onlineCount - (roomState.red ? 1 : 0) - (roomState.black ? 1 : 0));

  const statusText = (() => {
    if (roomState.winner === 'r') return `🏆 ¡Ganó ${roomState.red?.name || 'Rojas'} (🔴)!`;
    if (roomState.winner === 'b') return `🏆 ¡Ganó ${roomState.black?.name || 'Negras'} (⚫)!`;
    return roomState.turn === 'r'
      ? `Turno de ${roomState.red?.name || 'Rojas'} 🔴`
      : `Turno de ${roomState.black?.name || 'Negras'} ⚫`;
  })();

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
          {roomState.winner && <Crown className="w-4 h-4 text-amber-500" />}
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

      {/* Asientos */}
      <div className="w-full grid grid-cols-2 gap-2">
        {(['r', 'b'] as const).map((color) => {
          const seat = color === 'r' ? roomState.red : roomState.black;
          const isTurn = !roomState.winner && roomState.turn === color;
          const wins = seat ? roomState.stats?.winsByPin?.[seat.pin]?.wins || 0 : 0;
          const isMeSeat = seat?.pin === myPin;
          return (
            <div
              key={color}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                isTurn
                  ? 'bg-pink-50 dark:bg-pink-950/30 border-pink-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg leading-none">{color === 'r' ? '🔴' : '⚫'}</span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>{color === 'r' ? 'Rojas' : 'Negras'}</span>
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
                  onClick={() => handleSit(color)}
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

      {/* Racha + aviso */}
      {((roomState.stats?.gamesPlayed || 0) > 0 || turnHint) && (
        <div className="w-full flex flex-wrap items-center justify-center gap-2">
          {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}
            </span>
          )}
          {turnHint && (
            <span className="w-full text-center px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 text-[11px] font-bold">
              {turnHint}
            </span>
          )}
        </div>
      )}

      {/* Tablero 8x8 */}
      <div className="w-full aspect-square max-w-[350px] rounded-2xl overflow-hidden border-4 border-slate-800 dark:border-slate-700 shadow-2xl grid grid-cols-8 grid-rows-8 select-none">
        {rows.map((r) =>
          cols.map((c) => {
            const isDark = (r + c) % 2 === 1;
            const piece = roomState.board[r][c];
            const isSel = selected?.[0] === r && selected?.[1] === c;
            const targetOpt = selectedMoves.find((m) => m.toR === r && m.toC === c);

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleCellClick(r, c)}
                className={`relative flex items-center justify-center cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-pink-400'
                    : isDark
                    ? 'bg-slate-800'
                    : 'bg-amber-100'
                }`}
              >
                {piece && (
                  <div
                    className={`w-[74%] h-[74%] rounded-full border-2 shadow-lg flex items-center justify-center transition-transform ${
                      piece.color === 'r'
                        ? 'bg-gradient-to-br from-rose-400 to-rose-700 border-rose-200'
                        : 'bg-gradient-to-br from-slate-600 to-slate-950 border-slate-400'
                    }`}
                  >
                    {piece.king && <span className="text-xs leading-none drop-shadow">👑</span>}
                  </div>
                )}
                {targetOpt && (
                  <span
                    className={`pointer-events-none absolute rounded-full ${
                      targetOpt.captured
                        ? 'w-4 h-4 bg-amber-400 ring-2 ring-white animate-pulse'
                        : 'w-3 h-3 bg-emerald-400/90'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Controles */}
      <div className="w-full flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => handleReset(false)}
          className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {roomState.winner ? 'Revancha' : 'Reiniciar tablero'}
        </button>
        {roomState.winner && roomState.red && roomState.black && (
          <button
            type="button"
            onClick={() => handleReset(true)}
            className="keep-white px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Alternar colores
          </button>
        )}
      </div>
    </div>
  );
};
