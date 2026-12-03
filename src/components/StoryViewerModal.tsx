import React, { useState, useEffect, useRef } from 'react';
import { encryptChatText } from '../utils/chatCrypto';
import {
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Mic,
  Volume2,
  VolumeX,
  Music,
  EyeOff,
  Eye,
  Compass,
  ArrowRight,
  Trash2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { Contact, UserProfile } from '../types';
import { supabase } from '../lib/supabase';
import { SUPERADMIN_PIN } from '../services/authService';
import { VOICE_EFFECT_OPTIONS } from '../utils/voiceEffects';
import { useBackHandler } from '../utils/navigationManager';
import { parseAudioFragment } from '../utils/audioFragment';
import { TextBubbleFrame } from './TextBubbleFrame';

function formatStoryRelativeAge(createdAt?: string, fallback?: string): string {
  if (!createdAt) return fallback || 'Reciente';
  const diffMs = Date.now() - new Date(createdAt).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Justo ahora';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return 'Hace 24 h';
}

interface StoryViewerModalProps {
  contact: Contact | null;
  currentUser?: UserProfile;
  isOpen: boolean;
  onClose: () => void;
  onJoinCommunityFromStory?: (communityId: string) => void;
  canDelete?: boolean;
  onDeleteStory?: (storyId: string) => void;
}

const DEFAULT_STORY_EMOJIS = ['🌈', '💖', '✨', '🔥', '🫂'];

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  contact,
  currentUser,
  isOpen,
  onClose,
  onJoinCommunityFromStory,
  canDelete = false,
  onDeleteStory
}) => {
  const [storyIndex, setStoryIndex] = useState(0);
  const [reactions, setReactions] = useState<{ emoji: string; count: number }[]>([
    { emoji: '🌈', count: 0 },
    { emoji: '💖', count: 0 },
    { emoji: '✨', count: 0 },
    { emoji: '🔥', count: 0 },
    { emoji: '🫂', count: 0 }
  ]);
  const [reactedEmoji, setReactedEmoji] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [revealedSensitive, setRevealedSensitive] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState(0);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const advancedForIdRef = useRef<string | null>(null);

  useBackHandler('story-viewer-modal', isOpen, onClose, 30);

  useEffect(() => {
    setStoryIndex(0);
    setRevealedSensitive({});
    setProgress(0);
    advancedForIdRef.current = null;
  }, [contact?.id, isOpen]);

  const stories = contact?.stories || [];
  const currentStory = stories[storyIndex] || stories[0];
  const currentStoryType = currentStory
    ? currentStory.type || (currentStory.videoUrl ? 'video' : currentStory.audioUrl ? 'audio' : currentStory.mediaUrl ? 'image' : 'text')
    : 'image';
  const currentIsBlurred = currentStory ? !!currentStory.isSensitive && !revealedSensitive[currentStory.id] : false;

  const advanceToNextStory = () => {
    if (!currentStory) return;
    if (advancedForIdRef.current === `${currentStory.id}_${storyIndex}`) return;
    advancedForIdRef.current = `${currentStory.id}_${storyIndex}`;
    if (storyIndex < stories.length - 1) {
      setStoryIndex(prev => prev + 1);
    } else {
      onClose();
    }
  };

  // Reiniciar barra de progreso y cargar reacciones reales de la historia actual
  useEffect(() => {
    setProgress(0);
    advancedForIdRef.current = null;
    const baseEmojis = ['🌈', '💖', '✨', '🔥', '🫂'];
    const existing = currentStory?.reactions || [];
    setReactions(
      baseEmojis.map((emoji) => ({
        emoji,
        count: existing.find((r) => r.emoji === emoji)?.count || 0
      }))
    );
  }, [storyIndex, currentStory?.id, isOpen]);

  // Temporizador automático de 10 segundos para imágenes y estados de texto
  useEffect(() => {
    if (!isOpen || !currentStory || currentIsBlurred) return;
    if (currentStoryType === 'video' || currentStoryType === 'audio') return;

    const IMAGE_DURATION_MS = 10000;
    const startTime = performance.now();

    const intervalId = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const pct = Math.min(100, (elapsed / IMAGE_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(intervalId);
        advanceToNextStory();
      }
    }, 50);

    return () => window.clearInterval(intervalId);
  }, [isOpen, currentStory?.id, storyIndex, currentStoryType, currentIsBlurred, stories.length]);

  // Reproducir música sincronizada si la historia tiene preview de música
  useEffect(() => {
    if (!isOpen || !currentStory?.musicPreviewUrl) {
      if (musicRef.current) {
        musicRef.current.pause();
      }
      return;
    }

    if (!musicRef.current) {
      musicRef.current = new Audio();
    }
    const audio = musicRef.current;
    const frag = parseAudioFragment(currentStory.musicPreviewUrl);
    audio.src = frag.baseUrl;
    audio.muted = isMuted;
    audio.loop = !frag.end;
    audio.onloadedmetadata = () => {
      if (frag.start > 0) {
        try {
          audio.currentTime = frag.start;
        } catch {
          // ignore
        }
      }
    };
    audio.ontimeupdate = () => {
      if (frag.end && audio.currentTime >= frag.end) {
        audio.currentTime = frag.start;
      }
    };
    audio.onended = () => {
      audio.currentTime = frag.start;
      audio.play().catch(() => {});
    };
    audio.play().catch(() => {});

    return () => {
      audio.pause();
      audio.ontimeupdate = null;
    };
  }, [isOpen, currentStory?.id, currentStory?.musicPreviewUrl]);

  useEffect(() => {
    if (musicRef.current) {
      musicRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Cargar reacciones reales persistidas en Supabase para la historia actual
  useEffect(() => {
    if (!isOpen || !currentStory?.id) return;
    let cancelled = false;

    const resetCounts = DEFAULT_STORY_EMOJIS.map((emoji) => ({ emoji, count: 0 }));
    setReactions(resetCounts);

    supabase
      .from('chat_messages')
      .select('text')
      .eq('community_id', `story_react_${currentStory.id}`)
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const counts: Record<string, number> = {};
        data.forEach((row: any) => {
          const em = String(row.text || '').trim();
          if (em) counts[em] = (counts[em] || 0) + 1;
        });
        setReactions(
          DEFAULT_STORY_EMOJIS.map((emoji) => ({
            emoji,
            count: counts[emoji] || 0
          }))
        );
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentStory?.id]);

  if (!isOpen || !contact || !currentStory) return null;

  const storyType = currentStory.type || (currentStory.videoUrl ? 'video' : currentStory.audioUrl ? 'audio' : currentStory.mediaUrl ? 'image' : 'text');
  const isBlurred = !!currentStory.isSensitive && !revealedSensitive[currentStory.id];

  const handleReact = (emoji: string) => {
    setReactedEmoji(emoji);
    setReactions(prev =>
      prev.map(r => (r.emoji === emoji ? { ...r, count: r.count + 1 } : r))
    );

    confetti({
      particleCount: 20,
      spread: 60,
      origin: { y: 0.8 },
      colors: ['#ec4899', '#a855f7', '#06b6d4', '#eab308']
    });

    // 1. Persistir reacción de historia en Supabase
    const reactorName = currentUser?.name || 'Alguien';
    const reactorAvatar = currentUser?.avatar || '/logo.svg';
    const myRawPin = (currentUser?.pin || currentUser?.id || '').toUpperCase().trim();
    const isMeFounder =
      myRawPin === SUPERADMIN_PIN ||
      currentUser?.id === 'superadmin-root' ||
      (currentUser?.name || '').includes('Fundador');
    const myPin = isMeFounder ? SUPERADMIN_PIN : myRawPin;

    const reactRowId = `sreact-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    supabase
      .from('chat_messages')
      .insert({
        id: reactRowId,
        community_id: `story_react_${currentStory.id}`,
        sender_name: reactorName,
        sender_avatar: reactorAvatar,
        sender_pronouns: myPin,
        text: emoji
      })
      .then(({ error }) => {
        if (error) console.warn('Error guardando reacción de historia:', error.message);
      });

    // 2. Enviar la reacción al chat privado con esa persona (estilo WhatsApp con miniatura)
    const isOfficialContact =
      contact.id === 'superadmin-root' ||
      contact.id === 'burbuja-oficial' ||
      contact.pin === SUPERADMIN_PIN ||
      contact.name === 'Burbuja LGBTIQ';
    const theirPin = (isOfficialContact ? SUPERADMIN_PIN : (contact.pin || contact.id || '')).toUpperCase().trim();

    if (myPin && theirPin && myPin !== theirPin) {
      const directChatId = `dm_${[myPin, theirPin].sort().join('_')}`;
      const storySnippet = currentStory.caption?.trim()
        ? currentStory.caption.trim().slice(0, 60)
        : storyType === 'video'
        ? '🎬 Video de historia'
        : storyType === 'audio'
        ? '🎙️ Audio de historia'
        : storyType === 'text'
        ? '✨ Historia de texto'
        : '📷 Foto de historia';
      const storyThumbUrl =
        storyType === 'image' && currentStory.mediaUrl ? currentStory.mediaUrl : '';
      const dmText = `[REPLY:${encodeURIComponent(`Historia de ${contact.name}`)}|${encodeURIComponent(storySnippet)}||${encodeURIComponent(storyThumbUrl)}] Reaccionó a tu historia con ${emoji}`;
      const dmRowId = `dm-sreact-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      encryptChatText(directChatId, dmText).then((encDmText) => {
        supabase
          .from('chat_messages')
          .insert({
            id: dmRowId,
            community_id: directChatId,
            sender_name: isMeFounder ? 'Burbuja LGBTIQ' : reactorName,
            sender_avatar: isMeFounder ? '/logo.svg' : reactorAvatar,
            sender_pronouns: isMeFounder ? 'Oficial' : (currentUser?.pronouns || ''),
            text: encDmText
          })
          .then(({ error }) => {
            if (error) console.warn('Error enviando reacción de historia al chat:', error.message);
          });
      });
    }

    setTimeout(() => setReactedEmoji(null), 1500);
  };

  const handlePrev = () => {
    if (storyIndex > 0) setStoryIndex(prev => prev - 1);
  };

  const handleNext = () => {
    if (storyIndex < stories.length - 1) setStoryIndex(prev => prev + 1);
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/95 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-sm h-[88vh] max-h-[740px] rounded-3xl overflow-hidden bg-slate-950 flex flex-col justify-between border border-slate-800 shadow-2xl">
        {/* CONTENIDO MULTIMEDIA DE LA HISTORIA */}
        <div className="absolute inset-0 z-0">
          {storyType === 'video' && (currentStory.videoUrl || currentStory.mediaUrl) ? (
            <div className="relative w-full h-full">
              <video
                ref={videoRef}
                key={currentStory.id}
                src={currentStory.videoUrl || currentStory.mediaUrl}
                style={{ filter: currentStory.filterCss || 'none' }}
                onLoadedMetadata={(e) => {
                  if (currentStory.trimStart !== undefined && currentStory.trimStart > 0) {
                    e.currentTarget.currentTime = currentStory.trimStart;
                  }
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  const hasTrim =
                    currentStory.trimStart !== undefined &&
                    currentStory.trimEnd !== undefined &&
                    currentStory.trimEnd > currentStory.trimStart;

                  if (hasTrim) {
                    const start = currentStory.trimStart!;
                    const end = currentStory.trimEnd!;
                    if (vid.currentTime < start) {
                      vid.currentTime = start;
                    }
                    const pct = Math.min(100, Math.max(0, ((vid.currentTime - start) / (end - start)) * 100));
                    setProgress(pct);
                    if (vid.currentTime >= end) {
                      advanceToNextStory();
                    }
                  } else if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
                    const pct = Math.min(100, (vid.currentTime / vid.duration) * 100);
                    setProgress(pct);
                  }
                }}
                onEnded={() => {
                  setProgress(100);
                  advanceToNextStory();
                }}
                autoPlay
                playsInline
                muted={isMuted}
                className={`w-full h-full object-cover transition-all duration-300 ${isBlurred ? 'blur-2xl scale-105' : ''}`}
              />
              {currentStory.overlayImageUrl && !isBlurred && (
                <div className="absolute top-24 left-4 w-20 h-20 rounded-2xl overflow-hidden border-2 border-white shadow-xl pointer-events-none">
                  <img src={currentStory.overlayImageUrl} alt="Overlay" className="w-full h-full object-cover" />
                </div>
              )}
              {currentStory.overlayText && !isBlurred && (
                <div className="absolute top-1/2 inset-x-5 -translate-y-1/2 text-center pointer-events-none">
                  <span className="inline-block px-4 py-2 rounded-2xl bg-black/60 backdrop-blur-md text-white font-bold text-sm border border-white/15">
                    {currentStory.overlayText}
                  </span>
                </div>
              )}
            </div>
          ) : storyType === 'audio' && currentStory.audioUrl ? (
            <div
              className="w-full h-full flex flex-col items-center justify-center p-8 text-center"
              style={{ background: currentStory.postBg || 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' }}
            >
              <div className="w-24 h-24 rounded-full bg-white/15 backdrop-blur-xl border-2 border-white/30 flex items-center justify-center mb-4 shadow-2xl">
                <Mic className="w-11 h-11 text-white" />
              </div>
              {currentStory.audioEffect && currentStory.audioEffect !== 'normal' && (
                <span className="mb-3 px-3 py-1 rounded-full bg-black/40 border border-white/20 text-[11px] font-bold text-white">
                  {VOICE_EFFECT_OPTIONS.find(v => v.id === currentStory.audioEffect)?.emoji}{' '}
                  Voz {VOICE_EFFECT_OPTIONS.find(v => v.id === currentStory.audioEffect)?.label}
                </span>
              )}
              <div className="w-full max-w-[260px] p-2 rounded-2xl bg-black/40 backdrop-blur-md border border-white/15 relative z-20">
                <audio
                  src={currentStory.audioUrl}
                  controls
                  autoPlay
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
                      setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
                    }
                  }}
                  onEnded={() => {
                    setProgress(100);
                    advanceToNextStory();
                  }}
                  className="w-full h-10"
                />
              </div>
            </div>
          ) : storyType === 'text' ? (
            <div
              className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
              style={{ background: currentStory.postBg || 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' }}
            >
              <TextBubbleFrame isShortText={(currentStory.caption || '').length <= 85} frame={currentStory.textFrame || 'bubble'}>
                <p
                  className={`text-lg leading-relaxed drop-shadow-md whitespace-pre-wrap ${currentStory.textFont || 'font-extrabold'}`}
                  style={{ color: currentStory.textColor || '#ffffff' }}
                >
                  {currentStory.caption}
                </p>
              </TextBubbleFrame>
            </div>
          ) : (
            <img
              src={currentStory.mediaUrl}
              alt={contact.name}
              className={`w-full h-full object-cover transition-all duration-300 ${isBlurred ? 'blur-2xl scale-105' : ''}`}
            />
          )}

          {/* Overlay de Contenido Sensible */}
          {isBlurred && (
            <div
              onClick={() => setRevealedSensitive(prev => ({ ...prev, [currentStory.id]: true }))}
              className="absolute inset-0 z-20 bg-black/55 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center cursor-pointer"
            >
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-400/50 flex items-center justify-center mb-3">
                <EyeOff className="w-6 h-6 text-amber-300" />
              </div>
              <p className="text-sm font-black text-white">Contenido sensible</p>
              <span className="mt-3 px-4 py-2 rounded-full bg-white/15 border border-white/30 text-white text-xs font-bold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Tocar para ver
              </span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/85 pointer-events-none" />
        </div>

        {/* Top Header */}
        <div className="relative z-20 p-4">
          {/* Barras de progreso por historia */}
          <div className="flex gap-1 mb-3">
            {stories.map((st, idx) => (
              <div key={st.id} className="flex-1 bg-white/25 h-1 rounded-full overflow-hidden">
                <div
                  className="h-full bg-white rounded-full transition-[width] duration-75 ease-linear"
                  style={{
                    width: `${idx < storyIndex ? 100 : idx === storyIndex ? progress : 0}%`
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={contact.avatar}
                alt={contact.name}
                className="w-9 h-9 rounded-full border-2 border-pink-400 object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="keep-white text-sm font-bold text-white leading-tight truncate drop-shadow">{contact.name}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-pink-300 font-medium truncate">{contact.pronouns}</span>
                  <span className="text-[11px] text-slate-300 shrink-0">
                    • {formatStoryRelativeAge(currentStory.createdAt, currentStory.timestamp)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canDelete && onDeleteStory && (
                <button
                  type="button"
                  onClick={() => {
                    const idToDelete = currentStory.id;
                    onDeleteStory(idToDelete);
                    if (stories.length <= 1) {
                      onClose();
                    } else if (storyIndex >= stories.length - 1) {
                      setStoryIndex(Math.max(0, storyIndex - 1));
                    }
                  }}
                  title="Eliminar esta historia"
                  className="keep-white p-2 text-rose-300 hover:text-white bg-rose-950/60 hover:bg-rose-600/80 rounded-full backdrop-blur-sm transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              {(storyType === 'video' || currentStory.musicPreviewUrl) && (
                <button
                  type="button"
                  onClick={() => setIsMuted(prev => !prev)}
                  className="p-2 text-white/80 hover:text-white bg-black/40 rounded-full backdrop-blur-sm cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-pink-400" />}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-white/80 hover:text-white bg-black/40 hover:bg-black/60 rounded-full backdrop-blur-sm transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {currentStory.musicTrack && (
            <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-[10px] text-pink-200 max-w-full">
              <Music className="w-3 h-3 text-pink-400 shrink-0 animate-pulse" />
              <span className="truncate">{currentStory.musicTrack}</span>
            </div>
          )}
        </div>

        {/* Zonas táctiles invisibles estilo Instagram/WhatsApp (tocar izquierda = atrás, derecha = siguiente) */}
        {!isBlurred && (
          <div className="absolute inset-y-20 inset-x-0 z-10 flex pointer-events-none">
            <button
              type="button"
              aria-label="Historia anterior"
              onClick={handlePrev}
              className="w-[36%] h-full pointer-events-auto cursor-pointer bg-transparent focus:outline-none"
            />
            <div className="w-[28%] h-full" />
            <button
              type="button"
              aria-label="Siguiente historia"
              onClick={handleNext}
              className="w-[36%] h-full pointer-events-auto cursor-pointer bg-transparent focus:outline-none"
            />
          </div>
        )}

        {/* Navegación Izquierda / Derecha visible si hay múltiples historias */}
        {stories.length > 1 && (
          <>
            {storyIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="keep-white absolute left-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/40 text-white hover:bg-black/70 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="keep-white absolute right-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/40 text-white hover:bg-black/70 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Zona Media/Inferior: Tarjeta de Comunidad Compartida + Caption */}
        <div className="relative z-20 px-4 space-y-2.5 mt-auto">
          {/* TARJETA DE COMUNIDAD COMPARTIDA (Botón directo para descubrir y unirse) */}
          {currentStory.sharedFromCommunity && (
            <div className="p-3 rounded-2xl bg-slate-900/90 backdrop-blur-xl border border-pink-500/40 shadow-2xl flex items-center justify-between gap-2.5 animate-in slide-in-from-bottom-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-800 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden text-xl">
                  {currentStory.sharedFromCommunity.icon?.startsWith('http') || currentStory.sharedFromCommunity.icon?.startsWith('data:') ? (
                    <img src={currentStory.sharedFromCommunity.icon} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span>{currentStory.sharedFromCommunity.icon || '🫧'}</span>
                  )}
                </div>
                <div className="min-w-0 text-left">
                  <p className="text-[10px] font-bold text-pink-300 flex items-center gap-1">
                    <Compass className="w-3 h-3" /> Compartido desde comunidad
                  </p>
                  <p className="text-xs font-black text-white truncate">
                    {currentStory.sharedFromCommunity.name}
                  </p>
                  {currentStory.sharedFromCommunity.creatorName && (
                    <p className="text-[10px] text-slate-400 truncate">
                      Original de {currentStory.sharedFromCommunity.creatorName}
                    </p>
                  )}
                </div>
              </div>

              {onJoinCommunityFromStory && (
                <button
                  type="button"
                  onClick={() => {
                    const commId = currentStory.sharedFromCommunity!.id;
                    onClose();
                    onJoinCommunityFromStory(commId);
                  }}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:opacity-95 text-white text-[11px] font-black shrink-0 flex items-center gap-1 shadow-lg active:scale-95 transition-transform cursor-pointer"
                >
                  <span>Unirme</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Caption (si no es tipo texto puro) */}
          {storyType !== 'text' && currentStory.caption && (
            <div className="text-center">
              <p className="inline-block px-4 py-2 rounded-2xl bg-black/60 backdrop-blur-md text-white font-medium text-xs border border-white/10 shadow-lg">
                {currentStory.caption}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Reaction Bar (Zero DMs rule enforced) */}
        <div className="relative z-20 p-4 bg-gradient-to-t from-black via-black/80 to-transparent">
          <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400 mb-3 bg-slate-900/80 backdrop-blur-md py-1.5 px-3 rounded-xl border border-slate-800">
            <Sparkles className="w-3 h-3 text-pink-400" />
            <span>Reacciona con amor. En Burbuja cuidamos tu privacidad sin DMs.</span>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            {reactions.map((r) => (
              <button
                key={r.emoji}
                onClick={() => handleReact(r.emoji)}
                className="flex-1 flex flex-col items-center justify-center py-2 px-1 rounded-2xl bg-white/10 hover:bg-white/20 active:scale-90 backdrop-blur-md transition-all border border-white/10 cursor-pointer"
              >
                <span className="text-xl">{r.emoji}</span>
                <span className="text-[10px] font-bold text-slate-300 mt-0.5">{r.count}</span>
              </button>
            ))}
          </div>

          {reactedEmoji && (
            <div className="text-center mt-2 text-xs font-semibold text-pink-300 animate-bounce">
              ¡Reaccionaste con {reactedEmoji}!
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
