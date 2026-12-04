import React, { useState } from 'react';
import { Search, X, Plus, Users, Check } from 'lucide-react';
import type { Community, CommunityPost, ChatMessage, UserProfile, Contact } from '../types';
import { CommunitiesSection } from './dashboard/CommunitiesSection';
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
  onSharePostToStory?: (post: CommunityPost, community: Community) => void;
  contacts?: Contact[];
  onInviteContactToCommunity?: (contact: Contact, community: Community) => void;
  communityInvites?: CommunityInviteItem[];
  onAcceptCommunityInvite?: (invite: CommunityInviteItem) => void;
  onRejectCommunityInvite?: (invite: CommunityInviteItem) => void;
}

export const CommunitiesTab: React.FC<CommunitiesTabProps> = ({
  communities,
  posts,
  chatMessages,
  selectedCommunity,
  onSelectCommunity,
  onSendMessage,
  currentUser,
  theme,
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
  onSharePostToStory,
  contacts = [],
  onInviteContactToCommunity,
  communityInvites = [],
  onAcceptCommunityInvite,
  onRejectCommunityInvite
}) => {
  const [searchQuery, setSearchQuery] = useState('');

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
          onSharePostToStory={onSharePostToStory}
          contacts={contacts}
          onInviteContactToCommunity={onInviteContactToCommunity}
        />
      </div>
    );
  }

  // Filtrado de comunidades por buscador
  const filteredCommunities = communities.filter((c) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.tags?.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4 pb-28 animate-in fade-in duration-200 text-left">
      {/* 1. Header con Buscador y botón para Crear/Explorar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div>
            <h1 className={`text-xl font-black ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
              Comunidades
            </h1>
          </div>

          <button
            type="button"
            onClick={onOpenCreateCommunity}
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-white text-xs font-bold shadow-md transition-all active:scale-95"
            title="Crear nueva comunidad"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Nueva</span>
          </button>
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search className={`w-4 h-4 absolute left-3.5 top-3 ${theme === 'light' ? 'text-slate-400' : 'text-slate-500'}`} />
          <input
            type="text"
            placeholder="Buscar comunidades, etiquetas (#Lara, #Arte...) o temas..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={`w-full rounded-2xl py-2.5 pl-10 pr-9 text-xs transition-all focus:outline-none ${
              theme === 'light'
                ? 'bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-pink-500 shadow-sm'
                : 'bg-slate-900/90 border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-pink-500/60'
            }`}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 p-1 rounded-full text-slate-400 hover:text-slate-200 transition-colors"
              title="Borrar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 1b. Invitaciones pendientes a Comunidades */}
      {communityInvites.length > 0 && (
        <div className={`p-3.5 rounded-3xl border shadow-md space-y-2.5 ${
          theme === 'light'
            ? 'bg-purple-50/90 border-purple-200'
            : 'bg-purple-950/35 border-purple-500/40'
        }`}>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-purple-500" />
            <span className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-200">
              Invitaciones a Comunidades ({communityInvites.length})
            </span>
          </div>
          <div className="space-y-2">
            {communityInvites.map((inv) => (
              <div
                key={inv.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
                  theme === 'light'
                    ? 'bg-white border-purple-100'
                    : 'bg-slate-900/90 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-pink-500/15 to-purple-500/20 border border-purple-300/50 flex items-center justify-center text-lg shrink-0">
                    {inv.communityIcon || '🫧'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {inv.communityName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <strong>{inv.fromUserName}</strong> te invitó • {inv.timestamp}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onAcceptCommunityInvite && (
                    <button
                      type="button"
                      onClick={() => onAcceptCommunityInvite(inv)}
                      className="keep-white px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[11px] font-black flex items-center gap-1 shadow-sm active:scale-95 transition-all cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Unirme</span>
                    </button>
                  )}
                  {onRejectCommunityInvite && (
                    <button
                      type="button"
                      onClick={() => onRejectCommunityInvite(inv)}
                      className="p-1.5 rounded-xl bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 cursor-pointer"
                      title="Rechazar invitación"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Tarjetas y Muro de Comunidades con previsualizaciones */}
      <CommunitiesSection
        communities={filteredCommunities}
        posts={posts}
        currentUser={currentUser}
        theme={theme}
        onSelectCommunity={(c) => onSelectCommunity(c)}
        onOpenCreateCommunity={onOpenCreateCommunity}
        onOpenExplore={onOpenExplore}
        onTogglePinCommunity={onTogglePinCommunity}
        onManageCommunity={(c) => onOpenManageCommunity?.(c)}
      />
    </div>
  );
};
