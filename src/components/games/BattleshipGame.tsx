import React, { useState, useEffect, useRef } from 'react';
import {
  RotateCcw,
  Eye,
  Crown,
  UserPlus,
  Flame,
  Trophy,
  Shuffle,
  RotateCw,
  Check,
  Crosshair,
  Shield
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

const GRID_SIZE = 8;
const SHIP_TEMPLATES = [
  { id: 'carrier', name: 'Portaaviones', size: 4 },
  { id: 'cruiser', name: 'Crucero', size: 3 },
  { id: 'destroyer', name: 'Destructor', size: 2 },
  { id: 'sub', name: 'Submarino', size: 2 }
] as const;

interface PlacedShip {
  id: string;
  name: string;
  cells: number[]; // indices 0..63
}

interface BSSeat {
  pin: string;
  name: string;
  avatar: string;
}

interface BSRoomState {
  p1: BSSeat | null;
  p2: BSSeat | null;
  p1Ships: PlacedShip[];
  p2Ships: PlacedShip[];
  p1Ready: boolean;
  p2Ready: boolean;
  p1Shots: number[]; // cells p1 shot on p2's grid
  p2Shots: number[]; // cells p2 shot on p1's grid
  turn: 1 | 2;
  winner: 0 | 1 | 2;
  lastLog: string;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface BattleshipGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

function generateRandomFleet(): PlacedShip[] {
  const occupied = new Set<number>();
  const placed: PlacedShip[] = [];

  for (const tpl of SHIP_TEMPLATES) {
    let ok = false;
    for (let attempt = 0; attempt < 200 && !ok; attempt++) {
      const horizontal = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horizontal ? GRID_SIZE : GRID_SIZE - tpl.size + 1));
      const c = Math.floor(Math.random() * (horizontal ? GRID_SIZE - tpl.size + 1 : GRID_SIZE));
      const cells: number[] = [];
      let collides = false;
      for (let i = 0; i < tpl.size; i++) {
        const idx = (horizontal ? r : r + i) * GRID_SIZE + (horizontal ? c + i : c);
        if (occupied.has(idx)) {
          collides = true;
          break;
        }
        cells.push(idx);
      }
      if (!collides) {
        cells.forEach((idx) => occupied.add(idx));
        placed.push({ id: tpl.id, name: tpl.name, cells });
        ok = true;
      }
    }
  }
  return placed;
}

function getAllShipCells(ships: PlacedShip[]): Set<number> {
  const s = new Set<number>();
  ships.forEach((ship) => ship.cells.forEach((c) => s.add(c)));
  return s;
}

export const BattleshipGame: React.FC<BattleshipGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_bs_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<BSRoomState>({
    p1: null,
    p2: null,
    p1Ships: [],
    p2Ships: [],
    p1Ready: false,
    p2Ready: false,
    p1Shots: [],
    p2Shots: [],
    turn: 1,
    winner: 0,
    lastLog: 'Elijan flota (A o B), coloquen sus 4 barcos y toquen ¡Listo! 🚢',
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });

  const [onlineCount, setOnlineCount] = useState(1);
  const [orientation, setOrientation] = useState<'H' | 'V'>('H');
  const [viewMode, setViewMode] = useState<'attack' | 'fleet'>('attack');
  const [turnHint, setTurnHint] = useState<string | null>(null);
  const channelRef = useRef<any>(null);
  const hintTimerRef = useRef<number | null>(null);

  const showHint = (msg: string) => {
    setTurnHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setTurnHint(null), 2400);
  };

  const mySlot: 1 | 2 | null =
    roomState.p1?.pin === myPin ? 1 : roomState.p2?.pin === myPin ? 2 : null;
  const isSpectator = !mySlot && !!roomState.p1 && !!roomState.p2;
  const bothReady = roomState.p1Ready && roomState.p2Ready;
  const myShips = mySlot === 1 ? roomState.p1Ships : mySlot === 2 ? roomState.p2Ships : [];
  const myReady = mySlot === 1 ? roomState.p1Ready : mySlot === 2 ? roomState.p2Ready : false;
  const enemyShips = mySlot === 1 ? roomState.p2Ships : mySlot === 2 ? roomState.p1Ships : [];
  const myShots = mySlot === 1 ? roomState.p1Shots : mySlot === 2 ? roomState.p2Shots : [];
  const enemyShots = mySlot === 1 ? roomState.p2Shots : mySlot === 2 ? roomState.p1Shots : [];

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
          const parsed = JSON.parse(data.text) as BSRoomState;
          if (parsed && typeof parsed.turn === 'number') setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`bs_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'bs_state' }, ({ payload }: any) => {
        if (payload && typeof payload.turn === 'number') {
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

  const publishState = (next: BSRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'bs_state',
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

  const handleSit = (slot: 1 | 2) => {
    if (bothReady && mySlot && mySlot !== slot) {
      showHint('No puedes cambiar de flota durante la batalla.');
      return;
    }
    const existing = slot === 1 ? roomState.p1 : roomState.p2;
    if (existing && existing.pin !== myPin) {
      showHint(`Esa flota ya la comanda ${existing.name}.`);
      return;
    }
    const seat: BSSeat = {
      pin: myPin,
      name: currentUser.name,
      avatar: currentUser.avatar || '/logo.svg'
    };
    const autoFleet = generateRandomFleet();
    publishState({
      ...roomState,
      p1: slot === 1 ? seat : roomState.p1?.pin === myPin ? null : roomState.p1,
      p2: slot === 2 ? seat : roomState.p2?.pin === myPin ? null : roomState.p2,
      p1Ships: slot === 1 && roomState.p1Ships.length === 0 ? autoFleet : roomState.p1Ships,
      p2Ships: slot === 2 && roomState.p2Ships.length === 0 ? autoFleet : roomState.p2Ships,
      lastLog: `${currentUser.name} tomó la Flota ${slot === 1 ? 'A 🔵' : 'B 🟣'}. ¡Preparen sus barcos!`,
      updatedAt: Date.now()
    });
  };

  const handleRandomizeMyFleet = () => {
    if (!mySlot || myReady || bothReady) return;
    const fleet = generateRandomFleet();
    publishState({
      ...roomState,
      ...(mySlot === 1 ? { p1Ships: fleet } : { p2Ships: fleet }),
      updatedAt: Date.now()
    });
  };

  const handleClearMyFleet = () => {
    if (!mySlot || myReady || bothReady) return;
    publishState({
      ...roomState,
      ...(mySlot === 1 ? { p1Ships: [] } : { p2Ships: [] }),
      updatedAt: Date.now()
    });
  };

  const nextShipToPlace = SHIP_TEMPLATES.find((tpl) => !myShips.some((s) => s.id === tpl.id));

  const handlePlaceShipAt = (cellIdx: number) => {
    if (!mySlot || myReady || bothReady || !nextShipToPlace) return;
    const r = Math.floor(cellIdx / GRID_SIZE);
    const c = cellIdx % GRID_SIZE;
    const cells: number[] = [];
    const occupied = getAllShipCells(myShips);

    for (let i = 0; i < nextShipToPlace.size; i++) {
      const nr = orientation === 'H' ? r : r + i;
      const nc = orientation === 'H' ? c + i : c;
      if (nr >= GRID_SIZE || nc >= GRID_SIZE) {
        showHint('Ese barco se sale del tablero. Rota o elige otra casilla.');
        return;
      }
      const idx = nr * GRID_SIZE + nc;
      if (occupied.has(idx)) {
        showHint('Ya hay un barco en esa casilla.');
        return;
      }
      cells.push(idx);
    }

    const updatedShips = [...myShips, { id: nextShipToPlace.id, name: nextShipToPlace.name, cells }];
    publishState({
      ...roomState,
      ...(mySlot === 1 ? { p1Ships: updatedShips } : { p2Ships: updatedShips }),
      updatedAt: Date.now()
    });
  };

  const handleReady = () => {
    if (!mySlot || myShips.length < SHIP_TEMPLATES.length) {
      showHint('Coloca los 4 barcos antes de confirmar.');
      return;
    }
    const nextP1Ready = mySlot === 1 ? true : roomState.p1Ready;
    const nextP2Ready = mySlot === 2 ? true : roomState.p2Ready;
    const startingNow = nextP1Ready && nextP2Ready;
    publishState({
      ...roomState,
      p1Ready: nextP1Ready,
      p2Ready: nextP2Ready,
      lastLog: startingNow
        ? `⚓ ¡Batalla iniciada! Dispara ${roomState.p1?.name || 'Flota A'}`
        : `✅ ${currentUser.name} está listo. Esperando al rival...`,
      updatedAt: Date.now()
    });
  };

  const handleFireAt = (cellIdx: number) => {
    if (!bothReady || roomState.winner !== 0) return;
    if (!mySlot) {
      showHint('Estás viendo la partida como espectador.');
      return;
    }
    if (mySlot !== roomState.turn) {
      const turnSeat = roomState.turn === 1 ? roomState.p1 : roomState.p2;
      showHint(`Es turno de ${turnSeat?.name || 'tu rival'} para disparar.`);
      return;
    }
    if (myShots.includes(cellIdx)) return;

    const updatedShots = [...myShots, cellIdx];
    const enemyShipCells = getAllShipCells(enemyShips);
    const isHit = enemyShipCells.has(cellIdx);

    // Verificar si hundió un barco entero
    const hitShip = enemyShips.find((s) => s.cells.includes(cellIdx));
    const sunkShip =
      hitShip && hitShip.cells.every((c) => updatedShots.includes(c)) ? hitShip : null;

    // Verificar si hundió toda la flota enemiga
    const allSunk =
      enemyShipCells.size > 0 && Array.from(enemyShipCells).every((c) => updatedShots.includes(c));

    let nextWinner: 0 | 1 | 2 = 0;
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;

    if (allSunk) {
      nextWinner = mySlot;
      confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
      if (!resultRecorded) {
        nextStats = recordGameWin(nextStats, { pin: myPin, name: currentUser.name });
        resultRecorded = true;
      }
    }

    const rowLabel = String.fromCharCode(65 + Math.floor(cellIdx / GRID_SIZE));
    const colLabel = (cellIdx % GRID_SIZE) + 1;
    const coord = `${rowLabel}${colLabel}`;
    const nextTurn: 1 | 2 = roomState.turn === 1 ? 2 : 1;

    const logMsg = allSunk
      ? `🏆 ¡${currentUser.name} hundió toda la flota enemiga en ${coord}!`
      : sunkShip
      ? `☠️ ¡${currentUser.name} hundió el ${sunkShip.name} en ${coord}!`
      : isHit
      ? `💥 ¡${currentUser.name} impactó un barco en ${coord}!`
      : `💦 ${currentUser.name} disparó a ${coord}: Agua`;

    publishState({
      ...roomState,
      ...(mySlot === 1 ? { p1Shots: updatedShots } : { p2Shots: updatedShots }),
      turn: nextWinner ? roomState.turn : nextTurn,
      winner: nextWinner,
      lastLog: logMsg,
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });

    const nextSeat = nextTurn === 1 ? roomState.p1 : roomState.p2;
    notifyOpponentGameMove({
      targetPin: nextSeat?.pin,
      actorPin: myPin,
      actorName: currentUser.name,
      gameName: 'Batalla Naval',
      emoji: '🚢',
      roomId
    });
  };

  const handleReset = () => {
    publishState({
      p1: roomState.p1,
      p2: roomState.p2,
      p1Ships: roomState.p1 ? generateRandomFleet() : [],
      p2Ships: roomState.p2 ? generateRandomFleet() : [],
      p1Ready: false,
      p2Ready: false,
      p1Shots: [],
      p2Shots: [],
      turn: 1,
      winner: 0,
      lastLog: '¡Nueva batalla! Ajusten sus barcos y toquen ¡Listo! 🚢',
      stats: roomState.stats || createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - (roomState.p1 ? 1 : 0) - (roomState.p2 ? 1 : 0));
  const myShipCellsSet = getAllShipCells(myShips);
  const enemyShipCellsSet = getAllShipCells(enemyShips);

  // Qué tablero mostrar
  const showSetupGrid = !!mySlot && !bothReady;
  const showAttackGrid = bothReady && (viewMode === 'attack' || isSpectator);
  const gridCells = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => i);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
          {roomState.winner !== 0 && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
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

      {/* Asientos Flota A vs Flota B + Marcador */}
      <div className="w-full grid grid-cols-2 gap-2">
        {([1, 2] as const).map((slot) => {
          const seat = slot === 1 ? roomState.p1 : roomState.p2;
          const isTurn = bothReady && roomState.winner === 0 && roomState.turn === slot;
          const isReady = slot === 1 ? roomState.p1Ready : roomState.p2Ready;
          const wins = seat ? roomState.stats?.winsByPin?.[seat.pin]?.wins || 0 : 0;
          const isMeSeat = seat?.pin === myPin;
          return (
            <div
              key={slot}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                isTurn
                  ? 'bg-cyan-50 dark:bg-cyan-950/35 border-cyan-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base leading-none">{slot === 1 ? '⚓' : '🚢'}</span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>Flota {slot === 1 ? 'A' : 'B'}</span>
                    {isMeSeat && (
                      <span className="px-1 rounded bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 text-[9px] font-black">
                        Tú
                      </span>
                    )}
                    {!bothReady && isReady && <span className="text-emerald-500 font-black">✓</span>}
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
                  onClick={() => handleSit(slot)}
                  className="keep-white px-2.5 py-1 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-3 h-3" />
                  Jugar
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Racha + avisos */}
      {((roomState.stats?.gamesPlayed || 0) > 0 || turnHint) && (
        <div className="w-full flex flex-wrap items-center justify-center gap-2">
          {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}{' '}
              {roomState.stats.streakCount === 1 ? 'victoria' : 'seguidas'}
            </span>
          )}
          {turnHint && (
            <span className="w-full text-center px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 text-[11px] font-bold">
              {turnHint}
            </span>
          )}
        </div>
      )}

      {/* Controles de fase de preparación */}
      {showSetupGrid && (
        <div className="w-full flex flex-wrap items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={myReady}
              onClick={handleRandomizeMyFleet}
              className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Al azar
            </button>
            <button
              type="button"
              disabled={myReady}
              onClick={() => setOrientation((o) => (o === 'H' ? 'V' : 'H'))}
              className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {orientation === 'H' ? 'Horizontal' : 'Vertical'}
            </button>
            {myShips.length > 0 && !myReady && (
              <button
                type="button"
                onClick={handleClearMyFleet}
                className="px-2 py-1.5 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={myReady || myShips.length < SHIP_TEMPLATES.length}
            onClick={handleReady}
            className="keep-white px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {myReady ? 'Esperando rival...' : '¡Listo!'}
          </button>
        </div>
      )}

      {/* Selector de vista durante la batalla */}
      {bothReady && mySlot && (
        <div className="w-full grid grid-cols-2 gap-1.5 bg-slate-200/80 dark:bg-slate-900 p-1 rounded-2xl border border-slate-300 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('attack')}
            className={`py-1.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'attack'
                ? 'keep-white bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Mar enemigo (Atacar)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('fleet')}
            className={`py-1.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'fleet'
                ? 'keep-white bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Tu flota
          </button>
        </div>
      )}

      {/* Tablero 8x8 Oceánico */}
      <div className="w-full max-w-[340px] aspect-square p-2 rounded-3xl bg-gradient-to-br from-sky-900 via-blue-950 to-slate-950 border-4 border-cyan-500/40 shadow-2xl grid grid-cols-8 gap-1 select-none">
        {gridCells.map((idx) => {
          if (showSetupGrid) {
            const hasShip = myShipCellsSet.has(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handlePlaceShipAt(idx)}
                className={`rounded-lg flex items-center justify-center text-sm transition-all cursor-pointer ${
                  hasShip
                    ? 'bg-cyan-400 border border-white/80 shadow-inner'
                    : 'bg-sky-800/60 hover:bg-sky-700/70 border border-cyan-300/20'
                }`}
              >
                {hasShip ? '🚢' : ''}
              </button>
            );
          }

          if (showAttackGrid) {
            const shotsToShow = isSpectator ? roomState.p1Shots : myShots;
            const targetShipSet = isSpectator ? getAllShipCells(roomState.p2Ships) : enemyShipCellsSet;
            const wasShot = shotsToShow.includes(idx);
            const isHit = wasShot && targetShipSet.has(idx);
            const revealEndShip = roomState.winner !== 0 && targetShipSet.has(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleFireAt(idx)}
                className={`rounded-lg flex items-center justify-center text-sm transition-all cursor-pointer active:scale-95 ${
                  isHit
                    ? 'bg-rose-600 border border-amber-300 shadow'
                    : wasShot
                    ? 'bg-slate-800/90 border border-sky-400/20'
                    : revealEndShip
                    ? 'bg-cyan-500/50 border border-cyan-200'
                    : 'bg-sky-800/60 hover:bg-rose-500/35 border border-cyan-300/20'
                }`}
              >
                {isHit ? '💥' : wasShot ? '•' : revealEndShip ? '🚢' : ''}
              </button>
            );
          }

          // Vista de "Tu flota" durante la batalla
          const hasMyShip = myShipCellsSet.has(idx);
          const enemyShotHere = enemyShots.includes(idx);
          const myShipHit = hasMyShip && enemyShotHere;
          return (
            <div
              key={idx}
              className={`rounded-lg flex items-center justify-center text-sm ${
                myShipHit
                  ? 'bg-rose-600 border border-amber-300'
                  : hasMyShip
                  ? 'bg-cyan-400/90 border border-white/70'
                  : enemyShotHere
                  ? 'bg-slate-800/90 border border-sky-400/20'
                  : 'bg-sky-800/50 border border-cyan-300/15'
              }`}
            >
              {myShipHit ? '💥' : hasMyShip ? '🚢' : enemyShotHere ? '•' : ''}
            </div>
          );
        })}
      </div>

      {/* Controles inferiores */}
      <button
        type="button"
        onClick={handleReset}
        className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {roomState.winner !== 0 ? 'Revancha naval' : 'Reiniciar batalla'}
      </button>
    </div>
  );
};
