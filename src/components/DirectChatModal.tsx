import React, { useState, useRef, useEffect } from 'react';
import { 
  X, 
  ArrowLeft, 
  Camera, 
  Mic, 
  Send, 
  Play, 
  Pause,
  Lock,
  Zap,
  MoreVertical,
  Trash2,
  ShieldAlert,
  Flag,
  UserMinus,
  Eye,
  Bell,
  BellOff,
  Sticker,
  Reply,
  Pencil,
  Plus,
  Gamepad2
} from 'lucide-react';
import type { Contact, UserProfile, ChatMessage } from '../types';
import { playVoiceNoteAudio, stopVoiceNoteAudio, playZumpSound, triggerZumpVibration } from '../utils/sound';
import { authService, SUPERADMIN_PIN } from '../services/authService';
import { storageService } from '../services/storageService';
import { supabase } from '../lib/supabase';
import { useBackHandler } from '../utils/navigationManager';
import { stickerService, type LocalSticker } from '../services/stickerService';
import { StickerPickerPanel } from './StickerPickerPanel';
import { StickerCreatorModal } from './StickerCreatorModal';
import { ContactProfileModal } from './ContactProfileModal';
import { StickerMessageView } from './StickerMessageView';
import { GameRoomModal, type BurbujaGameType } from './games/GameRoomModal';
import { GameInviteBubbleCard } from './games/GameInviteBubbleCard';
import { parseGameInvite, encodeGameInvite, type GameInviteStatus } from '../utils/gameInvite';
import { CommunityInviteBubbleCard } from './CommunityInviteBubbleCard';
import {
  parseCommunityChatInvite,
  encodeCommunityChatInvite,
  type CommunityChatInviteStatus
} from '../utils/communityInvite';
import { encryptChatText, decryptChatText } from '../utils/chatCrypto';
import {
  QUICK_REACTION_EMOJIS,
  fetchChannelReactions,
  toggleMessageReaction,
  groupReactions,
  getReactionsChannelId,
  type ReactionsByMessage
} from '../utils/messageReactions';

function parseReplyMessage(rawText: string): {
  replyTo: { senderName: string; text: string; targetId?: string; thumbUrl?: string } | null;
  body: string;
} {
  if (!rawText || !rawText.startsWith('[REPLY:')) {
    return { replyTo: null, body: rawText };
  }
  const endIdx = rawText.indexOf(']');
  if (endIdx === -1) return { replyTo: null, body: rawText };
  const meta = rawText.slice(7, endIdx);
  const parts = meta.split('|');
  if (parts.length < 2) return { replyTo: null, body: rawText };
  try {
    const senderName = decodeURIComponent(parts[0]);
    const snippet = decodeURIComponent(parts[1]);
    const targetId = parts[2] ? decodeURIComponent(parts[2]) : undefined;
    const thumbUrl = parts[3] ? decodeURIComponent(parts[3]) : undefined;
    const body = rawText.slice(endIdx + 1).trimStart();
    return { replyTo: { senderName, text: snippet, targetId, thumbUrl }, body };
  } catch {
    return { replyTo: null, body: rawText };
  }
}

interface DirectChatModalProps {
  contact: Contact | null;
  currentUser: UserProfile;
  isOpen: boolean;
  onClose: () => void;
  onDeleteContact?: (contact: Contact) => void;
  onBlockContact?: (contact: Contact, reason?: string) => void;
  onReportContact?: (contact: Contact) => void;
  onToggleMuteContact?: (contact: Contact) => void;
  onAcceptCommunityChatInvite?: (
    communityId: string,
    communityName: string,
    communityIcon: string,
    requestId?: string
  ) => void;
  onRejectCommunityChatInvite?: (requestId?: string) => void;
  onOpenCommunityById?: (communityId: string) => void;
}

/**
 * Burbujita minimalista con líneas que representa el estado del mensaje:
 * - Reloj adentro: Enviando
 * - Sobre cerrado adentro: Llegó / entregado (sin leer)
 * - Sobre abierto adentro: Leído por la otra persona
 */
const MessageStatusBubble: React.FC<{ status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed' }> = ({ status = 'delivered' }) => {
  const label =
    status === 'sending'
      ? 'Enviando...'
      : status === 'read'
      ? 'Leído (Sobre abierto)'
      : status === 'failed'
      ? 'No se pudo enviar'
      : 'Entregado (Sobre cerrado)';

  return (
    <span title={label} className="inline-flex items-center">
      <svg
        viewBox="0 0 20 20"
        className={`w-3.5 h-3.5 inline-block shrink-0 ml-1 ${
          status === 'failed'
            ? 'text-rose-300'
            : status === 'read'
            ? 'text-cyan-200'
            : 'text-pink-200/90'
        }`}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* 🫧 Contorno circular de la burbuja minimalista (sin relleno) */}
        <circle cx="10" cy="10" r="8" strokeWidth="1.2" opacity="0.9" />
        <path d="M14 6a6 6 0 0 0-2.5-1.5" strokeWidth="1" opacity="0.9" />

        {status === 'sending' && (
          /* ⏱️ Reloj minimalista de líneas (pendiente) */
          <>
            <circle cx="10" cy="10" r="4.2" strokeWidth="1" strokeDasharray="1.5 1" opacity="0.9" />
            <path d="M10 7.8v2.4l1.6 1" strokeWidth="1.1" />
          </>
        )}

        {(status === 'sent' || status === 'delivered') && (
          /* ✉️ Sobre CERRADO (el mensaje llegó pero aún no está leído) */
          <>
            <rect x="5.8" y="7.6" width="8.4" height="5.6" rx="0.9" strokeWidth="1.15" />
            <path d="M6.2 8.1l3.8 2.8 3.8-2.8" strokeWidth="1.1" />
          </>
        )}

        {status === 'read' && (
          /* 📩 Sobre ABIERTO (leído) */
          <>
            <path d="M6 10v4.2h8v-4.2" strokeWidth="1.15" />
            <path d="M6 10l4 2.7 4-2.7" strokeWidth="1.05" />
            <path d="M6 10l4-2.8 4 2.8" strokeWidth="1.15" />
          </>
        )}

        {status === 'failed' && (
          /* ⚠️ Error al enviar */
          <>
            <path d="M10 7.5v3" strokeWidth="1.2" />
            <circle cx="10" cy="12.5" r="0.6" fill="currentColor" />
          </>
        )}
      </svg>
    </span>
  );
};

export const DirectChatModal: React.FC<DirectChatModalProps> = ({
  contact,
  currentUser,
  isOpen,
  onClose,
  onDeleteContact,
  onBlockContact,
  onReportContact,
  onToggleMuteContact,
  onAcceptCommunityChatInvite,
  onRejectCommunityChatInvite,
  onOpenCommunityById
}) => {
  const [chatList, setChatList] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [attachedPhotos, setAttachedPhotos] = useState<string[]>([]);
  const [isViewOnceSelected, setIsViewOnceSelected] = useState(false);
  const [editingMsg, setEditingMsg] = useState<{ id: string; replyPrefix: string } | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceDuration, setVoiceDuration] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [viewOncePhoto, setViewOncePhoto] = useState<{ id: string; url: string } | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isZumping, setIsZumping] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);

  // Mantener cabecera, mensajes e input siempre dentro del área visible cuando se abre el teclado móvil
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      setViewportStyle(null);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportStyle({
          top: Math.max(0, Math.round(vv.offsetTop)),
          height: Math.round(vv.height)
        });
      } else {
        setViewportStyle({ top: 0, height: window.innerHeight });
      }
      requestAnimationFrame(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      });
    };

    syncViewport();
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [isOpen]);
  const [isStickerPickerOpen, setIsStickerPickerOpen] = useState(false);
  const [isStickerCreatorOpen, setIsStickerCreatorOpen] = useState(false);
  const [stickerRefreshKey, setStickerRefreshKey] = useState(0);
  const [isContactProfileOpen, setIsContactProfileOpen] = useState(false);
  const [isGameRoomOpen, setIsGameRoomOpen] = useState(false);
  const [selectedGameType, setSelectedGameType] = useState<BurbujaGameType | null>(null);
  const [replyingTo, setReplyingTo] = useState<{ id: string; senderName: string; text: string } | null>(null);
  const [reactionsByMsg, setReactionsByMsg] = useState<ReactionsByMessage>({});
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);

  // Manejo de gestos hacia atrás / Back button nativo
  useBackHandler('direct-chat-zoom', !!zoomPhoto, () => setZoomPhoto(null), 40);
  useBackHandler('direct-chat-view-once', !!viewOncePhoto, () => setViewOncePhoto(null), 40);
  useBackHandler('direct-chat-stickers', isStickerPickerOpen, () => setIsStickerPickerOpen(false), 32);
  useBackHandler('direct-chat-menu', isMenuOpen, () => setIsMenuOpen(false), 30);
  useBackHandler('direct-chat-modal', isOpen, onClose, 20);

  // Historial de IDs de fotos vistas una vez
  const [viewedOnceIds, setViewedOnceIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('burbuja_viewed_once_ids') || '[]');
    } catch {
      return [];
    }
  });

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const voiceTimerRef = useRef<any>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastScrolledMsgIdRef = useRef<string | null>(null);
  const hasDoneInitialScrollRef = useRef<boolean>(false);
  const isClearingChatRef = useRef<boolean>(false);
  const clearedAtMsRef = useRef<number>(0);
  const [peerReadAtMs, setPeerReadAtMs] = useState<number>(0);
  const [isPeerTyping, setIsPeerTyping] = useState<boolean>(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const highlightTimerRef = useRef<any>(null);
  const msgElementRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const realtimeChannelRef = useRef<any>(null);
  const peerTypingTimerRef = useRef<any>(null);
  const myTypingStopTimerRef = useRef<any>(null);
  const lastTypingBroadcastRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const realAudioPlayerRef = useRef<HTMLAudioElement | null>(null);

  if (!isOpen || !contact) return null;

  const isAdmin = authService.isSuperadmin(currentUser);
  const isOfficialRecipient = 
    contact.id === 'superadmin-root' || 
    contact.id === 'burbuja-oficial' || 
    contact.pin === SUPERADMIN_PIN || 
    contact.name === 'Burbuja LGBTIQ';

  // Identificador único y determinista para la conversación directa
  const myPin = (isAdmin && (currentUser.pin === SUPERADMIN_PIN || currentUser.id === 'superadmin-root')
    ? SUPERADMIN_PIN
    : (currentUser.pin || currentUser.id || '')
  ).toUpperCase().trim();

  const theirPin = (isOfficialRecipient
    ? SUPERADMIN_PIN
    : (contact.pin || contact.id || '')
  ).toUpperCase().trim();

  const directChatId = `dm_${[myPin, theirPin].sort().join('_')}`;

  // Cargar mensajes existentes y suscripción en tiempo real
  useEffect(() => {
    if (!directChatId) return;

    // Reiniciar estado de scroll inicial al abrir/cambiar de conversación
    hasDoneInitialScrollRef.current = false;
    lastScrolledMsgIdRef.current = null;

    // Cargar marca de tiempo del último "Vaciar chat" si existe
    try {
      const savedClearedAt = Number(localStorage.getItem(`burbuja_dm_cleared_${directChatId}`) || '0');
      clearedAtMsRef.current = Number.isFinite(savedClearedAt) ? savedClearedAt : 0;
    } catch {
      clearedAtMsRef.current = 0;
    }

    // 1. Cargar desde LocalStorage para respuesta instantánea
    try {
      const saved = localStorage.getItem(`burbuja_dm_${directChatId}`);
      if (saved) {
        const parsed: ChatMessage[] = JSON.parse(saved);
        if (parsed.length > 0) {
          setChatList(parsed);
        } else {
          setChatList([]);
        }
      } else {
        setChatList([]);
      }
    } catch {}

    // 2. Función reutilizable para sincronizar historial real desde Supabase (últimos 60 mensajes, súper rápido)
    const fetchLatestFromSupabase = () => {
      if (isClearingChatRef.current) return;
      const fetchStartedAt = Date.now();
      const clearedAtSnapshot = clearedAtMsRef.current;

      supabase
        .from('chat_messages')
        .select('*')
        .eq('community_id', directChatId)
        .order('created_at', { ascending: false })
        .limit(60)
        .then(async ({ data, error }) => {
          // Descartar respuestas obsoletas si el usuario vació el chat mientras el request estaba en vuelo
          if (isClearingChatRef.current || clearedAtMsRef.current > fetchStartedAt || clearedAtMsRef.current !== clearedAtSnapshot) {
            return;
          }
          if (!error && data) {
            const chronological = [...data].reverse();
            // Margen de 15s contra desfase de reloj entre móvil y servidor Supabase
            const safeClearCutoff = clearedAtSnapshot > 0 ? clearedAtSnapshot - 15000 : 0;
            const visibleRows = safeClearCutoff > 0
              ? chronological.filter((m: any) => !m.created_at || new Date(m.created_at).getTime() > safeClearCutoff)
              : chronological;

            const mapped: ChatMessage[] = await Promise.all(
              visibleRows.map(async (m: any) => {
                const decryptedText = await decryptChatText(directChatId, m.text);
                const isIncomingZump = !!m.is_zump || decryptedText === '⚡ ¡ZUMBIDO!';
                const isViewOnce = !!m.is_view_once || (m.image_url && m.image_url.startsWith('view_once:')) || (decryptedText && decryptedText.startsWith('[VIEW_ONCE]'));
                const cleanImageUrl = m.image_url?.startsWith('view_once:') ? m.image_url.replace('view_once:', '') : m.image_url;
                const cleanText = decryptedText?.startsWith('[VIEW_ONCE]') ? decryptedText.replace('[VIEW_ONCE]', '').trim() : decryptedText;

                return {
                  id: m.id,
                  communityId: directChatId,
                  senderName: m.sender_name,
                  senderAvatar: m.sender_avatar || '/logo.svg',
                  senderPronouns: m.sender_pronouns || '',
                  text: cleanText,
                  isZump: isIncomingZump,
                  isViewOnce: isViewOnce,
                  isViewed: !!m.is_viewed,
                  deliveryStatus: 'delivered',
                  timestamp: m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ahora',
                  audioUrl: m.audio_url,
                  audioDurationSeconds: m.audio_duration_seconds,
                  imageUrl: cleanImageUrl
                };
              })
            );

            // Preservar cualquier mensaje local aún en estado 'sending' para que jamás desaparezca al enviar
            setChatList(prev => {
              const dbIds = new Set(mapped.map(x => x.id));
              const pendingLocal = prev.filter(x => x.deliveryStatus === 'sending' && !dbIds.has(x.id));
              const merged = [...mapped, ...pendingLocal];
              try {
                if (merged.length > 0) {
                  localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(merged));
                } else {
                  localStorage.removeItem(`burbuja_dm_${directChatId}`);
                }
                const cleanMyPin = currentUser.pin.toUpperCase().trim();
                const stored = localStorage.getItem(`burbuja_dm_last_read_${cleanMyPin}`);
                const lastReadMap = stored ? JSON.parse(stored) : {};
                lastReadMap[theirPin] = new Date().toISOString();
                localStorage.setItem(`burbuja_dm_last_read_${cleanMyPin}`, JSON.stringify(lastReadMap));
              } catch {}
              return merged;
            });
          }
        });
    };

    fetchLatestFromSupabase();

    // 2b. Sincronización inmediata al despertar la pantalla, volver a la app o recuperar internet
    const handleWakeSync = () => {
      if (document.visibilityState === 'visible') {
        fetchLatestFromSupabase();
      }
    };
    const handleOnlineSync = () => fetchLatestFromSupabase();

    document.addEventListener('visibilitychange', handleWakeSync);
    window.addEventListener('focus', handleOnlineSync);
    window.addEventListener('online', handleOnlineSync);

    // Respaldo rápido cada 2.5s mientras el chat está abierto (garantiza mensajes en vivo aunque Realtime duerma)
    const fallbackPollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchLatestFromSupabase();
      }
    }, 2500);

    // 3. Suscripción Realtime a nuevos mensajes
    const channel = supabase
      .channel(`room_${directChatId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `community_id=eq.${directChatId}`
        },
        async (payload: any) => {
          const m = payload.new;
          if (m) {
            const decryptedText = await decryptChatText(directChatId, m.text);
            const isIncomingZump = !!m.is_zump || decryptedText === '⚡ ¡ZUMBIDO!';
            if (isIncomingZump) {
              playZumpSound();
              triggerZumpVibration(1);
              setIsZumping(true);
              setTimeout(() => setIsZumping(false), 700);
            }

            const isViewOnce = !!m.is_view_once || (m.image_url && m.image_url.startsWith('view_once:')) || (decryptedText && decryptedText.startsWith('[VIEW_ONCE]'));
            const cleanImageUrl = m.image_url?.startsWith('view_once:') ? m.image_url.replace('view_once:', '') : m.image_url;
            const cleanText = decryptedText?.startsWith('[VIEW_ONCE]') ? decryptedText.replace('[VIEW_ONCE]', '').trim() : decryptedText;

            const incoming: ChatMessage = {
              id: m.id,
              communityId: directChatId,
              senderName: m.sender_name,
              senderAvatar: m.sender_avatar || '/logo.svg',
              senderPronouns: m.sender_pronouns || '',
              text: cleanText,
              isZump: isIncomingZump,
              isViewOnce: isViewOnce,
              isViewed: !!m.is_viewed,
              deliveryStatus: 'delivered',
              timestamp: m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ahora',
              audioUrl: m.audio_url,
              audioDurationSeconds: m.audio_duration_seconds,
              imageUrl: cleanImageUrl
            };

            setChatList(prev => {
              if (prev.some(x => x.id === incoming.id)) return prev;
              const updated = [...prev, incoming];
              try {
                localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
                const cleanMyPin = currentUser.pin.toUpperCase().trim();
                const stored = localStorage.getItem(`burbuja_dm_last_read_${cleanMyPin}`);
                const lastReadMap = stored ? JSON.parse(stored) : {};
                lastReadMap[theirPin] = new Date().toISOString();
                localStorage.setItem(`burbuja_dm_last_read_${cleanMyPin}`, JSON.stringify(lastReadMap));
              } catch {}
              return updated;
            });

            // Si llegó un mensaje de la otra persona, ya terminó de escribir
            if (incoming.senderName !== currentUser.name) {
              setIsPeerTyping(false);
              if (peerTypingTimerRef.current) window.clearTimeout(peerTypingTimerRef.current);
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_messages',
          filter: `community_id=eq.${directChatId}`
        },
        async (payload: any) => {
          const m = payload.new;
          if (!m?.id) return;
          const decryptedText = await decryptChatText(directChatId, m.text);
          const cleanText = decryptedText?.startsWith('[VIEW_ONCE]') ? decryptedText.replace('[VIEW_ONCE]', '').trim() : decryptedText;
          setChatList(prev => {
            const updated = prev.map(x => (x.id === m.id ? { ...x, text: cleanText, isViewed: !!m.is_viewed } : x));
            try {
              localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'chat_messages',
          filter: `community_id=eq.${directChatId}`
        },
        (payload: any) => {
          const oldId = payload.old?.id;
          if (!oldId) return;
          setChatList(prev => {
            const updated = prev.filter(x => x.id !== oldId);
            try {
              localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      )
      .on('broadcast', { event: 'chat_read' }, ({ payload }: any) => {
        if (payload?.readerPin && payload.readerPin.toUpperCase() !== currentUser.pin.toUpperCase()) {
          setPeerReadAtMs(Date.now());
        }
      })
      .on('broadcast', { event: 'typing' }, ({ payload }: any) => {
        if (payload?.pin && payload.pin.toUpperCase() !== currentUser.pin.toUpperCase()) {
          if (peerTypingTimerRef.current) window.clearTimeout(peerTypingTimerRef.current);
          if (payload.isTyping) {
            setIsPeerTyping(true);
            peerTypingTimerRef.current = window.setTimeout(() => {
              setIsPeerTyping(false);
            }, 3500);
          } else {
            setIsPeerTyping(false);
          }
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          realtimeChannelRef.current = channel;
          channel.send({
            type: 'broadcast',
            event: 'chat_read',
            payload: { readerPin: currentUser.pin }
          });
        }
      });

    return () => {
      document.removeEventListener('visibilitychange', handleWakeSync);
      window.removeEventListener('focus', handleOnlineSync);
      window.removeEventListener('online', handleOnlineSync);
      window.clearInterval(fallbackPollId);
      if (peerTypingTimerRef.current) window.clearTimeout(peerTypingTimerRef.current);
      if (myTypingStopTimerRef.current) window.clearTimeout(myTypingStopTimerRef.current);
      if (realtimeChannelRef.current === channel) {
        channel.send({
          type: 'broadcast',
          event: 'typing',
          payload: { pin: currentUser.pin, name: currentUser.name, isTyping: false }
        }).catch?.(() => {});
        realtimeChannelRef.current = null;
      }
      setIsPeerTyping(false);
      supabase.removeChannel(channel);
    };
  }, [directChatId]);

  // Cargar y suscribir reacciones estilo WhatsApp en tiempo real
  useEffect(() => {
    if (!directChatId || !isOpen) return;
    let cancelled = false;
    const reactChannelId = getReactionsChannelId(directChatId);
    const loadReacts = () => {
      fetchChannelReactions(directChatId).then((map) => {
        if (!cancelled) setReactionsByMsg(map);
      });
    };
    loadReacts();

    const rChannel = supabase
      .channel(`dm_reacts_${directChatId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: `community_id=eq.${reactChannelId}` },
        () => loadReacts()
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(rChannel);
    };
  }, [directChatId, isOpen]);

  const handleReactToMsg = async (msgId: string, emoji: string) => {
    setReactionPickerMsgId(null);
    const next = await toggleMessageReaction({
      chatChannelId: directChatId,
      msgId,
      userPin: myPin,
      userName: currentUser.name,
      userAvatar: currentUser.avatar,
      emoji,
      currentReactions: reactionsByMsg
    });
    setReactionsByMsg(next);
  };

  // Posicionamiento inteligente de scroll:
  // 1) Al abrir el chat: salta INSTANTÁNEAMENTE al último mensaje (sin arrastrarse desde arriba).
  // 2) Al llegar nuevos mensajes: solo baja si los enviaste tú o ya estás cerca del final (nunca te baja si subiste a leer).
  useEffect(() => {
    const container = messagesContainerRef.current;
    const lastMsg = chatList.length > 0 ? chatList[chatList.length - 1] : null;
    const lastId = lastMsg ? lastMsg.id : null;

    if (!lastId || !container) return;

    if (!hasDoneInitialScrollRef.current) {
      hasDoneInitialScrollRef.current = true;
      lastScrolledMsgIdRef.current = lastId;
      // Salto instantáneo al fondo (sin animación smooth desde arriba)
      requestAnimationFrame(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      });
      return;
    }

    if (lastId !== lastScrolledMsgIdRef.current) {
      lastScrolledMsgIdRef.current = lastId;
      const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      const isMyNewMessage =
        lastMsg?.senderName === currentUser.name ||
        (isAdmin && lastMsg?.senderName === 'Burbuja LGBTIQ');

      if (isMyNewMessage || distanceFromBottom < 140) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [chatList, currentUser.name, isAdmin]);

  // Emitir indicador "escribiendo..." en tiempo real por Supabase Broadcast
  const emitTypingBroadcast = (isTyping: boolean) => {
    const ch = realtimeChannelRef.current;
    if (!ch) return;
    if (isTyping) {
      const now = Date.now();
      if (now - lastTypingBroadcastRef.current >= 1200) {
        lastTypingBroadcastRef.current = now;
        ch.send({
          type: 'broadcast',
          event: 'typing',
          payload: { pin: currentUser.pin, name: currentUser.name, isTyping: true }
        });
      }
      if (myTypingStopTimerRef.current) window.clearTimeout(myTypingStopTimerRef.current);
      myTypingStopTimerRef.current = window.setTimeout(() => {
        emitTypingBroadcast(false);
      }, 2400);
    } else {
      lastTypingBroadcastRef.current = 0;
      if (myTypingStopTimerRef.current) {
        window.clearTimeout(myTypingStopTimerRef.current);
        myTypingStopTimerRef.current = null;
      }
      ch.send({
        type: 'broadcast',
        event: 'typing',
        payload: { pin: currentUser.pin, name: currentUser.name, isTyping: false }
      });
    }
  };

  const handleJumpToMessage = (targetId?: string, fallbackSender?: string, fallbackSnippet?: string) => {
    let resolvedId = targetId && msgElementRefs.current[targetId] ? targetId : null;

    if (!resolvedId && fallbackSnippet) {
      const cleanSnippet = fallbackSnippet.trim().toLowerCase();
      // Buscar desde el mensaje más reciente hacia atrás
      for (let i = chatList.length - 1; i >= 0; i--) {
        const candidate = chatList[i];
        const parsed = parseReplyMessage(candidate.text || '');
        const candidateBody = (parsed.body || '').trim().toLowerCase();
        const senderMatches = !fallbackSender || candidate.senderName === fallbackSender;
        if (
          senderMatches &&
          (candidateBody.startsWith(cleanSnippet) ||
            (cleanSnippet === '📷 foto' && !!candidate.imageUrl) ||
            (cleanSnippet === '🎙️ nota de voz' && !!candidate.audioUrl))
        ) {
          resolvedId = candidate.id;
          break;
        }
      }
    }

    if (!resolvedId) return;
    const el = msgElementRefs.current[resolvedId];
    if (!el) return;

    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(resolvedId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId(null);
    }, 1800);
  };

  // Auto-ajustar altura del textarea conforme el usuario escribe (hasta ~5 líneas)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [inputMessage]);

  // Toggle reproducción de nota de voz (audio real grabado, o respaldo para notas antiguas)
  const handleTogglePlayVoice = (id: string, durationSeconds: number, audioUrl?: string) => {
    if (playingVoiceId === id) {
      stopVoiceNoteAudio();
      if (realAudioPlayerRef.current) {
        realAudioPlayerRef.current.pause();
        realAudioPlayerRef.current = null;
      }
      setPlayingVoiceId(null);
      return;
    }

    stopVoiceNoteAudio();
    if (realAudioPlayerRef.current) {
      realAudioPlayerRef.current.pause();
      realAudioPlayerRef.current = null;
    }

    if (audioUrl && audioUrl !== 'mock-audio') {
      setPlayingVoiceId(id);
      const audio = new Audio(audioUrl);
      realAudioPlayerRef.current = audio;
      audio.onended = () => {
        setPlayingVoiceId(null);
        realAudioPlayerRef.current = null;
      };
      audio.onerror = () => {
        setPlayingVoiceId(null);
        realAudioPlayerRef.current = null;
      };
      audio.play().catch(() => {
        setPlayingVoiceId(null);
        realAudioPlayerRef.current = null;
      });
    } else {
      setPlayingVoiceId(id);
      playVoiceNoteAudio(durationSeconds, () => {
        setPlayingVoiceId(null);
      });
    }
  };

  // Iniciar grabación REAL de nota de voz con micrófono
  const handleStartVoice = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.start(200);
      setIsRecordingVoice(true);
      setVoiceDuration(0);
      voiceTimerRef.current = setInterval(() => {
        setVoiceDuration(prev => prev + 1);
      }, 1000);
    } catch {
      alert('No pudimos acceder al micrófono. Permite el permiso de micrófono en tu navegador para grabar notas de voz.');
    }
  };

  const stopMicTracks = () => {
    try {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    micStreamRef.current = null;
  };

  // Cancelar grabación
  const handleCancelVoice = () => {
    clearInterval(voiceTimerRef.current);
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
    } catch {}
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    stopMicTracks();
    setIsRecordingVoice(false);
    setVoiceDuration(0);
  };

  // Enviar nota de voz REAL (subida a Supabase Storage o DataURL como respaldo)
  const handleSendVoice = () => {
    clearInterval(voiceTimerRef.current);
    setIsRecordingVoice(false);
    const dur = Math.max(1, voiceDuration);
    setVoiceDuration(0);

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      stopMicTracks();
      return;
    }

    const mimeType = recorder.mimeType || 'audio/webm';
    // Al enviar un mensaje nuevo, limpiar cualquier marca antigua de "Vaciar chat" para evitar desfases de reloj
    if (clearedAtMsRef.current > 0) {
      clearedAtMsRef.current = 0;
      try {
        localStorage.removeItem(`burbuja_dm_cleared_${directChatId}`);
      } catch {}
    }

    const isSendingAsAdmin = isAdmin && (currentUser.pin === SUPERADMIN_PIN || currentUser.name.includes('Fundador'));

    recorder.onstop = async () => {
      stopMicTracks();
      mediaRecorderRef.current = null;
      const blob = new Blob(audioChunksRef.current, { type: mimeType });
      audioChunksRef.current = [];
      if (blob.size < 200) return;

      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const audioFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
      const msgId = `dm-voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const localObjectUrl = URL.createObjectURL(blob);

      const optimisticMsg: ChatMessage = {
        id: msgId,
        communityId: directChatId,
        senderName: isSendingAsAdmin ? 'Burbuja LGBTIQ' : currentUser.name,
        senderAvatar: isSendingAsAdmin ? '/logo.svg' : currentUser.avatar,
        senderPronouns: isSendingAsAdmin ? 'Oficial' : currentUser.pronouns,
        text: '🎙️ Nota de voz',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        audioUrl: localObjectUrl,
        audioDurationSeconds: dur,
        deliveryStatus: 'sending'
      };

      setChatList(prev => [...prev, optimisticMsg]);

      let finalAudioUrl = '';
      try {
        const uploaded = await storageService.uploadMedia(audioFile, 'audio');
        finalAudioUrl = uploaded.url;
      } catch {
        // Respaldo DataURL si Storage falla
        finalAudioUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        });
      }

      if (!finalAudioUrl) return;

      setChatList(prev => {
        const updated = prev.map(m =>
          m.id === msgId ? { ...m, audioUrl: finalAudioUrl, deliveryStatus: 'sent' as const } : m
        );
        try {
          localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
        } catch {}
        return updated;
      });

      const encryptedAudioText = await encryptChatText(directChatId, optimisticMsg.text);
      supabase.from('chat_messages').insert([{
        id: msgId,
        community_id: directChatId,
        sender_name: optimisticMsg.senderName,
        sender_avatar: optimisticMsg.senderAvatar,
        sender_pronouns: optimisticMsg.senderPronouns,
        text: encryptedAudioText,
        audio_url: finalAudioUrl,
        audio_duration_seconds: dur
      }]).then(() => {});
    };

    try {
      recorder.stop();
    } catch {
      stopMicTracks();
    }
  };

  // Enviar Sticker (imagen o video 3-5s con/sin audio, alojado localmente por ID en IndexedDB)
  const handleSendSticker = async (sticker: LocalSticker) => {
    setIsStickerPickerOpen(false);
    // Al enviar un mensaje nuevo, limpiar cualquier marca antigua de "Vaciar chat" para evitar desfases de reloj
    if (clearedAtMsRef.current > 0) {
      clearedAtMsRef.current = 0;
      try {
        localStorage.removeItem(`burbuja_dm_cleared_${directChatId}`);
      } catch {}
    }

    const isSendingAsAdmin = isAdmin && (currentUser.pin === SUPERADMIN_PIN || currentUser.name.includes('Fundador'));

    const tempId = `dm-stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const placeholderText = stickerService.encodeStickerMessage({
      id: sticker.id,
      kind: sticker.kind,
      hasAudio: sticker.hasAudio,
      trimStart: sticker.trimStart,
      trimEnd: sticker.trimEnd,
      remoteUrl: sticker.remoteUrl || 'local://pending'
    });

    const newMsg: ChatMessage = {
      id: tempId,
      communityId: directChatId,
      senderName: isSendingAsAdmin ? 'Burbuja LGBTIQ' : currentUser.name,
      senderAvatar: isSendingAsAdmin ? '/logo.svg' : currentUser.avatar,
      senderPronouns: isSendingAsAdmin ? 'Oficial' : currentUser.pronouns,
      text: placeholderText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      deliveryStatus: 'sending'
    };

    setChatList(prev => {
      const updated = [...prev, newMsg];
      try {
        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      const remoteUrl = await stickerService.ensureRemoteUrl(sticker);
      const finalEncoded = stickerService.encodeStickerMessage({
        id: sticker.id,
        kind: sticker.kind,
        hasAudio: sticker.hasAudio,
        trimStart: sticker.trimStart,
        trimEnd: sticker.trimEnd,
        remoteUrl
      });

      const encryptedSticker = await encryptChatText(directChatId, finalEncoded);
      const { error } = await supabase.from('chat_messages').insert([{
        id: tempId,
        community_id: directChatId,
        sender_name: newMsg.senderName,
        sender_avatar: newMsg.senderAvatar,
        sender_pronouns: newMsg.senderPronouns,
        text: encryptedSticker
      }]);

      setChatList(prev =>
        prev.map(m => (m.id === tempId ? { ...m, text: finalEncoded, deliveryStatus: error ? 'failed' : 'sent' } : m))
      );
    } catch {
      setChatList(prev =>
        prev.map(m => (m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m))
      );
    }
  };

  // Enviar un Zumbido (WLM Retro Nudge)
  const handleSendZump = () => {
    playZumpSound();
    setIsZumping(true);
    setTimeout(() => setIsZumping(false), 700);

    // Al enviar un mensaje nuevo, limpiar cualquier marca antigua de "Vaciar chat" para evitar desfases de reloj
    if (clearedAtMsRef.current > 0) {
      clearedAtMsRef.current = 0;
      try {
        localStorage.removeItem(`burbuja_dm_cleared_${directChatId}`);
      } catch {}
    }

    const isSendingAsAdmin = isAdmin && (currentUser.pin === SUPERADMIN_PIN || currentUser.name.includes('Fundador'));

    const zumpMsg: ChatMessage = {
      id: `dm-zump-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      communityId: directChatId,
      senderName: isSendingAsAdmin ? 'Burbuja LGBTIQ' : currentUser.name,
      senderAvatar: isSendingAsAdmin ? '/logo.svg' : currentUser.avatar,
      senderPronouns: isSendingAsAdmin ? 'Oficial' : currentUser.pronouns,
      text: '⚡ ¡ZUMBIDO!',
      isZump: true,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      deliveryStatus: 'sent'
    };

    setChatList(prev => {
      const updated = [...prev, zumpMsg];
      try {
        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    encryptChatText(directChatId, zumpMsg.text).then((encZumpText) => {
      supabase.from('chat_messages').insert([{
        id: zumpMsg.id,
        community_id: directChatId,
        sender_name: zumpMsg.senderName,
        sender_avatar: zumpMsg.senderAvatar,
        sender_pronouns: zumpMsg.senderPronouns,
        text: encZumpText,
        is_zump: true
      }]).then(() => {});
    });
  };

  // Eliminar un mensaje propio para ambos
  const handleDeleteMessage = async (msgId: string) => {
    if (!window.confirm('¿Eliminar este mensaje del chat?')) return;
    setChatList(prev => {
      const updated = prev.filter(m => m.id !== msgId);
      try {
        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
    if (editingMsg?.id === msgId) {
      setEditingMsg(null);
      setInputMessage('');
    }
    try {
      await supabase.from('chat_messages').delete().eq('id', msgId);
    } catch (e) {
      console.warn('Error eliminando mensaje en Supabase:', e);
    }
  };

  // Enviar mensaje de texto, guardar edición o enviar hasta 10 fotos
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() && attachedPhotos.length === 0) return;
    emitTypingBroadcast(false);

    // Si estamos editando un mensaje existente
    if (editingMsg) {
      const trimmed = inputMessage.trim();
      if (!trimmed) return;
      const bodyWithTag = trimmed.endsWith('(editado)') ? trimmed : `${trimmed} (editado)`;
      const updatedFullText = editingMsg.replyPrefix ? `${editingMsg.replyPrefix} ${bodyWithTag}` : bodyWithTag;
      const targetId = editingMsg.id;

      setChatList(prev => {
        const updated = prev.map(m => (m.id === targetId ? { ...m, text: updatedFullText } : m));
        try {
          localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
        } catch {}
        return updated;
      });
      setEditingMsg(null);
      setInputMessage('');

      encryptChatText(directChatId, updatedFullText).then((encUpdatedText) => {
        supabase
          .from('chat_messages')
          .update({ text: encUpdatedText })
          .eq('id', targetId)
          .then(({ error }) => {
            if (error) console.warn('Error editando mensaje en Supabase:', error.message);
          });
      });
      return;
    }

    // Al enviar un mensaje nuevo, limpiar cualquier marca antigua de "Vaciar chat" para evitar desfases de reloj
    if (clearedAtMsRef.current > 0) {
      clearedAtMsRef.current = 0;
      try {
        localStorage.removeItem(`burbuja_dm_cleared_${directChatId}`);
      } catch {}
    }

    const isSendingAsAdmin = isAdmin && (currentUser.pin === SUPERADMIN_PIN || currentUser.name.includes('Fundador'));
    const photosToSend = attachedPhotos.slice(0, 10);
    const captionText = inputMessage.trim();
    const replyMeta = replyingTo
      ? `[REPLY:${encodeURIComponent(replyingTo.senderName)}|${encodeURIComponent(replyingTo.text.slice(0, 100))}|${encodeURIComponent(replyingTo.id)}]`
      : '';

    const newMessages: ChatMessage[] = [];
    const baseTs = Date.now();
    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (photosToSend.length > 0) {
      photosToSend.forEach((photoDataUrl, idx) => {
        const isEphemeral = isViewOnceSelected;
        const bodyForThis =
          idx === 0 && captionText
            ? captionText
            : isEphemeral
            ? '① Foto para ver una sola vez'
            : '📷 Foto enviada';
        const finalText = idx === 0 && replyMeta ? `${replyMeta} ${bodyForThis}` : bodyForThis;
        newMessages.push({
          id: `dm-msg-${baseTs + idx}-${Math.random().toString(36).slice(2, 6)}`,
          communityId: directChatId,
          senderName: isSendingAsAdmin ? 'Burbuja LGBTIQ' : currentUser.name,
          senderAvatar: isSendingAsAdmin ? '/logo.svg' : currentUser.avatar,
          senderPronouns: isSendingAsAdmin ? 'Oficial' : currentUser.pronouns,
          text: finalText,
          timestamp: timeLabel,
          imageUrl: photoDataUrl,
          isViewOnce: isEphemeral,
          deliveryStatus: 'sending'
        });
      });
    } else {
      const finalText = replyMeta ? `${replyMeta} ${captionText}` : captionText;
      newMessages.push({
        id: `dm-msg-${baseTs}-${Math.random().toString(36).slice(2, 6)}`,
        communityId: directChatId,
        senderName: isSendingAsAdmin ? 'Burbuja LGBTIQ' : currentUser.name,
        senderAvatar: isSendingAsAdmin ? '/logo.svg' : currentUser.avatar,
        senderPronouns: isSendingAsAdmin ? 'Oficial' : currentUser.pronouns,
        text: finalText,
        timestamp: timeLabel,
        deliveryStatus: 'sending'
      });
    }

    setChatList(prev => {
      const updated = [...prev, ...newMessages];
      try {
        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setInputMessage('');
    setAttachedPhotos([]);
    setIsViewOnceSelected(false);
    setReplyingTo(null);

    // Guardar cada mensaje cifrado (AES-256-GCM) en Supabase
    newMessages.forEach((newMsg) => {
      const plainDbText = newMsg.isViewOnce ? `[VIEW_ONCE] ${newMsg.text}` : newMsg.text;
      encryptChatText(directChatId, plainDbText).then((encText) => {
        const dbPayload: any = {
          id: newMsg.id,
          community_id: directChatId,
          sender_name: newMsg.senderName,
          sender_avatar: newMsg.senderAvatar,
          sender_pronouns: newMsg.senderPronouns,
          text: encText,
          image_url: newMsg.isViewOnce && newMsg.imageUrl ? `view_once:${newMsg.imageUrl}` : (newMsg.imageUrl || null)
        };

        supabase
          .from('chat_messages')
          .insert([dbPayload])
          .then(({ error }) => {
            if (error) {
              console.error('Error enviando mensaje a Supabase:', error);
              setChatList(prev =>
                prev.map(m => (m.id === newMsg.id ? { ...m, deliveryStatus: 'failed' } : m))
              );
            } else {
              setChatList(prev =>
                prev.map(m => (m.id === newMsg.id ? { ...m, deliveryStatus: 'sent' } : m))
              );
            }
          });
      });
    });
  };

  const handleCapturePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = Math.max(0, 10 - attachedPhotos.length);
    if (remaining === 0) {
      window.alert('Puedes enviar hasta 10 imágenes a la vez.');
      return;
    }

    const selected = files.slice(0, remaining);
    if (files.length > remaining) {
      window.alert(`Se seleccionaron ${remaining} imágenes (máximo 10 a la vez).`);
    }

    const uploadOrReadPhoto = async (file: File): Promise<string> => {
      try {
        const res = await storageService.uploadMedia(file, 'communities');
        if (res?.url) return res.url;
      } catch {
        // fallback a DataURL solo si Storage falla
      }
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve((event.target?.result as string) || '');
        reader.readAsDataURL(file);
      });
    };

    const dataUrls = (await Promise.all(selected.map(uploadOrReadPhoto))).filter(Boolean);
    if (dataUrls.length > 0) {
      setAttachedPhotos(prev => [...prev, ...dataUrls].slice(0, 10));
    }
  };

  // Abrir foto de 1 sola vez
  const handleOpenViewOnce = (msg: ChatMessage) => {
    if (!msg.imageUrl) return;
    setViewOncePhoto({ id: msg.id, url: msg.imageUrl });
  };

  // Cerrar y destruir foto de 1 sola vez
  const handleCloseViewOnce = () => {
    if (viewOncePhoto) {
      const updated = [...viewedOnceIds, viewOncePhoto.id];
      setViewedOnceIds(updated);
      try {
        localStorage.setItem('burbuja_viewed_once_ids', JSON.stringify(updated));
      } catch {}

      // Actualizar en la lista local para que aparezca como "Foto abierta"
      setChatList(prev =>
        prev.map(m => (m.id === viewOncePhoto.id ? { ...m, isViewed: true } : m))
      );
    }
    setViewOncePhoto(null);
  };

  // Acciones del Menú Superior de 3 punticos
  const handleClearChat = async () => {
    setIsMenuOpen(false);
    if (!window.confirm(`¿Estás seguro de que deseas vaciar todos los mensajes de este chat con ${contact.name}?`)) {
      return;
    }
    const nowMs = Date.now();
    isClearingChatRef.current = true;
    clearedAtMsRef.current = nowMs;
    lastScrolledMsgIdRef.current = null;

    setChatList([]);
    try {
      localStorage.removeItem(`burbuja_dm_${directChatId}`);
      localStorage.setItem(`burbuja_dm_cleared_${directChatId}`, String(nowMs));
    } catch {}

    try {
      await supabase
        .from('chat_messages')
        .delete()
        .eq('community_id', directChatId);
    } catch (e) {
      console.warn('Error al vaciar chat en Supabase:', e);
    } finally {
      // Pequeña espera para asegurar que ningún poll concurrente traiga datos viejos
      window.setTimeout(() => {
        isClearingChatRef.current = false;
      }, 600);
    }
  };

  const handleDeleteContactAction = () => {
    setIsMenuOpen(false);
    if (window.confirm(`¿Deseas eliminar a ${contact.name} de tus contactos?`)) {
      onDeleteContact?.(contact);
      onClose();
    }
  };

  const handleBlockContactAction = () => {
    setIsMenuOpen(false);
    if (window.confirm(`¿Deseas bloquear a ${contact.name}? Ya no podrá enviarte mensajes.`)) {
      onBlockContact?.(contact);
      onClose();
    }
  };

  const handleReportContactAction = () => {
    setIsMenuOpen(false);
    onReportContact?.(contact);
  };

  return (
    <div
      style={
        viewportStyle
          ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
          : undefined
      }
      className={`fixed right-0 z-50 w-full max-w-md bg-slate-950/98 backdrop-blur-2xl border-l border-slate-800 shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-300 ${
        viewportStyle ? '' : 'inset-y-0'
      } ${isZumping ? 'zump-active' : ''}`}
    >
      {/* Estilos CSS para el temblor de zumbido */}
      <style>{`
        .zump-active {
          animation: zumpShake 0.12s ease-in-out infinite alternate !important;
        }
        @keyframes zumpShake {
          0% { transform: translate(0, 0) rotate(0deg); }
          25% { transform: translate(-6px, 3px) rotate(-1deg); }
          50% { transform: translate(6px, -3px) rotate(1deg); }
          75% { transform: translate(-4px, -4px) rotate(-0.5deg); }
          100% { transform: translate(5px, 2px) rotate(1deg); }
        }
      `}</style>

      {/* Header del Chat 1 a 1 */}
      <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/95 backdrop-blur-md relative z-30 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-white bg-slate-800 transition-colors shrink-0 cursor-pointer active:scale-95"
            title="Volver"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          
          <button
            type="button"
            onClick={() => setIsContactProfileOpen(true)}
            title={`Ver perfil de ${contact.name}`}
            className="relative shrink-0 cursor-pointer active:scale-95 transition-transform"
          >
            <img
              src={contact.avatar}
              alt={contact.name}
              className="w-9 h-9 rounded-full object-cover border-2 border-pink-500 shadow"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/logo.svg';
              }}
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-slate-900" />
          </button>

          <div className="min-w-0 flex-1 text-left">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-bold text-sm text-white truncate leading-tight">
                {contact.name}
              </h3>
              {isOfficialRecipient && (
                <span className="shrink-0 text-[8px] px-1.5 py-0.5 rounded-full bg-pink-600 text-white font-black uppercase tracking-wider">
                  OFICIAL
                </span>
              )}
            </div>
            <p className={`text-[10px] font-medium truncate leading-tight mt-0.5 ${isPeerTyping ? 'text-pink-400 animate-pulse font-bold' : 'text-emerald-400'}`}>
              {isPeerTyping
                ? 'escribiendo un mensaje...'
                : isOfficialRecipient
                ? 'Canal Oficial y Asistencia'
                : `Burbuja Conectada • ${contact.pin || 'En línea'}`}
            </p>
          </div>
        </div>

        {/* Botones de Cabecera: Juegos 🎮 + 3 Punticos + Cerrar */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsGameRoomOpen(true)}
            className="p-1.5 rounded-full text-pink-400 hover:text-white bg-pink-500/15 hover:bg-pink-600 border border-pink-500/30 transition-colors cursor-pointer active:scale-95"
            title="Jugar Ajedrez o Ludo en vivo 🎮"
          >
            <Gamepad2 className="w-4 h-4" />
          </button>

          {/* Menú de 3 Punticos */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsMenuOpen(prev => !prev)}
              className="p-1.5 rounded-full text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors"
              title="Más opciones de contacto y chat"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsMenuOpen(false)}
                />
                <div className="absolute right-0 top-10 w-48 py-1.5 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl z-50 animate-in fade-in zoom-in-95 text-left divide-y divide-slate-800">
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="w-full px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Vaciar chat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onToggleMuteContact?.(contact);
                      }}
                      className="w-full px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      {contact.isMuted ? (
                        <>
                          <Bell className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Reactivar avisos</span>
                        </>
                      ) : (
                        <>
                          <BellOff className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>Silenciar avisos</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={handleDeleteContactAction}
                      className="w-full px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <UserMinus className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Eliminar contacto</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBlockContactAction}
                      className="w-full px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="w-4 h-4 text-purple-400 shrink-0" />
                      <span>Bloquear contacto</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleReportContactAction}
                      className="w-full px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Flag className="w-4 h-4 text-red-400 shrink-0" />
                      <span>Denunciar</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-white bg-slate-800 transition-colors"
            title="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cuerpo de Mensajes */}
      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Banner de Cifrado y Consentimiento */}
        <div className="text-center py-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
            <Lock className="w-3 h-3 text-amber-400" />
            <span>Chat 1 a 1 protegido bajo consentimiento mutuo</span>
          </span>
          <p className="text-[10px] text-slate-500 mt-1 max-w-xs mx-auto">
            🔒 Cifrado AES-256 · Los mensajes en este canal se guardan cifrados y solo son visibles entre tú y {contact.name}.
          </p>
        </div>

        {chatList.length === 0 && (
          <div className="text-center py-8 text-slate-500 text-xs space-y-1">
            <p>¡Inicia la conversación con {contact.name}!</p>
            <p className="text-[10px] text-slate-600">Escribe un saludo, envía una foto o manda un zumbido ⚡</p>
          </div>
        )}

        {chatList.map((msg) => {
          const isSuperadminAccount = currentUser.pin === SUPERADMIN_PIN || currentUser.id === 'superadmin-root' || (currentUser.name && currentUser.name.includes('Fundador'));
          const isMe = msg.senderName === currentUser.name || (isSuperadminAccount && msg.senderName === 'Burbuja LGBTIQ');

          // Banner especial de Zumbido
          if (msg.isZump || msg.text === '⚡ ¡ZUMBIDO!') {
            return (
              <div key={msg.id} className="flex justify-center my-2 animate-in zoom-in-95 duration-200">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold shadow-lg animate-pulse">
                  <Zap className="w-4 h-4 fill-amber-400 text-amber-400 animate-bounce" />
                  <span>
                    {isMe ? '¡Has enviado un zumbido! ⚡' : `¡${msg.senderName} te ha enviado un zumbido! ⚡`}
                  </span>
                  <span className="text-[10px] text-amber-400/80 font-mono ml-1">{msg.timestamp}</span>
                </div>
              </div>
            );
          }

          const isViewOnceMsg = !!msg.isViewOnce;
          const isAlreadyViewed = !!msg.isViewed || viewedOnceIds.includes(msg.id);
          const stickerMeta = stickerService.parseStickerMessage(msg.text);

          if (stickerMeta) {
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
              >
                {!isMe && (
                  <img
                    src={msg.senderAvatar || contact.avatar}
                    alt={msg.senderName}
                    className="w-7 h-7 rounded-full object-cover border border-slate-700 mb-1 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/logo.svg';
                    }}
                  />
                )}
                <div className="flex flex-col items-end">
                  <StickerMessageView
                    meta={stickerMeta}
                    isMe={Boolean(isMe)}
                    onSavedToFavorites={() => setStickerRefreshKey(k => k + 1)}
                  />
                  <div className="text-[9px] flex items-center justify-end gap-1 mt-1 font-mono text-slate-400 px-1.5 py-0.5 rounded-full bg-slate-900/70">
                    <span>{msg.timestamp}</span>
                    {isMe && <MessageStatusBubble status={msg.deliveryStatus || 'delivered'} />}
                  </div>
                </div>
              </div>
            );
          }

          // Tarjeta interactiva de invitación a juego (color Índigo/Cian + Aceptar/Rechazar/Entrar)
          const parsedGameInvite = parseGameInvite(msg.text);
          if (parsedGameInvite) {
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
              >
                {!isMe && (
                  <img
                    src={msg.senderAvatar || contact.avatar}
                    alt={msg.senderName}
                    className="w-7 h-7 rounded-full object-cover border border-slate-700 mb-1 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/logo.svg';
                    }}
                  />
                )}
                <GameInviteBubbleCard
                  invite={parsedGameInvite}
                  isMe={Boolean(isMe)}
                  timestamp={msg.timestamp}
                  onRespond={(nextStatus: GameInviteStatus) => {
                    const updatedText = encodeGameInvite({ ...parsedGameInvite, status: nextStatus });
                    setChatList((prev) => {
                      const updated = prev.map((m) => (m.id === msg.id ? { ...m, text: updatedText } : m));
                      try {
                        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
                      } catch {}
                      return updated;
                    });
                    encryptChatText(directChatId, updatedText).then((encUpdatedText) => {
                      supabase
                        .from('chat_messages')
                        .update({ text: encUpdatedText })
                        .eq('id', msg.id)
                        .then(() => {});
                    });
                  }}
                  onEnterGame={(gameId) => {
                    setSelectedGameType(gameId);
                    setIsGameRoomOpen(true);
                  }}
                />
              </div>
            );
          }

          // Tarjeta interactiva de invitación a comunidad (Aceptar / Rechazar / Entrar)
          const parsedCommInvite = parseCommunityChatInvite(msg.text);
          if (parsedCommInvite) {
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
              >
                {!isMe && (
                  <img
                    src={msg.senderAvatar || contact.avatar}
                    alt={msg.senderName}
                    className="w-7 h-7 rounded-full object-cover border border-slate-700 mb-1 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/logo.svg';
                    }}
                  />
                )}
                <CommunityInviteBubbleCard
                  invite={parsedCommInvite}
                  isMe={Boolean(isMe)}
                  timestamp={msg.timestamp}
                  onRespond={(nextStatus: CommunityChatInviteStatus) => {
                    const updatedText = encodeCommunityChatInvite({ ...parsedCommInvite, status: nextStatus });
                    setChatList((prev) => {
                      const updated = prev.map((m) => (m.id === msg.id ? { ...m, text: updatedText } : m));
                      try {
                        localStorage.setItem(`burbuja_dm_${directChatId}`, JSON.stringify(updated));
                      } catch {}
                      return updated;
                    });
                    encryptChatText(directChatId, updatedText).then((encUpdatedText) => {
                      supabase
                        .from('chat_messages')
                        .update({ text: encUpdatedText })
                        .eq('id', msg.id)
                        .then(() => {});
                    });
                    if (nextStatus === 'accepted') {
                      onAcceptCommunityChatInvite?.(
                        parsedCommInvite.communityId,
                        parsedCommInvite.communityName,
                        parsedCommInvite.communityIcon,
                        parsedCommInvite.requestId
                      );
                    } else if (nextStatus === 'rejected') {
                      onRejectCommunityChatInvite?.(parsedCommInvite.requestId);
                    }
                  }}
                  onEnterCommunity={(commId) => {
                    onOpenCommunityById?.(commId);
                    onClose();
                  }}
                />
              </div>
            );
          }

          const parsedReply = parseReplyMessage(msg.text);
          const replyPreviewText = msg.audioUrl
            ? '🎙️ Nota de voz'
            : msg.imageUrl
            ? '📷 Foto'
            : parsedReply.body;

          return (
            <div
              key={msg.id}
              className={`group flex items-end gap-1.5 ${isMe ? 'justify-end' : 'justify-start'}`}
            >
              {!isMe && (
                <img
                  src={msg.senderAvatar || contact.avatar}
                  alt={msg.senderName}
                  className="w-7 h-7 rounded-full object-cover border border-slate-700 mb-1 shrink-0"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/logo.svg';
                  }}
                />
              )}

              {isMe && (
                <div className="flex items-center gap-0.5 shrink-0 mb-1">
                  <button
                    type="button"
                    onClick={() => setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))}
                    title="Reaccionar"
                    className="p-1 rounded-full text-slate-400 hover:text-amber-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer text-xs leading-none"
                  >
                    😊
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMsg(null);
                      setReplyingTo({
                        id: msg.id,
                        senderName: 'Tú',
                        text: replyPreviewText
                      });
                      textareaRef.current?.focus();
                    }}
                    title="Responder este mensaje"
                    className="p-1 rounded-full text-slate-400 hover:text-pink-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                  {!msg.audioUrl && !msg.imageUrl && !msg.isZump && !isViewOnceMsg && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(null);
                        const raw = msg.text || '';
                        const endBracket = raw.startsWith('[REPLY:') ? raw.indexOf(']') : -1;
                        const prefix = endBracket !== -1 ? raw.slice(0, endBracket + 1) : '';
                        const cleanBody = (parsedReply.body || '').replace(/\s*\(editado\)$/, '');
                        setEditingMsg({ id: msg.id, replyPrefix: prefix });
                        setInputMessage(cleanBody);
                        textareaRef.current?.focus();
                      }}
                      title="Editar mensaje"
                      className="p-1 rounded-full text-slate-400 hover:text-cyan-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteMessage(msg.id)}
                    title="Eliminar mensaje"
                    className="p-1 rounded-full text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div
                ref={(el) => {
                  msgElementRefs.current[msg.id] = el;
                }}
                className={`max-w-[75%] rounded-2xl p-3 shadow-md transition-all duration-300 ${
                  isMe
                    ? 'keep-white bg-pink-600 text-white rounded-br-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-none'
                } ${
                  highlightedMsgId === msg.id
                    ? 'ring-3 ring-cyan-400 scale-[1.02] shadow-[0_0_24px_rgba(34,211,238,0.65)]'
                    : ''
                }`}
              >
                {/* Cita de mensaje respondido o historia con miniatura estilo WhatsApp */}
                {parsedReply.replyTo && (
                  <button
                    type="button"
                    onClick={() =>
                      handleJumpToMessage(
                        parsedReply.replyTo?.targetId,
                        parsedReply.replyTo?.senderName,
                        parsedReply.replyTo?.text
                      )
                    }
                    className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl border-l-3 text-[11px] flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition-transform ${
                      isMe
                        ? 'bg-black/20 hover:bg-black/30 border-white/80 text-white/95'
                        : 'bg-pink-500/10 hover:bg-pink-500/20 border-pink-500 text-slate-600 dark:text-slate-300'
                    }`}
                    title="Tocar para ver el mensaje original"
                  >
                    <div className="min-w-0 flex-1">
                      <p className={`text-[10px] font-black truncate ${isMe ? 'text-pink-100' : 'text-pink-600 dark:text-pink-400'}`}>
                        {parsedReply.replyTo.senderName}
                      </p>
                      <p className="truncate opacity-90">{parsedReply.replyTo.text}</p>
                    </div>
                    {parsedReply.replyTo.thumbUrl && (
                      <img
                        src={parsedReply.replyTo.thumbUrl}
                        alt="Historia"
                        className="w-10 h-12 rounded-lg object-cover shrink-0 border border-white/30 shadow-sm"
                      />
                    )}
                  </button>
                )}
                {/* 1. Archivo Multimedia "Ver una sola vez" */}
                {isViewOnceMsg ? (
                  isMe ? (
                    /* Vista para el remitente */
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-pink-700/60 border border-pink-400/40 text-white mb-1">
                      <div className="w-7 h-7 rounded-full border-2 border-dashed border-white flex items-center justify-center font-black text-xs shrink-0">
                        1
                      </div>
                      <div className="text-left min-w-0">
                        <p className="text-xs font-bold">Foto para ver una vez</p>
                        <p className="text-[10px] text-pink-200">El contacto solo podrá abrirla una vez</p>
                      </div>
                    </div>
                  ) : isAlreadyViewed ? (
                    /* Vista para el receptor cuando YA fue abierta */
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-400 mb-1 opacity-75">
                      <div className="w-7 h-7 rounded-full border border-slate-600 flex items-center justify-center font-bold text-xs shrink-0 opacity-60">
                        1
                      </div>
                      <div className="text-left min-w-0">
                        <p className="text-xs font-semibold">Foto abierta</p>
                        <p className="text-[10px] text-slate-500">Este archivo ya fue visualizado</p>
                      </div>
                    </div>
                  ) : (
                    /* Vista para el receptor cuando AÚN NO ha sido abierta */
                    <button
                      type="button"
                      onClick={() => handleOpenViewOnce(msg)}
                      className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-pink-950/60 hover:bg-pink-900/60 border border-pink-500/50 text-white mb-1 transition-all active:scale-98 group cursor-pointer text-left"
                    >
                      <div className="w-7 h-7 rounded-full bg-pink-600/30 border-2 border-pink-400 flex items-center justify-center font-black text-xs text-pink-300 group-hover:scale-105 transition-transform shrink-0">
                        1
                      </div>
                      <div className="text-left min-w-0">
                        <p className="text-xs font-bold text-pink-200 flex items-center gap-1.5">
                          <span>Foto para ver 1 vez</span>
                          <Eye className="w-3.5 h-3.5 text-pink-400 animate-pulse" />
                        </p>
                        <p className="text-[10px] text-slate-300">Toca para abrir y visualizar</p>
                      </div>
                    </button>
                  )
                ) : (
                  /* Foto normal permanente */
                  msg.imageUrl && (
                    <div className="mb-2 rounded-xl overflow-hidden cursor-pointer" onClick={() => setZoomPhoto(msg.imageUrl || null)}>
                      <img
                        src={msg.imageUrl}
                        alt="Foto compartida"
                        className="w-full max-h-48 object-cover rounded-xl hover:opacity-90 transition-opacity"
                      />
                    </div>
                  )
                )}

                {/* 2. Nota de Voz */}
                {msg.audioUrl ? (
                  <div className="flex items-center gap-3 py-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePlayVoice(msg.id, msg.audioDurationSeconds || 6, msg.audioUrl)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-90 ${
                        isMe ? 'bg-white text-pink-600' : 'bg-pink-600 text-white'
                      }`}
                    >
                      {playingVoiceId === msg.id ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    <div className="flex-1">
                      <div className="flex items-center gap-1 h-4">
                        {[40, 75, 55, 90, 60, 80, 45, 95, 70, 50, 85, 60].map((h, i) => (
                          <span
                            key={i}
                            style={{ height: `${h}%` }}
                            className={`w-1 rounded-full transition-all ${
                              playingVoiceId === msg.id
                                ? isMe ? 'bg-white animate-pulse' : 'bg-pink-400 animate-pulse'
                                : isMe ? 'bg-pink-300/70' : 'bg-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] font-mono opacity-80 block mt-1">
                        00:{String(msg.audioDurationSeconds || 6).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                ) : (
                  !isViewOnceMsg && <p className="text-xs leading-relaxed whitespace-pre-wrap">{parsedReply.body}</p>
                )}

                {/* Pie de mensaje: Hora + Sobre cerrado (entregado) / Sobre abierto (leído) */}
                <div
                  className={`text-[9px] flex items-center justify-end gap-1 mt-1 font-mono ${
                    isMe ? 'text-pink-200' : 'text-slate-500'
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {isMe && (() => {
                    const msgIndex = chatList.findIndex(x => x.id === msg.id);
                    const hasPeerReplyAfter =
                      msgIndex !== -1 &&
                      chatList.slice(msgIndex + 1).some(x => x.senderName !== currentUser.name && x.senderName !== 'Burbuja LGBTIQ');
                    const effectiveStatus =
                      msg.deliveryStatus === 'sending' || msg.deliveryStatus === 'failed'
                        ? msg.deliveryStatus
                        : (hasPeerReplyAfter || peerReadAtMs > 0)
                        ? 'read'
                        : 'delivered';
                    return <MessageStatusBubble status={effectiveStatus} />;
                  })()}
                </div>

                {/* Selector rápido de reacciones estilo WhatsApp */}
                {reactionPickerMsgId === msg.id && (
                  <div className="mt-1.5 flex items-center justify-center gap-1 px-2 py-1 rounded-full bg-slate-950/95 border border-white/20 shadow-xl animate-in zoom-in-95 duration-150">
                    {QUICK_REACTION_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => handleReactToMsg(msg.id, em)}
                        className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-base transition-transform hover:scale-125 active:scale-95 cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {/* Píldoras de reacciones del mensaje */}
                {(() => {
                  const grouped = groupReactions(reactionsByMsg[msg.id]);
                  if (grouped.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {grouped.map((g) => (
                        <button
                          key={g.emoji}
                          type="button"
                          onClick={() => handleReactToMsg(msg.id, g.emoji)}
                          title={g.users.join(', ')}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold border transition-transform active:scale-95 cursor-pointer ${
                            g.hasMine(myPin)
                              ? 'bg-amber-400/25 border-amber-300 text-white'
                              : isMe
                              ? 'bg-black/25 border-white/25 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-200'
                          }`}
                        >
                          <span>{g.emoji}</span>
                          {g.count > 1 && <span className="text-[10px]">{g.count}</span>}
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {!isMe && (
                <div className="flex items-center gap-0.5 shrink-0 mb-1">
                  <button
                    type="button"
                    onClick={() => setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))}
                    title="Reaccionar"
                    className="p-1.5 rounded-full text-slate-400 hover:text-amber-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer text-xs leading-none"
                  >
                    😊
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo({
                        id: msg.id,
                        senderName: msg.senderName || contact.name,
                        text: replyPreviewText
                      });
                      textareaRef.current?.focus();
                    }}
                    title="Responder este mensaje"
                    className="p-1.5 rounded-full text-slate-400 hover:text-pink-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Último mensaje anclado encima de la barra de escritura (siempre visible al abrir o escribir) */}
      {chatList.length > 0 && (() => {
        const lastMsg = chatList[chatList.length - 1];
        const isLastFromMe =
          lastMsg.senderName === currentUser.name ||
          (isAdmin && lastMsg.senderName === 'Burbuja LGBTIQ');
        const lastLabel = isLastFromMe ? 'Tú' : (lastMsg.senderName || contact.name).split(' ')[0];
        const rawLastText = lastMsg.text || '';
        const cleanLastText = rawLastText.startsWith('[BURBUJA_STICKER]')
          ? '🫧 Sticker'
          : rawLastText.startsWith('[VIEW_ONCE]')
          ? '① Foto para ver una vez'
          : lastMsg.isZump || rawLastText === '⚡ ¡ZUMBIDO!'
          ? '⚡ ¡ZUMBIDO!'
          : rawLastText.replace(/^\[REPLY:[^\]]+\]\s*/, '') || (lastMsg.imageUrl ? '📷 Foto' : lastMsg.audioUrl ? '🎙️ Nota de voz' : '');

        return (
          <button
            type="button"
            onClick={() => {
              if (messagesContainerRef.current) {
                messagesContainerRef.current.scrollTo({
                  top: messagesContainerRef.current.scrollHeight,
                  behavior: 'smooth'
                });
              }
            }}
            className="w-full px-3 py-1.5 bg-slate-900/95 border-t border-slate-800/90 flex items-center justify-between gap-2 text-left shrink-0 cursor-pointer hover:bg-slate-800/80 transition-colors"
            title="Ir al último mensaje"
          >
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="text-[10px] font-black text-pink-400 shrink-0">
                Último · {lastLabel}:
              </span>
              <span className="text-[11px] text-slate-300 truncate">
                {cleanLastText}
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              {lastMsg.timestamp}
            </span>
          </button>
        );
      })()}

      {/* Preview de hasta 10 fotos adjuntas antes de enviar con opción "Ver una sola vez" */}
      {attachedPhotos.length > 0 && (
        <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 space-y-2 animate-in fade-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-200">
                {attachedPhotos.length === 1 ? '1 foto adjunta' : `${attachedPhotos.length}/10 fotos`}
              </span>
              <button
                type="button"
                onClick={() => setIsViewOnceSelected(prev => !prev)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border transition-all cursor-pointer ${
                  isViewOnceSelected
                    ? 'bg-pink-600 text-white border-pink-400 shadow-md ring-1 ring-pink-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                }`}
                title="Toca para alternar ver una sola vez"
              >
                <span className="w-3.5 h-3.5 rounded-full border border-current flex items-center justify-center text-[9px] font-black">
                  1
                </span>
                <span>{isViewOnceSelected ? '① Ver 1 vez ACTIVO' : 'Ver 1 sola vez'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setAttachedPhotos([]);
                setIsViewOnceSelected(false);
              }}
              className="p-1 text-slate-400 hover:text-white bg-slate-800 rounded-full cursor-pointer"
              title="Quitar todas"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {attachedPhotos.map((photoUrl, idx) => (
              <div key={idx} className="relative w-14 h-14 shrink-0">
                <img
                  src={photoUrl}
                  alt={`Adjunto ${idx + 1}`}
                  className="w-14 h-14 object-cover rounded-xl border border-pink-500/70 shadow"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAttachedPhotos(prev => prev.filter((_, i) => i !== idx))
                  }
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-950/90 border border-slate-600 text-white flex items-center justify-center cursor-pointer"
                  title="Quitar foto"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            {attachedPhotos.length < 10 && (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="w-14 h-14 rounded-xl border-2 border-dashed border-slate-700 hover:border-pink-500 bg-slate-950/70 text-slate-300 flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer"
                title="Agregar más fotos (máx. 10)"
              >
                <Plus className="w-4 h-4 text-pink-400" />
                <span className="text-[9px] font-bold">{attachedPhotos.length}/10</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barra de edición de mensaje */}
      {editingMsg && (
        <div className="px-3 py-2 bg-cyan-950/70 border-t border-cyan-500/40 flex items-center justify-between gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="text-xs font-bold text-cyan-200 truncate">Editando mensaje...</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingMsg(null);
              setInputMessage('');
            }}
            className="p-1 rounded-full text-cyan-300 hover:text-white cursor-pointer"
            title="Cancelar edición"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bandeja de Stickers Locales (IndexedDB) */}
      <StickerPickerPanel
        isOpen={isStickerPickerOpen}
        refreshKey={stickerRefreshKey}
        onClose={() => setIsStickerPickerOpen(false)}
        onOpenCreator={() => setIsStickerCreatorOpen(true)}
        onSelectSticker={handleSendSticker}
      />

      {/* Barra de vista previa al responder un mensaje (toca para saltar al mensaje) */}
      {replyingTo && (
        <div className="px-3 py-2 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 animate-in fade-in duration-150">
          <button
            type="button"
            onClick={() => handleJumpToMessage(replyingTo.id, replyingTo.senderName, replyingTo.text)}
            className="min-w-0 flex-1 pl-2.5 border-l-3 border-pink-500 text-left cursor-pointer"
            title="Ir al mensaje original"
          >
            <p className="text-[10px] font-black text-pink-600 dark:text-pink-400 truncate">
              Respondiendo a {replyingTo.senderName}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              {replyingTo.text}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
            title="Cancelar respuesta"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Indicador en vivo de "Nombre está escribiendo un mensaje..." */}
      {isPeerTyping && (
        <div className="px-4 py-1.5 bg-slate-900/80 border-t border-slate-800/70 flex items-center gap-2 animate-in fade-in duration-150">
          <span className="flex items-center gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-pink-400 animate-bounce [animation-delay:-0.3s]" />
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce [animation-delay:-0.15s]" />
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" />
          </span>
          <span className="text-[11px] font-bold text-pink-300 truncate">
            {contact.name} está escribiendo un mensaje...
          </span>
        </div>
      )}

      {/* Input / Barra de Envío */}
      <div className="px-2 py-2.5 sm:p-3 bg-slate-900/90 border-t border-slate-800">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleCapturePhoto}
        />

        {isRecordingVoice ? (
          <div className="flex items-center justify-between bg-slate-950 border border-pink-500/60 rounded-2xl px-4 py-2.5 animate-pulse">
            <div className="flex items-center gap-2 text-pink-400">
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500 animate-ping" />
              <span className="text-xs font-mono font-bold">
                Grabando... 00:{String(voiceDuration).padStart(2, '0')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelVoice}
                className="px-2.5 py-1 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSendVoice}
                className="px-3 py-1 bg-pink-600 hover:bg-pink-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Enviar Nota
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendMessage} className="flex items-end gap-1 sm:gap-1.5 w-full min-w-0">
            {/* Botón Zumbido (Nudge Retro) */}
            <button
              type="button"
              onClick={handleSendZump}
              className="p-2 sm:p-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-400 hover:text-slate-950 border border-amber-500/40 transition-all active:scale-90 shrink-0"
              title="¡Enviar Zumbido! ⚡"
            >
              <Zap className="w-4 h-4 fill-current" />
            </button>

            {/* Botón Stickers */}
            <button
              type="button"
              onClick={() => setIsStickerPickerOpen(prev => !prev)}
              className={`p-2 sm:p-2.5 rounded-xl transition-colors shrink-0 cursor-pointer ${
                isStickerPickerOpen
                  ? 'bg-pink-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'
              }`}
              title="Stickers (Imagen y Video 3-5s)"
            >
              <Sticker className="w-4 h-4" />
            </button>

            {/* Botón Foto */}
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="p-2 sm:p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0"
              title="Tomar o adjuntar foto"
            >
              <Camera className="w-4 h-4" />
            </button>

            {/* Botón Nota de Voz */}
            <button
              type="button"
              onClick={handleStartVoice}
              className="p-2 sm:p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0"
              title="Grabar nota de voz"
            >
              <Mic className="w-4 h-4" />
            </button>

            {/* Input Texto Auto-expandible */}
            <textarea
              ref={textareaRef}
              rows={1}
              placeholder={`Mensaje para ${contact.name.split(' ')[0]}...`}
              value={inputMessage}
              onChange={(e) => {
                const val = e.target.value;
                setInputMessage(val);
                emitTypingBroadcast(val.trim().length > 0);
              }}
              onBlur={() => emitTypingBroadcast(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 640) {
                  e.preventDefault();
                  if (inputMessage.trim() || attachedPhotos.length > 0) {
                    handleSendMessage(e as unknown as React.FormEvent);
                  }
                }
              }}
              className="flex-1 min-w-0 w-full bg-slate-950 border border-slate-800 focus:border-pink-500 rounded-xl px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none overflow-y-auto leading-relaxed max-h-[124px]"
            />

            {/* Botón Enviar */}
            <button
              type="submit"
              disabled={!inputMessage.trim() && attachedPhotos.length === 0}
              className="p-2 sm:p-2.5 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white transition-transform active:scale-95 shadow shrink-0"
              title={editingMsg ? 'Guardar cambios' : 'Enviar mensaje'}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      {/* Modal Creador de Stickers (Imagen y Video 3-5s con o sin audio) */}
      <StickerCreatorModal
        isOpen={isStickerCreatorOpen}
        onClose={() => setIsStickerCreatorOpen(false)}
        onCreated={(created) => {
          setStickerRefreshKey(k => k + 1);
          handleSendSticker(created);
        }}
      />

      {/* Modal Zoom Foto Normal */}
      {zoomPhoto && (
        <div
          onClick={() => setZoomPhoto(null)}
          className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="relative max-w-lg w-full">
            <button
              type="button"
              onClick={() => setZoomPhoto(null)}
              className="absolute -top-10 right-0 p-2 text-white bg-slate-800/80 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>
            <img src={zoomPhoto} alt="Zoom" className="w-full max-h-[80vh] object-contain rounded-2xl" />
          </div>
        </div>
      )}

      {/* Modal de Foto de 1 Sola Vez (Efímera - Se autodestruye al salir) */}
      {viewOncePhoto && (
        <div className="fixed inset-0 z-60 bg-black/95 backdrop-blur-xl flex flex-col justify-between p-4 animate-in fade-in select-none">
          <div className="flex items-center justify-between text-white border-b border-slate-800 pb-3 pt-2">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-full border-2 border-pink-400 bg-pink-500/20 text-pink-300 flex items-center justify-center text-xs font-black">
                1
              </span>
              <div>
                <p className="text-xs font-bold text-pink-200">Foto para ver una sola vez</p>
                <p className="text-[10px] text-slate-400">Esta foto se destruirá automáticamente al cerrar</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseViewOnce}
              className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="my-auto flex items-center justify-center max-h-[75vh]">
            <img
              src={viewOncePhoto.url}
              alt="Foto efímera"
              className="max-h-[75vh] w-auto max-w-full object-contain rounded-2xl shadow-2xl pointer-events-none select-none"
            />
          </div>

          <div className="text-center pb-2">
            <button
              type="button"
              onClick={handleCloseViewOnce}
              className="py-2.5 px-6 rounded-full bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold shadow-lg transition-transform active:scale-95"
            >
              Cerrar y eliminar foto
            </button>
          </div>
        </div>
      )}

      {/* Modal de Perfil del Contacto al tocar su foto en el chat */}
      <ContactProfileModal
        contact={contact}
        isOpen={isContactProfileOpen}
        onClose={() => setIsContactProfileOpen(false)}
      />

      {/* Salón de Juegos 1 a 1 (Ajedrez, Ludo, Conecta 4 y UNO con burbuja flotante de chat) */}
      <GameRoomModal
        isOpen={isGameRoomOpen}
        onClose={() => {
          setIsGameRoomOpen(false);
          setSelectedGameType(null);
        }}
        roomId={directChatId}
        chatChannelId={directChatId}
        roomTitle={`Chat con ${contact.name}`}
        currentUser={currentUser}
        isCommunity={false}
        initialGame={selectedGameType}
      />
    </div>
  );
};