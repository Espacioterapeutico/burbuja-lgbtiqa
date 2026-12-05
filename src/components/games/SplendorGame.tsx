import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, UserPlus, Flame, Trophy, Play, Bookmark, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { notifyOpponentGameMove } from '../../utils/gameInvite';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

type GemColor = 'white' | 'blue' | 'green' | 'red' | 'black';
type TokenColor = GemColor | 'gold';

interface DevCard {
  id: string;
  tier: 1 | 2 | 3;
  bonus: GemColor;
  points: number;
  cost: Partial<Record<GemColor, number>>;
}

interface NobleTile {
  id: string;
  name: string;
  points: number;
  req: Partial<Record<GemColor, number>>;
}

interface SplendorPlayer {
  pin: string;
  name: string;
  avatar: string;
  tokens: Record<TokenColor, number>;
  bonuses: Record<GemColor, number>;
  reserved: DevCard[];
  nobles: NobleTile[];
  points: number;
}

interface SplendorRoomState {
  players: SplendorPlayer[];
  bank: Record<TokenColor, number>;
  decks: { 1: DevCard[]; 2: DevCard[]; 3: DevCard[] };
  board: { 1: DevCard[]; 2: DevCard[]; 3: DevCard[] };
  nobles: NobleTile[];
  turnIndex: number;
  started: boolean;
  winnerPin: string | null;
  lastLog: string;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface SplendorGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const GEM_COLORS: GemColor[] = ['white', 'blue', 'green', 'red', 'black'];
const GEM_META: Record<TokenColor, { label: string; emoji: string; bg: string; ring: string }> = {
  white: { label: 'Diamante', emoji: '🤍', bg: 'bg-slate-100 text-slate-900 border-slate-400', ring: 'ring-slate-300' },
  blue: { label: 'Zafiro', emoji: '💙', bg: 'bg-blue-600 text-white border-blue-300', ring: 'ring-blue-400' },
  green: { label: 'Esmeralda', emoji: '💚', bg: 'bg-emerald-600 text-white border-emerald-300', ring: 'ring-emerald-400' },
  red: { label: 'Rubí', emoji: '❤️', bg: 'bg-rose-600 text-white border-rose-300', ring: 'ring-rose-400' },
  black: { label: 'Ónix', emoji: '🖤', bg: 'bg-slate-900 text-white border-slate-500', ring: 'ring-slate-500' },
  gold: { label: 'Oro', emoji: '🟡', bg: 'bg-amber-400 text-slate-950 border-amber-200', ring: 'ring-amber-300' }
};

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createDecks(): { 1: DevCard[]; 2: DevCard[]; 3: DevCard[] } {
  const t1: DevCard[] = [
    { id: '1-1', tier: 1, bonus: 'white', points: 0, cost: { blue: 1, green: 1, red: 1, black: 1 } },
    { id: '1-2', tier: 1, bonus: 'white', points: 0, cost: { blue: 2, black: 1 } },
    { id: '1-3', tier: 1, bonus: 'white', points: 1, cost: { green: 4 } },
    { id: '1-4', tier: 1, bonus: 'blue', points: 0, cost: { white: 1, green: 1, red: 1, black: 1 } },
    { id: '1-5', tier: 1, bonus: 'blue', points: 0, cost: { black: 2, white: 1 } },
    { id: '1-6', tier: 1, bonus: 'blue', points: 1, cost: { red: 4 } },
    { id: '1-7', tier: 1, bonus: 'green', points: 0, cost: { white: 1, blue: 1, red: 1, black: 1 } },
    { id: '1-8', tier: 1, bonus: 'green', points: 0, cost: { white: 2, blue: 1 } },
    { id: '1-9', tier: 1, bonus: 'green', points: 1, cost: { black: 4 } },
    { id: '1-10', tier: 1, bonus: 'red', points: 0, cost: { white: 1, blue: 1, green: 1, black: 1 } },
    { id: '1-11', tier: 1, bonus: 'red', points: 0, cost: { blue: 2, green: 1 } },
    { id: '1-12', tier: 1, bonus: 'red', points: 1, cost: { white: 4 } },
    { id: '1-13', tier: 1, bonus: 'black', points: 0, cost: { white: 1, blue: 1, green: 1, red: 1 } },
    { id: '1-14', tier: 1, bonus: 'black', points: 0, cost: { green: 2, red: 1 } },
    { id: '1-15', tier: 1, bonus: 'black', points: 1, cost: { blue: 4 } },
    { id: '1-16', tier: 1, bonus: 'white', points: 0, cost: { red: 2, black: 2 } }
  ];

  const t2: DevCard[] = [
    { id: '2-1', tier: 2, bonus: 'white', points: 2, cost: { red: 5 } },
    { id: '2-2', tier: 2, bonus: 'white', points: 2, cost: { green: 1, red: 4, black: 2 } },
    { id: '2-3', tier: 2, bonus: 'blue', points: 2, cost: { blue: 5 } },
    { id: '2-4', tier: 2, bonus: 'blue', points: 2, cost: { white: 2, red: 1, black: 4 } },
    { id: '2-5', tier: 2, bonus: 'green', points: 2, cost: { green: 5 } },
    { id: '2-6', tier: 2, bonus: 'green', points: 2, cost: { white: 4, blue: 2, black: 1 } },
    { id: '2-7', tier: 2, bonus: 'red', points: 2, cost: { black: 5 } },
    { id: '2-8', tier: 2, bonus: 'red', points: 2, cost: { white: 1, blue: 4, green: 2 } },
    { id: '2-9', tier: 2, bonus: 'black', points: 2, cost: { white: 5 } },
    { id: '2-10', tier: 2, bonus: 'black', points: 2, cost: { blue: 1, green: 4, red: 2 } },
    { id: '2-11', tier: 2, bonus: 'white', points: 3, cost: { white: 6 } },
    { id: '2-12', tier: 2, bonus: 'blue', points: 3, cost: { blue: 6 } }
  ];

  const t3: DevCard[] = [
    { id: '3-1', tier: 3, bonus: 'white', points: 4, cost: { black: 7 } },
    { id: '3-2', tier: 3, bonus: 'white', points: 5, cost: { white: 3, black: 7 } },
    { id: '3-3', tier: 3, bonus: 'blue', points: 4, cost: { white: 7 } },
    { id: '3-4', tier: 3, bonus: 'blue', points: 5, cost: { white: 7, blue: 3 } },
    { id: '3-5', tier: 3, bonus: 'green', points: 4, cost: { blue: 7 } },
    { id: '3-6', tier: 3, bonus: 'green', points: 5, cost: { blue: 7, green: 3 } },
    { id: '3-7', tier: 3, bonus: 'red', points: 4, cost: { green: 7 } },
    { id: '3-8', tier: 3, bonus: 'red', points: 5, cost: { green: 7, red: 3 } },
    { id: '3-9', tier: 3, bonus: 'black', points: 4, cost: { red: 7 } },
    { id: '3-10', tier: 3, bonus: 'black', points: 5, cost: { red: 7, black: 3 } }
  ];

  return { 1: shuffle(t1), 2: shuffle(t2), 3: shuffle(t3) };
}

function createNobles(): NobleTile[] {
  return shuffle([
    { id: 'n1', name: 'Reina del Alba', points: 3, req: { white: 3, blue: 3, black: 3 } },
    { id: 'n2', name: 'Duque Esmeralda', points: 3, req: { blue: 3, green: 3, red: 3 } },
    { id: 'n3', name: 'Baronesa Rubí', points: 3, req: { green: 3, red: 3, black: 3 } },
    { id: 'n4', name: 'Príncipe Zafiro', points: 3, req: { white: 4, blue: 4 } },
    { id: 'n5', name: 'Dama Ónix', points: 3, req: { red: 4, black: 4 } }
  ]);
}

function emptyTokens(): Record<TokenColor, number> {
  return { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0 };
}

function emptyBonuses(): Record<GemColor, number> {
  return { white: 0, blue: 0, green: 0, red: 0, black: 0 };
}

function totalTokens(t: Record<TokenColor, number>): number {
  return t.white + t.blue + t.green + t.red + t.black + t.gold;
}

function canAffordCard(player: SplendorPlayer, card: DevCard): { ok: boolean; payment: Record<TokenColor, number> } {
  const payment = emptyTokens();
  let goldNeeded = 0;
  for (const color of GEM_COLORS) {
    const req = Math.max(0, (card.cost[color] || 0) - (player.bonuses[color] || 0));
    const have = player.tokens[color] || 0;
    if (have >= req) {
      payment[color] = req;
    } else {
      payment[color] = have;
      goldNeeded += req - have;
    }
  }
  if (goldNeeded > (player.tokens.gold || 0)) {
    return { ok: false, payment };
  }
  payment.gold = goldNeeded;
  return { ok: true, payment };
}

export const SplendorGame: React.FC<SplendorGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_splendor_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;
  const maxPlayers = isCommunity ? 4 : 2;

  const [roomState, setRoomState] = useState<SplendorRoomState>({
    players: [],
    bank: { white: 4, blue: 4, green: 4, red: 4, black: 4, gold: 5 },
    decks: { 1: [], 2: [], 3: [] },
    board: { 1: [], 2: [], 3: [] },
    nobles: [],
    turnIndex: 0,
    started: false,
    winnerPin: null,
    lastLog: 'Únanse (2 a 4 jugadores) y toquen Iniciar para jugar Esplendor 💎',
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });
  const [selectedGems, setSelectedGems] = useState<GemColor[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const myIdx = roomState.players.findIndex((p) => p.pin === myPin);
  const me = myIdx !== -1 ? roomState.players[myIdx] : null;
  const isMyTurn = roomState.started && !roomState.winnerPin && myIdx === roomState.turnIndex;
  const isSpectator = !me && (roomState.started || roomState.players.length >= maxPlayers);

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
          const parsed = JSON.parse(data.text) as SplendorRoomState;
          if (parsed && Array.isArray(parsed.players)) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`splendor_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'splendor_state' }, ({ payload }: any) => {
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

  const publishState = (next: SplendorRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'splendor_state',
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
    if (me || roomState.started || roomState.players.length >= maxPlayers) return;
    const nextPlayers: SplendorPlayer[] = [
      ...roomState.players,
      {
        pin: myPin,
        name: currentUser.name,
        avatar: currentUser.avatar || '/logo.svg',
        tokens: emptyTokens(),
        bonuses: emptyBonuses(),
        reserved: [],
        nobles: [],
        points: 0
      }
    ];
    publishState({
      ...roomState,
      players: nextPlayers,
      lastLog: `${currentUser.name} se unió a la mesa de Esplendor (${nextPlayers.length}/${maxPlayers}) 💎`,
      updatedAt: Date.now()
    });
  };

  const handleStart = () => {
    if (roomState.players.length < 2) return;
    const gemCount = roomState.players.length === 2 ? 4 : roomState.players.length === 3 ? 5 : 7;
    const decks = createDecks();
    const board = {
      1: decks[1].splice(0, 4),
      2: decks[2].splice(0, 4),
      3: decks[3].splice(0, 4)
    };
    const nobles = createNobles().slice(0, roomState.players.length + 1);
    const resetPlayers = roomState.players.map((p) => ({
      ...p,
      tokens: emptyTokens(),
      bonuses: emptyBonuses(),
      reserved: [],
      nobles: [],
      points: 0
    }));
    publishState({
      ...roomState,
      players: resetPlayers,
      bank: { white: gemCount, blue: gemCount, green: gemCount, red: gemCount, black: gemCount, gold: 5 },
      decks,
      board,
      nobles,
      turnIndex: 0,
      started: true,
      winnerPin: null,
      lastLog: `💎 ¡Partida iniciada! Meta: 15 pts · Turno de ${resetPlayers[0].name}`,
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const finishTurn = (
    nextPlayers: SplendorPlayer[],
    nextBank: Record<TokenColor, number>,
    nextDecks: SplendorRoomState['decks'],
    nextBoard: SplendorRoomState['board'],
    nextNobles: NobleTile[],
    actionDesc: string
  ) => {
    const actor = nextPlayers[myIdx];
    // Comprobar visita automática de Nobles
    const remainingNobles: NobleTile[] = [];
    let nobleEarned: NobleTile | null = null;
    for (const noble of nextNobles) {
      const qualifies = GEM_COLORS.every((c) => (actor.bonuses[c] || 0) >= (noble.req[c] || 0));
      if (qualifies && !nobleEarned) {
        nobleEarned = noble;
        actor.nobles = [...actor.nobles, noble];
        actor.points += noble.points;
      } else {
        remainingNobles.push(noble);
      }
    }

    let winnerPin: string | null = null;
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;
    const nextTurnIdx = (roomState.turnIndex + 1) % nextPlayers.length;

    let logMsg = nobleEarned
      ? `${actionDesc} + 👑 ${nobleEarned.name} (+3 pts)!`
      : actionDesc;

    if (actor.points >= 15) {
      winnerPin = actor.pin;
      logMsg = `🏆 ¡${actor.name} alcanzó ${actor.points} puntos y ganó Esplendor!`;
      confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
      if (!resultRecorded) {
        nextStats = recordGameWin(nextStats, { pin: actor.pin, name: actor.name });
        resultRecorded = true;
      }
    } else {
      logMsg += ` · Turno de ${nextPlayers[nextTurnIdx].name}`;
    }

    setSelectedGems([]);
    publishState({
      ...roomState,
      players: nextPlayers,
      bank: nextBank,
      decks: nextDecks,
      board: nextBoard,
      nobles: remainingNobles,
      turnIndex: winnerPin ? roomState.turnIndex : nextTurnIdx,
      winnerPin,
      lastLog: logMsg,
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });

    if (!winnerPin) {
      notifyOpponentGameMove({
        targetPin: nextPlayers[nextTurnIdx]?.pin,
        actorPin: myPin,
        actorName: currentUser.name,
        gameName: 'Esplendor',
        emoji: '💎',
        roomId
      });
    }
  };

  const handleToggleGemSelect = (color: GemColor) => {
    if (!isMyTurn || !me) return;
    if ((roomState.bank[color] || 0) <= 0) return;
    const already = selectedGems.filter((c) => c === color).length;

    // Si ya tiene 2 de un color -> quitar
    if (already === 2) {
      setSelectedGems([]);
      return;
    }
    // Si tiene 1 de este color y es la única seleccionada y hay >= 4 en banco -> tomar 2 iguales
    if (already === 1 && selectedGems.length === 1 && roomState.bank[color] >= 4) {
      setSelectedGems([color, color]);
      return;
    }
    if (already >= 1) {
      setSelectedGems(selectedGems.filter((c) => c !== color));
      return;
    }
    // Si ya había 2 iguales seleccionadas -> cambiar a esta
    if (selectedGems.length === 2 && selectedGems[0] === selectedGems[1]) {
      setSelectedGems([color]);
      return;
    }
    if (selectedGems.length >= 3) return;
    setSelectedGems([...selectedGems, color]);
  };

  const handleConfirmGems = () => {
    if (!isMyTurn || !me || selectedGems.length === 0) return;
    const currentTotal = totalTokens(me.tokens);
    if (currentTotal + selectedGems.length > 10) return;

    const nextPlayers = roomState.players.map((p, idx) =>
      idx === myIdx ? { ...p, tokens: { ...p.tokens } } : p
    );
    const nextBank = { ...roomState.bank };
    selectedGems.forEach((c) => {
      if (nextBank[c] > 0) {
        nextBank[c] -= 1;
        nextPlayers[myIdx].tokens[c] += 1;
      }
    });
    finishTurn(
      nextPlayers,
      nextBank,
      roomState.decks,
      roomState.board,
      roomState.nobles,
      `${currentUser.name} tomó ${selectedGems.map((c) => GEM_META[c].emoji).join('')}`
    );
  };

  const handleBuyCard = (card: DevCard, fromReserved = false) => {
    if (!isMyTurn || !me) return;
    const check = canAffordCard(me, card);
    if (!check.ok) return;

    const nextPlayers = roomState.players.map((p, idx) =>
      idx === myIdx
        ? {
            ...p,
            tokens: { ...p.tokens },
            bonuses: { ...p.bonuses },
            reserved: [...p.reserved],
            nobles: [...p.nobles]
          }
        : p
    );
    const actor = nextPlayers[myIdx];
    const nextBank = { ...roomState.bank };

    (Object.keys(check.payment) as TokenColor[]).forEach((c) => {
      const paid = check.payment[c] || 0;
      actor.tokens[c] -= paid;
      nextBank[c] += paid;
    });
    actor.bonuses[card.bonus] += 1;
    actor.points += card.points;

    const nextDecks = {
      1: [...roomState.decks[1]],
      2: [...roomState.decks[2]],
      3: [...roomState.decks[3]]
    };
    const nextBoard = {
      1: [...roomState.board[1]],
      2: [...roomState.board[2]],
      3: [...roomState.board[3]]
    };

    if (fromReserved) {
      actor.reserved = actor.reserved.filter((r) => r.id !== card.id);
    } else {
      const idxInRow = nextBoard[card.tier].findIndex((c) => c.id === card.id);
      if (idxInRow !== -1) {
        const replacement = nextDecks[card.tier].shift();
        if (replacement) nextBoard[card.tier][idxInRow] = replacement;
        else nextBoard[card.tier].splice(idxInRow, 1);
      }
    }

    finishTurn(
      nextPlayers,
      nextBank,
      nextDecks,
      nextBoard,
      roomState.nobles,
      `${currentUser.name} compró carta ${GEM_META[card.bonus].emoji}${card.points > 0 ? ` (+${card.points} pts)` : ''}`
    );
  };

  const handleReserveCard = (card: DevCard) => {
    if (!isMyTurn || !me || me.reserved.length >= 3) return;
    const nextPlayers = roomState.players.map((p, idx) =>
      idx === myIdx
        ? { ...p, tokens: { ...p.tokens }, reserved: [...p.reserved, card] }
        : p
    );
    const nextBank = { ...roomState.bank };
    if (nextBank.gold > 0 && totalTokens(nextPlayers[myIdx].tokens) < 10) {
      nextBank.gold -= 1;
      nextPlayers[myIdx].tokens.gold += 1;
    }
    const nextDecks = {
      1: [...roomState.decks[1]],
      2: [...roomState.decks[2]],
      3: [...roomState.decks[3]]
    };
    const nextBoard = {
      1: [...roomState.board[1]],
      2: [...roomState.board[2]],
      3: [...roomState.board[3]]
    };
    const idxInRow = nextBoard[card.tier].findIndex((c) => c.id === card.id);
    if (idxInRow !== -1) {
      const replacement = nextDecks[card.tier].shift();
      if (replacement) nextBoard[card.tier][idxInRow] = replacement;
      else nextBoard[card.tier].splice(idxInRow, 1);
    }
    finishTurn(
      nextPlayers,
      nextBank,
      nextDecks,
      nextBoard,
      roomState.nobles,
      `${currentUser.name} reservó una carta (+🟡)`
    );
  };

  const handleReset = () => {
    setSelectedGems([]);
    publishState({
      ...roomState,
      started: false,
      winnerPin: null,
      lastLog: 'Mesa lista para nueva partida de Esplendor 💎',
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

      {/* Jugadores y puntos */}
      <div className="w-full grid grid-cols-2 gap-2">
        {roomState.players.map((p, idx) => {
          const isTurn = roomState.started && !roomState.winnerPin && roomState.turnIndex === idx;
          const wins = roomState.stats?.winsByPin?.[p.pin]?.wins || 0;
          return (
            <div
              key={p.pin}
              className={`p-2 rounded-2xl border space-y-1 ${
                isTurn
                  ? 'bg-pink-50 dark:bg-pink-950/35 border-pink-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                  {p.name} {p.pin === myPin ? '(Tú)' : ''}
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black shrink-0">
                  {p.points}/15 pts
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>
                  {GEM_COLORS.map((c) => (p.bonuses[c] > 0 ? `${GEM_META[c].emoji}${p.bonuses[c]} ` : '')).join('') ||
                    'Sin bonos'}
                </span>
                <span className="inline-flex items-center gap-0.5 font-bold">
                  <Trophy className="w-2.5 h-2.5 text-amber-500" />
                  {wins}
                </span>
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

      {!roomState.started ? (
        <div className="flex items-center gap-2 py-4">
          {!me && roomState.players.length < maxPlayers && (
            <button
              type="button"
              onClick={handleJoin}
              className="keep-white px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Unirse a la mesa
            </button>
          )}
          {me && roomState.players.length >= 2 && (
            <button
              type="button"
              onClick={handleStart}
              className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Iniciar Esplendor
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Nobles */}
          {roomState.nobles.length > 0 && (
            <div className="w-full flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {roomState.nobles.map((n) => (
                <div
                  key={n.id}
                  className="shrink-0 px-2.5 py-1.5 rounded-xl bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-amber-400/40 text-[10px] space-y-0.5"
                >
                  <p className="font-black text-amber-700 dark:text-amber-300">👑 {n.points} pts</p>
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    {GEM_COLORS.map((c) => (n.req[c] ? `${GEM_META[c].emoji}${n.req[c]} ` : '')).join('')}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Banco de Gemas (tocar para seleccionar hasta 3 distintas o 2 iguales) */}
          <div className="w-full p-2.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[10px] text-slate-300 font-bold">
              <span>Banco de gemas {isMyTurn ? '· Toca para tomar' : ''}</span>
              {me && <span>Tu mano: {totalTokens(me.tokens)}/10</span>}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {([...GEM_COLORS, 'gold'] as TokenColor[]).map((color) => {
                const count = roomState.bank[color] || 0;
                const selectedCount = color === 'gold' ? 0 : selectedGems.filter((c) => c === color).length;
                return (
                  <button
                    key={color}
                    type="button"
                    disabled={!isMyTurn || color === 'gold' || count === 0}
                    onClick={() => color !== 'gold' && handleToggleGemSelect(color)}
                    className={`py-1.5 rounded-xl border text-center transition-all cursor-pointer disabled:cursor-default ${
                      GEM_META[color].bg
                    } ${selectedCount > 0 ? `ring-2 ${GEM_META[color].ring} scale-105` : 'opacity-90'}`}
                  >
                    <div className="text-sm leading-none">{GEM_META[color].emoji}</div>
                    <div className="text-[10px] font-black mt-0.5">
                      {count}
                      {selectedCount > 0 ? ` (+${selectedCount})` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
            {isMyTurn && selectedGems.length > 0 && me && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-cyan-300 font-bold">
                  {totalTokens(me.tokens) + selectedGems.length > 10
                    ? '⚠️ Máximo 10 gemas en mano'
                    : `Seleccionadas: ${selectedGems.map((c) => GEM_META[c].emoji).join(' ')}`}
                </span>
                <button
                  type="button"
                  disabled={totalTokens(me.tokens) + selectedGems.length > 10}
                  onClick={handleConfirmGems}
                  className="keep-white px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" />
                  Tomar gemas
                </button>
              </div>
            )}
          </div>

          {/* 3 Filas de Cartas de Desarrollo (Nivel III, II, I) */}
          <div className="w-full space-y-2">
            {([3, 2, 1] as const).map((tier) => (
              <div key={tier} className="space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Nivel {tier === 3 ? 'III (Alto)' : tier === 2 ? 'II (Medio)' : 'I (Básico)'}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {roomState.board[tier].map((card) => {
                    const affordable = isMyTurn && me ? canAffordCard(me, card).ok : false;
                    return (
                      <div
                        key={card.id}
                        className={`p-1.5 rounded-xl border flex flex-col justify-between min-h-[78px] transition-all ${
                          affordable
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 shadow-md'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-amber-600 dark:text-amber-300">
                            {card.points > 0 ? card.points : '·'}
                          </span>
                          <span className="text-xs">{GEM_META[card.bonus].emoji}</span>
                        </div>
                        <div className="text-[9px] font-bold text-slate-700 dark:text-slate-200 leading-tight my-1">
                          {GEM_COLORS.map((c) => (card.cost[c] ? `${GEM_META[c].emoji}${card.cost[c]} ` : '')).join('')}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!affordable}
                            onClick={() => handleBuyCard(card, false)}
                            className={`flex-1 py-0.5 rounded-lg text-[9px] font-black cursor-pointer disabled:cursor-default ${
                              affordable
                                ? 'keep-white bg-emerald-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            Comprar
                          </button>
                          {isMyTurn && me && me.reserved.length < 3 && (
                            <button
                              type="button"
                              onClick={() => handleReserveCard(card)}
                              className="p-0.5 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300 cursor-pointer"
                              title="Reservar carta (+1 oro)"
                            >
                              <Bookmark className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Tu billetera de gemas + reservadas */}
          {me && (
            <div className="w-full p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-black text-slate-800 dark:text-white">
                <span>Tus gemas:</span>
                <span>
                  {([...GEM_COLORS, 'gold'] as TokenColor[])
                    .map((c) => (me.tokens[c] > 0 ? `${GEM_META[c].emoji}${me.tokens[c]} ` : ''))
                    .join('') || 'Ninguna aún'}
                </span>
              </div>
              {me.reserved.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">Reservadas:</span>
                  {me.reserved.map((rc) => {
                    const ok = isMyTurn && canAffordCard(me, rc).ok;
                    return (
                      <button
                        key={rc.id}
                        type="button"
                        disabled={!ok}
                        onClick={() => handleBuyCard(rc, true)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                          ok
                            ? 'keep-white bg-emerald-600 text-white border-emerald-400 cursor-pointer'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {GEM_META[rc.bonus].emoji} +{rc.points} ({GEM_COLORS.map((c) => (rc.cost[c] ? `${GEM_META[c].emoji}${rc.cost[c]}` : '')).join('')})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isSpectator && (
            <p className="text-[10px] font-bold text-cyan-600 dark:text-cyan-300">
              Viendo la partida como espectador 👀
            </p>
          )}
        </>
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
