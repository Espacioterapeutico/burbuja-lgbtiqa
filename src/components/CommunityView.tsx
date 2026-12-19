import React, { useState, useRef, useMemo, useEffect } from 'react';
import { 
  Heart, 
  MessageSquare, 
  Volume2, 
  VolumeX, 
  Zap, 
  Send, 
  X, 
  Music,
  Users,
  ArrowLeft,
  ShieldCheck,
  Crown,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Flame,
  Compass,
  Bookmark,
  CheckCircle2,
  MessageCircle,
  MoreVertical,
  Camera,
  Mic,
  Play,
  Pause,
  UserPlus,
  UserCheck,
  Flag,
  Share2,
  BarChart2,
  Image as ImageIcon,
  Plus,
  Video,
  Type,
  EyeOff,
  Eye,
  Trash2,
  Gamepad2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { Community, CommunityPost, ChatMessage, UserProfile, CommunityRole, Contact, PostType } from '../types';
import { playZumpSound, playVoiceNoteAudio, stopVoiceNoteAudio } from '../utils/sound';
import { pushNotificationService } from '../services/pushNotificationService';
import { authService } from '../services/authService';
import { parseAudioFragment } from '../utils/audioFragment';
import { supabase } from '../lib/supabase';
import { GameRoomModal, type BurbujaGameType } from './games/GameRoomModal';
import { GameInviteBubbleCard } from './games/GameInviteBubbleCard';
import { parseGameInvite, encodeGameInvite, type GameInviteStatus } from '../utils/gameInvite';
import {
  QUICK_REACTION_EMOJIS,
  fetchChannelReactions,
  toggleMessageReaction,
  groupReactions,
  getReactionsChannelId,
  type ReactionsByMessage
} from '../utils/messageReactions';
import { build7525Feed } from '../utils/feedAlgorithm';
import { useBackHandler } from '../utils/navigationManager';
import { MediaStudioModal, type MediaStudioPayload } from './MediaStudioModal';
import { VOICE_EFFECT_OPTIONS } from '../utils/voiceEffects';
import { TextBubbleFrame } from './TextBubbleFrame';

interface CommunityViewProps {
  communities: Community[];
  selectedCommunity: Community;
  onSelectCommunity: (comm: Community) => void;
  posts: CommunityPost[];
  chatMessages: ChatMessage[];
  onSendMessage: (
    text: string, 
    isZump?: boolean,
    media?: { audioUrl?: string; audioDurationSeconds?: number; imageUrl?: string }
  ) => void;
  currentUser: UserProfile;
  isZumping: boolean;
  onTriggerZump: () => void;
  onOpenSharePIN: () => void;
  onBack?: () => void;
  onOpenCreateCommunity?: () => void;
  onOpenManageCommunity?: () => void;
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
}

interface PostComment {
  id: string;
  authorName: string;
  authorAvatar: string;
  authorPin: string;
  text: string;
  timestamp: string;
}

// Icono de UNA SOLA BURBUJA de jabón traslúcida con brillo especular y arcoíris iridiscente
export const SingleBubbleIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${className} shrink-0`}>
    <defs>
      <linearGradient id="singleBubbleRainbow" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#ec4899" stopOpacity="0.95" />
        <stop offset="22%" stopColor="#f43f5e" stopOpacity="0.9" />
        <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.85" />
        <stop offset="65%" stopColor="#10b981" stopOpacity="0.8" />
        <stop offset="85%" stopColor="#06b6d4" stopOpacity="0.9" />
        <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.95" />
      </linearGradient>

      <radialGradient id="singleBubbleGlass" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
        <stop offset="25%" stopColor="#ffffff" stopOpacity="0.18" />
        <stop offset="60%" stopColor="#38bdf8" stopOpacity="0.1" />
        <stop offset="82%" stopColor="#f472b6" stopOpacity="0.16" />
        <stop offset="100%" stopColor="#818cf8" stopOpacity="0.32" />
      </radialGradient>
    </defs>

    <circle
      cx="50"
      cy="50"
      r="44"
      fill="url(#singleBubbleGlass)"
      stroke="url(#singleBubbleRainbow)"
      strokeWidth="4"
    />

    <path
      d="M26 38 A 30 30 0 0 1 54 20"
      stroke="#ffffff"
      strokeWidth="4"
      strokeLinecap="round"
      strokeOpacity="0.95"
    />

    <circle cx="28" cy="46" r="2.4" fill="#ffffff" fillOpacity="0.85" />
    <circle cx="70" cy="74" r="2" fill="#ffffff" fillOpacity="0.5" />
  </svg>
);

const POST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EXPIRY_WARNING_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000;

function getPostExpiryInfo(createdAt?: string): {
  showWarning: boolean;
  isUrgent: boolean;
  shortLabel: string;
  fullDateLabel: string;
} | null {
  if (!createdAt) return null;
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return null;

  const expiresMs = createdMs + POST_TTL_MS;
  const remainingMs = expiresMs - Date.now();
  const expiresDate = new Date(expiresMs);
  const fullDateLabel = expiresDate.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short'
  });

  if (remainingMs <= 0) {
    return {
      showWarning: true,
      isUrgent: true,
      shortLabel: '⏳ Esta burbuja desaparece muy pronto',
      fullDateLabel
    };
  }

  const showWarning = remainingMs <= EXPIRY_WARNING_THRESHOLD_MS;
  const hoursLeft = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
  const daysLeft = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  const isUrgent = remainingMs <= 24 * 60 * 60 * 1000;

  const shortLabel = isUrgent
    ? `⏳ Desaparece hoy (${expiresDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}) · quedan ${hoursLeft}h`
    : daysLeft === 1
    ? `🫧 Esta burbuja desaparece mañana (${fullDateLabel})`
    : `🫧 Desaparece el ${fullDateLabel} (en ${daysLeft} días)`;

  return { showWarning, isUrgent, shortLabel, fullDateLabel };
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  selectedCommunity,
  posts,
  chatMessages,
  onSendMessage,
  currentUser,
  onOpenSharePIN,
  onBack,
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
  onInviteContactToCommunity
}) => {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isGameRoomOpen, setIsGameRoomOpen] = useState(false);
  const [selectedGameType, setSelectedGameType] = useState<BurbujaGameType | null>(null);
  const [gameInviteOverrides, setGameInviteOverrides] = useState<Record<string, GameInviteStatus>>({});
  const [inspectedChatMsg, setInspectedChatMsg] = useState<ChatMessage | null>(null);
  const [commReadReceipts, setCommReadReceipts] = useState<
    Record<string, { pin: string; name: string; avatar: string; readAtMs: number }>
  >({});
  const [commReactionsByMsg, setCommReactionsByMsg] = useState<ReactionsByMessage>({});
  const [isMediaMenuOpen, setIsMediaMenuOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioInitialMode, setStudioInitialMode] = useState<PostType>('image');
  const [revealedSensitiveIds, setRevealedSensitiveIds] = useState<Record<string, boolean>>({});
  const [postLikers, setPostLikers] = useState<Record<string, { name: string; avatar: string; pin: string }[]>>({});
  const [likersModalPostId, setLikersModalPostId] = useState<string | null>(null);
  const likeLongPressTimerRef = useRef<any>(null);
  const likeLongPressFiredRef = useRef(false);
  const [flaggingPostTarget, setFlaggingPostTarget] = useState<CommunityPost | null>(null);
  const isAdult18Community =
    !!selectedCommunity.isAdult18 ||
    selectedCommunity.category?.includes('+18') ||
    selectedCommunity.tags?.some((t) => t.toLowerCase() === '18+');
  const [acceptedAdultGate, setAcceptedAdultGate] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`burbuja_adult18_ok_${selectedCommunity.id}`) === 'true';
    } catch {
      return false;
    }
  });
  const [votedPolls, setVotedPolls] = useState<Record<string, string>>({});
  const [carouselIndices, setCarouselIndices] = useState<Record<string, number>>({});
  const carouselTouchXRef = useRef<number | null>(null);
  const [playingPostMusicId, setPlayingPostMusicId] = useState<string | null>(null);
  const postMusicAudioRef = useRef<HTMLAudioElement | null>(null);
  const [pausedVideoIds, setPausedVideoIds] = useState<Record<string, boolean>>({});
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const [musicTapFeedback, setMusicTapFeedback] = useState<{ postId: string; playing: boolean } | null>(null);
  const musicTapTimerRef = useRef<number | null>(null);

  const togglePostMusic = (post: CommunityPost) => {
    if (!post.musicPreviewUrl) return;
    if (!postMusicAudioRef.current) postMusicAudioRef.current = new Audio();
    const audio = postMusicAudioRef.current;

    if (playingPostMusicId === post.id) {
      audio.pause();
      audio.ontimeupdate = null;
      setPlayingPostMusicId(null);
      setMusicTapFeedback({ postId: post.id, playing: false });
    } else {
      const frag = parseAudioFragment(post.musicPreviewUrl);
      audio.src = frag.baseUrl;
      audio.onloadedmetadata = () => {
        if (frag.start > 0) {
          try {
            audio.currentTime = frag.start;
          } catch {}
        }
      };
      audio.ontimeupdate = () => {
        if (frag.end && audio.currentTime >= frag.end) {
          audio.currentTime = frag.start;
        }
      };
      if (frag.start > 0) {
        try {
          audio.currentTime = frag.start;
        } catch {}
      }
      audio.play().catch(() => {});
      setPlayingPostMusicId(post.id);
      audio.onended = () => setPlayingPostMusicId(null);
      setMusicTapFeedback({ postId: post.id, playing: true });
    }

    if (musicTapTimerRef.current) window.clearTimeout(musicTapTimerRef.current);
    musicTapTimerRef.current = window.setTimeout(() => setMusicTapFeedback(null), 1100);
  };
  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);
  const [newCommentText, setNewCommentText] = useState('');
  const [isMuted, setIsMuted] = useState(true);
  const [likedPosts, setLikedPosts] = useState<Record<string, boolean>>({});
  const [postLikeCounts, setPostLikeCounts] = useState<Record<string, number>>({});
  const [postAllowRepostOverrides, setPostAllowRepostOverrides] = useState<Record<string, boolean>>({});

  const isPostShareable = (post: CommunityPost) =>
    postAllowRepostOverrides[post.id] !== undefined
      ? postAllowRepostOverrides[post.id]
      : post.allowRepost !== false;

  const handleTogglePostAllowRepost = async (post: CommunityPost) => {
    const nextAllowed = !isPostShareable(post);
    setPostAllowRepostOverrides(prev => ({ ...prev, [post.id]: nextAllowed }));
    setSelectedPostMetrics(prev => (prev && prev.id === post.id ? { ...prev, allowRepost: nextAllowed } : prev));

    // Persistir cambio en el JSON del post guardado en Supabase chat_messages
    const { feedCategory: _fc, rankingScore: _rs, ...cleanPost } = post as any;
    const updatedPayload = { ...cleanPost, allowRepost: nextAllowed };
    supabase
      .from('chat_messages')
      .update({ text: JSON.stringify(updatedPayload) })
      .eq('id', post.id)
      .then(({ error }) => {
        if (error) console.warn('Error actualizando permiso de compartir:', error.message);
      });

    setToastNotification(
      nextAllowed
        ? 'Compartir habilitado para esta publicación 🔓'
        : 'Compartir desactivado: otros usuarios no verán el botón 🔒'
    );
    setTimeout(() => setToastNotification(null), 3000);
  };
  const [inputMessage, setInputMessage] = useState('');
  const [activePostIndex, setActivePostIndex] = useState(0);

  // Modales adicionales solicitados
  const [selectedPostMetrics, setSelectedPostMetrics] = useState<CommunityPost | null>(null);
  const [selectedChatUser, setSelectedChatUser] = useState<Contact | null>(null);
  const [activeDirectChatUser, setActiveDirectChatUser] = useState<Contact | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [toastNotification, setToastNotification] = useState<string | null>(null);
  const [isInviteContactsOpen, setIsInviteContactsOpen] = useState(false);
  const [invitedPins, setInvitedPins] = useState<string[]>([]);
  const [addedContactPins, setAddedContactPins] = useState<Record<string, boolean>>({});

  // Manejo de gestos y botón atrás dentro de la vista de comunidad
  useBackHandler('community-zoom-image', !!zoomImage, () => setZoomImage(null), 40);
  useBackHandler('community-direct-chat-user', !!activeDirectChatUser, () => setActiveDirectChatUser(null), 35);
  useBackHandler('community-inspected-msg', !!inspectedChatMsg, () => setInspectedChatMsg(null), 35);
  useBackHandler('community-selected-chat-user', !!selectedChatUser, () => setSelectedChatUser(null), 30);
  useBackHandler('community-metrics', !!selectedPostMetrics, () => setSelectedPostMetrics(null), 30);
  useBackHandler('community-likers-modal', !!likersModalPostId, () => setLikersModalPostId(null), 32);
  useBackHandler('community-comments', !!activeCommentsPostId, () => setActiveCommentsPostId(null), 25);
  useBackHandler('community-floating-chat', isChatOpen, () => setIsChatOpen(false), 20);
  useBackHandler('community-media-menu', isMediaMenuOpen, () => setIsMediaMenuOpen(false), 22);
  useBackHandler('community-view-screen', !!onBack, () => onBack?.(), 10);

  // Mensajería 1 a 1 en directo (Direct Messages)
  const [directMessages, setDirectMessages] = useState<Record<string, ChatMessage[]>>({
    'BL-4410A': [
      {
        id: 'dm-1',
        communityId: 'direct',
        senderName: 'Val Martínez',
        senderAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=400&q=80',
        senderPronouns: 'Ella',
        text: '¡Hola Alex! Qué bueno que conectemos por acá 🌈 Me encantó tu último aporte.',
        timestamp: '15:10'
      }
    ],
    'BL-6621B': [
      {
        id: 'dm-2',
        communityId: 'direct',
        senderName: 'Andrés Gil',
        senderAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
        senderPronouns: 'Él',
        text: '¡Hola! Vi que te interesan las tardes de juegos de mesa en Barquisimeto.',
        timestamp: '16:02'
      }
    ]
  });
  const [directInputMessage, setDirectInputMessage] = useState('');
  const [directAttachedPhoto, setDirectAttachedPhoto] = useState<string | null>(null);

  // Multimedia en Chat Grupal
  const [attachedPhoto, setAttachedPhoto] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingDurationSeconds, setRecordingDurationSeconds] = useState(0);
  const recordingTimerRef = useRef<any>(null);

  // Reproductor de Audio / Notas de voz
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);

  // Alertas de palabras vetadas y sustitución bububu
  const [bannedWordAlert, setBannedWordAlert] = useState<{ word: string; duration: string } | null>(null);
  const [substitutedToast, setSubstitutedToast] = useState<{ original: string; replacedWith: string } | null>(null);

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const chatPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const directPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Posición del Botón de Chat Arrastrable / Flotante
  const [chatBubblePos, setChatBubblePos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem('community_chat_bubble_pos');
      if (saved) return JSON.parse(saved);
    } catch {}
    return { x: 200, y: 75 };
  });

  const [isDraggingChat, setIsDraggingChat] = useState(false);
  const dragChatRef = useRef({
    startX: 0,
    startY: 0,
    initX: 200,
    initY: 75,
    hasMoved: false
  });

  // Ajuste inicial según el ancho del contenedor en móvil/escritorio
  useEffect(() => {
    if (mainContainerRef.current) {
      const width = mainContainerRef.current.clientWidth;
      setChatBubblePos(prev => {
        if (!localStorage.getItem('community_chat_bubble_pos')) {
          return { x: Math.max(16, width - 74), y: 80 };
        }
        return prev;
      });
    }
  }, []);

  // Handlers de arrastre táctil (Móvil)
  const handleBubbleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    dragChatRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initX: chatBubblePos.x,
      initY: chatBubblePos.y,
      hasMoved: false
    };
    setIsDraggingChat(true);
  };

  const handleBubbleTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingChat) return;
    const touch = e.touches[0];
    const dx = touch.clientX - dragChatRef.current.startX;
    const dy = touch.clientY - dragChatRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragChatRef.current.hasMoved = true;
    }
    const container = mainContainerRef.current;
    const bubbleSize = 58;
    const maxX = (container ? container.clientWidth : 380) - bubbleSize - 12;
    const maxY = (container ? container.clientHeight : 700) - bubbleSize - 16;
    const newX = Math.max(12, Math.min(maxX, dragChatRef.current.initX + dx));
    const newY = Math.max(65, Math.min(maxY, dragChatRef.current.initY + dy));
    setChatBubblePos({ x: newX, y: newY });
  };

  const handleBubbleTouchEnd = () => {
    setIsDraggingChat(false);
    if (!dragChatRef.current.hasMoved) {
      setIsChatOpen(true);
    } else {
      try {
        localStorage.setItem('community_chat_bubble_pos', JSON.stringify(chatBubblePos));
      } catch {}
    }
  };

  // Handlers de arrastre con mouse (Escritorio / Laptop)
  const handleBubbleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    dragChatRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: chatBubblePos.x,
      initY: chatBubblePos.y,
      hasMoved: false
    };
    setIsDraggingChat(true);
  };

  useEffect(() => {
    if (!isDraggingChat) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragChatRef.current.startX;
      const dy = e.clientY - dragChatRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        dragChatRef.current.hasMoved = true;
      }
      const container = mainContainerRef.current;
      const bubbleSize = 58;
      const maxX = (container ? container.clientWidth : 380) - bubbleSize - 12;
      const maxY = (container ? container.clientHeight : 700) - bubbleSize - 16;
      const newX = Math.max(12, Math.min(maxX, dragChatRef.current.initX + dx));
      const newY = Math.max(65, Math.min(maxY, dragChatRef.current.initY + dy));
      setChatBubblePos({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDraggingChat(false);
      if (!dragChatRef.current.hasMoved) {
        setIsChatOpen(true);
      } else {
        try {
          localStorage.setItem('community_chat_bubble_pos', JSON.stringify(chatBubblePos));
        } catch {}
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingChat, chatBubblePos]);

  // Favoritos / Guardados
  const [savedPosts, setSavedPosts] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('saved_community_posts');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Comentarios específicos por post
  const [postComments, setPostComments] = useState<Record<string, PostComment[]>>({
    'p-bqto-1': [
      {
        id: 'c-1',
        authorName: 'Carlos Mendoza',
        authorAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80',
        authorPin: 'BL-8190C',
        text: '¡Me anoto para el café en Nueva Segovia! Llevo mi cuaderno de bocetos ☕🎨',
        timestamp: 'Hace 2 horas'
      },
      {
        id: 'c-2',
        authorName: 'Val Martínez',
        authorAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=400&q=80',
        authorPin: 'BL-4410A',
        text: '¡Qué lindo plan! Yo puedo pasar después de las 4pm 🙌',
        timestamp: 'Hace 1 hora'
      }
    ],
    'p-bqto-2': [
      {
        id: 'c-3',
        authorName: 'Andrés Gil',
        authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
        authorPin: 'BL-6621B',
        text: '¡Qué fotaza! La luz dorada del Obelisco y el Monumento al Sol es mágica ✨',
        timestamp: 'Hace 3 horas'
      }
    ],
    'p-bqto-3': [
      {
        id: 'c-4',
        authorName: 'Alex Rivera',
        authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
        authorPin: 'BL-9842K',
        text: 'Totalmente de acuerdo, esa librería tiene un patio precioso para leer en calma 📖🌿',
        timestamp: 'Hace 45 min'
      }
    ]
  });

  const currentPosts = posts.filter(p => p.communityId === selectedCommunity.id);
  const currentPostIdsKey = currentPosts.map(p => p.id).join(',');

  // Cargar likes y comentarios reales persistidos en Supabase para los posts de esta comunidad
  useEffect(() => {
    if (!currentPostIdsKey) return;
    let cancelled = false;
    const postIds = currentPostIdsKey.split(',').filter(Boolean);
    const likeChannels = postIds.map(id => `post_like_${id}`);
    const commentChannels = postIds.map(id => `post_comment_${id}`);
    const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();

    supabase
      .from('chat_messages')
      .select('id, community_id, sender_name, sender_avatar, sender_pronouns, text, created_at')
      .in('community_id', [...likeChannels, ...commentChannels])
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;

        const likersByPost: Record<string, Set<string>> = {};
        const likerDetailsByPost: Record<string, Map<string, { name: string; avatar: string; pin: string }>> = {};
        const loadedComments: Record<string, PostComment[]> = {};

        data.forEach((row: any) => {
          const cid = String(row.community_id || '');
          if (cid.startsWith('post_like_')) {
            const pid = cid.slice('post_like_'.length);
            const likerKey = String(row.sender_pronouns || row.sender_name || row.id).toUpperCase().trim();
            if (!likersByPost[pid]) likersByPost[pid] = new Set();
            likersByPost[pid].add(likerKey);
            if (!likerDetailsByPost[pid]) likerDetailsByPost[pid] = new Map();
            if (!likerDetailsByPost[pid].has(likerKey)) {
              likerDetailsByPost[pid].set(likerKey, {
                name: row.sender_name || 'Miembro',
                avatar: row.sender_avatar || '/logo.svg',
                pin: String(row.sender_pronouns || '').toUpperCase().trim()
              });
            }
          } else if (cid.startsWith('post_comment_')) {
            const pid = cid.slice('post_comment_'.length);
            if (!loadedComments[pid]) loadedComments[pid] = [];
            const timeLabel = row.created_at
              ? new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Reciente';
            loadedComments[pid].push({
              id: row.id,
              authorName: row.sender_name || 'Miembro',
              authorAvatar: row.sender_avatar || '/logo.svg',
              authorPin: row.sender_pronouns || '',
              text: row.text || '',
              timestamp: timeLabel
            });
          }
        });

        const nextCounts: Record<string, number> = {};
        const nextLiked: Record<string, boolean> = {};
        const nextLikers: Record<string, { name: string; avatar: string; pin: string }[]> = {};
        postIds.forEach(pid => {
          const set = likersByPost[pid];
          nextCounts[pid] = set ? set.size : 0;
          nextLiked[pid] = !!(set && myPin && set.has(myPin));
          nextLikers[pid] = likerDetailsByPost[pid] ? Array.from(likerDetailsByPost[pid].values()) : [];
        });

        setPostLikeCounts(prev => ({ ...prev, ...nextCounts }));
        setLikedPosts(prev => ({ ...prev, ...nextLiked }));
        setPostLikers(prev => ({ ...prev, ...nextLikers }));
        setPostComments(prev => {
          const merged = { ...prev };
          postIds.forEach(pid => {
            if (loadedComments[pid]) {
              merged[pid] = loadedComments[pid];
            }
          });
          return merged;
        });
      });

    return () => {
      cancelled = true;
    };
  }, [currentPostIdsKey, currentUser.pin, currentUser.id]);

  // Algoritmo 75% Engagement y 25% Descubrimiento Fresco
  const algorithmicPosts = useMemo(() => {
    return build7525Feed(currentPosts);
  }, [currentPosts]);

  // Regla de Quorum: Mínimo 3 personas para abrir el chat
  const hasQuorum = selectedCommunity.activeNow >= 3;

  // Rol del usuario en la comunidad
  const myMemberRecord = selectedCommunity.members?.find(m => m.userId === currentUser.id);
  const myRole: CommunityRole =
    myMemberRecord?.role ||
    (selectedCommunity.creatorId === currentUser.id || authService.isSuperadmin(currentUser) ? 'admin' : 'participante');
  const isUserMuted = !!myMemberRecord?.isMutedUntil;

  const toggleLike = (postId: string) => {
    const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
    const currentlyLiked = !!likedPosts[postId];
    const nextLiked = !currentlyLiked;

    setLikedPosts(prev => ({ ...prev, [postId]: nextLiked }));
    setPostLikeCounts(prev => ({
      ...prev,
      [postId]: Math.max(0, (prev[postId] || 0) + (nextLiked ? 1 : -1))
    }));
    setPostLikers(prev => {
      const list = prev[postId] || [];
      if (nextLiked) {
        if (list.some(l => l.pin === myPin || l.name === currentUser.name)) return prev;
        return {
          ...prev,
          [postId]: [{ name: currentUser.name, avatar: currentUser.avatar || '/logo.svg', pin: myPin }, ...list]
        };
      }
      return {
        ...prev,
        [postId]: list.filter(l => l.pin !== myPin && l.name !== currentUser.name)
      };
    });

    if (nextLiked) {
      confetti({
        particleCount: 25,
        spread: 60,
        origin: { y: 0.7 },
        colors: ['#ec4899', '#f43f5e', '#a855f7']
      });

      // Persistir like en Supabase (id explícito requerido por chat_messages)
      const likeRowId = `plike-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      supabase
        .from('chat_messages')
        .insert({
          id: likeRowId,
          community_id: `post_like_${postId}`,
          sender_name: currentUser.name,
          sender_avatar: currentUser.avatar || '/logo.svg',
          sender_pronouns: myPin,
          text: '❤️'
        })
        .then(({ error }) => {
          if (error) console.warn('Error guardando like de post:', error.message);
        });

      const targetPost = algorithmicPosts.find(p => p.id === postId);
      if (
        targetPost?.creatorPin &&
        targetPost.creatorPin.toUpperCase().trim() !== myPin
      ) {
        pushNotificationService.sendBackgroundPush({
          targetPins: [targetPost.creatorPin],
          excludePin: currentUser.pin,
          title: 'Burbuja LGBTIQA+',
          body: `${currentUser.name} le ha dado like a tu post ❤️`,
          type: 'community_message',
          icon: '/bubble-icon-192.png',
          tag: `like-${postId}`,
          communityId: selectedCommunity.id,
          senderPin: currentUser.pin
        });
      }
    } else {
      // Quitar like en Supabase
      supabase
        .from('chat_messages')
        .delete()
        .eq('community_id', `post_like_${postId}`)
        .eq('sender_pronouns', myPin)
        .then(({ error }) => {
          if (error) console.warn('Error quitando like de post:', error.message);
        });
    }
  };

  const toggleSavePost = (postId: string) => {
    setSavedPosts(prev => {
      const next = { ...prev, [postId]: !prev[postId] };
      try {
        localStorage.setItem('saved_community_posts', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Función para sustituir palabras vetadas por "bububu" o "burbuja"
  const filterAndReplaceBannedWords = (text: string) => {
    const banned = selectedCommunity.bannedWords || [];
    if (banned.length === 0) return { sanitized: text, hadReplacements: false, wordsReplaced: [] as string[] };

    let result = text;
    const wordsReplaced: string[] = [];
    const replacements = selectedCommunity.replacementWords && selectedCommunity.replacementWords.length > 0
      ? selectedCommunity.replacementWords
      : ['bububu', 'burbuja'];

    banned.forEach(word => {
      const clean = word.trim();
      if (!clean) return;
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'gi');

      if (regex.test(result)) {
        wordsReplaced.push(clean);
        result = result.replace(regex, () => {
          const chosen = replacements[Math.floor(Math.random() * replacements.length)];
          return chosen;
        });
      }
    });

    return {
      sanitized: result,
      hadReplacements: wordsReplaced.length > 0,
      wordsReplaced
    };
  };

  const refreshReadReceipts = () => {
    if (!selectedCommunity?.id || selectedCommunity.id === 'none') return;
    supabase
      .from('chat_messages')
      .select('sender_name, sender_avatar, sender_pronouns, text, created_at')
      .eq('community_id', `comm_read_${selectedCommunity.id}`)
      .then(({ data }) => {
        if (!data) return;
        const next: Record<string, { pin: string; name: string; avatar: string; readAtMs: number }> = {};
        data.forEach((row: any) => {
          const pin = String(row.sender_pronouns || '').toUpperCase().trim();
          if (!pin) return;
          let readAtMs = row.created_at ? new Date(row.created_at).getTime() : 0;
          try {
            const parsed = JSON.parse(row.text || '{}');
            if (typeof parsed.readAtMs === 'number') readAtMs = parsed.readAtMs;
          } catch {}
          next[pin] = {
            pin,
            name: row.sender_name || pin,
            avatar: row.sender_avatar || '/logo.svg',
            readAtMs
          };
        });
        setCommReadReceipts(next);
      });
  };

  // Registrar lectura del chat grupal al abrirlo o recibir mensajes nuevos
  useEffect(() => {
    if (!isChatOpen || !selectedCommunity?.id || selectedCommunity.id === 'none') return;
    const myCleanPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
    if (!myCleanPin || myCleanPin === 'BL-INVITADO') return;

    const nowMs = Date.now();
    try {
      localStorage.setItem(`burbuja_comm_last_read_${selectedCommunity.id}`, String(nowMs));
    } catch {}
    supabase
      .from('chat_messages')
      .upsert(
        {
          id: `comm_read_${selectedCommunity.id}_${myCleanPin}`,
          community_id: `comm_read_${selectedCommunity.id}`,
          sender_name: currentUser.name,
          sender_avatar: currentUser.avatar || '/logo.svg',
          sender_pronouns: myCleanPin,
          text: JSON.stringify({ readAtMs: nowMs })
        },
        { onConflict: 'id' }
      )
      .then(() => {
        refreshReadReceipts();
      });
  }, [isChatOpen, selectedCommunity?.id, chatMessages.length, currentUser.pin, currentUser.id, currentUser.name, currentUser.avatar]);

  // Cargar y suscribir reacciones estilo WhatsApp en el chat grupal
  useEffect(() => {
    if (!isChatOpen || !selectedCommunity?.id || selectedCommunity.id === 'none') return;
    let cancelled = false;
    const reactChannelId = getReactionsChannelId(selectedCommunity.id);
    const loadReacts = () => {
      fetchChannelReactions(selectedCommunity.id).then((map) => {
        if (!cancelled) setCommReactionsByMsg(map);
      });
    };
    loadReacts();

    const rChannel = supabase
      .channel(`comm_reacts_${selectedCommunity.id}`)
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
  }, [isChatOpen, selectedCommunity?.id]);

  const handleReactToCommMsg = async (msgId: string, emoji: string) => {
    if (!selectedCommunity?.id) return;
    const myCleanPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
    const next = await toggleMessageReaction({
      chatChannelId: selectedCommunity.id,
      msgId,
      userPin: myCleanPin,
      userName: currentUser.name,
      userAvatar: currentUser.avatar,
      emoji,
      currentReactions: commReactionsByMsg
    });
    setCommReactionsByMsg(next);
  };

  // Manejo de Audio (Grabación de Nota de Voz en Chat Grupal)
  const handleStartVoiceRecording = () => {
    if (isUserMuted) return;
    setIsRecordingAudio(true);
    setRecordingDurationSeconds(0);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = setInterval(() => {
      setRecordingDurationSeconds(prev => prev + 1);
    }, 1000);
  };

  const handleCancelVoiceRecording = () => {
    setIsRecordingAudio(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    setRecordingDurationSeconds(0);
  };

  const handleSendVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    const duration = Math.max(1, recordingDurationSeconds);
    setIsRecordingAudio(false);
    setRecordingDurationSeconds(0);

    onSendMessage(
      '🎙️ Nota de voz enviada',
      false,
      {
        audioUrl: 'mock-voice-recording',
        audioDurationSeconds: duration
      }
    );
  };

  // Manejo de Fotos Instantáneas (Chat Grupal)
  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAttachDemoPhoto = () => {
    const demoPhotos = [
      'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=600&q=80'
    ];
    setAttachedPhoto(demoPhotos[Math.floor(Math.random() * demoPhotos.length)]);
  };

  // Enviar mensaje en Chat Grupal
  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUserMuted) return;
    if (!inputMessage.trim() && !attachedPhoto) return;

    const messageText = inputMessage.trim();
    const { sanitized, hadReplacements, wordsReplaced } = filterAndReplaceBannedWords(messageText);

    if (hadReplacements) {
      setSubstitutedToast({
        original: wordsReplaced.join(', '),
        replacedWith: 'bububu / burbuja'
      });
      setTimeout(() => setSubstitutedToast(null), 3500);

      if (selectedCommunity.bannedWordAction === 'mute' || selectedCommunity.bannedWordAction === 'both') {
        const duration = selectedCommunity.autoMuteDuration || 'Silenciado por 24 horas';
        onMuteMember?.(selectedCommunity.id, currentUser.id, `${duration} por usar palabra vetada: "${wordsReplaced.join(', ')}"`);
        setBannedWordAlert({ word: wordsReplaced.join(', '), duration });
        playZumpSound();
      }
    }

    onSendMessage(
      sanitized || (attachedPhoto ? '📷 Foto instantánea compartida' : ''),
      false,
      attachedPhoto ? { imageUrl: attachedPhoto } : undefined
    );

    setInputMessage('');
    setAttachedPhoto(null);
  };

  const handleSendZump = () => {
    if (isUserMuted) return;
    playZumpSound();
    onSendMessage('ha enviado un ¡Zump! ⚡', true);
  };

  // Reproducción de Notas de Voz
  const handleTogglePlayAudio = (id: string, durationSec: number = 6) => {
    if (playingAudioId === id) {
      stopVoiceNoteAudio();
      setPlayingAudioId(null);
    } else {
      setPlayingAudioId(id);
      playVoiceNoteAudio(durationSec, () => {
        setPlayingAudioId(null);
      });
    }
  };

  // Abrir Perfil al hacer clic en avatar o nombre en el chat
  const handleOpenUserProfile = (senderName: string, senderAvatar: string, senderPronouns: string) => {
    const memberRecord = selectedCommunity.members?.find(m => m.userName.toLowerCase() === senderName.toLowerCase());

    const profileTarget: Contact = {
      id: memberRecord?.userId || `user-${Date.now()}`,
      name: senderName,
      pronouns: senderPronouns || 'Elle',
      avatar: senderAvatar,
      pin: memberRecord?.userPin || '',
      referredByName: '',
      referredByPin: '',
      status: 'disponible',
      personalMessage: 'Miembro de esta comunidad 🫧',
      currentSong: '',
      allowWhatsAppBridge: false,
      stories: []
    };

    setSelectedChatUser(profileTarget);
  };

  // Abrir Chat 1 a 1 desde el modal de perfil
  const handleStartDirectChat = (target: Contact) => {
    setSelectedChatUser(null);
    setActiveDirectChatUser(target);
  };

  // Agregar contacto desde el perfil
  const handleAddUserToContacts = (target: Contact) => {
    if (onAddContact) {
      onAddContact(target);
    }
    setAddedContactPins(prev => ({ ...prev, [target.pin]: true }));
    setToastNotification(`¡${target.name} se agregó a tus contactos de Burbuja!`);
    setTimeout(() => setToastNotification(null), 3000);
  };

  // Enviar mensaje en Chat 1 a 1
  const handleSendDirectMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDirectChatUser) return;
    if (!directInputMessage.trim() && !directAttachedPhoto) return;

    const targetPin = activeDirectChatUser.pin;
    const newMsg: ChatMessage = {
      id: `dm-${Date.now()}`,
      communityId: 'direct',
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderPronouns: currentUser.pronouns,
      text: directInputMessage.trim() || (directAttachedPhoto ? '📷 Foto enviada' : ''),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      imageUrl: directAttachedPhoto || undefined
    };

    setDirectMessages(prev => ({
      ...prev,
      [targetPin]: [...(prev[targetPin] || []), newMsg]
    }));

    setDirectInputMessage('');
    setDirectAttachedPhoto(null);

    // Respuesta simulada automática del contacto para dar vida al chat 1 a 1
    setTimeout(() => {
      const replies = [
        `¡Hola ${currentUser.name.split(' ')[0]}! Qué lindo que me escribas por acá en privado 🫧 Me alegra mucho coincidir en ${selectedCommunity.name}.`,
        `¡Me encantó tu mensaje! Totalmente de acuerdo contigo, este espacio se siente súper seguro y tranquilo ✨`,
        `¡Sii! Quedamos en contacto directo por acá 💜 Cuenta conmigo para cualquier plan o conversa.`
      ];
      const botReply: ChatMessage = {
        id: `dm-reply-${Date.now()}`,
        communityId: 'direct',
        senderName: activeDirectChatUser.name,
        senderAvatar: activeDirectChatUser.avatar,
        senderPronouns: activeDirectChatUser.pronouns,
        text: replies[Math.floor(Math.random() * replies.length)],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setDirectMessages(prev => ({
        ...prev,
        [targetPin]: [...(prev[targetPin] || []), botReply]
      }));
    }, 1200);
  };

  // Comentarios en post
  const handleAddPostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentsPostId || !newCommentText.trim()) return;

    const commentText = newCommentText.trim();
    const { sanitized, hadReplacements, wordsReplaced } = filterAndReplaceBannedWords(commentText);

    if (hadReplacements) {
      setSubstitutedToast({
        original: wordsReplaced.join(', '),
        replacedWith: 'bububu / burbuja'
      });
      setTimeout(() => setSubstitutedToast(null), 3500);

      if (selectedCommunity.bannedWordAction === 'mute' || selectedCommunity.bannedWordAction === 'both') {
        const duration = selectedCommunity.autoMuteDuration || 'Silenciado por 24 horas';
        onMuteMember?.(selectedCommunity.id, currentUser.id, `${duration} por usar palabra vetada: "${wordsReplaced.join(', ')}"`);
        setBannedWordAlert({ word: wordsReplaced.join(', '), duration });
        playZumpSound();
      }
    }

    const newComment: PostComment = {
      id: `comm-${Date.now()}`,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      authorPin: currentUser.pin,
      text: sanitized,
      timestamp: 'Justo ahora'
    };

    setPostComments(prev => ({
      ...prev,
      [activeCommentsPostId]: [...(prev[activeCommentsPostId] || []), newComment]
    }));

    // Persistir comentario en Supabase (id explícito requerido por chat_messages)
    const myPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
    supabase
      .from('chat_messages')
      .insert({
        id: newComment.id,
        community_id: `post_comment_${activeCommentsPostId}`,
        sender_name: currentUser.name,
        sender_avatar: currentUser.avatar || '/logo.svg',
        sender_pronouns: myPin,
        text: sanitized
      })
      .then(({ error }) => {
        if (error) console.warn('Error guardando comentario de post:', error.message);
      });

    const commentedPost = algorithmicPosts.find(p => p.id === activeCommentsPostId);
    if (
      commentedPost?.creatorPin &&
      commentedPost.creatorPin.toUpperCase().trim() !== currentUser.pin.toUpperCase().trim()
    ) {
      pushNotificationService.sendBackgroundPush({
        targetPins: [commentedPost.creatorPin],
        excludePin: currentUser.pin,
        title: 'Burbuja LGBTIQA+',
        body: `${currentUser.name} ha comentado tu post 💬`,
        type: 'community_message',
        icon: '/bubble-icon-192.png',
        tag: `comment-${activeCommentsPostId}`,
        communityId: selectedCommunity.id,
        senderPin: currentUser.pin
      });
    }

    setNewCommentText('');
  };

  // Scroll Snap del feed vertical
  const handleScroll = () => {
    const container = feedContainerRef.current;
    if (!container) return;
    const index = Math.round(container.scrollTop / container.clientHeight);
    if (index !== activePostIndex && index >= 0 && index <= algorithmicPosts.length) {
      setActivePostIndex(index);
    }
  };

  const scrollNext = () => {
    const container = feedContainerRef.current;
    if (!container) return;
    container.scrollBy({ top: container.clientHeight, behavior: 'smooth' });
  };

  const scrollPrev = () => {
    const container = feedContainerRef.current;
    if (!container) return;
    container.scrollBy({ top: -container.clientHeight, behavior: 'smooth' });
  };

  const activeCommentPost = algorithmicPosts.find(p => p.id === activeCommentsPostId);
  const activePostCommentList = activeCommentsPostId ? (postComments[activeCommentsPostId] || []) : [];

  return (
    <div
      ref={mainContainerRef}
      className="community-view fixed inset-x-0 top-0 bottom-[64px] z-30 w-full h-[calc(100dvh-64px)] sm:relative sm:inset-auto sm:z-auto sm:max-w-md sm:mx-auto sm:h-[740px] bg-black rounded-none sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col border-0 sm:border sm:border-slate-800 animate-in fade-in duration-300"
    >
      {/* Burbuja Flotante y Arrastrable de Chat (UNA SOLA BURBUJA de jabón traslúcida) */}
      {!isChatOpen && (
        <div
          style={{
            position: 'absolute',
            left: `${chatBubblePos.x}px`,
            top: `${chatBubblePos.y}px`,
            zIndex: 40,
            touchAction: 'none'
          }}
          onTouchStart={handleBubbleTouchStart}
          onTouchMove={handleBubbleTouchMove}
          onTouchEnd={handleBubbleTouchEnd}
          onMouseDown={handleBubbleMouseDown}
          className={`cursor-grab active:cursor-grabbing select-none relative w-14 h-14 flex items-center justify-center transition-transform duration-100 ${
            isDraggingChat
              ? 'scale-115 drop-shadow-[0_10px_20px_rgba(236,72,153,0.55)]'
              : 'hover:scale-110 active:scale-95 drop-shadow-[0_8px_16px_rgba(0,0,0,0.65)] hover:drop-shadow-[0_8px_20px_rgba(236,72,153,0.45)]'
          }`}
          title="Burbuja de Chat (Toca para abrir el chat, arrastra para moverla)"
        >
          <SingleBubbleIcon className="w-14 h-14" />

          {/* Insignia de Quorum o Conteo en vivo */}
          <div
            className={`absolute -top-1 -right-1 z-20 min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center text-[10px] font-black text-white shadow-lg border border-white/40 pointer-events-none ${
              hasQuorum
                ? 'bg-emerald-600 shadow-emerald-950/60 ring-1 ring-emerald-400'
                : 'bg-amber-600 shadow-amber-950/60 ring-1 ring-amber-400'
            }`}
          >
            {hasQuorum ? selectedCommunity.activeNow : `${selectedCommunity.activeNow}/3`}
          </div>

          {hasQuorum && (
            <span className="absolute -inset-1 rounded-full border-2 border-emerald-400/50 animate-ping pointer-events-none" />
          )}
        </div>
      )}

      {/* 1. Header Flotante Superior (TikTok style) */}
      <div className="absolute top-0 inset-x-0 z-30 px-3.5 pt-3.5 pb-8 flex items-center justify-between bg-gradient-to-b from-black/90 via-black/50 to-transparent pointer-events-auto">
        {/* Volver */}
        {onBack && (
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white text-xs font-bold backdrop-blur-md border border-white/10 transition-transform active:scale-95 shadow-md"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-pink-400" />
            <span className="hidden xs:inline">Volver</span>
          </button>
        )}

        {/* Nombre de la Comunidad y Miembros - Tocar abre el perfil, miembros y ajustes */}
        <button
          type="button"
          onClick={() => onOpenManageCommunity?.()}
          className="flex items-center gap-2 min-w-0 px-3.5 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/20 text-center shadow-lg community-feed-header cursor-pointer select-none transition-transform active:scale-95"
          title="Ver perfil, miembros y ajustes de la comunidad"
        >
          {selectedCommunity.icon?.startsWith('data:') || selectedCommunity.icon?.startsWith('http') || selectedCommunity.icon?.startsWith('/') ? (
            <img src={selectedCommunity.icon} alt={selectedCommunity.name} className="w-5 h-5 rounded-md object-cover shrink-0" />
          ) : (
            <span className="text-lg shrink-0">{selectedCommunity.icon}</span>
          )}
          <div className="truncate text-left">
            <h3 
              className="font-bold text-xs !text-white keep-white truncate drop-shadow-md"
              style={{ color: '#ffffff' }}
            >
              {selectedCommunity.name}
            </h3>
            <p 
              className="text-[10px] !text-slate-200 keep-white drop-shadow font-medium"
              style={{ color: '#e2e8f0' }}
            >
              {selectedCommunity.memberCount} miembros
            </p>
          </div>
        </button>

        {/* Botón Juegos 🎮 + Chat Grupal / Quorum */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsGameRoomOpen(true)}
            className="keep-white p-2 rounded-full bg-gradient-to-tr from-pink-600 to-purple-600 hover:brightness-110 text-white backdrop-blur-md border border-white/25 transition-all active:scale-95 shadow-md cursor-pointer"
            title="Salón de Juegos de la comunidad (Ajedrez / Ludo) 🎮"
          >
            <Gamepad2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsChatOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold backdrop-blur-md transition-all active:scale-95 shadow-md border ${
              hasQuorum
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                : 'bg-amber-950/80 text-amber-300 border-amber-700/60'
            }`}
            title="Abrir Chat Grupal"
          >
            <SingleBubbleIcon className="w-4 h-4" />
            <span className="text-[11px]">{hasQuorum ? `Chat (${selectedCommunity.activeNow})` : `${selectedCommunity.activeNow}/3`}</span>
          </button>

          {/* Invitar contacto a la comunidad */}
          {onInviteContactToCommunity && (
            <button
              type="button"
              onClick={() => setIsInviteContactsOpen(true)}
              className="keep-white p-1.5 rounded-full bg-gradient-to-tr from-cyan-500 to-indigo-600 hover:brightness-110 text-white border border-white/30 backdrop-blur-md shadow-md transition-all active:scale-95 cursor-pointer"
              style={{ color: '#ffffff' }}
              title="Invitar contacto a esta comunidad (+)"
            >
              <UserPlus className="w-4 h-4" style={{ color: '#ffffff' }} />
            </button>
          )}

          {/* Gestionar Admin/Mod */}
          {onOpenManageCommunity && (
            <button
              onClick={onOpenManageCommunity}
              className="p-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-white/10 backdrop-blur-md shadow-md"
              title="Gestionar roles"
            >
              {myRole === 'admin' ? (
                <Crown className="w-4 h-4 text-amber-400" />
              ) : myRole === 'moderador' ? (
                <ShieldCheck className="w-4 h-4 text-purple-400" />
              ) : (
                <Users className="w-4 h-4 text-slate-400" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 2. Feed Vertical Formato TikTok (Scroll Snap 1 Publicación por Pantalla Completa) */}
      {algorithmicPosts.length > 0 ? (
        <div
          ref={feedContainerRef}
          onScroll={handleScroll}
          className="flex-1 w-full h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar relative"
          style={{ scrollSnapType: 'y mandatory' }}
        >
          {algorithmicPosts.map((post, idx) => {
            const isLiked = !!likedPosts[post.id];
            const isSaved = !!savedPosts[post.id];
            const currentComments = (postComments[post.id] || []).length + post.commentsCount;

            return (
              <div
                key={post.id}
                className="w-full h-full snap-start snap-always shrink-0 relative flex flex-col justify-between overflow-hidden bg-slate-950 select-none"
                style={{ scrollSnapStop: 'always' }}
              >
                {/* FONDO / CONTENIDO MULTIMEDIA */}
                <div className="absolute inset-0 z-0">
                  {post.type === 'video' && post.videoUrl ? (
                    <div
                      className="relative w-full h-full cursor-pointer"
                      onClick={() => {
                        if (post.isSensitive && !revealedSensitiveIds[post.id]) {
                          setRevealedSensitiveIds(prev => ({ ...prev, [post.id]: true }));
                          return;
                        }
                        const videoEl = videoRefs.current[post.id];
                        if (!videoEl) return;
                        if (videoEl.paused) {
                          videoEl.play().catch(() => {});
                          setPausedVideoIds(prev => ({ ...prev, [post.id]: false }));
                          if (post.musicPreviewUrl && playingPostMusicId !== post.id && postMusicAudioRef.current?.src) {
                            postMusicAudioRef.current.play().catch(() => {});
                            setPlayingPostMusicId(post.id);
                          }
                        } else {
                          videoEl.pause();
                          setPausedVideoIds(prev => ({ ...prev, [post.id]: true }));
                          if (post.musicPreviewUrl && playingPostMusicId === post.id && postMusicAudioRef.current) {
                            postMusicAudioRef.current.pause();
                            setPlayingPostMusicId(null);
                          }
                        }
                      }}
                    >
                      <video
                        ref={(el) => {
                          videoRefs.current[post.id] = el;
                        }}
                        src={post.videoUrl}
                        style={{ filter: post.filterCss || 'none' }}
                        onPlay={() => setPausedVideoIds(prev => (prev[post.id] ? { ...prev, [post.id]: false } : prev))}
                        onPause={() => setPausedVideoIds(prev => (!prev[post.id] ? { ...prev, [post.id]: true } : prev))}
                        onTimeUpdate={(e) => {
                          if (post.trimStart !== undefined && post.trimEnd !== undefined && post.trimEnd > post.trimStart) {
                            if (e.currentTarget.currentTime < post.trimStart || e.currentTarget.currentTime >= post.trimEnd) {
                              e.currentTarget.currentTime = post.trimStart;
                            }
                          }
                        }}
                        className={`w-full h-full object-cover transition-all duration-300 ${
                          post.isSensitive && !revealedSensitiveIds[post.id] ? 'blur-2xl scale-105' : ''
                        }`}
                        loop
                        autoPlay
                        muted={isMuted}
                        playsInline
                      />
                      {pausedVideoIds[post.id] && (!post.isSensitive || revealedSensitiveIds[post.id]) && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20 animate-in zoom-in-95 duration-150">
                          <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-2xl">
                            <Play className="w-8 h-8 text-white fill-white ml-1" />
                          </div>
                        </div>
                      )}
                      {post.overlayImageUrl && (!post.isSensitive || revealedSensitiveIds[post.id]) && (
                        <div className="absolute top-20 left-4 w-24 h-24 rounded-2xl overflow-hidden border-2 border-white shadow-2xl pointer-events-none z-10">
                          <img src={post.overlayImageUrl} alt="Overlay" className="w-full h-full object-cover" />
                        </div>
                      )}
                      {post.overlayText && (!post.isSensitive || revealedSensitiveIds[post.id]) && (
                        <div className="absolute top-1/2 inset-x-6 -translate-y-1/2 text-center pointer-events-none z-10">
                          <span className="inline-block px-4 py-2 rounded-2xl bg-black/60 backdrop-blur-md text-white font-extrabold text-sm shadow-xl border border-white/15">
                            {post.overlayText}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : post.type === 'image' && (post.mediaUrl || (post.mediaUrls && post.mediaUrls.length > 0)) ? (
                    (() => {
                      const slides = post.mediaUrls && post.mediaUrls.length > 0 ? post.mediaUrls : [post.mediaUrl!];
                      const activeSlide = Math.min(carouselIndices[post.id] || 0, slides.length - 1);
                      const currentImg = slides[activeSlide];
                      const isBlurred = !!post.isSensitive && !revealedSensitiveIds[post.id];

                      return (
                        <div
                          className="relative w-full h-full"
                          onTouchStart={(e) => {
                            if (slides.length > 1) carouselTouchXRef.current = e.touches[0].clientX;
                          }}
                          onTouchEnd={(e) => {
                            if (slides.length <= 1 || carouselTouchXRef.current === null) return;
                            const dx = e.changedTouches[0].clientX - carouselTouchXRef.current;
                            carouselTouchXRef.current = null;
                            if (Math.abs(dx) > 40) {
                              setCarouselIndices(prev => ({
                                ...prev,
                                [post.id]: dx < 0
                                  ? Math.min(slides.length - 1, activeSlide + 1)
                                  : Math.max(0, activeSlide - 1)
                              }));
                            }
                          }}
                        >
                          <img
                            src={currentImg}
                            alt={post.title || 'Publicación'}
                            className={`w-full h-full object-cover transition-all duration-300 ${
                              isBlurred ? 'blur-2xl scale-105' : 'cursor-pointer'
                            }`}
                            onClick={() => {
                              if (isBlurred) {
                                setRevealedSensitiveIds(prev => ({ ...prev, [post.id]: true }));
                              } else if (post.musicPreviewUrl) {
                                togglePostMusic(post);
                              } else {
                                setZoomImage(currentImg);
                              }
                            }}
                          />
                          {musicTapFeedback?.postId === post.id && !isBlurred && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20 animate-in zoom-in-95 duration-150">
                              <div className="px-4 py-2.5 rounded-full bg-black/60 backdrop-blur-md border border-white/25 flex items-center gap-2 text-white text-xs font-black shadow-2xl">
                                {musicTapFeedback.playing ? (
                                  <>
                                    <Volume2 className="w-4 h-4 text-pink-400" />
                                    <span>Música reproduciendo</span>
                                  </>
                                ) : (
                                  <>
                                    <Pause className="w-4 h-4 text-white" />
                                    <span>Música en pausa</span>
                                  </>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Controles e indicadores de Carrusel (si hay más de 1 foto) */}
                          {slides.length > 1 && !isBlurred && (
                            <>
                              <div className="absolute top-16 left-4 z-20 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-black text-white">
                                📷 {activeSlide + 1} / {slides.length}
                              </div>
                              <div className="absolute bottom-24 inset-x-0 z-20 flex items-center justify-center gap-1.5 pointer-events-auto">
                                {slides.map((_, sIdx) => (
                                  <button
                                    key={sIdx}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCarouselIndices(prev => ({ ...prev, [post.id]: sIdx }));
                                    }}
                                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                      sIdx === activeSlide ? 'w-5 bg-pink-400' : 'w-1.5 bg-white/50'
                                    }`}
                                  />
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()
                  ) : post.type === 'audio' && post.audioUrl ? (
                    /* Tarjeta de Audio con Reproductor y Badge de Distorsión */
                    <div
                      className="w-full h-full flex flex-col items-center justify-center p-8 text-center"
                      style={{ background: post.postBg || 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' }}
                    >
                      <div className="w-24 h-24 rounded-full bg-white/15 backdrop-blur-xl border-2 border-white/30 flex items-center justify-center mb-4 shadow-2xl">
                        <Mic className="w-11 h-11 text-white drop-shadow" />
                      </div>
                      {post.audioEffect && post.audioEffect !== 'normal' && (
                        <span className="mb-3 px-3 py-1 rounded-full bg-black/40 border border-white/20 text-[11px] font-bold text-white backdrop-blur-md">
                          {VOICE_EFFECT_OPTIONS.find(v => v.id === post.audioEffect)?.emoji}{' '}
                          Voz {VOICE_EFFECT_OPTIONS.find(v => v.id === post.audioEffect)?.label}
                        </span>
                      )}
                      <p className="text-sm font-bold text-white max-w-xs mb-4 drop-shadow">
                        {post.content}
                      </p>
                      <div className="w-full max-w-xs p-2.5 rounded-2xl bg-black/40 backdrop-blur-md border border-white/15">
                        <audio src={post.audioUrl} controls className="w-full h-10" />
                      </div>
                    </div>
                  ) : post.type === 'poll' && post.pollOptions ? (
                    /* Tarjeta de Encuesta Interactiva */
                    <div
                      className="w-full h-full flex flex-col items-center justify-center p-7 text-center"
                      style={{ background: post.postBg || 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' }}
                    >
                      <div className="w-full max-w-xs p-5 rounded-3xl bg-black/45 backdrop-blur-xl border border-white/20 shadow-2xl space-y-3.5 text-left">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-pink-500/30 border border-pink-400/40 text-[10px] font-black text-pink-200 uppercase">
                          <BarChart2 className="w-3 h-3" /> Encuesta
                        </span>
                        <h3 className="text-base font-black text-white leading-snug">
                          {post.pollQuestion || post.title || post.content}
                        </h3>
                        <div className="space-y-2">
                          {(() => {
                            const selectedOptId = votedPolls[post.id];
                            const totalVotes = post.pollOptions.reduce((sum, o) => sum + o.votes + (selectedOptId === o.id ? 1 : 0), 0);
                            return post.pollOptions.map((opt) => {
                              const optVotes = opt.votes + (selectedOptId === opt.id ? 1 : 0);
                              const pct = totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : 0;
                              const isChosen = selectedOptId === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setVotedPolls(prev => ({ ...prev, [post.id]: opt.id }));
                                  }}
                                  className={`relative w-full overflow-hidden px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                    isChosen
                                      ? 'border-pink-400 bg-pink-600/30 text-white'
                                      : 'border-white/20 bg-white/10 hover:bg-white/20 text-white'
                                  }`}
                                >
                                  {selectedOptId && (
                                    <div
                                      className="absolute inset-y-0 left-0 bg-pink-500/35 transition-all duration-500"
                                      style={{ width: `${pct}%` }}
                                    />
                                  )}
                                  <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-bold">
                                    <span>{opt.text}</span>
                                    {selectedOptId && <span className="font-mono text-[11px]">{pct}%</span>}
                                  </div>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Tarjeta de Texto Personalizable con Marco Burbuja */
                    <div
                      className={`w-full h-full flex flex-col items-center justify-center p-6 text-center ${
                        post.postBg && post.postBg.startsWith('from-') ? `bg-gradient-to-br ${post.postBg}` : ''
                      }`}
                      style={
                        post.postBg && !post.postBg.startsWith('from-')
                          ? { background: post.postBg }
                          : !post.postBg
                          ? { background: 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' }
                          : undefined
                      }
                    >
                      <TextBubbleFrame isShortText={(post.content || '').length <= 85} frame={post.textFrame || 'bubble'}>
                        {post.title && (
                          <h3 className="text-base font-black leading-snug drop-shadow-md mb-2" style={{ color: post.textColor || '#ffffff' }}>
                            {post.title}
                          </h3>
                        )}
                        <p
                          className={`text-lg leading-relaxed drop-shadow-md whitespace-pre-wrap ${post.textFont || 'font-extrabold'}`}
                          style={{ color: post.textColor || '#ffffff' }}
                        >
                          {post.content}
                        </p>
                      </TextBubbleFrame>
                    </div>
                  )}

                  {/* Overlay de Publicación Oculta Automáticamente bajo Evaluación (Baneo / Reporte) */}
                  {post.isHiddenUnderReview && (
                    <div className="absolute inset-0 z-25 bg-slate-950/96 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center space-y-3">
                      <div className="w-14 h-14 rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center">
                        <Flag className="w-7 h-7 text-rose-400" />
                      </div>
                      <h4 className="text-base font-black keep-white" style={{ color: '#ffffff' }}>
                        Publicación oculta bajo evaluación
                      </h4>
                      <p className="text-xs max-w-xs leading-relaxed" style={{ color: '#cbd5e1' }}>
                        Esta publicación fue reportada y se ocultó automáticamente mientras moderación evalúa si cumple las normas de Burbuja (sin pornografía ni contenido explícito).
                      </p>
                      {post.hiddenReason && (
                        <span className="px-3 py-1 rounded-full bg-rose-950/80 border border-rose-500/40 text-[11px] font-bold text-rose-300">
                          Motivo: {post.hiddenReason}
                        </span>
                      )}
                      {(authService.isSuperadmin(currentUser) || myRole === 'admin' || myRole === 'moderador') && (
                        <div className="flex items-center gap-2 pt-2 pointer-events-auto">
                          {onRestoreFlaggedPost && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRestoreFlaggedPost(post.id, selectedCommunity.id);
                                setToastNotification('Publicación restaurada ✅');
                                setTimeout(() => setToastNotification(null), 2500);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold keep-white cursor-pointer"
                              style={{ color: '#ffffff' }}
                            >
                              Restaurar
                            </button>
                          )}
                          {onDeletePost && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeletePost(post.id, selectedCommunity.id);
                                setToastNotification('Publicación eliminada definitivamente 🗑️');
                                setTimeout(() => setToastNotification(null), 2500);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold keep-white cursor-pointer"
                              style={{ color: '#ffffff' }}
                            >
                              Eliminar
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Overlay de Contenido Sensible */}
                  {!post.isHiddenUnderReview && post.isSensitive && !revealedSensitiveIds[post.id] && (post.type === 'image' || post.type === 'video') && (
                    <div
                      onClick={() => setRevealedSensitiveIds(prev => ({ ...prev, [post.id]: true }))}
                      className="absolute inset-0 z-15 bg-black/55 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-400/50 flex items-center justify-center mb-3">
                        <EyeOff className="w-6 h-6 text-amber-300" />
                      </div>
                      <p className="text-sm font-black text-white">Contenido sensible</p>
                      <p className="text-xs text-slate-300 mt-1 mb-4 max-w-xs">
                        El autor marcó este contenido como sensible. Toca el botón para verlo.
                      </p>
                      <span className="px-4 py-2 rounded-full bg-white/15 border border-white/30 text-white text-xs font-bold flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" /> Tocar para ver
                      </span>
                    </div>
                  )}

                  {/* Gradiente de Oscurecimiento para Contraste de Texto */}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/85 pointer-events-none" />
                </div>

                {/* COLUMNA DERECHA DE ACCIONES VERTICALES (TikTok / Reels Style) */}
                <div className="absolute right-3.5 bottom-20 z-20 flex flex-col items-center gap-3.5 pointer-events-auto">
                  {/* Avatar del Creador */}
                  <div 
                    onClick={() => handleOpenUserProfile(post.creatorName, post.creatorAvatar, 'Elle')}
                    className="relative cursor-pointer group"
                    title={`Ver perfil de ${post.creatorName}`}
                  >
                    <img
                      src={post.creatorAvatar}
                      alt={post.creatorName}
                      className="w-10 h-10 rounded-full object-cover border-2 border-pink-500 shadow-lg group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border border-slate-950 flex items-center justify-center text-[9px] text-white">
                      ✓
                    </div>
                  </div>

                  {/* 1. Botón de Like (tocar = dar like, mantener presionado = ver quién dio like) */}
                  <div className="flex flex-col items-center gap-0.5 text-white select-none">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        likeLongPressFiredRef.current = false;
                        if (likeLongPressTimerRef.current) clearTimeout(likeLongPressTimerRef.current);
                        likeLongPressTimerRef.current = setTimeout(() => {
                          likeLongPressFiredRef.current = true;
                          if (typeof navigator !== 'undefined' && navigator.vibrate) {
                            navigator.vibrate(25);
                          }
                          setLikersModalPostId(post.id);
                        }, 400);
                      }}
                      onPointerUp={() => {
                        if (likeLongPressTimerRef.current) clearTimeout(likeLongPressTimerRef.current);
                      }}
                      onPointerLeave={() => {
                        if (likeLongPressTimerRef.current) clearTimeout(likeLongPressTimerRef.current);
                      }}
                      onPointerCancel={() => {
                        if (likeLongPressTimerRef.current) clearTimeout(likeLongPressTimerRef.current);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLikersModalPostId(post.id);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (likeLongPressFiredRef.current) {
                          likeLongPressFiredRef.current = false;
                          return;
                        }
                        toggleLike(post.id);
                      }}
                      className={`p-2.5 rounded-full ${isLiked ? 'bg-pink-600/90' : 'bg-black/50 hover:bg-black/70'} backdrop-blur-md shadow-md active:scale-125 transition-transform cursor-pointer`}
                      title="Toca para dar like • Mantén presionado para ver quién dio like"
                    >
                      <Heart className={`w-5 h-5 ${isLiked ? 'fill-white text-white' : 'text-white'}`} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLikersModalPostId(post.id);
                      }}
                      className="text-[11px] font-bold drop-shadow px-1.5 py-0.5 rounded-full hover:bg-black/40 cursor-pointer"
                      title="Ver quién le dio like"
                    >
                      {post.likes + (postLikeCounts[post.id] || 0)}
                    </button>
                  </div>

                  {/* 2. Botón de Comentarios */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveCommentsPostId(post.id);
                    }}
                    className="flex flex-col items-center gap-0.5 text-white active:scale-125 transition-transform"
                  >
                    <div className="p-2.5 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md shadow-md">
                      <MessageCircle className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-[11px] font-bold drop-shadow">
                      {currentComments}
                    </span>
                  </button>

                  {/* 3. Botón de Favorito / Guardar */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSavePost(post.id);
                    }}
                    className="flex flex-col items-center gap-0.5 text-white active:scale-125 transition-transform"
                    title={isSaved ? 'Guardado en Favoritos' : 'Guardar en Favoritos'}
                  >
                    <div className={`p-2.5 rounded-full ${isSaved ? 'bg-amber-500/90' : 'bg-black/50 hover:bg-black/70'} backdrop-blur-md shadow-md`}>
                      <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-white text-white' : 'text-white'}`} />
                    </div>
                    <span className="text-[10px] font-bold drop-shadow">
                      {isSaved ? 'Guardado' : 'Favorito'}
                    </span>
                  </button>

                  {/* 3.5 Botón de Compartir en mi Historia (24h) — oculto en comunidades +18 o si el autor lo desactivó */}
                  {onSharePostToStory &&
                    !isAdult18Community &&
                    !post.isHiddenUnderReview &&
                    (isPostShareable(post) ||
                      (post.creatorPin || '').toUpperCase().trim() === (currentUser.pin || '').toUpperCase().trim()) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSharePostToStory(post, selectedCommunity);
                        setToastNotification('¡Compartido en tu Historia (24h) con enlace a esta comunidad! 🫧');
                        setTimeout(() => setToastNotification(null), 3200);
                      }}
                      className="flex flex-col items-center gap-0.5 text-white active:scale-125 transition-transform cursor-pointer"
                      title="Compartir en mi Historia (24h)"
                    >
                      <div className="p-2.5 rounded-full bg-black/50 hover:bg-pink-600/80 backdrop-blur-md shadow-md transition-colors">
                        <Share2 className="w-5 h-5 text-white" />
                      </div>
                      <span className="text-[10px] font-bold drop-shadow">Historia</span>
                    </button>
                  )}

                  {/* 4. Botón de Sonido (si es video o tiene música) */}
                  {(post.type === 'video' || post.musicPreviewUrl) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (post.musicPreviewUrl) {
                          togglePostMusic(post);
                        } else {
                          setIsMuted(!isMuted);
                        }
                      }}
                      className="p-2.5 rounded-full bg-black/50 hover:bg-black/70 text-white backdrop-blur-md shadow-md active:scale-95 transition-transform cursor-pointer"
                      title="Sonido / Música"
                    >
                      {post.musicPreviewUrl ? (
                        playingPostMusicId === post.id ? (
                          <Volume2 className="w-5 h-5 text-pink-400 animate-pulse" />
                        ) : (
                          <VolumeX className="w-5 h-5 text-slate-300" />
                        )
                      ) : isMuted ? (
                        <VolumeX className="w-5 h-5 text-slate-300" />
                      ) : (
                        <Volume2 className="w-5 h-5 text-pink-400" />
                      )}
                    </button>
                  )}

                  {/* 5. TRES PUNTICOS (...): Métricas del creador y opciones avanzadas */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPostMetrics(post);
                    }}
                    className="p-2.5 rounded-full bg-black/50 hover:bg-black/70 text-white backdrop-blur-md shadow-md active:scale-95 transition-transform"
                    title="Métricas de la publicación y opciones"
                  >
                    <MoreVertical className="w-5 h-5 text-white" />
                  </button>

                  {/* Disco de música giratorio (si tiene pista) */}
                  {post.musicTrack && (
                    <div className="w-9 h-9 rounded-full bg-slate-900 border-2 border-slate-700 flex items-center justify-center shadow-lg animate-spin" style={{ animationDuration: '4s' }}>
                      <Music className="w-3.5 h-3.5 text-cyan-400" />
                    </div>
                  )}
                </div>

                {/* OVERLAY INFERIOR: USUARIO, TÍTULO, DESCRIPCIÓN Y AUDIO (Limpio, sin tags algorítmicos públicos) */}
                <div className="absolute bottom-4 left-4 right-18 z-20 text-white space-y-1.5 pointer-events-auto">
                  {/* Aviso sutil cuando faltan 3 días o menos para que desaparezca la publicación (TTL 7 días) */}
                  {(() => {
                    const exp = getPostExpiryInfo(post.createdAt);
                    if (!exp || !exp.showWarning) return null;
                    return (
                      <div
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold backdrop-blur-md border shadow-sm keep-white ${
                          exp.isUrgent
                            ? 'bg-rose-600/80 border-rose-300/60 text-white animate-pulse'
                            : 'bg-amber-500/75 border-amber-200/60 text-white'
                        }`}
                      >
                        <span>{exp.shortLabel}</span>
                      </div>
                    );
                  })()}

                  {/* Nombre y Apellido del autor + PIN (Tocar para ver perfil) */}
                  <div 
                    onClick={() => handleOpenUserProfile(post.creatorName, post.creatorAvatar, 'Elle')}
                    className="flex items-center gap-2 cursor-pointer group w-fit"
                  >
                    <span className="font-bold text-sm drop-shadow-md group-hover:text-pink-300 transition-colors">
                      {post.creatorName}
                    </span>
                    <span className="text-[10px] font-mono text-pink-300 bg-pink-950/70 border border-pink-800/40 px-1.5 py-0.2 rounded">
                      {post.creatorPin}
                    </span>
                  </div>

                  {/* Título (si no es tipo texto puro) */}
                  {post.type !== 'text' && post.title && (
                    <h4 className="font-bold text-xs leading-snug drop-shadow-md">
                      {post.title}
                    </h4>
                  )}

                  {/* Contenido / Caption */}
                  {post.type !== 'text' && post.content && (
                    <p className="text-xs text-slate-200 line-clamp-2 leading-relaxed drop-shadow-md">
                      {post.content}
                    </p>
                  )}

                  {/* Tags */}
                  {post.tags && post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 text-[11px] font-semibold text-pink-400 drop-shadow">
                      {post.tags.map(t => (
                        <span key={t}>#{t}</span>
                      ))}
                    </div>
                  )}

                  {/* Music Ticker */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-medium drop-shadow pt-0.5">
                    <Music className="w-3.5 h-3.5 text-pink-400 animate-pulse shrink-0" />
                    <span className="truncate">{post.musicTrack || 'Audio original de la comunidad'}</span>
                  </div>
                </div>

                {/* Indicador de posición (ej: 1 de 3) */}
                <div className="absolute top-16 right-4 z-20 text-[10px] font-bold text-white/80 bg-black/40 px-2 py-0.5 rounded-full backdrop-blur-sm">
                  {idx + 1} / {algorithmicPosts.length}
                </div>
              </div>
            );
          })}

          {/* PANTALLA FINAL: HAS LLEGADO AL FINAL */}
          <div
            className="w-full h-full snap-start snap-always shrink-0 relative flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-slate-950 via-slate-900 to-black select-none"
            style={{ scrollSnapStop: 'always' }}
          >
            <div className="w-16 h-16 rounded-3xl bg-pink-950/60 border border-pink-700/60 flex items-center justify-center mb-4 shadow-xl">
              <CheckCircle2 className="w-8 h-8 text-pink-400" />
            </div>

            <h3 className="text-lg font-extrabold text-white mb-2">
              Has llegado al final de las publicaciones
            </h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed mb-6">
              Has visto todo el contenido disponible en <strong>{selectedCommunity.name}</strong> por ahora. ¡Vuelve más tarde o comparte una nueva publicación!
            </p>

            <div className="w-full max-w-xs space-y-2.5">
              <button
                onClick={() => {
                  if (feedContainerRef.current) {
                    feedContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                className="w-full py-2.5 rounded-2xl bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <ChevronUp className="w-4 h-4" />
                <span>Volver al inicio</span>
              </button>

              <button
                onClick={() => setIsChatOpen(true)}
                className="w-full py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 font-bold text-xs transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-emerald-400" />
                <span>Ir al Chat Grupal ({selectedCommunity.activeNow})</span>
              </button>

              {onBack && (
                <button
                  onClick={onBack}
                  className="w-full py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-white border border-slate-800 font-semibold text-xs transition-all"
                >
                  Volver a Mis Comunidades
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400 space-y-4">
          <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-pink-500/20 via-purple-500/20 to-cyan-500/20 border border-white/15 flex items-center justify-center shadow-2xl">
            <SingleBubbleIcon className="w-12 h-12" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">Aún no hay publicaciones aquí</p>
            <p className="text-xs text-slate-400 max-w-xs">
              Sé la primera persona en subir una foto, video, audio con distorsión o texto en <strong>{selectedCommunity.name}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsMediaMenuOpen(true)}
            className="px-5 py-2.5 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-black shadow-lg active:scale-95 transition-transform flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear primera publicación</span>
          </button>
        </div>
      )}

      {/* BOTÓN FLOTANTE BURBUJITA CON "+" PARA SUBIR MEDIOS (Speed Dial de Burbujas Azulito Claro) */}
      {!isChatOpen && (
        <div className="absolute bottom-5 right-3.5 z-40 flex flex-col items-end gap-2.5 pointer-events-auto">
          {isMediaMenuOpen && (
            <div className="flex flex-col items-end gap-2.5 mb-1 animate-in fade-in slide-in-from-bottom-4 duration-200">
              {[
                { mode: 'image' as PostType, label: 'Foto', icon: <ImageIcon className="w-5 h-5" style={{ color: '#0c4a6e' }} /> },
                { mode: 'video' as PostType, label: 'Video', icon: <Video className="w-5 h-5" style={{ color: '#0c4a6e' }} /> },
                { mode: 'audio' as PostType, label: 'Audio', icon: <Mic className="w-5 h-5" style={{ color: '#0c4a6e' }} /> },
                { mode: 'text' as PostType, label: 'Texto', icon: <Type className="w-5 h-5" style={{ color: '#0c4a6e' }} /> },
                { mode: 'poll' as PostType, label: 'Encuesta', icon: <BarChart2 className="w-5 h-5" style={{ color: '#0c4a6e' }} /> }
              ].map((item) => (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => {
                    setIsMediaMenuOpen(false);
                    setStudioInitialMode(item.mode);
                    setIsStudioOpen(true);
                  }}
                  className="flex items-center gap-2.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <span
                    className="px-3 py-1 rounded-full border border-sky-300 text-xs font-extrabold shadow-lg backdrop-blur-md"
                    style={{
                      background: 'linear-gradient(135deg, rgba(224,242,254,0.96) 0%, rgba(186,230,253,0.96) 100%)',
                      color: '#0c4a6e'
                    }}
                  >
                    {item.label}
                  </span>
                  <div
                    className="relative w-12 h-12 rounded-full flex items-center justify-center border-2 border-sky-200 shadow-[0_6px_16px_rgba(56,189,248,0.45)]"
                    style={{
                      background: 'radial-gradient(circle at 30% 25%, #ffffff 0%, #e0f2fe 35%, #7dd3fc 85%, #38bdf8 100%)'
                    }}
                  >
                    <div className="absolute top-1.5 left-2.5 w-3.5 h-1.5 rounded-full bg-white/80 -rotate-30 pointer-events-none" />
                    <div className="relative z-10">{item.icon}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Burbujita Principal Azulito Claro con + */}
          <button
            type="button"
            onClick={() => setIsMediaMenuOpen(prev => !prev)}
            className={`relative w-14 h-14 rounded-full flex items-center justify-center border-2 border-sky-200 transition-transform duration-200 cursor-pointer active:scale-90 shadow-[0_8px_22px_rgba(56,189,248,0.55)] ${
              isMediaMenuOpen ? 'rotate-45 scale-105' : 'hover:scale-105'
            }`}
            style={{
              background: 'radial-gradient(circle at 30% 25%, #ffffff 0%, #e0f2fe 35%, #7dd3fc 80%, #38bdf8 100%)'
            }}
            title="Subir foto, video, audio o texto"
          >
            <div className="absolute top-2 left-3 w-4 h-1.5 rounded-full bg-white/85 -rotate-30 pointer-events-none" />
            <Plus className="w-7 h-7 relative z-10 stroke-[2.8]" style={{ color: '#0c4a6e' }} />
          </button>
        </div>
      )}

      {/* Flechas de Navegación Vertical Rápida (para escritorio) */}
      {algorithmicPosts.length > 1 && (
        <div className="absolute right-2 top-1/2 -translate-y-1/2 z-25 flex flex-col gap-1.5 hidden md:flex pointer-events-auto">
          <button
            onClick={scrollPrev}
            disabled={activePostIndex === 0}
            className="p-2 rounded-full bg-black/60 hover:bg-black/90 text-white disabled:opacity-20 backdrop-blur-md border border-white/10 transition-transform active:scale-90"
            title="Publicación anterior"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            onClick={scrollNext}
            disabled={activePostIndex >= algorithmicPosts.length}
            className="p-2 rounded-full bg-black/60 hover:bg-black/90 text-white disabled:opacity-20 backdrop-blur-md border border-white/10 transition-transform active:scale-90"
            title="Siguiente publicación"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. Panel de Comentarios de la Publicación (Siempre por encima de la barra inferior) */}
      {activeCommentsPostId && activeCommentPost && (
        <div className="fixed top-0 bottom-[74px] sm:bottom-0 right-0 z-[95] w-full max-w-md bg-white dark:bg-slate-950/98 backdrop-blur-2xl border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300">
          {/* Header de Comentarios */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900/90 shrink-0">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-pink-500" />
                <span>Comentarios</span>
                <span className="keep-white text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-pink-600 text-white">
                  {activePostCommentList.length + activeCommentPost.commentsCount}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-xs mt-0.5">
                Publicación de {activeCommentPost.creatorName}
              </p>
            </div>

            <button
              onClick={() => setActiveCommentsPostId(null)}
              className="p-2 text-slate-400 hover:text-white rounded-full bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Lista de Comentarios */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {activePostCommentList.map((comm) => (
              <div key={comm.id} className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800/80">
                <img
                  src={comm.authorAvatar}
                  alt={comm.authorName}
                  onClick={() => handleOpenUserProfile(comm.authorName, comm.authorAvatar, 'Elle')}
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-300 dark:border-slate-700 cursor-pointer hover:ring-2 hover:ring-pink-500"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div 
                      onClick={() => handleOpenUserProfile(comm.authorName, comm.authorAvatar, 'Elle')}
                      className="flex items-center gap-1.5 truncate cursor-pointer"
                    >
                      <span className="font-bold text-xs text-slate-900 dark:text-white truncate hover:underline">{comm.authorName}</span>
                      <span className="text-[9px] font-mono text-pink-700 dark:text-pink-300 bg-pink-100 dark:bg-pink-950/60 px-1.5 py-0.5 rounded">
                        {comm.authorPin}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">{comm.timestamp}</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {comm.text}
                  </p>
                </div>
              </div>
            ))}

            {activePostCommentList.length === 0 && (
              <div className="py-12 text-center text-slate-500 space-y-2">
                <MessageCircle className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs">Aún no hay comentarios en esta publicación.</p>
                <p className="text-[11px] text-slate-400">¡Sé la primera persona en opinar!</p>
              </div>
            )}
          </div>

          {/* Formulario para agregar comentario */}
          <form onSubmit={handleAddPostComment} className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Escribe un comentario..."
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-pink-500 rounded-2xl py-2.5 px-4 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newCommentText.trim()}
                className="keep-white p-2.5 rounded-2xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white transition-colors shrink-0 cursor-pointer shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4. Panel de Chat Grupal Desplegable (Con Audio, Foto Instantánea y Perfiles al Clic) */}
      {isChatOpen && (
        <div className="fixed top-0 bottom-[74px] sm:bottom-0 right-0 z-[95] w-full max-w-md bg-slate-950/98 backdrop-blur-2xl border-l border-slate-800 shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300">
          {/* Chat Top Bar */}
          <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
            <div className="flex items-center gap-2.5">
              {selectedCommunity.icon?.startsWith('data:') || selectedCommunity.icon?.startsWith('http') || selectedCommunity.icon?.startsWith('/') ? (
                <img src={selectedCommunity.icon} alt={selectedCommunity.name} className="w-8 h-8 rounded-xl object-cover shrink-0 border border-slate-700" />
              ) : (
                <span className="text-2xl">{selectedCommunity.icon}</span>
              )}
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                  {selectedCommunity.name}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedCommunity.activeNow} personas activas • Quorum mínimo: 3
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsGameRoomOpen(true)}
                className="keep-white p-2 rounded-full bg-gradient-to-tr from-pink-600 to-purple-600 hover:brightness-110 text-white border border-white/25 shadow-md transition-transform active:scale-95 cursor-pointer"
                title="Abrir Salón de Juegos de la comunidad 🎮"
              >
                <Gamepad2 className="w-4 h-4" />
              </button>

              {hasQuorum && !isUserMuted && (
                <button
                  onClick={handleSendZump}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md transition-transform active:scale-90"
                  title="Guiño al Zumbido de Windows Live Messenger"
                >
                  <Zap className="w-3.5 h-3.5 fill-slate-950" />
                  <span>¡Zump!</span>
                </button>
              )}

              <button
                onClick={() => setIsChatOpen(false)}
                className="p-2 text-slate-400 hover:text-white rounded-full bg-slate-800 hover:bg-slate-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Chat Content: Quorum Gate vs Messages */}
          {!hasQuorum ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-20 h-20 rounded-3xl bg-amber-950/40 border border-amber-800/50 flex items-center justify-center shadow-inner">
                <Users className="w-10 h-10 text-amber-400 animate-pulse" />
              </div>

              <div>
                <h4 className="text-lg font-bold text-white mb-1">
                  Invita a más personas para empezar
                </h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                  Para garantizar conversaciones vivas y seguras, el chat de <strong>{selectedCommunity.name}</strong> requiere al menos <strong>3 personas conectadas</strong> para habilitarse.
                </p>
              </div>

              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono text-amber-300">
                <span>Conectados actualmente:</span>
                <strong className="text-white">{selectedCommunity.activeNow} / 3</strong>
              </div>

              <button
                onClick={onOpenSharePIN}
                className="w-full max-w-xs flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs shadow-lg transition-transform active:scale-95"
              >
                <span>Invitar Contactos con mi PIN</span>
              </button>
            </div>
          ) : (
            <>
              {/* Lista de Mensajes del Chat */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                <div className="text-center py-1">
                  <span className="text-[10px] text-slate-500 bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
                    💡 Toca la foto o nombre de un miembro para ver su perfil o escribirle en privado
                  </span>
                </div>

                {chatMessages.map((msg) => {
                  if (msg.isZump) {
                    return (
                      <div
                        key={msg.id}
                        className="flex items-center justify-center gap-2 py-2 px-3 my-2 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold animate-pulse text-center"
                      >
                        <Zap className="w-4 h-4 text-amber-400 fill-amber-400" />
                        <span>{msg.senderName} {msg.text}</span>
                      </div>
                    );
                  }

                  const isMe = msg.senderName === currentUser.name;
                  const parsedGameInvite = parseGameInvite(msg.text);
                  if (parsedGameInvite) {
                    const effectiveInvite = {
                      ...parsedGameInvite,
                      status: gameInviteOverrides[msg.id] || parsedGameInvite.status
                    };
                    return (
                      <div
                        key={msg.id}
                        className={`flex items-start gap-2.5 ${isMe ? 'flex-row-reverse' : ''}`}
                      >
                        <img
                          src={msg.senderAvatar}
                          alt={msg.senderName}
                          className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-700"
                        />
                        <GameInviteBubbleCard
                          invite={effectiveInvite}
                          isMe={isMe}
                          timestamp={msg.timestamp}
                          onRespond={(nextStatus) => {
                            setGameInviteOverrides((prev) => ({ ...prev, [msg.id]: nextStatus }));
                            const updatedText = encodeGameInvite({ ...effectiveInvite, status: nextStatus });
                            supabase
                              .from('chat_messages')
                              .update({ text: updatedText })
                              .eq('id', msg.id)
                              .then(() => {});
                          }}
                          onEnterGame={(gameId) => {
                            setSelectedGameType(gameId);
                            setIsGameRoomOpen(true);
                          }}
                        />
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-2.5 ${isMe ? 'flex-row-reverse' : ''}`}
                    >
                      {/* Avatar interactivo: clic abre perfil */}
                      <img
                        src={msg.senderAvatar}
                        alt={msg.senderName}
                        onClick={() => handleOpenUserProfile(msg.senderName, msg.senderAvatar, msg.senderPronouns)}
                        className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-700 cursor-pointer hover:ring-2 hover:ring-pink-500 transition-all active:scale-90"
                        title={`Ver perfil de ${msg.senderName}`}
                      />

                      <div className={`max-w-[80%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                        {/* Nombre interactivo: clic abre perfil */}
                        <div 
                          onClick={() => handleOpenUserProfile(msg.senderName, msg.senderAvatar, msg.senderPronouns)}
                          className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5 cursor-pointer hover:text-pink-300"
                        >
                          <span className="font-semibold text-slate-300 hover:underline">{msg.senderName}</span>
                          <span>({msg.senderPronouns})</span>
                          <span>• {msg.timestamp}</span>
                        </div>

                        {/* Mensaje de texto o contenido multimedia (tocar abre Info: Entregado / Leído por) */}
                        <div
                          onClick={() => {
                            refreshReadReceipts();
                            setInspectedChatMsg(msg);
                          }}
                          title="Toca para ver a quién le llegó y quién lo leyó"
                          className={`p-3 rounded-2xl text-xs leading-relaxed space-y-2 cursor-pointer active:scale-[0.99] transition-transform ${
                            isMe
                              ? 'bg-pink-600 text-white rounded-tr-none'
                              : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                          }`}
                        >
                          {/* 1. Foto Instantánea Adjunta */}
                          {msg.imageUrl && (
                            <div className="rounded-xl overflow-hidden border border-white/10 max-w-xs shadow">
                              <img
                                src={msg.imageUrl}
                                alt="Foto compartida"
                                className="w-full h-auto max-h-48 object-cover cursor-pointer hover:opacity-90 transition-opacity"
                                onClick={() => setZoomImage(msg.imageUrl || null)}
                              />
                            </div>
                          )}

                          {/* 2. Nota de Voz Instantánea */}
                          {msg.audioUrl && (
                            <div className="flex items-center gap-2.5 p-2 rounded-xl bg-black/30 border border-white/10 min-w-[210px]">
                              <button
                                type="button"
                                onClick={() => handleTogglePlayAudio(msg.id, msg.audioDurationSeconds || 6)}
                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
                                  playingAudioId === msg.id ? 'bg-amber-400 text-slate-950 shadow-lg' : 'bg-pink-500 text-white'
                                }`}
                              >
                                {playingAudioId === msg.id ? (
                                  <Pause className="w-4 h-4 fill-slate-950" />
                                ) : (
                                  <Play className="w-4 h-4 fill-white ml-0.5" />
                                )}
                              </button>

                              {/* Ecualizador / Forma de onda visual */}
                              <div className="flex-1 flex items-center gap-1 h-5 px-1">
                                {[0.4, 0.7, 0.3, 0.9, 0.6, 0.8, 0.4, 0.95, 0.5, 0.75, 0.3].map((h, i) => (
                                  <span
                                    key={i}
                                    className={`w-1 rounded-full transition-all duration-200 ${
                                      playingAudioId === msg.id ? 'bg-pink-300 animate-pulse' : 'bg-slate-400'
                                    }`}
                                    style={{
                                      height: playingAudioId === msg.id ? `${Math.max(20, Math.sin((i + 1) * Date.now()) * 100)}%` : `${h * 100}%`
                                    }}
                                  />
                                ))}
                              </div>

                              <span className="text-[10px] font-mono font-bold text-slate-300 shrink-0">
                                0:0{msg.audioDurationSeconds || 6}
                              </span>
                            </div>
                          )}

                          {/* 3. Texto del mensaje */}
                          {msg.text && (
                            <p>{msg.text}</p>
                          )}

                          {/* 4. Reacciones estilo WhatsApp */}
                          {(() => {
                            const grouped = groupReactions(commReactionsByMsg[msg.id]);
                            if (grouped.length === 0) return null;
                            const myCleanPin = (currentUser.pin || currentUser.id || '').toUpperCase().trim();
                            return (
                              <div
                                className="flex flex-wrap items-center gap-1 pt-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {grouped.map((g) => (
                                  <button
                                    key={g.emoji}
                                    type="button"
                                    onClick={() => handleReactToCommMsg(msg.id, g.emoji)}
                                    title={g.users.join(', ')}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold border transition-transform active:scale-95 cursor-pointer ${
                                      g.hasMine(myCleanPin)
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
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Barra de entrada o aviso de silenciado */}
              {isUserMuted ? (
                <div className="p-4 bg-rose-950/80 border-t border-rose-800 text-rose-200 text-xs flex items-center justify-center gap-2 text-center">
                  <VolumeX className="w-5 h-5 text-rose-400 shrink-0" />
                  <div>
                    <p className="font-bold">Has sido silenciadx en esta comunidad</p>
                    <p className="text-[11px] text-rose-300/80">({myMemberRecord?.isMutedUntil || 'Temporalmente'}). Cuida las normas del grupo.</p>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border-t border-slate-800">
                  {/* Previsualización de Foto Instantánea antes de enviar */}
                  {attachedPhoto && (
                    <div className="p-2.5 px-4 bg-slate-950 flex items-center justify-between border-b border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={attachedPhoto}
                          alt="Foto instantánea"
                          className="w-12 h-12 rounded-xl object-cover border border-pink-500 shadow"
                        />
                        <div>
                          <p className="text-xs font-bold text-white">Foto instantánea adjunta</p>
                          <p className="text-[10px] text-slate-400">Lista para publicar en el chat</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachedPhoto(null)}
                        className="p-1 rounded-full text-slate-400 hover:text-white bg-slate-800"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Estado de Grabación de Audio Activa */}
                  {isRecordingAudio ? (
                    <div className="p-3 px-4 flex items-center justify-between bg-rose-950/70 border-t border-rose-800/80 animate-in fade-in">
                      <div className="flex items-center gap-2.5">
                        <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping shrink-0" />
                        <span className="text-xs font-mono font-bold text-rose-200">
                          Grabando nota de voz: 00:0{recordingDurationSeconds}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCancelVoiceRecording}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleSendVoiceRecording}
                          className="px-3.5 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold flex items-center gap-1.5 shadow"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Enviar Audio</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Formulario de Entrada con Botones de Cámara y Micrófono */
                    <form onSubmit={handleSendChat} className="p-3">
                      {/* Input oculto para subir/tomar foto real con la cámara del dispositivo */}
                      <input
                        type="file"
                        ref={chatPhotoInputRef}
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handlePhotoFileChange}
                      />

                      <div className="flex items-center gap-1.5">
                        {/* Botón de Cámara para Foto Instantánea */}
                        <button
                          type="button"
                          onClick={() => chatPhotoInputRef.current?.click()}
                          className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-pink-400 border border-slate-800 transition-colors"
                          title="Tomar o adjuntar foto instantánea"
                        >
                          <Camera className="w-4 h-4" />
                        </button>

                        {/* Botón de Micrófono para Nota de Voz */}
                        <button
                          type="button"
                          onClick={handleStartVoiceRecording}
                          className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition-colors"
                          title="Grabar nota de voz"
                        >
                          <Mic className="w-4 h-4" />
                        </button>

                        {/* Campo de texto */}
                        <input
                          type="text"
                          placeholder={`Escribe en ${selectedCommunity.name}...`}
                          value={inputMessage}
                          onChange={(e) => setInputMessage(e.target.value)}
                          className="flex-1 bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-pink-500 rounded-2xl py-2 px-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none"
                        />

                        {/* Botón Enviar */}
                        <button
                          type="submit"
                          disabled={!inputMessage.trim() && !attachedPhoto}
                          className="p-2.5 rounded-2xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white transition-colors shrink-0"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Accesos rápidos de prueba de foto */}
                      {!attachedPhoto && (
                        <div className="flex items-center justify-between pt-1.5 px-1 text-[10px] text-slate-400">
                          <button
                            type="button"
                            onClick={handleAttachDemoPhoto}
                            className="text-pink-400 hover:underline flex items-center gap-1"
                          >
                            <ImageIcon className="w-3 h-3" />
                            <span>Probar con foto demo</span>
                          </button>
                          <span>🔒 Chat seguro con filtro Bububu 🫧</span>
                        </div>
                      )}
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. MODAL DE MÉTRICAS DE LA PUBLICACIÓN (Accedido desde los 3 punticos) */}
      {selectedPostMetrics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-pink-100 dark:bg-pink-950/60 text-pink-600 dark:text-pink-400 border border-pink-200 dark:border-pink-800/40">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">Métricas de la Publicación</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Herramientas para creadores de contenido</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPostMetrics(null)}
                className="p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Fila de Datos Clave */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">⏱️ Permanencia Promedio</span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {selectedPostMetrics.avgWatchTimeSeconds || 6.4}s
                </span>
                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 block mt-0.5 font-medium">
                  +18% sobre la media
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">📈 Tasa de Retención</span>
                <span className="text-lg font-black text-cyan-600 dark:text-cyan-300 font-mono">
                  {Math.round((selectedPostMetrics.retentionRate || 0.88) * 100)}%
                </span>
                <span className="text-[9px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  Vieron el post completo
                </span>
              </div>
            </div>

            {/* Clasificación en el Algoritmo */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Distribución en el Feed Comunitario
              </span>
              <div className="flex items-center gap-2">
                {selectedPostMetrics.feedCategory === 'fresh_discovery' ? (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-600 dark:text-cyan-300">
                    <Compass className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                    <span>Descubrimiento Fresco (25% del feed)</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-pink-600 dark:text-pink-300">
                    <Flame className="w-4 h-4 text-rose-500 dark:text-rose-400" />
                    <span>Alta Interacción (75% del feed)</span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                El sistema impulsa publicaciones auténticas garantizando que el 25% del feed sea contenido nuevo de creadores emergentes.
              </p>
            </div>

            {/* Interacciones acumuladas */}
            <div className="flex items-center justify-around py-2.5 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center">
              <div>
                <span className="text-sm font-black text-slate-900 dark:text-white block">
                  {selectedPostMetrics.likes + (postLikeCounts[selectedPostMetrics.id] || 0)}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Me gusta</span>
              </div>
              <div className="w-px h-6 bg-slate-300 dark:bg-slate-700" />
              <div>
                <span className="text-sm font-black text-slate-900 dark:text-white block">
                  {(postComments[selectedPostMetrics.id] || []).length + selectedPostMetrics.commentsCount}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Comentarios</span>
              </div>
              <div className="w-px h-6 bg-slate-300 dark:bg-slate-700" />
              <div>
                <span className="text-sm font-black text-slate-900 dark:text-white block">
                  {savedPosts[selectedPostMetrics.id] ? 1 : 0}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Guardados</span>
              </div>
            </div>

            {/* Vigencia efímera de 7 días */}
            {(() => {
              const exp = getPostExpiryInfo(selectedPostMetrics.createdAt);
              if (!exp) return null;
              return (
                <div
                  className={`px-3 py-2 rounded-2xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                    exp.showWarning
                      ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>🫧 Vigencia (7 días)</span>
                  <span>Desaparece el {exp.fullDateLabel}</span>
                </div>
              );
            })()}

            {/* Control del autor para habilitar/deshabilitar compartir esta publicación */}
            {((selectedPostMetrics.creatorPin || '').toUpperCase().trim() === (currentUser.pin || '').toUpperCase().trim() ||
              authService.isSuperadmin(currentUser)) && (
              <button
                type="button"
                onClick={() => handleTogglePostAllowRepost(selectedPostMetrics)}
                className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                  isPostShareable(selectedPostMetrics)
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/40'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {isPostShareable(selectedPostMetrics) ? '🔓 Se puede compartir' : '🔒 Compartir desactivado'}
                  </p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">
                    {isPostShareable(selectedPostMetrics)
                      ? 'Otros usuarios ven el botón de compartir'
                      : 'Botón de compartir oculto para otros usuarios'}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 keep-white ${
                    isPostShareable(selectedPostMetrics) ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {isPostShareable(selectedPostMetrics) ? 'Activo' : 'Oculto'}
                </span>
              </button>
            )}

            {/* Acciones */}
            <div className="space-y-2 pt-1">
              {(isPostShareable(selectedPostMetrics) ||
                (selectedPostMetrics.creatorPin || '').toUpperCase().trim() === (currentUser.pin || '').toUpperCase().trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPostMetrics(null);
                    setToastNotification('Enlace copiado al portapapeles 🔗');
                    setTimeout(() => setToastNotification(null), 3000);
                  }}
                  className="keep-white w-full py-2.5 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir Publicación</span>
                </button>
              )}

              {/* Banear / Reportar publicación (en TODOS los grupos -> oculta automáticamente mientras se evalúa) */}
              {onBanOrFlagPost && !selectedPostMetrics.isHiddenUnderReview && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedPostMetrics;
                    setSelectedPostMetrics(null);
                    setFlaggingPostTarget(target);
                  }}
                  className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold text-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Reportar / Ocultar publicación</span>
                </button>
              )}

              {/* Eliminar publicación (solo autor o Superadmin, dentro de los 3 punticos) */}
              {onDeletePost &&
                ((selectedPostMetrics.creatorPin || '').toUpperCase().trim() === (currentUser.pin || '').toUpperCase().trim() ||
                  authService.isSuperadmin(currentUser)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('¿Eliminar esta publicación de la comunidad?')) {
                        const idToDelete = selectedPostMetrics.id;
                        setSelectedPostMetrics(null);
                        onDeletePost(idToDelete, selectedCommunity.id);
                        setToastNotification('Publicación eliminada 🗑️');
                        setTimeout(() => setToastNotification(null), 2600);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-500/40 text-rose-600 dark:text-rose-300 font-bold text-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar Publicación</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL DE PERFIL DE USUARIO AL TOCAR FOTO/NOMBRE EN EL CHAT */}
      {selectedChatUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 p-5 shadow-2xl space-y-4 animate-in zoom-in-95">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src={selectedChatUser.avatar}
                    alt={selectedChatUser.name}
                    className="w-14 h-14 rounded-2xl object-cover border-2 border-pink-500 shadow-lg"
                  />
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-slate-900" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-white">{selectedChatUser.name}</h3>
                  <p className="text-xs text-pink-400 font-medium">({selectedChatUser.pronouns})</p>
                  <span className="inline-block mt-0.5 text-[10px] font-mono text-cyan-300 bg-cyan-950/80 px-2 py-0.5 rounded-full border border-cyan-800/40">
                    PIN: {selectedChatUser.pin}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setSelectedChatUser(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-white bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mensaje Personal / Bio */}
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-300 leading-relaxed">
              <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Sobre mí:</span>
              "{selectedChatUser.personalMessage || 'Explorando la burbuja y compartiendo en comunidad 🌈'}"
            </div>

            {/* Canción y Cadena de Invitación */}
            <div className="space-y-1.5 text-xs">
              {selectedChatUser.currentSong && (
                <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-300">
                  <Music className="w-4 h-4 text-pink-400 shrink-0" />
                  <span className="truncate">{selectedChatUser.currentSong}</span>
                </div>
              )}

              <div className="p-2 rounded-xl bg-slate-800/40 border border-slate-700/60 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Cadena de Invitación:</span>
                <span className="font-semibold text-slate-300">
                  Invitadx por {selectedChatUser.referredByName || 'Carolina Méndez'}
                </span>
              </div>
            </div>

            {/* 3 Botones de Acción Claves */}
            <div className="space-y-2 pt-2">
              {/* Botón 1: Chat 1 a 1 */}
              <button
                type="button"
                onClick={() => handleStartDirectChat(selectedChatUser)}
                className="w-full py-2.5 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                <span>💬 Chat 1 a 1 (Mensaje Privado)</span>
              </button>

              {/* Botón 2: Agregar a Contactos */}
              <button
                type="button"
                onClick={() => handleAddUserToContacts(selectedChatUser)}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 font-bold text-xs transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                {addedContactPins[selectedChatUser.pin] ? (
                  <>
                    <UserCheck className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">En tus Contactos</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 text-cyan-400" />
                    <span>➕ Agregar a Contactos</span>
                  </>
                )}
              </button>

              {/* Botón 3: Reportar */}
              {onOpenReport && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedChatUser;
                    setSelectedChatUser(null);
                    onOpenReport(target);
                  }}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-3.5 h-3.5 text-rose-400" />
                  <span>Reportar Usuario</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. CHAT 1 A 1 (Direct Messages) */}
      {activeDirectChatUser && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-slate-950/98 backdrop-blur-2xl border-l border-slate-800 shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300">
          {/* Header del Chat 1 a 1 */}
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setActiveDirectChatUser(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-white bg-slate-800"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="relative">
                <img
                  src={activeDirectChatUser.avatar}
                  alt={activeDirectChatUser.name}
                  className="w-9 h-9 rounded-full object-cover border border-pink-500"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border border-slate-900" />
              </div>
              <div>
                <h3 className="font-bold text-xs text-white flex items-center gap-1.5">
                  {activeDirectChatUser.name}
                  <span className="text-[10px] font-normal text-pink-300">({activeDirectChatUser.pronouns})</span>
                </h3>
                <p className="text-[10px] text-emerald-400 font-mono">
                  En línea • {activeDirectChatUser.pin}
                </p>
              </div>
            </div>

            <button
              onClick={() => setActiveDirectChatUser(null)}
              className="p-2 text-slate-400 hover:text-white rounded-full bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Lista de Mensajes 1 a 1 */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            <div className="text-center py-2 space-y-1">
              <span className="text-[11px] font-semibold text-slate-300 bg-slate-900/90 px-3 py-1 rounded-full border border-slate-800 inline-block">
                🔒 Conversación privada y cifrada punto a punto
              </span>
              <p className="text-[10px] text-slate-500">
                Los mensajes en este chat solo son visibles entre tú y {activeDirectChatUser.name}.
              </p>
            </div>

            {(directMessages[activeDirectChatUser.pin] || []).map((msg) => {
              const isMe = msg.senderName === currentUser.name;
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isMe ? 'flex-row-reverse' : ''}`}
                >
                  <img
                    src={msg.senderAvatar}
                    alt={msg.senderName}
                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-700"
                  />
                  <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                    <div className="flex items-center gap-1.5 text-[9px] text-slate-400 mb-0.5">
                      <span>{msg.timestamp}</span>
                    </div>

                    <div
                      className={`p-3 rounded-2xl text-xs leading-relaxed space-y-1.5 ${
                        isMe
                          ? 'bg-pink-600 text-white rounded-tr-none'
                          : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                      }`}
                    >
                      {msg.imageUrl && (
                        <img
                          src={msg.imageUrl}
                          alt="Foto"
                          className="w-full h-auto max-h-40 rounded-xl object-cover cursor-pointer"
                          onClick={() => setZoomImage(msg.imageUrl || null)}
                        />
                      )}
                      {msg.text && <p>{msg.text}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Barra de Entrada del Chat 1 a 1 */}
          <div className="p-3 bg-slate-900 border-t border-slate-800">
            {directAttachedPhoto && (
              <div className="mb-2 p-2 rounded-xl bg-slate-950 flex items-center justify-between border border-slate-800">
                <img src={directAttachedPhoto} alt="Foto" className="w-10 h-10 rounded-lg object-cover" />
                <span className="text-[11px] text-slate-300">Foto lista para enviar</span>
                <button onClick={() => setDirectAttachedPhoto(null)} className="p-1 text-slate-400 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleSendDirectMessage} className="flex items-center gap-2">
              <input
                type="file"
                ref={directPhotoInputRef}
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setDirectAttachedPhoto(reader.result);
                  };
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => directPhotoInputRef.current?.click()}
                className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-pink-400 border border-slate-800"
                title="Tomar o adjuntar foto"
              >
                <Camera className="w-4 h-4" />
              </button>

              <input
                type="text"
                placeholder={`Mensaje privado para ${activeDirectChatUser.name.split(' ')[0]}...`}
                value={directInputMessage}
                onChange={(e) => setDirectInputMessage(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 focus:border-pink-500 rounded-2xl py-2 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />

              <button
                type="submit"
                disabled={!directInputMessage.trim() && !directAttachedPhoto}
                className="p-2.5 rounded-2xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 8. LIGHTBOX / ZOOM DE FOTO A PANTALLA COMPLETA */}
      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-55 flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in"
        >
          <button
            onClick={() => setZoomImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-slate-900/80 text-white hover:bg-slate-800"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={zoomImage}
            alt="Vista ampliada"
            className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
          />
        </div>
      )}

      {/* Toast Notificación General */}
      {toastNotification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900/95 border border-pink-500 shadow-2xl backdrop-blur-md text-xs text-white flex items-center gap-2 animate-in fade-in slide-in-from-top-3 max-w-sm">
          <Sparkles className="w-4 h-4 text-pink-400 shrink-0" />
          <span>{toastNotification}</span>
        </div>
      )}

      {/* Toast Notificación de Sustitución por bububu / burbuja */}
      {substitutedToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900/95 border-2 border-cyan-400 shadow-2xl backdrop-blur-md text-xs text-white flex items-center gap-2.5 animate-in fade-in slide-in-from-top-3 max-w-sm">
          <span className="text-lg shrink-0">🫧</span>
          <p className="leading-snug text-slate-200">
            Palabra vetada <strong className="text-cyan-300">"{substitutedToast.original}"</strong> sustituida automáticamente por <strong className="text-pink-300 font-bold">"bububu"</strong> o <strong className="text-cyan-300 font-bold">"burbuja"</strong> ✨
          </p>
        </div>
      )}

      {/* Modal de Alerta: Palabra Vetada y Muteo Automático */}
      {bannedWordAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border-2 border-rose-600/80 p-5 shadow-2xl text-center space-y-4 animate-in zoom-in-95">
            <div className="w-12 h-12 rounded-full bg-rose-950 border border-rose-700 mx-auto flex items-center justify-center text-rose-400">
              <VolumeX className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">¡Palabra Vetada Detectada!</h3>
              <p className="text-xs text-rose-300 font-semibold">
                Has escrito la palabra prohibida: <span className="underline font-bold text-white">"{bannedWordAlert.word}"</span>
              </p>
              <p className="text-xs text-slate-300 leading-relaxed pt-1">
                Por las reglas de convivencia establecidas por el creador de esta comunidad, has sido <strong className="text-rose-400">silenciadx automáticamente ({bannedWordAlert.duration})</strong>. Tu mensaje no ha sido publicado.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setBannedWordAlert(null)}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md transition-all active:scale-95"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Modal: Invitar contacto a esta comunidad */}
      {isInviteContactsOpen && onInviteContactToCommunity && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setIsInviteContactsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                  Invitar a {selectedCommunity.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Le llegará como solicitud en Comunidades
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteContactsOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 max-h-80 overflow-y-auto space-y-2">
              {contacts.length === 0 ? (
                <p className="text-xs text-center text-slate-500 py-6">
                  Aún no tienes contactos agregados para invitar.
                </p>
              ) : (
                contacts.map((ct) => {
                  const pinKey = (ct.pin || '').toUpperCase().trim();
                  const alreadySent = invitedPins.includes(pinKey);
                  return (
                    <div
                      key={ct.id || ct.pin}
                      className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={ct.avatar || '/logo.svg'}
                          alt={ct.name}
                          onError={(e) => { (e.target as HTMLImageElement).src = '/logo.svg'; }}
                          className="w-9 h-9 rounded-full object-cover border border-pink-400/50 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {ct.name}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {ct.pin}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadySent}
                        onClick={() => {
                          onInviteContactToCommunity(ct, selectedCommunity);
                          setInvitedPins((prev) => [...prev, pinKey]);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 transition-all cursor-pointer ${
                          alreadySent
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'keep-white bg-gradient-to-r from-pink-500 to-purple-600 text-white active:scale-95 shadow-sm'
                        }`}
                      >
                        {alreadySent ? 'Invitado ✓' : 'Invitar'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Personas que le dieron like (al mantener presionado ❤️ o tocar el número) */}
      {likersModalPostId && (
        <div
          onClick={() => setLikersModalPostId(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl p-5 border shadow-2xl space-y-3.5 max-h-[65dvh] flex flex-col animate-in zoom-in-95 duration-200"
            style={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#ffffff' }}
          >
            <div
              className="flex items-center justify-between pb-3"
              style={{ borderBottom: '1px solid #1e293b' }}
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-pink-500/20 border border-pink-500/40 flex items-center justify-center">
                  <Heart className="w-4 h-4 fill-pink-500 text-pink-500" />
                </div>
                <div>
                  <h3 className="text-sm font-black" style={{ color: '#ffffff' }}>
                    Me gusta ({(postLikers[likersModalPostId] || []).length})
                  </h3>
                  <p className="text-[10px]" style={{ color: '#94a3b8' }}>
                    Personas que reaccionaron a esta publicación
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLikersModalPostId(null)}
                className="p-1.5 rounded-full cursor-pointer"
                style={{ backgroundColor: '#1e293b', color: '#ffffff' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[48dvh]">
              {(postLikers[likersModalPostId] || []).length === 0 ? (
                <div className="py-8 text-center space-y-1">
                  <p className="text-xs font-bold" style={{ color: '#cbd5e1' }}>
                    Aún nadie ha dado like
                  </p>
                  <p className="text-[11px]" style={{ color: '#94a3b8' }}>
                    Toca el ❤️ para ser la primera persona
                  </p>
                </div>
              ) : (
                (postLikers[likersModalPostId] || []).map((liker, idx) => (
                  <button
                    key={`${liker.pin || liker.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      setLikersModalPostId(null);
                      handleOpenUserProfile(liker.name, liker.avatar, 'Comunidad');
                    }}
                    className="w-full p-2.5 rounded-2xl border flex items-center gap-3 text-left transition-opacity active:opacity-80 cursor-pointer"
                    style={{
                      backgroundColor: '#1e293b',
                      borderColor: '#334155',
                      color: '#ffffff',
                    }}
                  >
                    <img
                      src={liker.avatar || '/logo.svg'}
                      alt={liker.name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-pink-500/60 shrink-0"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/logo.svg';
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate" style={{ color: '#ffffff' }}>
                        {liker.name}
                      </p>
                      {liker.pin && (
                        <p className="text-[10px] font-mono truncate" style={{ color: '#f9a8d4' }}>
                          {liker.pin}
                        </p>
                      )}
                    </div>
                    <Heart className="w-4 h-4 fill-pink-500 text-pink-500 shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Motivo para Banear / Ocultar publicación automáticamente */}
      {flaggingPostTarget && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className="w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-rose-500/40 space-y-3.5 animate-in zoom-in-95 text-left"
            style={{ backgroundColor: '#0f172a', color: '#ffffff' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2" style={{ color: '#ffffff' }}>
                <Flag className="w-4 h-4 text-rose-400" />
                <span>Ocultar y Reportar Publicación</span>
              </h3>
              <button
                type="button"
                onClick={() => setFlaggingPostTarget(null)}
                className="p-1.5 rounded-full bg-slate-800 cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: '#cbd5e1' }}>
              Esta foto o publicación se <strong>ocultará automáticamente</strong> para todo el grupo mientras el equipo evalúa si es apropiada. Selecciona el motivo:
            </p>

            <div className="space-y-2">
              {[
                'Pornografía o contenido sexualmente explícito',
                'Desnudez no permitida',
                'Contenido de terceros sin consentimiento',
                'Acoso, odio o falta de respeto'
              ].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    const target = flaggingPostTarget;
                    setFlaggingPostTarget(null);
                    onBanOrFlagPost?.(target, selectedCommunity, reason);
                    setToastNotification('🛡️ Publicación ocultada automáticamente y enviada a evaluación');
                    setTimeout(() => setToastNotification(null), 3200);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-2xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/60 text-xs font-bold text-left transition-all cursor-pointer"
                  style={{ color: '#ffffff' }}
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Aviso de Reglas +18 Obligatorio al entrar a una Comunidad +18 / Sensible */}
      {isAdult18Community && !acceptedAdultGate && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/92 backdrop-blur-xl animate-in fade-in duration-200">
          <div
            className="w-full max-w-sm rounded-3xl p-5 border-2 border-rose-500/60 shadow-2xl space-y-4 text-left"
            style={{ backgroundColor: '#020617', color: '#ffffff' }}
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-600 flex items-center justify-center font-black text-base shrink-0">
                +18
              </div>
              <div>
                <h3 className="text-base font-black leading-tight" style={{ color: '#ffffff' }}>
                  Comunidad +18 / Contenido Sensible
                </h3>
                <p className="text-[11px]" style={{ color: '#fda4af' }}>
                  {selectedCommunity.name} • Grupo Cerrado
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 text-xs leading-relaxed" style={{ color: '#e2e8f0' }}>
              <p>Este espacio permite hablar con respeto sobre sexualidad, salud sexual, disfunciones o problemas de pareja.</p>
              <ul className="list-disc pl-4 space-y-1 text-[11px]" style={{ color: '#cbd5e1' }}>
                <li><strong>Prohibida la pornografía</strong> o contenido sexualmente explícito.</li>
                <li>Prohibido difundir fotos o conversaciones fuera de la comunidad.</li>
                <li>Cualquier publicación reportada se oculta automáticamente mientras se evalúa.</li>
              </ul>
            </div>

            <div className="flex gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="flex-1 py-2.5 rounded-2xl bg-slate-800 text-xs font-bold cursor-pointer"
                  style={{ color: '#cbd5e1' }}
                >
                  Salir
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAcceptedAdultGate(true);
                  try {
                    localStorage.setItem(`burbuja_adult18_ok_${selectedCommunity.id}`, 'true');
                  } catch {}
                }}
                className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 text-xs font-black shadow-lg cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                Soy +18 y acepto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Estudio de Medios Unificado (Foto, Video, Audio con Distorsión, Texto y Encuesta) */}
      <MediaStudioModal
        isOpen={isStudioOpen}
        onClose={() => setIsStudioOpen(false)}
        target="community"
        initialMode={studioInitialMode}
        communityName={selectedCommunity.name}
        onPublish={async (payload) => {
          await onPublishPost?.(payload);
        }}
      />

      {/* Modal Info del Mensaje (Entregado a / Leído por) */}
      {inspectedChatMsg && (() => {
        const tsMatch = inspectedChatMsg.id.match(/(\d{13})/);
        const msgTimeMs = tsMatch ? Number(tsMatch[1]) : 0;
        const membersList = selectedCommunity.members || [];
        const senderNameNorm = (inspectedChatMsg.senderName || '').trim().toLowerCase();

        // Combinar miembros conocidos + cualquier lector registrado en commReadReceipts
        const memberMap = new Map<string, { key: string; name: string; avatar: string; pin: string }>();
        membersList.forEach((m) => {
          const pin = (m.userPin || m.userId || '').toUpperCase().trim();
          if (!pin) return;
          if ((m.userName || '').trim().toLowerCase() === senderNameNorm) return;
          memberMap.set(pin, {
            key: pin,
            name: m.userName,
            avatar: m.userAvatar || '/logo.svg',
            pin
          });
        });
        Object.values(commReadReceipts).forEach((rec) => {
          if ((rec.name || '').trim().toLowerCase() === senderNameNorm) return;
          if (!memberMap.has(rec.pin)) {
            memberMap.set(rec.pin, {
              key: rec.pin,
              name: rec.name,
              avatar: rec.avatar || '/logo.svg',
              pin: rec.pin
            });
          }
        });

        const readBy: { key: string; name: string; avatar: string; readTime: string }[] = [];
        const deliveredTo: { key: string; name: string; avatar: string }[] = [];

        memberMap.forEach((person) => {
          const rec = commReadReceipts[person.pin];
          if (rec && (msgTimeMs === 0 || rec.readAtMs >= msgTimeMs - 3000)) {
            readBy.push({
              key: person.key,
              name: person.name,
              avatar: person.avatar,
              readTime: new Date(rec.readAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });
          } else {
            deliveredTo.push({
              key: person.key,
              name: person.name,
              avatar: person.avatar
            });
          }
        });

        return (
          <div
            onClick={() => setInspectedChatMsg(null)}
            className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-cyan-500" />
                  <span>Info del mensaje</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setInspectedChatMsg(null)}
                  className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
                {/* Barra rápida de reacciones estilo WhatsApp */}
                <div className="flex items-center justify-around px-2 py-2 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {QUICK_REACTION_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        handleReactToCommMsg(inspectedChatMsg.id, em);
                        setInspectedChatMsg(null);
                      }}
                      className="w-9 h-9 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-xl transition-transform hover:scale-125 active:scale-95 cursor-pointer"
                      title={`Reaccionar con ${em}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>

                {/* Resumen del mensaje */}
                <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold">
                    <span>{inspectedChatMsg.senderName}</span>
                    <span>{inspectedChatMsg.timestamp}</span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 break-words">
                    {inspectedChatMsg.text || (inspectedChatMsg.imageUrl ? '📷 Foto' : '🎙️ Nota de voz')}
                  </p>
                </div>

                {/* Leído por */}
                <div className="space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-cyan-600 dark:text-cyan-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Leído por ({readBy.length})</span>
                  </p>
                  {readBy.length === 0 ? (
                    <p className="text-xs text-slate-500 italic px-1">Aún nadie más ha leído este mensaje.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {readBy.map((p) => (
                        <div key={p.key} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200/70 dark:border-cyan-800/40">
                          <div className="flex items-center gap-2 min-w-0">
                            <img src={p.avatar} alt={p.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{p.name}</span>
                          </div>
                          <span className="text-[10px] font-mono text-cyan-700 dark:text-cyan-300 shrink-0">
                            {p.readTime}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Entregado a / Pendiente de leer */}
                <div className="space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>Entregado a ({deliveredTo.length})</span>
                  </p>
                  {deliveredTo.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold px-1">
                      ¡Todos los miembros de la comunidad ya lo leyeron! ✨
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {deliveredTo.map((p) => (
                        <div key={p.key} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70">
                          <img src={p.avatar} alt={p.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{p.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Salón de Juegos de la Comunidad (Ajedrez, Ludo, Conecta 4 y UNO + Espectadores + Burbuja de chat) */}
      <GameRoomModal
        isOpen={isGameRoomOpen}
        onClose={() => {
          setIsGameRoomOpen(false);
          setSelectedGameType(null);
        }}
        roomId={selectedCommunity.id}
        chatChannelId={selectedCommunity.id}
        roomTitle={selectedCommunity.name}
        currentUser={currentUser}
        isCommunity={true}
        initialGame={selectedGameType}
      />
    </div>
  );
};
