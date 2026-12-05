import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  RotateCcw,
  Eye,
  Crown,
  UserPlus,
  Flame,
  Play,
  Dices,
  ArrowRightLeft,
  SkipForward
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

type ResourceType = 'wood' | 'brick' | 'sheep' | 'wheat' | 'ore';
type TerrainType = ResourceType | 'desert';

interface HexTile {
  id: number;
  q: number;
  r: number;
  terrain: TerrainType;
  number: number | null;
}

interface CatanPlayer {
  pin: string;
  name: string;
  color: string;
  colorHex: string;
  resources: Record<ResourceType, number>;
}

interface Settlement {
  vertexId: string;
  ownerPin: string;
  isCity: boolean;
}

interface Road {
  edgeId: string;
  ownerPin: string;
}

interface CatanRoomState {
  players: CatanPlayer[];
  hexes: HexTile[];
  robberHexId: number;
  settlements: Settlement[];
  roads: Road[];
  phase: 'lobby' | 'setup' | 'roll' | 'robber' | 'action' | 'ended';
  setupRound: number; // 0..(players.length * 2 - 1)
  turnIndex: number;
  lastDice: [number, number] | null;
  winnerPin: string | null;
  lastLog: string;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface CatanGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const RESOURCES: ResourceType[] = ['wood', 'brick', 'sheep', 'wheat', 'ore'];
const RES_META: Record<ResourceType, { label: string; emoji: string; hexFill: string }> = {
  wood: { label: 'Madera', emoji: '🪵', hexFill: '#15803d' },
  brick: { label: 'Ladrillo', emoji: '🧱', hexFill: '#c2410c' },
  sheep: { label: 'Lana', emoji: '🐑', hexFill: '#65a30d' },
  wheat: { label: 'Trigo', emoji: '🌾', hexFill: '#ca8a04' },
  ore: { label: 'Piedra', emoji: '🪨', hexFill: '#475569' }
};

const PLAYER_COLORS = [
  { name: 'Rojo', hex: '#e11d48' },
  { name: 'Azul', hex: '#2563eb' },
  { name: 'Ámbar', hex: '#d97706' },
  { name: 'Morado', hex: '#9333ea' }
];

// Coordenadas axiales estándar de 19 hexágonos (radio 2)
const HEX_AXIAL: [number, number][] = [
  [0, -2], [1, -2], [2, -2],
  [-1, -1], [0, -1], [1, -1], [2, -1],
  [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0],
  [-2, 1], [-1, 1], [0, 1], [1, 1],
  [-2, 2], [-1, 2], [0, 2]
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createRandomBoard(): { hexes: HexTile[]; robberHexId: number } {
  const terrains: TerrainType[] = shuffle([
    'wood', 'wood', 'wood', 'wood',
    'sheep', 'sheep', 'sheep', 'sheep',
    'wheat', 'wheat', 'wheat', 'wheat',
    'brick', 'brick', 'brick',
    'ore', 'ore', 'ore',
    'desert'
  ]);
  const numbers = shuffle([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);
  let numIdx = 0;
  let robberHexId = 9;

  const hexes: HexTile[] = HEX_AXIAL.map(([q, r], idx) => {
    const terrain = terrains[idx];
    if (terrain === 'desert') {
      robberHexId = idx;
      return { id: idx, q, r, terrain, number: null };
    }
    return { id: idx, q, r, terrain, number: numbers[numIdx++] };
  });

  return { hexes, robberHexId };
}

function emptyRes(): Record<ResourceType, number> {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

// Geometría de tablero SVG (pointy-top hexes)
const HEX_R = 32;
const SQRT3 = Math.sqrt(3);

function hexToPixel(q: number, r: number): { x: number; y: number } {
  const x = HEX_R * SQRT3 * (q + r / 2) + 200;
  const y = HEX_R * 1.5 * r + 185;
  return { x, y };
}

function buildTopology() {
  const vertexMap = new Map<string, { id: string; x: number; y: number; hexIds: number[]; adjVertices: Set<string> }>();
  const edgeMap = new Map<string, { id: string; v1: string; v2: string; x1: number; y1: number; x2: number; y2: number }>();

  const vKey = (x: number, y: number) => `${Math.round(x * 2)}_${Math.round(y * 2)}`;

  HEX_AXIAL.forEach(([q, r], hexId) => {
    const { x: cx, y: cy } = hexToPixel(q, r);
    const corners: { id: string; x: number; y: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 30) * Math.PI) / 180;
      const vx = cx + HEX_R * Math.cos(angle);
      const vy = cy + HEX_R * Math.sin(angle);
      const id = vKey(vx, vy);
      if (!vertexMap.has(id)) {
        vertexMap.set(id, { id, x: vx, y: vy, hexIds: [], adjVertices: new Set() });
      }
      vertexMap.get(id)!.hexIds.push(hexId);
      corners.push({ id, x: vx, y: vy });
    }
    for (let i = 0; i < 6; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      vertexMap.get(a.id)!.adjVertices.add(b.id);
      vertexMap.get(b.id)!.adjVertices.add(a.id);
      const eid = [a.id, b.id].sort().join('|');
      if (!edgeMap.has(eid)) {
        edgeMap.set(eid, { id: eid, v1: a.id, v2: b.id, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
    }
  });

  return {
    vertices: Array.from(vertexMap.values()),
    vertexMap,
    edges: Array.from(edgeMap.values()),
    edgeMap
  };
}

export const CatanGame: React.FC<CatanGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_catan_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;
  const maxPlayers = isCommunity ? 4 : 2;
  const topology = useMemo(() => buildTopology(), []);

  const [roomState, setRoomState] = useState<CatanRoomState>(() => {
    const initial = createRandomBoard();
    return {
      players: [],
      hexes: initial.hexes,
      robberHexId: initial.robberHexId,
      settlements: [],
      roads: [],
      phase: 'lobby',
      setupRound: 0,
      turnIndex: 0,
      lastDice: null,
      winnerPin: null,
      lastLog: 'Únanse (2 a 4 colonos) y toquen Iniciar Isla Catán 🏝️',
      stats: createEmptyGameStats(),
      resultRecorded: false,
      updatedAt: 0
    };
  });

  const [buildMode, setBuildMode] = useState<'none' | 'road' | 'settlement' | 'city'>('none');
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradeGive, setTradeGive] = useState<ResourceType>('wood');
  const [tradeGet, setTradeGet] = useState<ResourceType>('brick');
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myIdx = roomState.players.findIndex((p) => p.pin === myPin);
  const me = myIdx !== -1 ? roomState.players[myIdx] : null;
  const isMyTurn =
    roomState.phase !== 'lobby' &&
    roomState.phase !== 'ended' &&
    myIdx === roomState.turnIndex;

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
          const parsed = JSON.parse(data.text) as CatanRoomState;
          if (parsed && Array.isArray(parsed.hexes)) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`catan_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'catan_state' }, ({ payload }: any) => {
        if (payload && Array.isArray(payload.hexes)) {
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

  const publishState = (next: CatanRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'catan_state',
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

  // Calcular Puntos de Victoria (poblado=1, ciudad=2, +2 camino más largo si >=5)
  const getVictoryPoints = (pin: string, st: CatanRoomState = roomState): number => {
    let vp = 0;
    st.settlements.forEach((s) => {
      if (s.ownerPin === pin) vp += s.isCity ? 2 : 1;
    });
    const myRoads = st.roads.filter((r) => r.ownerPin === pin).length;
    if (myRoads >= 5) {
      const maxRoads = Math.max(...st.players.map((p) => st.roads.filter((r) => r.ownerPin === p.pin).length));
      if (myRoads === maxRoads) vp += 2;
    }
    return vp;
  };

  const checkWinAndPublish = (next: CatanRoomState) => {
    if (!me) {
      publishState(next);
      return;
    }
    const vp = getVictoryPoints(me.pin, next);
    if (vp >= 10 && !next.winnerPin) {
      confetti({ particleCount: 80, spread: 85, origin: { y: 0.6 } });
      const nextStats = !next.resultRecorded
        ? recordGameWin(next.stats, { pin: me.pin, name: me.name })
        : next.stats || createEmptyGameStats();
      publishState({
        ...next,
        phase: 'ended',
        winnerPin: me.pin,
        lastLog: `🏆 ¡${me.name} alcanzó ${vp} PV y conquistó Isla Catán!`,
        stats: nextStats,
        resultRecorded: true
      });
      return;
    }
    publishState(next);
  };

  const handleJoin = () => {
    if (me || roomState.phase !== 'lobby' || roomState.players.length >= maxPlayers) return;
    const col = PLAYER_COLORS[roomState.players.length % PLAYER_COLORS.length];
    const nextPlayers: CatanPlayer[] = [
      ...roomState.players,
      {
        pin: myPin,
        name: currentUser.name,
        color: col.name,
        colorHex: col.hex,
        resources: emptyRes()
      }
    ];
    publishState({
      ...roomState,
      players: nextPlayers,
      lastLog: `${currentUser.name} (${col.name}) se unió a Isla Catán (${nextPlayers.length}/${maxPlayers}) 🏝️`,
      updatedAt: Date.now()
    });
  };

  const handleStart = () => {
    if (roomState.players.length < 2) return;
    const board = createRandomBoard();
    const resetPlayers = roomState.players.map((p) => ({ ...p, resources: emptyRes() }));
    publishState({
      ...roomState,
      players: resetPlayers,
      hexes: board.hexes,
      robberHexId: board.robberHexId,
      settlements: [],
      roads: [],
      phase: 'setup',
      setupRound: 0,
      turnIndex: 0,
      lastDice: null,
      winnerPin: null,
      lastLog: `🏠 Fase inicial: ${resetPlayers[0].name}, toca un cruce para tu 1er poblado`,
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const isVertexFreeWithDistance = (vertexId: string) => {
    if (roomState.settlements.some((s) => s.vertexId === vertexId)) return false;
    const v = topology.vertexMap.get(vertexId);
    if (!v) return false;
    for (const adj of v.adjVertices) {
      if (roomState.settlements.some((s) => s.vertexId === adj)) return false;
    }
    return true;
  };

  const handleVertexClick = (vertexId: string) => {
    if (!isMyTurn || !me) return;

    // 1. Fase inicial: cada jugador coloca 2 poblados gratis (en el 2do recibe recursos iniciales)
    if (roomState.phase === 'setup') {
      if (!isVertexFreeWithDistance(vertexId)) return;
      const nextSettlements = [...roomState.settlements, { vertexId, ownerPin: me.pin, isCity: false }];
      const nextPlayers = roomState.players.map((p) => ({ ...p, resources: { ...p.resources } }));
      const totalSetupSteps = roomState.players.length * 2;
      const isSecondRound = roomState.setupRound >= roomState.players.length;

      // Recursos iniciales en el 2do poblado
      if (isSecondRound) {
        const v = topology.vertexMap.get(vertexId);
        v?.hexIds.forEach((hid) => {
          const h = roomState.hexes[hid];
          if (h && h.terrain !== 'desert') {
            nextPlayers[myIdx].resources[h.terrain] += 1;
          }
        });
      }

      // Colocar también un camino gratis adyacente al poblado inicial
      const adjEdge = topology.edges.find(
        (e) =>
          (e.v1 === vertexId || e.v2 === vertexId) &&
          !roomState.roads.some((r) => r.edgeId === e.id)
      );
      const nextRoads = adjEdge
        ? [...roomState.roads, { edgeId: adjEdge.id, ownerPin: me.pin }]
        : roomState.roads;

      const nextSetupRound = roomState.setupRound + 1;
      if (nextSetupRound >= totalSetupSteps) {
        publishState({
          ...roomState,
          players: nextPlayers,
          settlements: nextSettlements,
          roads: nextRoads,
          phase: 'roll',
          setupRound: nextSetupRound,
          turnIndex: 0,
          lastLog: `🎲 ¡Isla lista! Turno de ${nextPlayers[0].name} — tira los dados`,
          updatedAt: Date.now()
        });
      } else {
        const nextTurnIdx =
          nextSetupRound < roomState.players.length
            ? nextSetupRound
            : totalSetupSteps - 1 - nextSetupRound;
        publishState({
          ...roomState,
          players: nextPlayers,
          settlements: nextSettlements,
          roads: nextRoads,
          setupRound: nextSetupRound,
          turnIndex: nextTurnIdx,
          lastLog: `🏠 ${nextPlayers[nextTurnIdx].name}, coloca tu poblado inicial`,
          updatedAt: Date.now()
        });
      }
      return;
    }

    // 2. Fase de acción: construir poblado o mejorar a ciudad
    if (roomState.phase !== 'action') return;

    if (buildMode === 'settlement') {
      const r = me.resources;
      if (r.wood < 1 || r.brick < 1 || r.sheep < 1 || r.wheat < 1) return;
      if (!isVertexFreeWithDistance(vertexId)) return;
      const connectedToMyRoad = roomState.roads.some((rd) => {
        if (rd.ownerPin !== me.pin) return false;
        const e = topology.edgeMap.get(rd.edgeId);
        return e?.v1 === vertexId || e?.v2 === vertexId;
      });
      if (!connectedToMyRoad) return;

      const nextPlayers = roomState.players.map((p, idx) =>
        idx === myIdx
          ? {
              ...p,
              resources: {
                ...p.resources,
                wood: p.resources.wood - 1,
                brick: p.resources.brick - 1,
                sheep: p.resources.sheep - 1,
                wheat: p.resources.wheat - 1
              }
            }
          : p
      );
      setBuildMode('none');
      checkWinAndPublish({
        ...roomState,
        players: nextPlayers,
        settlements: [...roomState.settlements, { vertexId, ownerPin: me.pin, isCity: false }],
        lastLog: `🏠 ${me.name} construyó un poblado (+1 PV)`,
        updatedAt: Date.now()
      });
    } else if (buildMode === 'city') {
      const r = me.resources;
      if (r.wheat < 2 || r.ore < 3) return;
      const existing = roomState.settlements.find(
        (s) => s.vertexId === vertexId && s.ownerPin === me.pin && !s.isCity
      );
      if (!existing) return;

      const nextPlayers = roomState.players.map((p, idx) =>
        idx === myIdx
          ? {
              ...p,
              resources: {
                ...p.resources,
                wheat: p.resources.wheat - 2,
                ore: p.resources.ore - 3
              }
            }
          : p
      );
      setBuildMode('none');
      checkWinAndPublish({
        ...roomState,
        players: nextPlayers,
        settlements: roomState.settlements.map((s) =>
          s.vertexId === vertexId ? { ...s, isCity: true } : s
        ),
        lastLog: `🏰 ${me.name} mejoró a Ciudad (+1 PV, produce ×2)`,
        updatedAt: Date.now()
      });
    }
  };

  const handleEdgeClick = (edgeId: string) => {
    if (!isMyTurn || !me || roomState.phase !== 'action' || buildMode !== 'road') return;
    if (me.resources.wood < 1 || me.resources.brick < 1) return;
    if (roomState.roads.some((r) => r.edgeId === edgeId)) return;

    const edge = topology.edgeMap.get(edgeId);
    if (!edge) return;
    const touchesMyNet =
      roomState.settlements.some(
        (s) => s.ownerPin === me.pin && (s.vertexId === edge.v1 || s.vertexId === edge.v2)
      ) ||
      roomState.roads.some((rd) => {
        if (rd.ownerPin !== me.pin) return false;
        const other = topology.edgeMap.get(rd.edgeId);
        return (
          other?.v1 === edge.v1 ||
          other?.v2 === edge.v1 ||
          other?.v1 === edge.v2 ||
          other?.v2 === edge.v2
        );
      });
    if (!touchesMyNet) return;

    const nextPlayers = roomState.players.map((p, idx) =>
      idx === myIdx
        ? {
            ...p,
            resources: {
              ...p.resources,
              wood: p.resources.wood - 1,
              brick: p.resources.brick - 1
            }
          }
        : p
    );
    setBuildMode('none');
    checkWinAndPublish({
      ...roomState,
      players: nextPlayers,
      roads: [...roomState.roads, { edgeId, ownerPin: me.pin }],
      lastLog: `🛣️ ${me.name} construyó un camino`,
      updatedAt: Date.now()
    });
  };

  const handleRollDice = () => {
    if (!isMyTurn || !me || roomState.phase !== 'roll') return;
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const sum = d1 + d2;

    if (sum === 7) {
      publishState({
        ...roomState,
        lastDice: [d1, d2],
        phase: 'robber',
        lastLog: `🥷 ¡Salió 7! ${me.name}, toca un hexágono para mover al Ladrón`,
        updatedAt: Date.now()
      });
      return;
    }

    const nextPlayers = roomState.players.map((p) => ({ ...p, resources: { ...p.resources } }));
    const matchingHexes = roomState.hexes.filter(
      (h) => h.number === sum && h.id !== roomState.robberHexId && h.terrain !== 'desert'
    );
    let gainedTotal = 0;

    matchingHexes.forEach((hex) => {
      roomState.settlements.forEach((s) => {
        const v = topology.vertexMap.get(s.vertexId);
        if (v && v.hexIds.includes(hex.id)) {
          const pIdx = nextPlayers.findIndex((p) => p.pin === s.ownerPin);
          if (pIdx !== -1 && hex.terrain !== 'desert') {
            const qty = s.isCity ? 2 : 1;
            nextPlayers[pIdx].resources[hex.terrain] += qty;
            gainedTotal += qty;
          }
        }
      });
    });

    publishState({
      ...roomState,
      players: nextPlayers,
      lastDice: [d1, d2],
      phase: 'action',
      lastLog: `🎲 ${me.name} sacó ${sum} (${d1}+${d2})${gainedTotal > 0 ? ` · ¡+${gainedTotal} recursos repartidos!` : ' · Nadie produjo'}`,
      updatedAt: Date.now()
    });
  };

  const handleMoveRobber = (hexId: number) => {
    if (!isMyTurn || !me || roomState.phase !== 'robber' || hexId === roomState.robberHexId) return;
    const nextPlayers = roomState.players.map((p) => ({ ...p, resources: { ...p.resources } }));
    // Robar 1 recurso aleatorio de un rival adyacente si tiene
    let stolenMsg = '';
    const victimPin = roomState.settlements.find((s) => {
      if (s.ownerPin === me.pin) return false;
      const v = topology.vertexMap.get(s.vertexId);
      return v?.hexIds.includes(hexId);
    })?.ownerPin;

    if (victimPin) {
      const vIdx = nextPlayers.findIndex((p) => p.pin === victimPin);
      if (vIdx !== -1) {
        const avail = RESOURCES.filter((r) => nextPlayers[vIdx].resources[r] > 0);
        if (avail.length > 0) {
          const stolen = avail[Math.floor(Math.random() * avail.length)];
          nextPlayers[vIdx].resources[stolen] -= 1;
          nextPlayers[myIdx].resources[stolen] += 1;
          stolenMsg = ` y robó ${RES_META[stolen].emoji} a ${nextPlayers[vIdx].name}`;
        }
      }
    }

    publishState({
      ...roomState,
      players: nextPlayers,
      robberHexId: hexId,
      phase: 'action',
      lastLog: `🥷 ${me.name} movió al Ladrón${stolenMsg}. Ahora puede construir o pasar.`,
      updatedAt: Date.now()
    });
  };

  const handleBankTrade = () => {
    if (!isMyTurn || !me || roomState.phase !== 'action') return;
    if (tradeGive === tradeGet || me.resources[tradeGive] < 4) return;
    const nextPlayers = roomState.players.map((p, idx) =>
      idx === myIdx
        ? {
            ...p,
            resources: {
              ...p.resources,
              [tradeGive]: p.resources[tradeGive] - 4,
              [tradeGet]: p.resources[tradeGet] + 1
            }
          }
        : p
    );
    setTradeOpen(false);
    publishState({
      ...roomState,
      players: nextPlayers,
      lastLog: `💱 ${me.name} cambió 4 ${RES_META[tradeGive].emoji} por 1 ${RES_META[tradeGet].emoji}`,
      updatedAt: Date.now()
    });
  };

  const handleEndTurn = () => {
    if (!isMyTurn || !me || roomState.phase !== 'action') return;
    setBuildMode('none');
    setTradeOpen(false);
    const nextTurnIdx = (roomState.turnIndex + 1) % roomState.players.length;
    publishState({
      ...roomState,
      phase: 'roll',
      turnIndex: nextTurnIdx,
      lastLog: `🎲 Turno de ${roomState.players[nextTurnIdx].name} — tira los dados`,
      updatedAt: Date.now()
    });
    notifyOpponentGameMove({
      targetPin: roomState.players[nextTurnIdx]?.pin,
      actorPin: myPin,
      actorName: currentUser.name,
      gameName: 'Isla Catán',
      emoji: '🏝️',
      roomId
    });
  };

  const handleReset = () => {
    setBuildMode('none');
    setTradeOpen(false);
    const board = createRandomBoard();
    publishState({
      ...roomState,
      hexes: board.hexes,
      robberHexId: board.robberHexId,
      settlements: [],
      roads: [],
      phase: 'lobby',
      setupRound: 0,
      turnIndex: 0,
      lastDice: null,
      winnerPin: null,
      lastLog: 'Nueva isla lista. Toquen Iniciar Isla Catán 🏝️',
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const spectatorCount = Math.max(0, onlineCount - roomState.players.length);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2.5 p-3">
      {/* Estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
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

      {/* Jugadores y Puntos de Victoria */}
      <div className="w-full grid grid-cols-2 gap-2">
        {roomState.players.map((p, idx) => {
          const isTurn = roomState.phase !== 'lobby' && !roomState.winnerPin && roomState.turnIndex === idx;
          const vp = getVictoryPoints(p.pin);
          const wins = roomState.stats?.winsByPin?.[p.pin]?.wins || 0;
          return (
            <div
              key={p.pin}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-1.5 ${
                isTurn
                  ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow" style={{ backgroundColor: p.colorHex }} />
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                    {p.name} {p.pin === myPin ? '(Tú)' : ''}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                    {vp}/10 PV · 🏆 {wins}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}
        </span>
      )}

      {roomState.phase === 'lobby' && (
        <div className="flex items-center gap-2 py-2">
          {!me && roomState.players.length < maxPlayers && (
            <button
              type="button"
              onClick={handleJoin}
              className="keep-white px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Unirse como Colono
            </button>
          )}
          {me && roomState.players.length >= 2 && (
            <button
              type="button"
              onClick={handleStart}
              className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Iniciar Isla Catán
            </button>
          )}
        </div>
      )}

      {/* Mapa Hexagonal SVG de 19 Losetas */}
      <div className="w-full max-w-[370px] rounded-3xl bg-gradient-to-b from-sky-800 via-blue-900 to-sky-950 border-4 border-sky-500/40 shadow-2xl p-1 select-none">
        <svg viewBox="0 0 400 370" className="w-full h-auto">
          {/* 19 Hexágonos */}
          {roomState.hexes.map((hex) => {
            const { x: cx, y: cy } = hexToPixel(hex.q, hex.r);
            const pts = Array.from({ length: 6 }, (_, i) => {
              const ang = ((60 * i - 30) * Math.PI) / 180;
              return `${(cx + (HEX_R - 1.5) * Math.cos(ang)).toFixed(1)},${(cy + (HEX_R - 1.5) * Math.sin(ang)).toFixed(1)}`;
            }).join(' ');
            const fill = hex.terrain === 'desert' ? '#d6b57c' : RES_META[hex.terrain].hexFill;
            const isRobber = roomState.robberHexId === hex.id;
            const canClickRobber = isMyTurn && roomState.phase === 'robber' && !isRobber;

            return (
              <g
                key={hex.id}
                onClick={() => canClickRobber && handleMoveRobber(hex.id)}
                className={canClickRobber ? 'cursor-pointer' : ''}
              >
                <polygon
                  points={pts}
                  fill={fill}
                  stroke={canClickRobber ? '#facc15' : '#0f172a'}
                  strokeWidth={canClickRobber ? 2.5 : 1.5}
                />
                <text x={cx} y={cy - 6} textAnchor="middle" fontSize="13">
                  {hex.terrain === 'desert' ? '🏜️' : RES_META[hex.terrain].emoji}
                </text>
                {isRobber ? (
                  <text x={cx} y={cy + 14} textAnchor="middle" fontSize="15">
                    🥷
                  </text>
                ) : hex.number ? (
                  <>
                    <circle cx={cx} cy={cy + 11} r="10" fill="#fef3c7" stroke="#78350f" strokeWidth="1" />
                    <text
                      x={cx}
                      y={cy + 15}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="900"
                      fill={hex.number === 6 || hex.number === 8 ? '#dc2626' : '#0f172a'}
                    >
                      {hex.number}
                    </text>
                  </>
                ) : null}
              </g>
            );
          })}

          {/* Caminos */}
          {topology.edges.map((edge) => {
            const built = roomState.roads.find((r) => r.edgeId === edge.id);
            const owner = built ? roomState.players.find((p) => p.pin === built.ownerPin) : null;
            const showRoadTarget = isMyTurn && roomState.phase === 'action' && buildMode === 'road' && !built;
            if (!built && !showRoadTarget) return null;
            return (
              <line
                key={edge.id}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={owner ? owner.colorHex : '#fde047'}
                strokeWidth={owner ? 5 : 4}
                strokeLinecap="round"
                strokeDasharray={owner ? undefined : '4 4'}
                opacity={owner ? 1 : 0.75}
                onClick={() => showRoadTarget && handleEdgeClick(edge.id)}
                className={showRoadTarget ? 'cursor-pointer' : ''}
              />
            );
          })}

          {/* Vértices (Poblados / Ciudades / Puntos clicables) */}
          {topology.vertices.map((v) => {
            const sett = roomState.settlements.find((s) => s.vertexId === v.id);
            const owner = sett ? roomState.players.find((p) => p.pin === sett.ownerPin) : null;
            const isSetupTarget = isMyTurn && roomState.phase === 'setup' && isVertexFreeWithDistance(v.id);
            const isSettTarget =
              isMyTurn && roomState.phase === 'action' && buildMode === 'settlement' && isVertexFreeWithDistance(v.id);
            const isCityTarget =
              isMyTurn && roomState.phase === 'action' && buildMode === 'city' && sett && sett.ownerPin === myPin && !sett.isCity;

            if (!sett && !isSetupTarget && !isSettTarget) return null;

            return (
              <g
                key={v.id}
                onClick={() => handleVertexClick(v.id)}
                className={isSetupTarget || isSettTarget || isCityTarget ? 'cursor-pointer' : ''}
              >
                {sett && owner ? (
                  <>
                    <circle
                      cx={v.x}
                      cy={v.y}
                      r={sett.isCity ? 9 : 7}
                      fill={owner.colorHex}
                      stroke={isCityTarget ? '#fde047' : '#ffffff'}
                      strokeWidth={isCityTarget ? 2.5 : 1.8}
                    />
                    <text x={v.x} y={v.y + 3.5} textAnchor="middle" fontSize="9" fill="#ffffff">
                      {sett.isCity ? '🏰' : '🏠'}
                    </text>
                  </>
                ) : (
                  <circle
                    cx={v.x}
                    cy={v.y}
                    r="6"
                    fill="#fde047"
                    fillOpacity="0.85"
                    stroke="#0f172a"
                    strokeWidth="1.2"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Tus recursos */}
      {me && roomState.phase !== 'lobby' && (
        <div className="w-full grid grid-cols-5 gap-1.5">
          {RESOURCES.map((r) => (
            <div
              key={r}
              className="py-1.5 px-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center"
            >
              <div className="text-base leading-none">{RES_META[r].emoji}</div>
              <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5">
                {me.resources[r]}
              </div>
              <div className="text-[8px] font-bold text-slate-500">{RES_META[r].label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Acciones del turno */}
      {isMyTurn && roomState.phase === 'roll' && (
        <button
          type="button"
          onClick={handleRollDice}
          className="keep-white w-full py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg cursor-pointer"
        >
          <Dices className="w-4 h-4" />
          Tirar 2 Dados
        </button>
      )}

      {isMyTurn && roomState.phase === 'action' && me && (
        <div className="w-full space-y-2">
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={me.resources.wood < 1 || me.resources.brick < 1}
              onClick={() => setBuildMode((m) => (m === 'road' ? 'none' : 'road'))}
              className={`py-2 px-1 rounded-xl text-[10px] font-black border cursor-pointer disabled:opacity-40 ${
                buildMode === 'road'
                  ? 'keep-white bg-amber-500 text-white border-amber-300'
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border-slate-300 dark:border-slate-700'
              }`}
            >
              🛣️ Camino
              <span className="block text-[8px] opacity-80">🪵🧱</span>
            </button>
            <button
              type="button"
              disabled={me.resources.wood < 1 || me.resources.brick < 1 || me.resources.sheep < 1 || me.resources.wheat < 1}
              onClick={() => setBuildMode((m) => (m === 'settlement' ? 'none' : 'settlement'))}
              className={`py-2 px-1 rounded-xl text-[10px] font-black border cursor-pointer disabled:opacity-40 ${
                buildMode === 'settlement'
                  ? 'keep-white bg-emerald-600 text-white border-emerald-400'
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border-slate-300 dark:border-slate-700'
              }`}
            >
              🏠 Poblado
              <span className="block text-[8px] opacity-80">🪵🧱🐑🌾</span>
            </button>
            <button
              type="button"
              disabled={me.resources.wheat < 2 || me.resources.ore < 3}
              onClick={() => setBuildMode((m) => (m === 'city' ? 'none' : 'city'))}
              className={`py-2 px-1 rounded-xl text-[10px] font-black border cursor-pointer disabled:opacity-40 ${
                buildMode === 'city'
                  ? 'keep-white bg-indigo-600 text-white border-indigo-400'
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border-slate-300 dark:border-slate-700'
              }`}
            >
              🏰 Ciudad
              <span className="block text-[8px] opacity-80">2🌾 3🪨</span>
            </button>
            <button
              type="button"
              onClick={() => setTradeOpen((v) => !v)}
              className="py-2 px-1 rounded-xl text-[10px] font-black bg-cyan-600/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 cursor-pointer flex flex-col items-center justify-center"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>4:1 Banca</span>
            </button>
          </div>

          {tradeOpen && (
            <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-cyan-500/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold">Das 4:</span>
                <select
                  value={tradeGive}
                  onChange={(e) => setTradeGive(e.target.value as ResourceType)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold"
                >
                  {RESOURCES.map((r) => (
                    <option key={r} value={r}>{RES_META[r].emoji} {RES_META[r].label} ({me.resources[r]})</option>
                  ))}
                </select>
                <span className="font-bold">→ 1:</span>
                <select
                  value={tradeGet}
                  onChange={(e) => setTradeGet(e.target.value as ResourceType)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold"
                >
                  {RESOURCES.map((r) => (
                    <option key={r} value={r}>{RES_META[r].emoji} {RES_META[r].label}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={me.resources[tradeGive] < 4 || tradeGive === tradeGet}
                onClick={handleBankTrade}
                className="keep-white px-3 py-1 rounded-xl bg-cyan-600 text-white font-black disabled:opacity-40 cursor-pointer"
              >
                Cambiar
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleEndTurn}
            className="keep-white w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Terminar turno
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleReset}
        className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {roomState.winnerPin ? 'Nueva isla' : 'Reiniciar partida'}
      </button>
    </div>
  );
};
