import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Flame, Trophy, Play, SkipForward, Layers } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

interface DominoTile {
  id: string;
  a: number;
  b: number;
}

interface DominoPlayer {
  pin: string;
  name: string;
  avatar: string;
}

interface DominoRoomState {
  players: DominoPlayer[];
  hands: Record<string, DominoTile[]>;
  boneyard: DominoTile[];
  chain: DominoTile[]; // ordered left -> right; leftEnd = chain[0].a, rightEnd = chain[chain.length-1].b
  turnIndex: number;
  consecutivePasses: number;
  started: boolean;
  winnerPin: string | null;
  lastLog: string;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface DominoGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

function createFullDominoSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let i = 0; i <= 6; i++) {
    for (let j = i; j <= 6; j++) {
      tiles.push({ id: `${i}-${j}`, a: i, b: j });
    }
  }
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}

function pipSum(hand: DominoTile[]): number {
  return hand.reduce((acc, t) => acc + t.a + t.b, 0);
}

const PipFace: React.FC<{ value: number; compact?: boolean }> = ({ value, compact = false }) => {
  const layouts: Record<number, number[]> = {
    0: [],
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };
  const dots = layouts[value] || [];
  return (
    <div
      className={`grid grid-cols-3 grid-rows-3 place-items-center ${
        compact ? 'w-6 h-6 p-0.5' : 'w-8 h-8 p-1'
      }`}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={`rounded-full ${compact ? 'w-1 h-1' : 'w-1.5 h-1.5'} ${
            dots.includes(i) ? 'bg-slate-900' : 'bg-transparent'
          }`}
        />
      ))}
    </div>
  );
};

export const DominoGame: React.FC<DominoGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_domino_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;
  const maxPlayers = isCommunity ? 4 : 2;

  const [roomState, setRoomState] = useState<DominoRoomState>({
    players: [],
    hands: {},
    boneyard: [],
    chain: [],
    turnIndex: 0,
    consecutivePasses: 0,
    started: false,
    winnerPin: null,
    lastLog: 'Únanse a la mesa (2 a 4 jugadores) y toquen Repartir 🀄',
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });
  const [pendingBothSidesTile, setPendingBothSidesTile] = useState<DominoTile | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myIdx = roomState.players.findIndex((p) => p.pin === myPin);
  const isSeated = myIdx !== -1;
  const isSpectator = !isSeated && (roomState.started || roomState.players.length >= maxPlayers);
  const isMyTurn = roomState.started && !roomState.winnerPin && myIdx === roomState.turnIndex;
  const myHand = roomState.hands[myPin] || [];

  const leftEnd = roomState.chain.length > 0 ? roomState.chain[0].a : null;
  const rightEnd = roomState.chain.length > 0 ? roomState.chain[roomState.chain.length - 1].b : null;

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
          const parsed = JSON.parse(data.text) as DominoRoomState;
          if (parsed && Array.isArray(parsed.players)) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`domino_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'domino_state' }, ({ payload }: any) => {
        if (payload && Array.isArray(payload.players)) {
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

  const publishState = (next: DominoRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'domino_state',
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
      lastLog: `${currentUser.name} se sentó a la mesa de Dominó (${nextPlayers.length}/${maxPlayers}) 🀄`,
      updatedAt: Date.now()
    });
  };

  const handleDeal = () => {
    if (roomState.players.length < 2) return;
    const deck = createFullDominoSet();
    const hands: Record<string, DominoTile[]> = {};
    roomState.players.forEach((p) => {
      hands[p.pin] = deck.splice(0, 7);
    });

    // Empieza quien tenga la cochina (doble) más alta
    let starterIdx = 0;
    let highestDouble = -1;
    roomState.players.forEach((p, idx) => {
      hands[p.pin].forEach((t) => {
        if (t.a === t.b && t.a > highestDouble) {
          highestDouble = t.a;
          starterIdx = idx;
        }
      });
    });

    publishState({
      ...roomState,
      hands,
      boneyard: deck,
      chain: [],
      turnIndex: starterIdx,
      consecutivePasses: 0,
      started: true,
      winnerPin: null,
      lastLog: `🀄 ¡Fichas repartidas! Sale ${roomState.players[starterIdx].name}`,
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const canPlayLeft = (t: DominoTile) => leftEnd === null || t.a === leftEnd || t.b === leftEnd;
  const canPlayRight = (t: DominoTile) => rightEnd === null || t.a === rightEnd || t.b === rightEnd;
  const hasAnyPlayable = myHand.some((t) => canPlayLeft(t) || canPlayRight(t));

  const commitPlayTile = (tile: DominoTile, side: 'left' | 'right') => {
    if (!isMyTurn) return;
    setPendingBothSidesTile(null);

    let nextChain: DominoTile[];
    if (roomState.chain.length === 0) {
      nextChain = [tile];
    } else if (side === 'left') {
      const oriented = tile.b === leftEnd ? tile : { ...tile, a: tile.b, b: tile.a };
      nextChain = [oriented, ...roomState.chain];
    } else {
      const oriented = tile.a === rightEnd ? tile : { ...tile, a: tile.b, b: tile.a };
      nextChain = [...roomState.chain, oriented];
    }

    const nextMyHand = myHand.filter((t) => t.id !== tile.id);
    const nextHands = { ...roomState.hands, [myPin]: nextMyHand };
    const nextTurnIdx = (roomState.turnIndex + 1) % roomState.players.length;

    let winnerPin: string | null = null;
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;
    let logMsg = `${currentUser.name} jugó [${tile.a}|${tile.b}] · Turno de ${roomState.players[nextTurnIdx].name}`;

    if (nextMyHand.length === 0) {
      winnerPin = myPin;
      logMsg = `🏆 ¡${currentUser.name} hizo Dominó y ganó la partida!`;
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      if (!resultRecorded) {
        nextStats = recordGameWin(nextStats, { pin: myPin, name: currentUser.name });
        resultRecorded = true;
      }
    }

    publishState({
      ...roomState,
      hands: nextHands,
      chain: nextChain,
      turnIndex: winnerPin ? roomState.turnIndex : nextTurnIdx,
      consecutivePasses: 0,
      winnerPin,
      lastLog: logMsg,
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });

    if (!winnerPin) {
      notifyOpponentGameMove({
        targetPin: roomState.players[nextTurnIdx]?.pin,
        actorPin: myPin,
        actorName: currentUser.name,
        gameName: 'Dominó',
        emoji: '🀄',
        roomId
      });
    }
  };

  const handleTileTap = (tile: DominoTile) => {
    if (!isMyTurn) return;
    if (roomState.chain.length === 0) {
      commitPlayTile(tile, 'right');
      return;
    }
    const okL = canPlayLeft(tile);
    const okR = canPlayRight(tile);
    if (!okL && !okR) return;
    if (okL && okR && leftEnd !== rightEnd) {
      setPendingBothSidesTile(tile);
    } else if (okL) {
      commitPlayTile(tile, 'left');
    } else {
      commitPlayTile(tile, 'right');
    }
  };

  const handleDrawFromBoneyard = () => {
    if (!isMyTurn || roomState.boneyard.length === 0) return;
    const [drawn, ...rest] = roomState.boneyard;
    const nextHands = { ...roomState.hands, [myPin]: [...myHand, drawn] };
    publishState({
      ...roomState,
      hands: nextHands,
      boneyard: rest,
      lastLog: `${currentUser.name} robó una ficha del pozo (${rest.length} restantes)`,
      updatedAt: Date.now()
    });
  };

  const handlePass = () => {
    if (!isMyTurn) return;
    const nextPasses = roomState.consecutivePasses + 1;
    const nextTurnIdx = (roomState.turnIndex + 1) % roomState.players.length;

    // Si todos pasaron seguidos -> Tranca (gana quien tenga menos puntos en mano)
    if (nextPasses >= roomState.players.length) {
      let bestPlayer = roomState.players[0];
      let bestScore = Infinity;
      roomState.players.forEach((p) => {
        const s = pipSum(roomState.hands[p.pin] || []);
        if (s < bestScore) {
          bestScore = s;
          bestPlayer = p;
        }
      });
      confetti({ particleCount: 60, spread: 75, origin: { y: 0.6 } });
      const nextStats = !roomState.resultRecorded
        ? recordGameWin(roomState.stats, { pin: bestPlayer.pin, name: bestPlayer.name })
        : roomState.stats || createEmptyGameStats();
      publishState({
        ...roomState,
        consecutivePasses: nextPasses,
        winnerPin: bestPlayer.pin,
        lastLog: `🔒 ¡Juego trancado! Gana ${bestPlayer.name} con ${bestScore} puntos`,
        stats: nextStats,
        resultRecorded: true,
        updatedAt: Date.now()
      });
      return;
    }

    publishState({
      ...roomState,
      turnIndex: nextTurnIdx,
      consecutivePasses: nextPasses,
      lastLog: `⏭️ ${currentUser.name} pasó · Turno de ${roomState.players[nextTurnIdx].name}`,
      updatedAt: Date.now()
    });
  };

  const handleReset = () => {
    setPendingBothSidesTile(null);
    publishState({
      players: roomState.players,
      hands: {},
      boneyard: [],
      chain: [],
      turnIndex: 0,
      consecutivePasses: 0,
      started: false,
      winnerPin: null,
      lastLog: 'Mesa lista para una nueva mano de Dominó 🀄',
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - roomState.players.length);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
          {roomState.winnerPin && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
          <span className="truncate">{roomState.lastLog}</span>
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

      {/* Jugadores sentados */}
      <div className="w-full grid grid-cols-2 gap-2">
        {roomState.players.map((p, idx) => {
          const isTurn = roomState.started && !roomState.winnerPin && roomState.turnIndex === idx;
          const count = (roomState.hands[p.pin] || []).length;
          const wins = roomState.stats?.winsByPin?.[p.pin]?.wins || 0;
          return (
            <div
              key={p.pin}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 ${
                isTurn
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                  {p.name} {p.pin === myPin ? '(Tú)' : ''}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                  {roomState.started ? `${count} fichas` : 'Sentado'}
                </p>
              </div>
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black shrink-0">
                <Trophy className="w-3 h-3" />
                {wins}
              </span>
            </div>
          );
        })}
      </div>

      {/* Racha */}
      {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}
        </span>
      )}

      {/* Botones Unirse / Repartir antes de iniciar */}
      {!roomState.started && (
        <div className="flex items-center gap-2">
          {!isSeated && roomState.players.length < maxPlayers && (
            <button
              type="button"
              onClick={handleJoin}
              className="keep-white px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Unirse a la mesa
            </button>
          )}
          {isSeated && roomState.players.length >= 2 && (
            <button
              type="button"
              onClick={handleDeal}
              className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Repartir fichas
            </button>
          )}
        </div>
      )}

      {/* Mesa de Dominó (Cadena de fichas) */}
      <div className="w-full min-h-[120px] p-3 rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-950 to-slate-950 border-4 border-emerald-700/50 shadow-2xl flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between text-[10px] font-bold text-emerald-200/80">
          <span>Izq: {leftEnd !== null ? leftEnd : '—'}</span>
          <span>Pozo: {roomState.boneyard.length} fichas</span>
          <span>Der: {rightEnd !== null ? rightEnd : '—'}</span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto py-2 px-1">
          {roomState.chain.length === 0 ? (
            <p className="w-full text-center text-xs text-emerald-200/60 font-semibold py-4">
              {roomState.started ? 'Juega la primera ficha 🀄' : 'Esperando inicio de mano...'}
            </p>
          ) : (
            roomState.chain.map((tile) => (
              <div
                key={tile.id}
                className="shrink-0 flex items-center rounded-lg bg-amber-50 border-2 border-slate-800 shadow-md"
              >
                <PipFace value={tile.a} compact />
                <div className="w-[1.5px] h-5 bg-slate-400" />
                <PipFace value={tile.b} compact />
              </div>
            ))
          )}
        </div>
      </div>

      {/* Selector si la ficha cabe en ambos extremos */}
      {pendingBothSidesTile && (
        <div className="w-full p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-500/40 flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-indigo-800 dark:text-indigo-200">
            ¿Dónde poner [{pendingBothSidesTile.a}|{pendingBothSidesTile.b}]?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => commitPlayTile(pendingBothSidesTile, 'left')}
              className="keep-white px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-black cursor-pointer"
            >
              ⬅️ Izq ({leftEnd})
            </button>
            <button
              type="button"
              onClick={() => commitPlayTile(pendingBothSidesTile, 'right')}
              className="keep-white px-2.5 py-1 rounded-lg bg-cyan-600 text-white text-[11px] font-black cursor-pointer"
            >
              Der ({rightEnd}) ➡️
            </button>
          </div>
        </div>
      )}

      {/* Tu mano de fichas */}
      {roomState.started && isSeated && (
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
              Tus fichas ({myHand.length}) {isMyTurn ? '· ¡Tu turno!' : ''}
            </span>
            {isMyTurn && !hasAnyPlayable && (
              <div className="flex items-center gap-1.5">
                {roomState.boneyard.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleDrawFromBoneyard}
                    className="keep-white px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Robar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePass}
                    className="keep-white px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    Pasar
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {myHand.map((tile) => {
              const playable = isMyTurn && (canPlayLeft(tile) || canPlayRight(tile));
              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={!playable}
                  onClick={() => handleTileTap(tile)}
                  className={`flex flex-col items-center rounded-xl bg-amber-50 border-2 transition-all ${
                    playable
                      ? 'border-emerald-500 shadow-lg hover:-translate-y-1 cursor-pointer ring-2 ring-emerald-400/50'
                      : 'border-slate-400 opacity-55 cursor-default'
                  }`}
                >
                  <PipFace value={tile.a} />
                  <div className="w-6 h-[1.5px] bg-slate-400" />
                  <PipFace value={tile.b} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Reiniciar / Nueva mano */}
      <button
        type="button"
        onClick={handleReset}
        className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {roomState.winnerPin ? 'Nueva mano' : 'Reiniciar mesa'}
      </button>
    </div>
  );
};
