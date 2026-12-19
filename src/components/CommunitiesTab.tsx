import React, { useState, useRef, useMemo } from 'react';
import {
  Search,
  X,
  Plus,
  Users,
  Check,
  Compass,
  Pin,
  Lock,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Crown,
  MessageCircle,
  Flame
} from 'lucide-react';
import type { Community, CommunityPost, ChatMessage, UserProfile, Contact } from '../types';
import { CommunityView } from './CommunityView';
import type { MediaStudioPayload } from './MediaStudioModal';

export interface CommunityInviteItem {
  id: string;
  communityId: string;
  communityName: string;
  communityIcon: string;
  fromUserName: string;
  fromUserAvatar: string;
  fromUserPin: string;
  timestamp: string;
}

interface CommunitiesTabProps {
  communities: Community[];
  posts: CommunityPost[];
  chatMessages: ChatMessage[];
  selectedCommunity: Community | null;
  onSelectCommunity: (comm: Community | null) => void;
  onSendMessage: (
    text: string,
    isZump?: boolean,
    media?: { audioUrl?: string; audioDurationSeconds?: number; imageUrl?: string }
  ) => void;
  currentUser: UserProfile;
  theme: 'dark' | 'light';
  isZumping: boolean;
  onTriggerZump: () => void;
  onOpenSharePIN: () => void;
  onOpenCreateCommunity: () => void;
  onOpenExplore: () => void;
  onTogglePinCommunity?: (commId: string) => void;
  onOpenManageCommunity?: (comm?: Community) => void;
  onMuteMember?: (communityId: string, userId: string, muteDurationText: string | null) => void;
  onAddContact?: (contact: Contact) => void;
  onOpenReport?: (contact: Contact) => void;
  onPublishPost?: (payload: MediaStudioPayload) => Promise<void> | void;
  onDeletePost?: (postId: string, communityId: string) => void;
  onBanOrFlagPost?: (post: CommunityPost, community: Community, reason: string) => void;
  onRestoreFlaggedPost?: (postId: string, communityId: string) => void;
  onSharePostToStory?: (post: CommunityPost, community: Community) => void;
  contacts?: Contact[];
  onInviteContactToCommunity?: (contact: Contact, community: Community) => void;
  communityInvites?: CommunityInviteItem[];
  onAcceptCommunityInvite?: (invite: CommunityInviteItem) => void;
  onRejectCommunityInvite?: (invite: CommunityInviteItem) => void;
}

const CARD_GRADIENTS = [
  'linear-gradient(155deg, #be185d 0%, #581c87 48%, #020617 100%)',
  'linear-gradient(155deg, #0e7490 0%, #312e81 48%, #020617 100%)',
  'linear-gradient(155deg, #7e22ce 0%, #9d174d 48%, #020617 100%)',
  'linear-gradient(155deg, #0f766e 0%, #1e3a8a 48%, #020617 100%)',
  'linear-gradient(155deg, #c2410c 0%, #831843 48%, #020617 100%)'
];

export const CommunitiesTab: React.FC<CommunitiesTabProps> = ({
  communities,
  posts,
  chatMessages,
  selectedCommunity,
  onSelectCommunity,
  onSendMessage,
  currentUser,
  isZumping,
  onTriggerZump,
  onOpenSharePIN,
  onOpenCreateCommunity,
  onOpenExplore,
  onTogglePinCommunity,
  onOpenManageCommunity,
  onMuteMember,
  onAddContact,
  onOpenReport,
  onPublishPost,
  onDeletePost,
  onBanOrFlagPost,
  onRestoreFlaggedPost,
  onSharePostToStory,
  contacts = [],
  onInviteContactToCommunity,
  communityInvites = [],
  onAcceptCommunityInvite,
  onRejectCommunityInvite
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [showInvitesDrawer, setShowInvitesDrawer] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  // Filtrado y ordenamiento ANTES de cualquier return condicional (Regla de Hooks de React)
  const filteredCommunities = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return [...communities]
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.tags?.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        if (a.isJoined && !b.isJoined) return -1;
        if (!a.isJoined && b.isJoined) return 1;
        return (b.memberCount || 0) - (a.memberCount || 0);
      });
  }, [communities, searchQuery]);

  // Si hay una comunidad seleccionada con id válido y diferente de 'none', mostramos la vista completa del chat y muro
  if (selectedCommunity && selectedCommunity.id !== 'none') {
    return (
      <div className="animate-in fade-in duration-200 pb-20">
        <CommunityView
          communities={communities}
          selectedCommunity={selectedCommunity}
          onSelectCommunity={(c) => onSelectCommunity(c)}
          posts={posts}
          chatMessages={chatMessages}
          onSendMessage={onSendMessage}
          currentUser={currentUser}
          isZumping={isZumping}
          onTriggerZump={onTriggerZump}
          onOpenSharePIN={onOpenSharePIN}
          onBack={() => onSelectCommunity(null)}
          onOpenCreateCommunity={onOpenCreateCommunity}
          onOpenManageCommunity={onOpenManageCommunity}
          onMuteMember={onMuteMember}
          onAddContact={onAddContact}
          onOpenReport={onOpenReport}
          onPublishPost={onPublishPost}
          onDeletePost={onDeletePost}
          onBanOrFlagPost={onBanOrFlagPost}
          onRestoreFlaggedPost={onRestoreFlaggedPost}
          onSharePostToStory={onSharePostToStory}
          contacts={contacts}
          onInviteContactToCommunity={onInviteContactToCommunity}
        />
      </div>
    );
  }

  const handleScroll = () => {
    const el = feedRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeIndex && idx >= 0 && idx < filteredCommunities.length) {
      setActiveIndex(idx);
    }
  };

  const scrollToIndex = (targetIdx: number) => {
    const el = feedRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(filteredCommunities.length - 1, targetIdx));
    el.scrollTo({ top: clamped * el.clientHeight, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  const isImageIcon = (icon?: string) =>
    !!icon && (icon.startsWith('http') || icon.startsWith('data:') || icon.startsWith('/'));

  return (
    <div
      className="community-view relative w-full h-[calc(100dvh-132px)] min-h-[520px] sm:h-[700px] rounded-3xl overflow-hidden border border-slate-800/90 shadow-2xl flex flex-col animate-in fade-in duration-200 text-left"
      style={{ backgroundColor: '#020617' }}
    >
      {/* 1. HEADER FLOTANTE SUPERIOR (Sobre el feed estilo TikTok) */}
      <div className="absolute top-0 inset-x-0 z-30 px-3.5 pt-3.5 pb-6 bg-gradient-to-b from-black/90 via-black/55 to-transparent pointer-events-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base font-black keep-white drop-shadow-md truncate" style={{ color: '#ffffff' }}>
              Comunidades
            </h1>
            {filteredCommunities.length > 0 && (
              <span
                className="px-2 py-0.5 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[10px] font-black keep-white shrink-0"
                style={{ color: '#ffffff' }}
              >
                {Math.min(activeIndex + 1, filteredCommunities.length)} / {filteredCommunities.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {communityInvites.length > 0 && (
              <button
                type="button"
                onClick={() => setShowInvitesDrawer(prev => !prev)}
                className="px-2.5 py-1.5 rounded-full bg-pink-600/90 hover:bg-pink-500 text-[11px] font-black keep-white flex items-center gap-1 shadow-lg animate-pulse cursor-pointer"
                style={{ color: '#ffffff' }}
                title="Invitaciones a comunidades"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{communityInvites.length}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSearchOpen(prev => !prev)}
              className="p-2 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 backdrop-blur-md transition-all active:scale-95 cursor-pointer"
              style={{ color: '#ffffff' }}
              title="Buscar comunidades"
            >
              {isSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenExplore}
              className="p-2 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 backdrop-blur-md transition-all active:scale-95 cursor-pointer"
              style={{ color: '#ffffff' }}
              title="Explorar todas las comunidades"
            >
              <Compass className="w-4 h-4 text-cyan-300" />
            </button>

            <button
              type="button"
              onClick={onOpenCreateCommunity}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-xs font-black keep-white shadow-lg transition-all active:scale-95 cursor-pointer"
              style={{ color: '#ffffff' }}
              title="Crear nueva comunidad"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear</span>
            </button>
          </div>
        </div>

        {/* Buscador desplegable */}
        {isSearchOpen && (
          <div className="mt-2.5 relative animate-in fade-in slide-in-from-top-2 duration-150">
            <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-300" />
            <input
              type="text"
              autoFocus
              placeholder="Buscar comunidades, temas o #etiquetas..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveIndex(0);
              }}
              className="w-full rounded-2xl py-2 pl-10 pr-9 text-xs bg-slate-950/90 border border-white/25 backdrop-blur-md focus:outline-none focus:border-pink-400"
              style={{ color: '#ffffff' }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 p-1 rounded-full text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Panel desplegable de invitaciones a comunidades */}
        {showInvitesDrawer && communityInvites.length > 0 && (
          <div className="mt-2.5 p-3 rounded-2xl bg-slate-950/95 border border-pink-500/40 backdrop-blur-xl shadow-2xl space-y-2 max-h-56 overflow-y-auto animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-pink-300">
                Invitaciones pendientes ({communityInvites.length})
              </span>
              <button
                type="button"
                onClick={() => setShowInvitesDrawer(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {communityInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate" style={{ color: '#ffffff' }}>
                    {inv.communityName}
                  </p>
                  <p className="text-[10px] truncate" style={{ color: '#94a3b8' }}>
                    De {inv.fromUserName}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAcceptCommunityInvite?.(inv)}
                    className="px-2.5 py-1 rounded-lg bg-pink-600 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    <Check className="w-3 h-3" /> Unirme
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectCommunityInvite?.(inv)}
                    className="p-1 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. FEED VERTICAL ESTILO TIKTOK (1 COMUNIDAD POR PANTALLA) */}
      {filteredCommunities.length > 0 ? (
        <div
          ref={feedRef}
          onScroll={handleScroll}
          className="flex-1 w-full h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar relative"
          style={{ scrollSnapType: 'y mandatory' }}
        >
          {filteredCommunities.map((comm, idx) => {
            const isAdult18Comm =
              !!comm.isAdult18 ||
              comm.category?.includes('+18') ||
              comm.tags?.some((t) => t.toLowerCase() === '18+');
            const commPosts = posts.filter((p) => p.communityId === comm.id && !p.isHiddenUnderReview);
            const latestPost = commPosts[0];
            const previewVideo = !isAdult18Comm && latestPost?.type === 'video' && latestPost.videoUrl ? latestPost.videoUrl : null;
            const previewPhoto =
              !previewVideo
                ? (!isAdult18Comm ? latestPost?.mediaUrl || (latestPost?.mediaUrls && latestPost.mediaUrls[0]) : null) ||
                  (isImageIcon(comm.icon) ? comm.icon : null)
                : null;
            const previewTextBg =
              !previewVideo && !previewPhoto && latestPost?.postBg && !latestPost.postBg.startsWith('from-')
                ? latestPost.postBg
                : null;
            const hasQuorum = (comm.activeNow || 0) >= 3;
            const isCreatorOrMod =
              comm.creatorId === currentUser.id ||
              comm.members?.some(
                (m) => m.userId === currentUser.id && (m.role === 'admin' || m.role === 'moderador')
              );

            return (
              <div
                key={comm.id}
                className="w-full h-full snap-start snap-always shrink-0 relative flex flex-col justify-end overflow-hidden select-none"
                style={{
                  scrollSnapStop: 'always',
                  background: previewTextBg || CARD_GRADIENTS[idx % CARD_GRADIENTS.length]
                }}
              >
                {/* Fondo Visual / Previsualización en vivo (Video, Foto, Texto o Burbuja) */}
                {previewVideo ? (
                  <video
                    src={previewVideo}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                ) : previewPhoto ? (
                  <>
                    <img
                      src={previewPhoto}
                      alt={comm.name}
                      className={`absolute inset-0 w-full h-full object-cover ${isAdult18Comm ? 'opacity-45 blur-xl scale-110' : 'opacity-75'}`}
                    />
                    {isAdult18Comm && (
                      <div className="absolute inset-0 flex items-center justify-center px-6 pb-40 text-center pointer-events-none z-10">
                        <div className="px-4 py-3 rounded-3xl bg-rose-950/75 backdrop-blur-md border border-rose-400/50 space-y-1 shadow-xl max-w-[270px]">
                          <p className="text-xs font-black keep-white" style={{ color: '#ffffff' }}>
                            🔞 Comunidad +18 · Privada
                          </p>
                          <p className="text-[11px] leading-snug" style={{ color: '#fecdd3' }}>
                            Contenido sensible protegido. Entra para leer las reglas y participar.
                          </p>
                        </div>
                      </div>
                    )}
                    {!isAdult18Comm && commPosts.length === 0 && (
                      <div className="absolute inset-0 flex items-center justify-center px-6 pb-40 text-center pointer-events-none z-10">
                        <div className="px-4 py-3 rounded-3xl bg-black/50 backdrop-blur-md border border-white/25 space-y-1 shadow-xl max-w-[270px]">
                          <p className="text-xs font-black keep-white" style={{ color: '#ffffff' }}>
                            ✨ Aún no hay publicaciones aquí
                          </p>
                          <p className="text-[11px] leading-snug" style={{ color: '#e2e8f0' }}>
                            ¡Entra y sé la primera persona en subir una foto, video, audio o texto!
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                ) : latestPost && (latestPost.type === 'text' || latestPost.type === 'poll' || latestPost.type === 'audio') ? (
                  <div className="absolute inset-0 flex items-center justify-center px-8 pb-36 pointer-events-none">
                    <div className="w-full max-w-[290px] rounded-[36px] px-6 py-7 text-center backdrop-blur-md border-2 border-white/40 bg-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
                      <p
                        className="text-base font-black leading-snug line-clamp-4 drop-shadow"
                        style={{ color: latestPost.textColor || '#ffffff' }}
                      >
                        {latestPost.pollQuestion || latestPost.content || latestPost.title}
                      </p>
                    </div>
                  </div>
                ) : (
                  /* Invitación visual cuando la comunidad aún no tiene publicaciones */
                  <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-40 text-center pointer-events-none">
                    <div className="absolute top-[16%] left-[12%] w-44 h-44 rounded-full bg-pink-500/25 blur-2xl animate-pulse" />
                    <div className="absolute top-[28%] right-[8%] w-52 h-52 rounded-full bg-cyan-400/20 blur-3xl" />

                    <div className="relative z-10 flex flex-col items-center gap-3 max-w-[280px]">
                      <div className="w-24 h-24 rounded-full border-2 border-white/35 bg-white/15 backdrop-blur-md flex items-center justify-center shadow-[0_14px_40px_rgba(0,0,0,0.35),inset_0_0_24px_rgba(255,255,255,0.28)] overflow-hidden">
                        {isImageIcon(comm.icon) ? (
                          <img src={comm.icon} alt={comm.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-5xl drop-shadow-xl">{comm.icon || '🫧'}</span>
                        )}
                      </div>
                      <div className="px-4 py-3 rounded-3xl bg-black/35 backdrop-blur-md border border-white/20 space-y-1 shadow-xl">
                        <p className="text-xs font-black keep-white" style={{ color: '#ffffff' }}>
                          ✨ Aún no hay publicaciones aquí
                        </p>
                        <p className="text-[11px] leading-snug" style={{ color: '#e2e8f0' }}>
                          ¡Entra y sé la primera persona en subir una foto, video, audio o texto!
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Gradiente oscuro inline (inmune al override .from-slate-950 de modo claro) */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(2,6,23,0.92) 0%, rgba(2,6,23,0.42) 48%, rgba(0,0,0,0.22) 100%)'
                  }}
                />

                {/* Barra lateral derecha de acciones rápidas (estilo TikTok) */}
                <div className="absolute right-3 bottom-28 z-20 flex flex-col items-center gap-3.5 pointer-events-auto">
                  {/* Fijar comunidad */}
                  {onTogglePinCommunity && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinCommunity(comm.id);
                      }}
                      className="flex flex-col items-center gap-0.5 active:scale-110 transition-transform cursor-pointer"
                      title={comm.isPinned ? 'Desfijar comunidad' : 'Fijar comunidad'}
                    >
                      <div
                        className={`p-2.5 rounded-full backdrop-blur-md border shadow-lg ${
                          comm.isPinned
                            ? 'bg-pink-600 border-pink-300'
                            : 'bg-black/55 border-white/20 hover:bg-black/75'
                        }`}
                        style={{ color: '#ffffff' }}
                      >
                        <Pin className={`w-4 h-4 ${comm.isPinned ? 'fill-white' : ''}`} />
                      </div>
                      <span className="text-[10px] font-bold keep-white drop-shadow" style={{ color: '#ffffff' }}>
                        {comm.isPinned ? 'Fijada' : 'Fijar'}
                      </span>
                    </button>
                  )}

                  {/* Miembros */}
                  <div className="flex flex-col items-center gap-0.5">
                    <div
                      className="p-2.5 rounded-full bg-black/55 border border-white/20 backdrop-blur-md shadow-lg"
                      style={{ color: '#ffffff' }}
                    >
                      <Users className="w-4 h-4 text-cyan-300" />
                    </div>
                    <span className="text-[10px] font-bold keep-white drop-shadow" style={{ color: '#ffffff' }}>
                      {comm.memberCount || 1}
                    </span>
                  </div>

                  {/* Activos ahora */}
                  <div className="flex flex-col items-center gap-0.5">
                    <div
                      className={`p-2.5 rounded-full backdrop-blur-md border shadow-lg ${
                        hasQuorum
                          ? 'bg-emerald-600/80 border-emerald-300'
                          : 'bg-black/55 border-white/20'
                      }`}
                      style={{ color: '#ffffff' }}
                    >
                      <Flame className={`w-4 h-4 ${hasQuorum ? 'text-white' : 'text-amber-300'}`} />
                    </div>
                    <span className="text-[10px] font-bold keep-white drop-shadow" style={{ color: '#ffffff' }}>
                      {comm.activeNow || 1} live
                    </span>
                  </div>

                  {/* Gestionar (si es creador/mod) */}
                  {isCreatorOrMod && onOpenManageCommunity && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenManageCommunity(comm);
                      }}
                      className="flex flex-col items-center gap-0.5 active:scale-110 transition-transform cursor-pointer"
                      title="Gestionar comunidad"
                    >
                      <div className="p-2.5 rounded-full bg-black/55 border border-amber-400/50 backdrop-blur-md shadow-lg">
                        <Crown className="w-4 h-4 text-amber-300" />
                      </div>
                      <span className="text-[10px] font-bold keep-white drop-shadow" style={{ color: '#ffffff' }}>
                        Admin
                      </span>
                    </button>
                  )}
                </div>

                {/* Flechas de navegación rápida en escritorio */}
                {filteredCommunities.length > 1 && (
                  <div className="hidden sm:flex flex-col gap-1.5 absolute right-3 top-20 z-20">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => scrollToIndex(idx - 1)}
                      className="p-1.5 rounded-full bg-black/55 border border-white/20 disabled:opacity-25 cursor-pointer"
                      style={{ color: '#ffffff' }}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === filteredCommunities.length - 1}
                      onClick={() => scrollToIndex(idx + 1)}
                      className="p-1.5 rounded-full bg-black/55 border border-white/20 disabled:opacity-25 cursor-pointer"
                      style={{ color: '#ffffff' }}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* CONTENIDO PRINCIPAL INFERIOR (Previsualización + Entrar) */}
                <div className="relative z-20 px-4 pb-5 pr-18 space-y-3 pointer-events-auto">
                  {/* Badges superiores */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="px-2.5 py-0.5 rounded-full bg-pink-600/85 border border-pink-400/60 text-[10px] font-black uppercase tracking-wider keep-white"
                      style={{ color: '#ffffff' }}
                    >
                      {comm.category || 'Comunidad'}
                    </span>
                    {comm.isClosed && (
                      <span
                        className="px-2 py-0.5 rounded-full bg-black/60 border border-white/20 text-[10px] font-bold flex items-center gap-1 keep-white"
                        style={{ color: '#fde68a' }}
                      >
                        <Lock className="w-3 h-3" /> Privada
                      </span>
                    )}
                    {comm.isJoined && (
                      <span
                        className="px-2 py-0.5 rounded-full bg-emerald-600/75 border border-emerald-400/50 text-[10px] font-bold keep-white"
                        style={{ color: '#ffffff' }}
                      >
                        ✓ Miembro
                      </span>
                    )}
                  </div>

                  {/* Ícono + Título */}
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0 overflow-hidden shadow-lg">
                      {isImageIcon(comm.icon) ? (
                        <img src={comm.icon} alt={comm.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-2xl">{comm.icon || '🫧'}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2
                        className="text-xl font-black leading-tight keep-white drop-shadow-md truncate"
                        style={{ color: '#ffffff' }}
                      >
                        {comm.name}
                      </h2>
                      <p className="text-xs font-medium" style={{ color: '#cbd5e1' }}>
                        {comm.memberCount || 1} miembros • {commPosts.length}{' '}
                        {commPosts.length === 1 ? 'publicación' : 'publicaciones'}
                      </p>
                    </div>
                  </div>

                  {/* Descripción */}
                  <p className="text-xs leading-relaxed line-clamp-2" style={{ color: '#e2e8f0' }}>
                    {comm.description || 'Espacio seguro para compartir, conversar y conectar.'}
                  </p>

                  {/* Mini-tarjeta de previsualización de la última publicación (si existe) */}
                  {latestPost && (
                    <div className="p-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 flex items-center gap-2.5">
                      <img
                        src={latestPost.creatorAvatar || '/logo.svg'}
                        alt={latestPost.creatorName}
                        className="w-8 h-8 rounded-full object-cover border border-pink-400 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold truncate" style={{ color: '#ffffff' }}>
                          {latestPost.creatorName} publicó:
                        </p>
                        <p className="text-[11px] truncate" style={{ color: '#cbd5e1' }}>
                          {latestPost.title || latestPost.content || 'Nuevo contenido multimedia ✨'}
                        </p>
                      </div>
                      <MessageCircle className="w-4 h-4 text-pink-300 shrink-0" />
                    </div>
                  )}

                  {/* Tags */}
                  {comm.tags && comm.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {comm.tags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="text-[11px] font-bold text-pink-300 drop-shadow"
                        >
                          #{tag.replace(/^#/, '')}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Botón principal: Entrar a la comunidad */}
                  <button
                    type="button"
                    onClick={() => onSelectCommunity(comm)}
                    className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 hover:opacity-95 font-black text-sm keep-white shadow-xl shadow-pink-900/40 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    <span>{comm.isJoined ? 'Entrar a la comunidad' : 'Ver y unirme a la comunidad'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  {/* Indicador sutil de deslizar */}
                  {filteredCommunities.length > 1 && idx < filteredCommunities.length - 1 && (
                    <div className="flex items-center justify-center gap-1 text-[10px] font-semibold opacity-75 pt-0.5" style={{ color: '#cbd5e1' }}>
                      <ChevronUp className="w-3.5 h-3.5 animate-bounce" />
                      <span>Desliza hacia arriba para ver otra comunidad</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Estado vacío si no hay resultados */
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-pink-500/15 border border-pink-400/40 flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-pink-400" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black" style={{ color: '#ffffff' }}>
              {searchQuery ? 'No encontramos esa comunidad' : 'Aún no hay comunidades aquí'}
            </p>
            <p className="text-xs max-w-xs" style={{ color: '#94a3b8' }}>
              {searchQuery
                ? 'Prueba con otra palabra o crea una nueva comunidad.'
                : 'Explora comunidades existentes o crea tu primer espacio seguro.'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onOpenExplore}
              className="px-4 py-2 rounded-2xl bg-slate-800 text-xs font-bold cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              Explorar
            </button>
            <button
              type="button"
              onClick={onOpenCreateCommunity}
              className="px-4 py-2 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 text-xs font-black cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              + Crear Comunidad
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
