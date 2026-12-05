import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, Flame, Trophy, Play, Hand, Clock } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

const CATEGORIES = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'pais', label: 'País / Ciudad' },
  { key: 'animal', label: 'Animal' },
  { key: 'comida', label: 'Comida' },
  { key: 'cosa', label: 'Cosa / Objeto' }
] as const;

type CategoryKey = (typeof CATEGORIES)[number]['key'];
const STOP_LETTERS = 'ABCDEFGHJLMNOPRSTUV'.split('');
const ROUND_SECONDS = 60;

interface StopEntry {
  pin: string;
  name: string;
  answers: Record<CategoryKey, string>;
  roundScore?: number;
}

interface StopRoomState {
  phase: 'lobby' | 'playing' | 'results';
  letter: string;
  roundNumber: number;
  endsAt: number;
  stoppedBy?: string | null;
  entries: Record<string, StopEntry>;
  totalScores: Record<string, { name: string; points: number }>;
  lastLog: string;
  stats?: RoomGameStats;
  updatedAt: number;
}

interface StopGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

function emptyAnswers(): Record<CategoryKey, string> {
  return { nombre: '', pais: '', animal: '', comida: '', cosa: '' };
}

function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function scoreEntries(
  entries: Record<string, StopEntry>,
  letter: string
): Record<string, StopEntry> {
  const list = Object.values(entries);
  const countsByCat: Record<CategoryKey, Record<string, number>> = {
    nombre: {},
    pais: {},
    animal: {},
    comida: {},
    cosa: {}
  };

  list.forEach((entry) => {
    CATEGORIES.forEach(({ key }) => {
      const norm = normalizeAnswer(entry.answers[key] || '');
      if (norm.length >= 2 && norm.startsWith(letter)) {
        countsByCat[key][norm] = (countsByCat[key][norm] || 0) + 1;
      }
    });
  });

  const scored: Record<string, StopEntry> = {};
  list.forEach((entry) => {
    let pts = 0;
    CATEGORIES.forEach(({ key }) => {
      const norm = normalizeAnswer(entry.answers[key] || '');
      if (norm.length >= 2 && norm.startsWith(letter)) {
        pts += countsByCat[key][norm] > 1 ? 50 : 100;
      }
    });
    scored[entry.pin] = { ...entry, roundScore: pts };
  });
  return scored;
}

export const StopGame: React.FC<StopGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_stop_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<StopRoomState>({
    phase: 'lobby',
    letter: 'A',
    roundNumber: 0,
    endsAt: 0,
    stoppedBy: null,
    entries: {},
    totalScores: {},
    lastLog: '¡Toca Iniciar Ronda para sortear una letra y jugar Stop! 📝',
    stats: createEmptyGameStats(),
    updatedAt: 0
  });

  const [myAnswers, setMyAnswers] = useState<Record<CategoryKey, string>>(emptyAnswers());
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);
  const myAnswersRef = useRef(myAnswers);
  myAnswersRef.current = myAnswers;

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
          const parsed = JSON.parse(data.text) as StopRoomState;
          if (parsed && parsed.phase) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`stop_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'stop_state' }, ({ payload }: any) => {
        if (payload && payload.phase) {
          setRoomState((prev) => {
            if (payload.updatedAt < prev.updatedAt) return prev;
            if (payload.roundNumber !== prev.roundNumber && payload.phase === 'playing') {
              setMyAnswers(emptyAnswers());
            }
            return payload;
          });
        }
      })
      .on('broadcast', { event: 'stop_submit' }, ({ payload }: any) => {
        if (!payload?.pin || !payload?.answers) return;
        setRoomState((prev) => {
          const mergedEntries = {
            ...prev.entries,
            [payload.pin]: {
              pin: payload.pin,
              name: payload.name,
              answers: payload.answers
            }
          };
          if (prev.phase === 'results') {
            return { ...prev, entries: scoreEntries(mergedEntries, prev.letter) };
          }
          return { ...prev, entries: mergedEntries };
        });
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

  // Enviar mis respuestas cuando otra persona presiona ¡STOP!
  useEffect(() => {
    if (roomState.phase === 'results' && channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'stop_submit',
        payload: {
          pin: myPin,
          name: currentUser.name,
          answers: myAnswersRef.current
        }
      });
    }
  }, [roomState.phase, myPin, currentUser.name]);

  // Temporizador de 60s durante la ronda
  useEffect(() => {
    if (roomState.phase !== 'playing' || !roomState.endsAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((roomState.endsAt - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0) {
        handleCallStop('⏱️ Tiempo agotado');
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [roomState.phase, roomState.endsAt]);

  const publishState = (next: StopRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'stop_state',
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

  const handleStartRound = () => {
    const nextLetter = STOP_LETTERS[Math.floor(Math.random() * STOP_LETTERS.length)];
    setMyAnswers(emptyAnswers());
    publishState({
      ...roomState,
      phase: 'playing',
      letter: nextLetter,
      roundNumber: roomState.roundNumber + 1,
      endsAt: Date.now() + ROUND_SECONDS * 1000,
      stoppedBy: null,
      entries: {},
      lastLog: `📝 ¡Ronda #${roomState.roundNumber + 1}! Palabras con la letra "${nextLetter}"`,
      updatedAt: Date.now()
    });
  };

  const handleAnswerChange = (key: CategoryKey, val: string) => {
    const next = { ...myAnswers, [key]: val };
    setMyAnswers(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'stop_submit',
      payload: { pin: myPin, name: currentUser.name, answers: next }
    });
  };

  const handleCallStop = (callerLabel?: string) => {
    if (roomState.phase !== 'playing') return;
    const allEntries: Record<string, StopEntry> = {
      ...roomState.entries,
      [myPin]: {
        pin: myPin,
        name: currentUser.name,
        answers: myAnswersRef.current
      }
    };
    const scored = scoreEntries(allEntries, roomState.letter);
    const nextTotals = { ...roomState.totalScores };
    let topEntry: StopEntry | null = null;

    Object.values(scored).forEach((entry) => {
      const prevPts = nextTotals[entry.pin]?.points || 0;
      nextTotals[entry.pin] = {
        name: entry.name,
        points: prevPts + (entry.roundScore || 0)
      };
      if (!topEntry || (entry.roundScore || 0) > (topEntry.roundScore || 0)) {
        topEntry = entry;
      }
    });

    let nextStats = roomState.stats || createEmptyGameStats();
    if (topEntry && ((topEntry as StopEntry).roundScore || 0) > 0) {
      const winner = topEntry as StopEntry;
      nextStats = recordGameWin(nextStats, { pin: winner.pin, name: winner.name });
      confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
    }

    publishState({
      ...roomState,
      phase: 'results',
      stoppedBy: callerLabel || currentUser.name,
      entries: scored,
      totalScores: nextTotals,
      stats: nextStats,
      lastLog: callerLabel
        ? `${callerLabel} · Resultados de la letra "${roomState.letter}"`
        : `✋ ¡${currentUser.name} gritó STOP! Letra "${roomState.letter}"`,
      updatedAt: Date.now()
    });
  };

  const filledCount = CATEGORIES.filter(({ key }) => (myAnswers[key] || '').trim().length >= 2).length;
  const leaderboard = Object.entries(roomState.totalScores).sort((a, b) => b[1].points - a[1].points);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
          {roomState.phase === 'results' && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
          <span className="truncate">{roomState.lastLog}</span>
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {roomState.phase === 'playing' && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black ${
              secondsLeft <= 10 ? 'bg-rose-600 text-white animate-pulse' : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
            }`}>
              <Clock className="w-3 h-3" />
              {secondsLeft}s
            </span>
          )}
          {isCommunity && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
              <Eye className="w-3 h-3" />
              {onlineCount}
            </span>
          )}
        </div>
      </div>

      {/* Racha */}
      {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}
        </span>
      )}

      {roomState.phase === 'lobby' && (
        <div className="w-full p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg text-center space-y-3">
          <div className="text-4xl">📝✋</div>
          <h4 className="text-sm font-black text-slate-900 dark:text-white">
            Stop / Tutti Frutti en vivo
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Saldrá una letra al azar y tendrán 60 segundos para llenar 5 categorías. Palabra única = <strong>100 pts</strong>, repetida = <strong>50 pts</strong>.
          </p>
          <button
            type="button"
            onClick={handleStartRound}
            className="keep-white w-full py-2.5 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:brightness-110 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Iniciar Ronda
          </button>
        </div>
      )}

      {roomState.phase === 'playing' && (
        <div className="w-full space-y-3">
          {/* Letra gigante */}
          <div className="w-full p-3 rounded-3xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 text-white keep-white flex items-center justify-between shadow-lg">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-85">Letra de la ronda</span>
              <p className="text-xs font-semibold">Todas tus palabras deben empezar con:</p>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center text-3xl font-black shadow-inner">
              {roomState.letter}
            </div>
          </div>

          {/* 5 Campos de Categorías */}
          <div className="w-full space-y-2">
            {CATEGORIES.map(({ key, label }) => {
              const val = myAnswers[key] || '';
              const isValid = normalizeAnswer(val).startsWith(roomState.letter) && normalizeAnswer(val).length >= 2;
              return (
                <div key={key} className="flex items-center gap-2">
                  <label className="w-28 text-[11px] font-black text-slate-700 dark:text-slate-200 shrink-0">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => handleAnswerChange(key, e.target.value)}
                    placeholder={`Empieza por ${roomState.letter}...`}
                    className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border focus:outline-none ${
                      isValid
                        ? 'border-emerald-500 text-slate-900 dark:text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:border-pink-500'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={filledCount < 3}
            onClick={() => handleCallStop()}
            className="keep-white w-full py-3 rounded-2xl bg-gradient-to-r from-rose-600 to-orange-500 hover:brightness-110 text-white text-sm font-black flex items-center justify-center gap-2 shadow-xl disabled:opacity-40 cursor-pointer active:scale-95 transition-transform"
          >
            <Hand className="w-4 h-4" />
            ¡STOP! ({filledCount}/5 llenas)
          </button>
        </div>
      )}

      {roomState.phase === 'results' && (
        <div className="w-full space-y-3">
          {/* Tabla de respuestas de la ronda */}
          <div className="w-full space-y-2">
            {Object.values(roomState.entries)
              .sort((a, b) => (b.roundScore || 0) - (a.roundScore || 0))
              .map((entry) => (
                <div
                  key={entry.pin}
                  className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {entry.name} {entry.pin === myPin ? '(Tú)' : ''}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-black">
                      +{entry.roundScore || 0} pts
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {CATEGORIES.map(({ key, label }) => (
                      <div key={key} className="truncate text-slate-600 dark:text-slate-300">
                        <strong className="text-slate-400">{label}:</strong> {entry.answers[key] || '—'}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>

          {/* Tabla acumulada */}
          {leaderboard.length > 0 && (
            <div className="w-full p-3 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Trophy className="w-3 h-3 text-amber-500" />
                Marcador acumulado
              </p>
              {leaderboard.map(([pin, info], idx) => (
                <div key={pin} className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-800 dark:text-slate-200">
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} {info.name}
                  </span>
                  <span className="font-black text-pink-600 dark:text-pink-400">{info.points} pts</span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleStartRound}
            className="keep-white w-full py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Siguiente letra
          </button>
        </div>
      )}
    </div>
  );
};
