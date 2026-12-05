import React, { useState, useRef, useEffect } from 'react';
import { 
  Heart, 
  MessageCircle, 
  Volume2, 
  VolumeX, 
  Play, 
  Pause 
} from 'lucide-react';
import type { CommunityPost } from '../../types';
import { supabase } from '../../lib/supabase';

interface CommunityPostLivePreviewProps {
  posts: CommunityPost[];
  theme: 'dark' | 'light';
  onOpenConversation?: (post: CommunityPost) => void;
}

export const CommunityPostLivePreview: React.FC<CommunityPostLivePreviewProps> = ({
  posts,
  theme,
  onOpenConversation
}) => {
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [isVideoMuted, setIsVideoMuted] = useState(true);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoTime, setVideoTime] = useState(0);
  const [dbLikeCount, setDbLikeCount] = useState(0);
  const [dbCommentCount, setDbCommentCount] = useState(0);
  const [commChatCount, setCommChatCount] = useState(0);
  const [previewIdx, setPreviewIdx] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Alternar entre distintos contenidos visuales (fotos, videos y textos) para mostrar variedad en la comunidad
  const visualPool = posts.filter((p) => p.type === 'image' || p.type === 'video' || p.type === 'text').slice(0, 8);
  const previewPool = visualPool.length > 0 ? visualPool : posts.slice(0, 8);
  const safeIdx = previewPool.length > 0 ? previewIdx % previewPool.length : 0;
  const activePost = previewPool[safeIdx];

  // Rotación automática de previsualizaciones (6.5s para foto/texto, 15s para video)
  useEffect(() => {
    if (previewPool.length <= 1 || !activePost) return;
    const durationMs = activePost.type === 'video' ? 15000 : 6500;
    const timer = window.setTimeout(() => {
      setPreviewIdx((prev) => (prev + 1) % previewPool.length);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [safeIdx, previewPool.length, activePost?.id, activePost?.type]);

  // Cargar conteo real de likes y comentarios persistidos en Supabase para el post previsualizado
  useEffect(() => {
    if (!activePost?.id) {
      setDbLikeCount(0);
      setDbCommentCount(0);
      return;
    }
    let cancelled = false;
    const likeCid = `post_like_${activePost.id}`;
    const commentCid = `post_comment_${activePost.id}`;

    supabase
      .from('chat_messages')
      .select('community_id, sender_pronouns, sender_name, id')
      .in('community_id', [likeCid, commentCid])
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const uniqueLikers = new Set<string>();
        let comments = 0;
        data.forEach((row: any) => {
          if (row.community_id === likeCid) {
            uniqueLikers.add(String(row.sender_pronouns || row.sender_name || row.id).toUpperCase().trim());
          } else if (row.community_id === commentCid) {
            comments += 1;
          }
        });
        setDbLikeCount(uniqueLikers.size);
        setDbCommentCount(comments);
      });

    return () => {
      cancelled = true;
    };
  }, [activePost?.id]);

  // Cargar y mantener en vivo el contador de mensajes SIN LEER del chat grupal de esta comunidad
  useEffect(() => {
    const cid = activePost?.communityId;
    if (!cid) {
      setCommChatCount(0);
      return;
    }
    let cancelled = false;

    const loadUnreadCount = () => {
      let lastReadMs = 0;
      try {
        lastReadMs = Number(localStorage.getItem(`burbuja_comm_last_read_${cid}`) || '0');
      } catch {}

      let query = supabase
        .from('chat_messages')
        .select('id', { count: 'exact', head: true })
        .eq('community_id', cid);

      if (lastReadMs > 0) {
        query = query.gt('created_at', new Date(lastReadMs).toISOString());
      }

      query.then(({ count, error }) => {
        if (!cancelled && !error && typeof count === 'number') {
          setCommChatCount(count);
        }
      });
    };

    loadUnreadCount();

    const handleFocus = () => loadUnreadCount();
    window.addEventListener('focus', handleFocus);

    const ch = supabase
      .channel(`preview_comm_chat_${cid}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `community_id=eq.${cid}` },
        () => setCommChatCount((c) => c + 1)
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
      supabase.removeChannel(ch);
    };
  }, [activePost?.communityId]);

  const totalLikes = (activePost?.likes || 0) + dbLikeCount;
  const totalComments = (activePost?.commentsCount || 0) + dbCommentCount;

  const renderChatCountButton = () => (
    <button
      type="button"
      onClick={handleCommentsClick}
      className="relative keep-white w-9 h-9 rounded-2xl bg-gradient-to-tr from-pink-600 via-purple-600 to-cyan-500 hover:brightness-110 text-white flex items-center justify-center shadow-md transition-all active:scale-95 cursor-pointer"
      title={commChatCount > 0 ? `${commChatCount} mensajes sin leer en el chat` : 'Abrir chat de la comunidad'}
    >
      <MessageCircle className="w-4.5 h-4.5" />
      {commChatCount > 0 && (
        <span className="keep-white absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-sky-400 text-slate-950 border-2 border-white dark:border-slate-900 text-[10px] font-black flex items-center justify-center shadow-md">
          {commChatCount > 99 ? '99+' : commChatCount}
        </span>
      )}
    </button>
  );

  // Enforce 15-second preview loop
  useEffect(() => {
    const video = videoRef.current;
    if (!video || activePost?.type !== 'video') return;

    const handleTimeUpdate = () => {
      const current = video.currentTime;
      setVideoTime(Math.min(15, Math.floor(current)));
      setVideoProgress((current / 15) * 100);

      // Loop after 15 seconds
      if (current >= 15) {
        video.currentTime = 0;
        video.play().catch(() => {});
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
    };
  }, [activePost]);

  const toggleVideoPlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    if (isVideoPlaying) {
      videoRef.current.pause();
      setIsVideoPlaying(false);
    } else {
      videoRef.current.play().catch(() => {});
      setIsVideoPlaying(true);
    }
  };

  const toggleVideoMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    const nextMuted = !isVideoMuted;
    videoRef.current.muted = nextMuted;
    setIsVideoMuted(nextMuted);
  };

  if (!activePost) return null;

  const handleCommentsClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onOpenConversation) {
      onOpenConversation(activePost);
    }
  };

  return (
    <div className="space-y-2 mt-1">
      {/* CASO A: TWEET / TEXTO DISIDENTE */}
      {activePost.type === 'text' && (
        <div className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
          theme === 'light'
            ? 'bg-white border-slate-200 shadow-sm'
            : 'bg-slate-950/90 border-slate-800 shadow-md'
        }`}>
          {/* 1. Tweet / Texto */}
          {activePost.title && (
            <h5 className={`font-bold text-xs ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>
              {activePost.title}
            </h5>
          )}

          <p className={`text-xs leading-relaxed ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>
            {activePost.content}
          </p>

          {/* 2. Usuario que colocó el post (Nombre y Apellido) */}
          <div className="flex items-center gap-2 pt-1 border-t border-slate-800/40">
            <img
              src={activePost.creatorAvatar}
              alt={activePost.creatorName}
              className="w-7 h-7 rounded-full object-cover border border-slate-700 shrink-0"
            />
            <div className="min-w-0 truncate">
              <span className={`font-bold text-xs truncate ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                {activePost.creatorName}
              </span>
            </div>
          </div>

          {/* 3. Likes - Comentarios - Conversación */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-xs">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-rose-500 font-bold">
                <Heart className="w-3.5 h-3.5 fill-rose-500" />
                <span>{totalLikes}</span>
              </span>
              <span className="flex items-center gap-1 text-slate-400 font-semibold">
                <MessageCircle className="w-3.5 h-3.5 text-pink-400" />
                <span>{totalComments}</span>
              </span>
            </div>

            {renderChatCountButton()}
          </div>
        </div>
      )}

      {/* CASO B: FOTO REAL */}
      {activePost.type === 'image' && activePost.mediaUrl && (
        <div className={`rounded-2xl overflow-hidden border transition-all ${
          theme === 'light'
            ? 'bg-white border-slate-200 shadow-sm'
            : 'bg-slate-950/90 border-slate-800 shadow-md'
        }`}>
          {/* 1. Foto */}
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950 group/img">
            <img
              src={activePost.mediaUrl}
              alt={activePost.title || 'Foto de la comunidad'}
              className="w-full h-full object-cover transition-transform duration-300 group-hover/img:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />

            {activePost.title && (
              <div className="absolute bottom-2 left-3 right-3 text-white">
                <p className="font-bold text-xs drop-shadow-md">{activePost.title}</p>
              </div>
            )}
          </div>

          <div className="p-3 space-y-2">
            {/* 2. Usuario que colocó la foto (Nombre y Apellido) */}
            <div className="flex items-center gap-2">
              <img
                src={activePost.creatorAvatar}
                alt={activePost.creatorName}
                className="w-7 h-7 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="min-w-0 truncate">
                <span className={`font-bold text-xs truncate ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                  {activePost.creatorName}
                </span>
              </div>
            </div>

            {/* 3. Likes - Comentarios - Conversación */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/50 text-xs">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-rose-500 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-rose-500" />
                  <span>{totalLikes}</span>
                </span>
                <span className="flex items-center gap-1 text-slate-400 font-semibold">
                  <MessageCircle className="w-3.5 h-3.5 text-pink-400" />
                  <span>{totalComments}</span>
                </span>
              </div>

              {renderChatCountButton()}
            </div>
          </div>
        </div>
      )}

      {/* CASO C: VIDEO 15 SEGUNDOS */}
      {activePost.type === 'video' && (
        <div className={`rounded-2xl overflow-hidden border transition-all ${
          theme === 'light'
            ? 'bg-white border-slate-200 shadow-sm'
            : 'bg-slate-950/90 border-slate-800 shadow-md'
        }`}>
          {/* 1. Video con bucle 15 segundos */}
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
            {activePost.videoUrl ? (
              <video
                ref={videoRef}
                src={activePost.videoUrl}
                autoPlay
                loop
                muted={isVideoMuted}
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                <Play className="w-12 h-12 text-pink-400 animate-pulse" />
              </div>
            )}

            {/* Floating Quick Video Controls */}
            <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
              <button
                type="button"
                onClick={toggleVideoMute}
                className="p-1.5 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white backdrop-blur-md transition-colors"
                title={isVideoMuted ? 'Activar sonido' : 'Silenciar'}
              >
                {isVideoMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3 text-pink-400" />}
              </button>
              <button
                type="button"
                onClick={toggleVideoPlay}
                className="p-1.5 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white backdrop-blur-md transition-colors"
                title={isVideoPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isVideoPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-white" />}
              </button>
            </div>

            {/* Timer Badge */}
            <span className="absolute top-2 left-2 text-[10px] font-bold text-slate-200 bg-slate-950/70 px-2 py-0.5 rounded-full backdrop-blur-md">
              0:{videoTime.toString().padStart(2, '0')} / 0:15s
            </span>

            {/* 15s Progress Bar */}
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800/80">
              <div 
                className="h-full bg-pink-500 transition-all duration-200"
                style={{ width: `${videoProgress}%` }}
              />
            </div>
          </div>

          <div className="p-3 space-y-2">
            {/* 2. Usuario que colocó el video (Nombre y Apellido) */}
            <div className="flex items-center gap-2">
              <img
                src={activePost.creatorAvatar}
                alt={activePost.creatorName}
                className="w-7 h-7 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="min-w-0 truncate">
                <span className={`font-bold text-xs truncate ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                  {activePost.creatorName}
                </span>
              </div>
            </div>

            {/* 3. Likes - Comentarios - Conversación */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/50 text-xs">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-rose-500 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-rose-500" />
                  <span>{totalLikes}</span>
                </span>
                <span className="flex items-center gap-1 text-slate-400 font-semibold">
                  <MessageCircle className="w-3.5 h-3.5 text-pink-400" />
                  <span>{totalComments}</span>
                </span>
              </div>

              {renderChatCountButton()}
            </div>
          </div>
        </div>
      )}
      {/* Indicadores interactivos de rotación cuando hay varios posts */}
      {previewPool.length > 1 && (
        <div
          className="flex items-center justify-center gap-1.5 pt-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          {previewPool.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreviewIdx(idx)}
              aria-label={`Ver publicación ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === safeIdx
                  ? 'w-5 bg-gradient-to-r from-pink-500 to-purple-500'
                  : theme === 'light'
                  ? 'w-1.5 bg-slate-300 hover:bg-pink-400'
                  : 'w-1.5 bg-slate-700 hover:bg-pink-400'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};
