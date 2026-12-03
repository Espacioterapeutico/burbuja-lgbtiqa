import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Chess, type Square } from 'chess.js';
import { RotateCcw, Eye, Crown, Flag, UserPlus, Flame, Trophy, ArrowLeftRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

interface ChessSeat {
  pin: string;
  name: string;
  avatar: string;
}

interface ChessRoomState {
  fen: string;
  white: ChessSeat | null;
  black: ChessSeat | null;
  lastMove?: { from: string; to: string } | null;
  resignedBy?: 'w' | 'b' | null;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface ChessBoardGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const INITIAL_FEN = new Chess().fen();

const PIECE_UNICODE: Record<string, string> = {
  wp: '♙',
  wr: '♖',
  wn: '♘',
  wb: '♗',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  br: '♜',
  bn: '♞',
  bb: '♝',
  bq: '♛',
  bk: '♚'
};

export const ChessBoardGame: React.FC<ChessBoardGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_chess_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<ChessRoomState>({
    fen: INITIAL_FEN,
    white: null,
    black: null,
    lastMove: null,
    resignedBy: null,
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [turnHint, setTurnHint] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);
  const hintTimerRef = useRef<number | null>(null);

  const showHint = (msg: string) => {
    setTurnHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setTurnHint(null), 2400);
  };

  const chess = useMemo(() => {
    try {
      return new Chess(roomState.fen);
    } catch {
      return new Chess();
    }
  }, [roomState.fen]);

  const myColor: 'w' | 'b' | null =
    roomState.white?.pin === myPin ? 'w' : roomState.black?.pin === myPin ? 'b' : null;
  const isSpectator = !myColor && !!roomState.white && !!roomState.black;
  const flipped = myColor === 'b';

  // Cargar estado inicial desde Supabase + suscripción Broadcast & Presence en tiempo real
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
          const parsed = JSON.parse(data.text) as ChessRoomState;
          if (parsed?.fen) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`chess_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'chess_state' }, ({ payload }: any) => {
        if (payload?.fen) {
          setRoomState((prev) => (payload.updatedAt >= prev.updatedAt ? payload : prev));
          setSelectedSquare(null);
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

  const publishState = (next: ChessRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'chess_state',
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

  const isGameInProgress = roomState.fen !== INITIAL_FEN && !chess.isGameOver() && !roomState.resignedBy;

  const handleSit = (color: 'w' | 'b') => {
    // Bloquear cambio de bando si la partida ya comenzó y ya estás sentado
    if (isGameInProgress && myColor && myColor !== color) {
      showHint('No puedes cambiar de color en medio de la partida.');
      return;
    }
    const targetSeat = color === 'w' ? roomState.white : roomState.black;
    if (targetSeat && targetSeat.pin !== myPin) {
      showHint(`Ese color ya lo ocupa ${targetSeat.name}.`);
      return;
    }
    const seat: ChessSeat = {
      pin: myPin,
      name: currentUser.name,
      avatar: currentUser.avatar || '/logo.svg'
    };
    const next: ChessRoomState = {
      ...roomState,
      white: color === 'w' ? seat : roomState.white?.pin === myPin ? null : roomState.white,
      black: color === 'b' ? seat : roomState.black?.pin === myPin ? null : roomState.black,
      updatedAt: Date.now()
    };
    publishState(next);
  };

  const handleResetGame = (swapColors = false) => {
    const next: ChessRoomState = {
      fen: INITIAL_FEN,
      white: swapColors ? roomState.black : roomState.white,
      black: swapColors ? roomState.white : roomState.black,
      lastMove: null,
      resignedBy: null,
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    };
    setSelectedSquare(null);
    publishState(next);
  };

  const handleResign = () => {
    if (!myColor || roomState.resignedBy) return;
    if (!window.confirm('¿Seguro que deseas rendirte en esta partida?')) return;
    const winnerSeat = myColor === 'w' ? roomState.black : roomState.white;
    const nextStats =
      !roomState.resultRecorded && winnerSeat
        ? recordGameWin(roomState.stats, { pin: winnerSeat.pin, name: winnerSeat.name })
        : roomState.stats || createEmptyGameStats();
    publishState({
      ...roomState,
      resignedBy: myColor,
      stats: nextStats,
      resultRecorded: true,
      updatedAt: Date.now()
    });
  };

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Set<string>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [chess, selectedSquare]);

  const isGameOver = chess.isGameOver() || !!roomState.resignedBy;

  const handleSquareClick = (sq: Square) => {
    if (isGameOver) return;
    const turn = chess.turn();

    // Regla estricta: debes elegir Blancas o Negras antes de mover, y solo puedes mover tus piezas en tu turno
    if (!myColor) {
      showHint('Elige Blancas ♔ o Negras ♚ arriba antes de mover.');
      return;
    }
    if (myColor !== turn) {
      const turnSeat = turn === 'w' ? roomState.white : roomState.black;
      showHint(
        turnSeat
          ? `Es turno de ${turnSeat.name} (${turn === 'w' ? 'Blancas ♔' : 'Negras ♚'}).`
          : `Esperando a que alguien tome ${turn === 'w' ? 'Blancas ♔' : 'Negras ♚'}.`
      );
      return;
    }

    if (selectedSquare && legalTargets.has(sq)) {
      const nextChess = new Chess(roomState.fen);
      try {
        const move = nextChess.move({ from: selectedSquare, to: sq, promotion: 'q' });
        if (move) {
          setSelectedSquare(null);
          let nextStats = roomState.stats || createEmptyGameStats();
          let resultRecorded = !!roomState.resultRecorded;

          if (nextChess.isCheckmate()) {
            confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
            if (!resultRecorded) {
              const winnerSeat = myColor === 'w' ? roomState.white : roomState.black;
              nextStats = recordGameWin(
                nextStats,
                winnerSeat ? { pin: winnerSeat.pin, name: winnerSeat.name } : { pin: myPin, name: currentUser.name }
              );
              resultRecorded = true;
            }
          } else if (nextChess.isDraw() && !resultRecorded) {
            nextStats = recordGameWin(nextStats, null);
            resultRecorded = true;
          }

          publishState({
            ...roomState,
            fen: nextChess.fen(),
            lastMove: { from: selectedSquare, to: sq },
            stats: nextStats,
            resultRecorded,
            updatedAt: Date.now()
          });
          const nextSeat = nextChess.turn() === 'w' ? roomState.white : roomState.black;
          notifyOpponentGameMove({
            targetPin: nextSeat?.pin,
            actorPin: myPin,
            actorName: currentUser.name,
            gameName: 'Ajedrez',
            emoji: '♟️',
            roomId
          });
          return;
        }
      } catch {
        // movimiento inválido
      }
    }

    const piece = chess.get(sq);
    if (piece && piece.color === myColor && piece.color === turn) {
      setSelectedSquare(sq === selectedSquare ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const files = flipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = flipped ? ['1', '2', '3', '4', '5', '6', '7', '8'] : ['8', '7', '6', '5', '4', '3', '2', '1'];

  const statusText = (() => {
    if (roomState.resignedBy) {
      return roomState.resignedBy === 'w' ? '🏆 Ganan Negras (Blancas se rindieron)' : '🏆 Ganan Blancas (Negras se rindieron)';
    }
    if (chess.isCheckmate()) {
      return chess.turn() === 'w' ? '🏆 ¡Jaque Mate! Ganan Negras' : '🏆 ¡Jaque Mate! Ganan Blancas';
    }
    if (chess.isDraw()) return '🤝 Empate (Tablas)';
    if (chess.isCheck()) {
      return chess.turn() === 'w' ? '⚠️ ¡Jaque a Blancas!' : '⚠️ ¡Jaque a Negras!';
    }
    return chess.turn() === 'w' ? 'Turno de Blancas ♔' : 'Turno de Negras ♚';
  })();

  const spectatorCount = Math.max(
    0,
    onlineCount - (roomState.white ? 1 : 0) - (roomState.black ? 1 : 0)
  );

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado + espectadores */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
          {isGameOver && <Crown className="w-4 h-4 text-amber-500" />}
          <span>{statusText}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {isCommunity && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
              <Eye className="w-3 h-3" />
              {spectatorCount} {spectatorCount === 1 ? 'viendo' : 'viendo'}
            </span>
          )}
          {isSpectator && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 text-[10px] font-black">
              Espectador
            </span>
          )}
        </div>
      </div>

      {/* Asientos Blancas vs Negras + Marcador */}
      <div className="w-full grid grid-cols-2 gap-2">
        {(['w', 'b'] as const).map((color) => {
          const seat = color === 'w' ? roomState.white : roomState.black;
          const isTurn = !isGameOver && chess.turn() === color;
          const seatWins = seat ? roomState.stats?.winsByPin?.[seat.pin]?.wins || 0 : 0;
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
                <span className="text-lg leading-none">{color === 'w' ? '♔' : '♚'}</span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>{color === 'w' ? 'Blancas' : 'Negras'}</span>
                    {isMeSeat && (
                      <span className="px-1 py-0.2 rounded bg-pink-500/15 text-pink-600 dark:text-pink-300 text-[9px] font-black">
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

      {/* Barra de racha de victorias + aviso de turno */}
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

      {/* Tablero 8x8 */}
      <div className="w-full aspect-square max-w-[360px] rounded-2xl overflow-hidden border-4 border-slate-800 dark:border-slate-700 shadow-2xl grid grid-cols-8 grid-rows-8 select-none">
        {ranks.map((rank, rIdx) =>
          files.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const piece = chess.get(sq);
            const isLight = (rIdx + fIdx) % 2 === 0;
            const isSelected = selectedSquare === sq;
            const isLegalTarget = legalTargets.has(sq);
            const isLastMove = roomState.lastMove?.from === sq || roomState.lastMove?.to === sq;
            const isKingInCheck =
              chess.isCheck() && piece?.type === 'k' && piece.color === chess.turn();

            return (
              <button
                key={sq}
                type="button"
                onClick={() => handleSquareClick(sq)}
                className={`relative flex items-center justify-center text-[28px] sm:text-[32px] leading-none cursor-pointer transition-colors ${
                  isKingInCheck
                    ? 'bg-rose-500'
                    : isSelected
                    ? 'bg-pink-400'
                    : isLastMove
                    ? isLight
                      ? 'bg-amber-200'
                      : 'bg-amber-400/80'
                    : isLight
                    ? 'bg-amber-50'
                    : 'bg-purple-900/75'
                }`}
              >
                {piece && (
                  <span
                    className={`drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] ${
                      piece.color === 'w' ? 'text-white' : 'text-slate-950'
                    }`}
                    style={{
                      WebkitTextStroke: piece.color === 'w' ? '1px #1e293b' : '0.6px #f8fafc'
                    }}
                  >
                    {PIECE_UNICODE[`${piece.color}${piece.type}`]}
                  </span>
                )}
                {isLegalTarget && (
                  <span
                    className={`pointer-events-none absolute rounded-full ${
                      piece
                        ? 'inset-1 border-3 border-pink-500/90'
                        : 'w-3 h-3 bg-pink-500/80'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Controles inferiores */}
      <div className="w-full flex flex-wrap items-center justify-center gap-2">
        {myColor && !isGameOver && (
          <button
            type="button"
            onClick={handleResign}
            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            Rendirse
          </button>
        )}
        <button
          type="button"
          onClick={() => handleResetGame(false)}
          className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {isGameOver ? 'Revancha' : 'Reiniciar tablero'}
        </button>
        {isGameOver && roomState.white && roomState.black && (
          <button
            type="button"
            onClick={() => handleResetGame(true)}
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
