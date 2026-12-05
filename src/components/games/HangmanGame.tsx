import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Eye, Crown, Flame, Trophy, Sparkles, Lock, Shuffle } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { createEmptyGameStats, recordGameWin, type RoomGameStats } from '../../utils/gameStats';

interface HangmanRoomState {
  hostPin: string | null;
  hostName: string;
  word: string; // UPPERCASE A-ZÑ
  clue: string;
  guessed: string[];
  wrongCount: number;
  status: 'setup' | 'playing' | 'won' | 'lost';
  winnerName?: string | null;
  lastLog: string;
  stats?: RoomGameStats;
  resultRecorded?: boolean;
  updatedAt: number;
}

interface HangmanGameProps {
  roomId: string;
  currentUser: UserProfile;
  isCommunity?: boolean;
}

const MAX_WRONG = 6;
const ALPHABET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');

const RANDOM_WORDS: { word: string; clue: string }[] = [
  { word: 'ARCOIRIS', clue: 'Símbolo de orgullo y colores' },
  { word: 'BURBUJA', clue: 'Nuestro espacio seguro' },
  { word: 'VENEZUELA', clue: 'País de arepas y salta ángel' },
  { word: 'MARIPOSA', clue: 'Insecto que se transforma' },
  { word: 'UNIVERSO', clue: 'Estrellas y galaxias' },
  { word: 'AMISTAD', clue: 'Vínculo de confianza' },
  { word: 'CONCIERTO', clue: 'Música en vivo' },
  { word: 'CHOCOLATE', clue: 'Dulce favorito de muchos' },
  { word: 'LIBERTAD', clue: 'Poder ser quien eres' },
  { word: 'AVENTURA', clue: 'Viaje emocionante' },
  { word: 'PELICULA', clue: 'Para ver con cotufas' },
  { word: 'GUITARRA', clue: 'Instrumento de cuerdas' },
  { word: 'ESTRELLA', clue: 'Brilla en la noche' },
  { word: 'CAFEINA', clue: 'Energía de la mañana' }
];

function sanitizeWord(raw: string): string {
  return raw
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, (ch) => (ch === '\u0303' ? ch : ''))
    .normalize('NFC')
    .replace(/[^A-ZÑ]/g, '')
    .slice(0, 16);
}

export const HangmanGame: React.FC<HangmanGameProps> = ({
  roomId,
  currentUser,
  isCommunity = false
}) => {
  const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
  const stateRowId = `game_hangman_${roomId}`;
  const stateChannelId = `game_state_${roomId}`;

  const [roomState, setRoomState] = useState<HangmanRoomState>({
    hostPin: null,
    hostName: '',
    word: '',
    clue: '',
    guessed: [],
    wrongCount: 0,
    status: 'setup',
    winnerName: null,
    lastLog: 'Alguien elige una palabra secreta y los demás adivinan 🔤',
    stats: createEmptyGameStats(),
    resultRecorded: false,
    updatedAt: 0
  });

  const [wordInput, setWordInput] = useState('');
  const [clueInput, setClueInput] = useState('');
  const [onlineCount, setOnlineCount] = useState(1);
  const channelRef = useRef<any>(null);

  const isHost = roomState.hostPin === myPin;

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
          const parsed = JSON.parse(data.text) as HangmanRoomState;
          if (parsed && parsed.status) setRoomState(parsed);
        } catch {}
      });

    const channel = supabase.channel(`hangman_live_${roomId}`, {
      config: { presence: { key: myPin || currentUser.id } }
    });

    channel
      .on('broadcast', { event: 'hangman_state' }, ({ payload }: any) => {
        if (payload && payload.status) {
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

  const publishState = (next: HangmanRoomState) => {
    setRoomState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'hangman_state',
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

  const handleStartWithWord = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeWord(wordInput);
    if (clean.length < 3) return;
    publishState({
      ...roomState,
      hostPin: myPin,
      hostName: currentUser.name,
      word: clean,
      clue: clueInput.trim().slice(0, 60) || 'Palabra secreta',
      guessed: [],
      wrongCount: 0,
      status: 'playing',
      winnerName: null,
      lastLog: `${currentUser.name} puso una palabra de ${clean.length} letras. ¡Adivinen!`,
      resultRecorded: false,
      updatedAt: Date.now()
    });
    setWordInput('');
    setClueInput('');
  };

  const handleStartRandom = () => {
    const pick = RANDOM_WORDS[Math.floor(Math.random() * RANDOM_WORDS.length)];
    publishState({
      ...roomState,
      hostPin: 'SYSTEM_BOT',
      hostName: 'Burbuja',
      word: pick.word,
      clue: pick.clue,
      guessed: [],
      wrongCount: 0,
      status: 'playing',
      winnerName: null,
      lastLog: `🎲 Palabra aleatoria lista (${pick.word.length} letras). ¡Todos pueden adivinar!`,
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  const handleGuessLetter = (letter: string) => {
    if (roomState.status !== 'playing') return;
    if (isHost) return; // El anfitrión que escribió la palabra no adivina
    if (roomState.guessed.includes(letter)) return;

    const nextGuessed = [...roomState.guessed, letter];
    const inWord = roomState.word.includes(letter);
    const nextWrong = inWord ? roomState.wrongCount : roomState.wrongCount + 1;

    const allRevealed = roomState.word
      .split('')
      .every((ch) => nextGuessed.includes(ch));

    let nextStatus: HangmanRoomState['status'] = 'playing';
    let winnerName: string | null = null;
    let nextStats = roomState.stats || createEmptyGameStats();
    let resultRecorded = !!roomState.resultRecorded;
    let logMsg = inWord
      ? `✅ ${currentUser.name} acertó la letra "${letter}"`
      : `❌ ${currentUser.name} falló con "${letter}" (${nextWrong}/${MAX_WRONG})`;

    if (allRevealed) {
      nextStatus = 'won';
      winnerName = currentUser.name;
      logMsg = `🏆 ¡${currentUser.name} descubrió la palabra "${roomState.word}"!`;
      confetti({ particleCount: 65, spread: 75, origin: { y: 0.6 } });
      if (!resultRecorded) {
        nextStats = recordGameWin(nextStats, { pin: myPin, name: currentUser.name });
        resultRecorded = true;
      }
    } else if (nextWrong >= MAX_WRONG) {
      nextStatus = 'lost';
      winnerName = roomState.hostName || 'Anfitrión';
      logMsg = `💀 ¡Ahorcado! La palabra era "${roomState.word}"`;
      if (!resultRecorded && roomState.hostPin && roomState.hostPin !== 'SYSTEM_BOT') {
        nextStats = recordGameWin(nextStats, {
          pin: roomState.hostPin,
          name: roomState.hostName || 'Anfitrión'
        });
        resultRecorded = true;
      }
    }

    publishState({
      ...roomState,
      guessed: nextGuessed,
      wrongCount: nextWrong,
      status: nextStatus,
      winnerName,
      lastLog: logMsg,
      stats: nextStats,
      resultRecorded,
      updatedAt: Date.now()
    });
  };

  const handleNewRound = () => {
    publishState({
      ...roomState,
      hostPin: null,
      hostName: '',
      word: '',
      clue: '',
      guessed: [],
      wrongCount: 0,
      status: 'setup',
      winnerName: null,
      lastLog: 'Elige una nueva palabra secreta o juega con una aleatoria 🔤',
      resultRecorded: false,
      updatedAt: Date.now()
    });
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3 p-3">
      {/* Barra de estado */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
          {roomState.status === 'won' && <Crown className="w-4 h-4 text-amber-500 shrink-0" />}
          <span className="truncate">{roomState.lastLog}</span>
        </span>
        {isCommunity && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold shrink-0">
            <Eye className="w-3 h-3" />
            {onlineCount}
          </span>
        )}
      </div>

      {/* Racha */}
      {roomState.stats && roomState.stats.streakCount > 0 && roomState.stats.streakName && (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/15 to-orange-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-black">
            <Flame className="w-3.5 h-3.5 text-orange-500" />
            Racha de {roomState.stats.streakName}: {roomState.stats.streakCount}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
            <Trophy className="w-3 h-3 text-amber-500" />
            {roomState.stats.gamesPlayed} rondas
          </span>
        </div>
      )}

      {roomState.status === 'setup' ? (
        <div className="w-full p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-pink-500" />
              Pon una palabra secreta
            </h4>
            <button
              type="button"
              onClick={handleStartRandom}
              className="keep-white px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-[11px] font-black flex items-center gap-1 shadow cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Palabra al azar
            </button>
          </div>
          <form onSubmit={handleStartWithWord} className="space-y-2.5">
            <input
              type="password"
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              placeholder="Escribe la palabra secreta (mín. 3 letras)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
              maxLength={16}
            />
            <input
              type="text"
              value={clueInput}
              onChange={(e) => setClueInput(e.target.value)}
              placeholder="Pista opcional (ej: Fruta tropical, Película...)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
              maxLength={60}
            />
            <button
              type="submit"
              disabled={sanitizeWord(wordInput).length < 3}
              className="keep-white w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:brightness-110 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md disabled:opacity-40 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Empezar ronda con mi palabra
            </button>
          </form>
        </div>
      ) : (
        <>
          {/* Dibujo SVG del Ahorcado + Pista */}
          <div className="w-full flex items-center justify-around p-4 rounded-3xl bg-slate-900 border border-slate-800 shadow-xl">
            <svg viewBox="0 0 120 120" className="w-28 h-28 stroke-slate-300" fill="none" strokeWidth="4" strokeLinecap="round">
              {/* Horca */}
              <line x1="15" y1="110" x2="75" y2="110" className="stroke-slate-500" />
              <line x1="35" y1="110" x2="35" y2="15" className="stroke-slate-500" />
              <line x1="35" y1="15" x2="80" y2="15" className="stroke-slate-500" />
              <line x1="80" y1="15" x2="80" y2="28" className="stroke-amber-400" />
              {/* 1. Cabeza */}
              {roomState.wrongCount >= 1 && <circle cx="80" cy="38" r="10" className="stroke-pink-400" />}
              {/* 2. Torso */}
              {roomState.wrongCount >= 2 && <line x1="80" y1="48" x2="80" y2="76" className="stroke-pink-400" />}
              {/* 3. Brazo izq */}
              {roomState.wrongCount >= 3 && <line x1="80" y1="55" x2="66" y2="67" className="stroke-cyan-400" />}
              {/* 4. Brazo der */}
              {roomState.wrongCount >= 4 && <line x1="80" y1="55" x2="94" y2="67" className="stroke-cyan-400" />}
              {/* 5. Pierna izq */}
              {roomState.wrongCount >= 5 && <line x1="80" y1="76" x2="68" y2="95" className="stroke-purple-400" />}
              {/* 6. Pierna der */}
              {roomState.wrongCount >= 6 && <line x1="80" y1="76" x2="92" y2="95" className="stroke-purple-400" />}
            </svg>

            <div className="space-y-1.5 text-left max-w-[170px]">
              <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 text-[10px] font-black">
                Pista
              </span>
              <p className="text-xs font-bold text-white leading-snug">{roomState.clue}</p>
              <p className="text-[10px] text-slate-400">
                Anfitrión: <strong className="text-cyan-300">{roomState.hostName}</strong>
              </p>
              <p className="text-[10px] font-mono text-rose-300">
                Errores: {roomState.wrongCount} / {MAX_WRONG}
              </p>
            </div>
          </div>

          {/* Palabra con guiones */}
          <div className="w-full flex flex-wrap items-center justify-center gap-1.5 py-2">
            {roomState.word.split('').map((ch, idx) => {
              const revealed =
                roomState.guessed.includes(ch) ||
                roomState.status !== 'playing' ||
                isHost;
              return (
                <div
                  key={`${ch}-${idx}`}
                  className={`w-8 h-10 rounded-xl border-b-4 flex items-center justify-center text-lg font-black transition-all ${
                    roomState.guessed.includes(ch)
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                      : isHost && roomState.status === 'playing'
                      ? 'bg-purple-500/15 border-purple-400/60 text-purple-600 dark:text-purple-300'
                      : roomState.status === 'lost'
                      ? 'bg-rose-500/20 border-rose-400 text-rose-600 dark:text-rose-300'
                      : 'bg-slate-200 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-transparent'
                  }`}
                >
                  {revealed ? ch : '_'}
                </div>
              );
            })}
          </div>

          {isHost && roomState.status === 'playing' && (
            <p className="text-[11px] font-bold text-purple-600 dark:text-purple-300 text-center">
              Eres el anfitrión de esta ronda — mira cómo intentan adivinar tu palabra 👀
            </p>
          )}

          {/* Teclado A-Z + Ñ */}
          <div className="w-full grid grid-cols-7 gap-1.5 select-none">
            {ALPHABET.map((letter) => {
              const used = roomState.guessed.includes(letter);
              const correct = used && roomState.word.includes(letter);
              return (
                <button
                  key={letter}
                  type="button"
                  disabled={used || roomState.status !== 'playing' || isHost}
                  onClick={() => handleGuessLetter(letter)}
                  className={`py-2 rounded-xl text-xs font-black transition-all active:scale-95 cursor-pointer disabled:cursor-default ${
                    correct
                      ? 'keep-white bg-emerald-600 text-white shadow-sm'
                      : used
                      ? 'bg-rose-500/20 text-rose-400 line-through opacity-60'
                      : 'bg-white dark:bg-slate-800 hover:bg-pink-500 hover:text-white text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-sm'
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>

          {/* Botón nueva ronda */}
          <button
            type="button"
            onClick={handleNewRound}
            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {roomState.status === 'playing' ? 'Cambiar palabra' : 'Nueva ronda'}
          </button>
        </>
      )}
    </div>
  );
};
