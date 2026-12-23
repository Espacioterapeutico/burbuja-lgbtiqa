import { useState, useEffect, useRef } from 'react';
import type { 
  UserProfile, 
  Contact, 
  Community, 
  CommunityPost, 
  ChatMessage, 
  UserStatus, 
  UserReport, 
  MSNToast, 
  CommunityRole, 
  CommunityMember,
  BubbleConnectionRequest,
  ManagedUser,
  GlobalBroadcast,
  StoryItem
} from './types';
import { mediaContentService } from './services/mediaContentService';
import type { MediaStudioPayload } from './components/MediaStudioModal';
import { DetoxStandbyView } from './components/DetoxStandbyView';
import { MSNToastContainer } from './components/MSNToastContainer';
import { GlobalModals } from './components/GlobalModals';
import { ExploreCommunitiesModal } from './components/ExploreCommunitiesModal';
import { BottomNavBar, type MainTab } from './components/BottomNavBar';
import { CommunitiesTab, type CommunityInviteItem } from './components/CommunitiesTab';
import { ContactsTab } from './components/ContactsTab';
import { ProfileTab } from './components/ProfileTab';
import { playMsnOnlineChime, playZumpSound, triggerZumpVibration } from './utils/sound';
import { authService, SUPERADMIN_PIN } from './services/authService';
import { pushNotificationService } from './services/pushNotificationService';
import { supabase } from './lib/supabase';
import { Logo } from './components/Logo';
import { ApkDownloadModal } from './components/ApkDownloadModal';
import { AdminBottomMenu } from './components/AdminBottomMenu';
import { BroadcastModal } from './components/BroadcastModal';
import { NotificationsDrawer, type ActivityNotification } from './components/NotificationsDrawer';
import { parseGameInvite } from './utils/gameInvite';
import { encodeCommunityChatInvite, parseCommunityChatInvite } from './utils/communityInvite';
import { encryptChatText, decryptChatText } from './utils/chatCrypto';
import { Bell } from 'lucide-react';
import { BubbleStatusNotificationContainer, type StatusNotificationItem } from './components/BubbleStatusNotification';
import { decodeStatusFromDb, encodeStatusForDb } from './components/StatusBadge';
import { PushPermissionBanner } from './components/PushPermissionBanner';
import { WelcomeRulesModal } from './components/WelcomeRulesModal';
import { navigationManager } from './utils/navigationManager';
import { Smartphone } from 'lucide-react';
import confetti from 'canvas-confetti';

import { 
  contactsMock, 
  communitiesMock, 
  mockReports, 
  bubbleRequestsMock, 
  managedUsersMock, 
  globalBroadcastsMock 
} from './mockData';

const isLocalServer = typeof window !== 'undefined' && (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'
);

const guestUser: UserProfile = {
  id: 'guest',
  name: 'Invitadx',
  pronouns: 'Elle / He',
  avatar: '/default-avatar.svg',
  pin: 'BL-INVITADO',
  referredByPin: '',
  referredByName: '',
  status: 'disponible',
  personalMessage: 'Burbuja LGBTIQA+ Lara ✨',
  currentSong: '',
  allowWhatsAppBridge: false,
  whatsAppNumber: '',
  invitationsRemaining: 0,
  reputationScore: 100
};

const emptyCommunityFallback: Community = {
  id: 'none',
  name: 'Sin comunidad seleccionada',
  description: '',
  category: 'General',
  icon: '🫧',
  isPinned: false,
  isJoined: false,
  isClosed: false,
  memberCount: 0,
  activeNow: 0,
  tags: [],
  members: []
};

export function App() {
  const savedUser = authService.getSavedUser();
  const [currentUser, setCurrentUser] = useState<UserProfile>(() => savedUser || guestUser);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => !!savedUser);
  const [showWelcomeRules, setShowWelcomeRules] = useState<boolean>(false);
  const [isWelcomeRulesFirstLogin, setIsWelcomeRulesFirstLogin] = useState<boolean>(true);

  // Mostrar banner de Reglas y Condiciones automáticamente en el primer inicio de sesión de cada cuenta
  useEffect(() => {
    if (!isLoggedIn) {
      setShowWelcomeRules(false);
      return;
    }
    const pin = (currentUser?.pin || '').toUpperCase().trim();
    if (!pin || pin === 'BL-INVITADO') return;
    try {
      const storageKey = `burbuja_welcome_rules_v1_${pin}`;
      const alreadyAccepted = localStorage.getItem(storageKey) === 'true';
      if (!alreadyAccepted) {
        setIsWelcomeRulesFirstLogin(true);
        setShowWelcomeRules(true);
      }
    } catch {}
  }, [isLoggedIn, currentUser?.pin]);

  const handleAcceptWelcomeRules = () => {
    const pin = (currentUser?.pin || '').toUpperCase().trim();
    if (pin && pin !== 'BL-INVITADO') {
      try {
        localStorage.setItem(`burbuja_welcome_rules_v1_${pin}`, 'true');
      } catch {}
    }
    setShowWelcomeRules(false);
  };

  // Modo de datos: En servidor local (localhost) arranca con la base de datos ficticia de pruebas.
  // En producción (Vercel) arranca 100% limpia sin usuarios falsos, cargando solo Supabase.
  const [useMockData, setUseMockData] = useState<boolean>(() => {
    try {
      const explicit = localStorage.getItem('burbuja_use_mock_data');
      if (explicit !== null) return explicit === 'true';
      return isLocalServer;
    } catch {
      return isLocalServer;
    }
  });

  // Validar integridad de sesión contra Supabase Auth (bloquea suplantación de PIN/Superadmin por localStorage)
  useEffect(() => {
    if (!isLoggedIn || useMockData) return;
    let cancelled = false;

    authService.verifySessionIntegrity(currentUser).then(({ valid, verifiedSuperadmin }) => {
      if (cancelled) return;
      if (!valid) {
        authService.logout();
        setIsSuperadminOpen(false);
        setCurrentUser(guestUser);
        setIsLoggedIn(false);
        return;
      }
      if (!verifiedSuperadmin) {
        setIsSuperadminOpen(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, currentUser.id, currentUser.pin, useMockData]);

  const handleToggleMockData = () => {
    const next = !useMockData;
    try {
      localStorage.setItem('burbuja_use_mock_data', String(next));
    } catch {}
    setUseMockData(next);
    window.location.reload();
  };

  const [contacts, setContacts] = useState<Contact[]>(() => {
    if (useMockData) return contactsMock;
    try {
      const pin = (authService.getSavedUser()?.pin || '').toUpperCase().trim();
      if (pin) {
        const cached = localStorage.getItem(`burbuja_contacts_${pin}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [activeTab, setActiveTab] = useState<MainTab>('comunidades');
  
  // Theme state: defaults to 'light', persists to localStorage
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('burbuja_theme');
      return (saved === 'dark' || saved === 'light') ? saved : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('burbuja_theme', theme);
    } catch {}

    if (theme === 'light') {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light-mode');
      document.body.classList.remove('dark');
      document.body.classList.add('light-mode');
    } else {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light-mode');
      document.body.classList.add('dark');
      document.body.classList.remove('light-mode');
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Sincronización automática de token FCM y recepción de notificaciones push en primer plano
  useEffect(() => {
    if (!isLoggedIn || !currentUser?.id || currentUser.id === 'guest') return;

    pushNotificationService.syncIfGranted(currentUser.id, currentUser.pin);

    let unsubscribe: (() => void) | null = null;
    let isCancelled = false;

    pushNotificationService
      .subscribeForeground((payload) => {
        const title = payload.notification?.title || payload.data?.title || 'Burbuja LGBTIQA+ 🫧';
        const body = payload.notification?.body || payload.data?.body || 'Tienes una nueva notificación.';
        const type = payload.data?.type || 'general';

        if (type === 'zump') {
          setIsZumping(true);
          setTimeout(() => setIsZumping(false), 700);
        } else {
          playMsnOnlineChime();
        }

        triggerMsnToast({
          id: `toast-fcm-${Date.now()}`,
          title,
          message: body,
          avatar: payload.data?.icon || '/logo.svg',
        });
      })
      .then((unsub) => {
        if (isCancelled) {
          unsub?.();
        } else {
          unsubscribe = unsub;
        }
      });

    return () => {
      isCancelled = true;
      unsubscribe?.();
    };
  }, [isLoggedIn, currentUser.id, currentUser.pin]);

  // Detectar enlace compartido (?pin=XXXX) al abrir la app para vincular contacto al instante
  useEffect(() => {
    if (!isLoggedIn || typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const pinParam = (params.get('pin') || params.get('addPin') || '').trim().toUpperCase();
      if (pinParam && pinParam !== currentUser.pin.toUpperCase().trim()) {
        setInitialAddContactPin(pinParam);
        setIsAddContactOpen(true);
        params.delete('pin');
        params.delete('addPin');
        const cleanQuery = params.toString();
        const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {}
  }, [isLoggedIn, currentUser.pin]);

  // Communities & Posts: hidratación instantánea desde caché local (stale-while-revalidate)
  // para que al abrir la app TODO aparezca de inmediato y se actualice en segundo plano
  const [communities, setCommunities] = useState<Community[]>(() => {
    if (useMockData) return communitiesMock;
    try {
      const pin = (authService.getSavedUser()?.pin || '').toUpperCase().trim();
      if (pin) {
        const cached = localStorage.getItem(`burbuja_cache_communities_${pin}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [selectedCommunity, setSelectedCommunity] = useState<Community>(emptyCommunityFallback);
  const [posts, setPosts] = useState<CommunityPost[]>(() => {
    try {
      const pin = (authService.getSavedUser()?.pin || '').toUpperCase().trim();
      if (pin) {
        const cached = localStorage.getItem(`burbuja_cache_posts_${pin}`);
        if (cached) {
          const parsed: CommunityPost[] = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
            return parsed.filter((p) => !p.createdAt || new Date(p.createdAt).getTime() > cutoff);
          }
        }
      }
    } catch {}
    return [];
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Persistir caché instantánea de comunidades y posts cada vez que se actualizan en segundo plano
  useEffect(() => {
    const pin = (currentUser?.pin || '').toUpperCase().trim();
    if (!pin || currentUser.id === 'guest' || communities.length === 0) return;
    try {
      localStorage.setItem(`burbuja_cache_communities_${pin}`, JSON.stringify(communities));
    } catch {}
  }, [communities, currentUser?.pin, currentUser?.id]);

  useEffect(() => {
    const pin = (currentUser?.pin || '').toUpperCase().trim();
    if (!pin || currentUser.id === 'guest' || posts.length === 0) return;
    try {
      localStorage.setItem(`burbuja_cache_posts_${pin}`, JSON.stringify(posts.slice(0, 35)));
    } catch {}
  }, [posts, currentUser?.pin, currentUser?.id]);

  // Modals state
  const [isSharePINOpen, setIsSharePINOpen] = useState(false);
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [initialAddContactPin, setInitialAddContactPin] = useState<string>('');
  const [isCreateStoryOpen, setIsCreateStoryOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selectedStoryContact, setSelectedStoryContact] = useState<Contact | null>(null);
  const [reportTargetContact, setReportTargetContact] = useState<Contact | null>(null);
  const [isSuperadminOpen, setIsSuperadminOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(() => !authService.getSavedUser());
  const [isCreateCommunityOpen, setIsCreateCommunityOpen] = useState(false);
  const [isCommunityRolesOpen, setIsCommunityRolesOpen] = useState(false);
  const [managingCommunity, setManagingCommunity] = useState<Community | null>(null);
  const [isExploreOpen, setIsExploreOpen] = useState(false);
  const [isRadarOpen, setIsRadarOpen] = useState(false);
  const [activeDirectChatContact, setActiveDirectChatContact] = useState<Contact | null>(null);
  const [bubbleRequests, setBubbleRequests] = useState<BubbleConnectionRequest[]>(() => useMockData ? bubbleRequestsMock : []);
  const [communityInvites, setCommunityInvites] = useState<CommunityInviteItem[]>([]);
  const [sentRadarPins, setSentRadarPins] = useState<string[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUser[]>(() => useMockData ? managedUsersMock : []);
  const [globalBroadcasts, setGlobalBroadcasts] = useState<GlobalBroadcast[]>(() => useMockData ? globalBroadcastsMock : []);
  const [activeBroadcastBanner, setActiveBroadcastBanner] = useState<GlobalBroadcast | null>(null);
  const [isApkModalOpen, setIsApkModalOpen] = useState(false);
  const [isAdminMenuOpen, setIsAdminMenuOpen] = useState(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [isOfficialStoryCreation, setIsOfficialStoryCreation] = useState(false);

  // Navegación nativa por gestos y botón atrás (evitar salir sin querer)
  const [showExitToast, setShowExitToast] = useState(false);
  const exitToastTimerRef = useRef<any>(null);
  const lastBackPressTimeRef = useRef<number>(0);

  const backNavigationStateRef = useRef({
    reportTargetContact,
    isSuperadminOpen,
    isBroadcastModalOpen,
    isApkModalOpen,
    isCommunityRolesOpen,
    isCreateCommunityOpen,
    isExploreOpen,
    isCreateStoryOpen,
    selectedStoryContact,
    isRadarOpen,
    activeDirectChatContact,
    isSharePINOpen,
    isProfileOpen,
    isAddContactOpen,
    isAdminMenuOpen,
    selectedCommunity,
    activeTab
  });

  useEffect(() => {
    backNavigationStateRef.current = {
      reportTargetContact,
      isSuperadminOpen,
      isBroadcastModalOpen,
      isApkModalOpen,
      isCommunityRolesOpen,
      isCreateCommunityOpen,
      isExploreOpen,
      isCreateStoryOpen,
      selectedStoryContact,
      isRadarOpen,
      activeDirectChatContact,
      isSharePINOpen,
      isProfileOpen,
      isAddContactOpen,
      isAdminMenuOpen,
      selectedCommunity,
      activeTab
    };
  }, [
    reportTargetContact,
    isSuperadminOpen,
    isBroadcastModalOpen,
    isApkModalOpen,
    isCommunityRolesOpen,
    isCreateCommunityOpen,
    isExploreOpen,
    isCreateStoryOpen,
    selectedStoryContact,
    isRadarOpen,
    activeDirectChatContact,
    isSharePINOpen,
    isProfileOpen,
    isAddContactOpen,
    isAdminMenuOpen,
    selectedCommunity,
    activeTab
  ]);

  const handleGlobalBackAction = (): boolean => {
    const s = backNavigationStateRef.current;

    // 1. Modales de seguridad / reporte
    if (s.reportTargetContact) {
      setReportTargetContact(null);
      return true;
    }

    // 2. Modales de administración
    if (s.isSuperadminOpen) {
      setIsSuperadminOpen(false);
      return true;
    }
    if (s.isBroadcastModalOpen) {
      setIsBroadcastModalOpen(false);
      return true;
    }
    if (s.isCommunityRolesOpen) {
      setIsCommunityRolesOpen(false);
      return true;
    }
    if (s.isAdminMenuOpen) {
      setIsAdminMenuOpen(false);
      return true;
    }

    // 3. Modales de historias
    if (s.selectedStoryContact) {
      setSelectedStoryContact(null);
      return true;
    }
    if (s.isCreateStoryOpen) {
      setIsCreateStoryOpen(false);
      setIsOfficialStoryCreation(false);
      return true;
    }

    // 4. Modales de usuario / contacto
    if (s.activeDirectChatContact) {
      setActiveDirectChatContact(null);
      return true;
    }
    if (s.isRadarOpen) {
      setIsRadarOpen(false);
      return true;
    }
    if (s.isAddContactOpen) {
      setIsAddContactOpen(false);
      return true;
    }
    if (s.isSharePINOpen) {
      setIsSharePINOpen(false);
      return true;
    }
    if (s.isProfileOpen) {
      setIsProfileOpen(false);
      return true;
    }

    // 5. Modales de comunidades
    if (s.isExploreOpen) {
      setIsExploreOpen(false);
      return true;
    }
    if (s.isCreateCommunityOpen) {
      setIsCreateCommunityOpen(false);
      return true;
    }
    if (s.isApkModalOpen) {
      setIsApkModalOpen(false);
      return true;
    }

    // 6. Sub-vista de comunidad abierta (detalles/chat/muro)
    if (s.selectedCommunity && s.selectedCommunity.id !== 'none') {
      setSelectedCommunity(emptyCommunityFallback);
      return true;
    }

    // 7. Pestañas secundarias (Contactos o Perfil -> volver a Comunidades)
    if (s.activeTab !== 'comunidades') {
      setActiveTab('comunidades');
      return true;
    }

    // 8. Pantalla raíz (activeTab === 'comunidades', sin modales, sin comunidad abierta):
    // Doble pulsación para salir
    const now = Date.now();
    if (now - lastBackPressTimeRef.current < 2000) {
      // Segunda pulsación confirmada dentro de 2 segundos -> Salir
      return false;
    }

    // Primera pulsación en la raíz -> Mostrar aviso
    lastBackPressTimeRef.current = now;
    setShowExitToast(true);
    if (exitToastTimerRef.current) clearTimeout(exitToastTimerRef.current);
    exitToastTimerRef.current = setTimeout(() => {
      setShowExitToast(false);
    }, 2000);

    return true;
  };

  useEffect(() => {
    // Inicializar la barrera de historial para interceptar gestos hacia atrás y botón nativo
    try {
      window.history.replaceState({ __burbuja_barrier: false, root: true }, '', window.location.pathname + window.location.search);
      window.history.pushState({ __burbuja_barrier: true, active: true }, '', window.location.pathname + window.location.search);
    } catch {}

    const handlePopState = () => {
      if (navigationManager.getIsExiting()) {
        return;
      }

      // 1. Manejadores de subcomponentes (menús contextuales, zoom de imágenes, bottom sheets)
      const handledBySubcomponent = navigationManager.runHandlers();
      if (handledBySubcomponent) {
        window.history.pushState({ __burbuja_barrier: true, active: true }, '', window.location.pathname + window.location.search);
        return;
      }

      // 2. Manejadores de pantallas y modales globales
      const handledByGlobal = handleGlobalBackAction();
      if (handledByGlobal) {
        window.history.pushState({ __burbuja_barrier: true, active: true }, '', window.location.pathname + window.location.search);
        return;
      }

      // 3. Salida permitida: usuario presionó atrás 2 veces seguidas en la raíz
      navigationManager.setExiting(true);
      window.history.back();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const handledBySub = navigationManager.runHandlers();
        if (!handledBySub) {
          handleGlobalBackAction();
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Historias oficiales de Burbuja LGBTIQ (Solo historias reales activas en las últimas 24h)
  const [officialStories, setOfficialStories] = useState<StoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('burbuja_official_stories');
      if (saved) {
        const parsed: StoryItem[] = JSON.parse(saved);
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const activeOnly = parsed.filter(
          (s) =>
            s.id !== 'official-welcome-1' &&
            !!s.createdAt &&
            new Date(s.createdAt).getTime() > cutoff
        );
        localStorage.setItem('burbuja_official_stories', JSON.stringify(activeOnly));
        return activeOnly;
      }
    } catch {}
    return [];
  });

  const [officialUnreadCount, setOfficialUnreadCount] = useState(0);
  const [officialLastMessage, setOfficialLastMessage] = useState('');
  const [officialProfileAvatar, setOfficialProfileAvatar] = useState<string>('/logo.svg');
  const [officialProfileStatus, setOfficialProfileStatus] = useState<{
    status: UserStatus;
    customStatusLabel?: string;
    customStatusColor?: string;
  }>({ status: 'disponible' });

  const officialBurbujaContact: Contact = {
    id: 'superadmin-root',
    name: 'Burbuja LGBTIQ',
    pronouns: 'Oficial',
    avatar: officialProfileAvatar || '/logo.svg',
    pin: SUPERADMIN_PIN,
    status: officialProfileStatus.status,
    customStatusLabel: officialProfileStatus.customStatusLabel,
    customStatusColor: officialProfileStatus.customStatusColor,
    personalMessage: officialLastMessage ? `💬 ${officialLastMessage}` : 'Canal oficial de atención, soporte y bienvenida comunitaria 🫧🌈',
    currentSong: '',
    allowWhatsAppBridge: true,
    city: 'En tu cercanía',
    unreadCount: officialUnreadCount,
    lastMessage: officialLastMessage,
    stories: officialStories
  };

  // My stories state (persisted 24h)
  const [myStories, setMyStories] = useState<StoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(`burbuja_my_stories_${(savedUser?.pin || '').toUpperCase()}`);
      if (saved) {
        const parsed: StoryItem[] = JSON.parse(saved);
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        return parsed.filter(s => !s.createdAt || new Date(s.createdAt).getTime() > cutoff);
      }
    } catch {}
    return [];
  });

  // Reports state (inicia con datos simulados en local dev o vacío en producción)
  const [reports, setReports] = useState<UserReport[]>(() => useMockData ? mockReports : []);

  // Notificaciones especiales tipo Burbuja Flotante de Estados (pop rápido)
  const [bubbleStatusNotifications, setBubbleStatusNotifications] = useState<StatusNotificationItem[]>([]);

  const triggerBubbleStatusNotification = (item: StatusNotificationItem) => {
    setBubbleStatusNotifications(prev => [item, ...prev.slice(0, 2)]);
  };

  const getStatusLabelText = (status: UserStatus): string => {
    switch (status) {
      case 'disponible':
        return 'está Disponible 🟢';
      case 'desconectado':
        return 'se ha desconectado 🍃';
      case 'ausente':
        return 'está Ausente 🟡';
      case 'ocupado':
        return 'está Ocupado 🔴';
      case 'en_crisis':
        return 'necesita apoyo (En Crisis) 💜';
      case 'en_fiesta':
        return 'está De Fiesta 🎉';
      case 'emergencia':
        return 'ha activado Emergencia 🚨';
      default:
        return 'ha actualizado su estado 🫧';
    }
  };

  // Cargar usuarios, comunidades y denuncias reales desde Supabase (solo si no estamos usando la base ficticia local)
  useEffect(() => {
    if (useMockData) return;

    const isSuperadminUser = authService.isSuperadmin(currentUser);

    const loadCommunities = async () => {
      let savedJoinedIds: string[] = [];
      try {
        savedJoinedIds = JSON.parse(localStorage.getItem(`burbuja_joined_communities_${currentUser.id}`) || '[]');
      } catch {}

      const [{ data }, { data: allMembersData }, { data: allProfilesData }] = await Promise.all([
        supabase.from('communities').select('*'),
        supabase.from('community_members').select('*'),
        supabase.from('profiles').select('id, name, avatar, pin')
      ]);
      if (data && data.length > 0) {
        const profilesById = new Map<string, any>();
        (allProfilesData || []).forEach((p: any) => profilesById.set(p.id, p));

        const mapped: Community[] = data.map((c: any) => {
          const isCreator = c.creator_id === currentUser.id;
          const hasJoinedLocally = savedJoinedIds.includes(c.id);
          const rawMembersForComm = (allMembersData || []).filter((m: any) => {
            if (m.community_id !== c.id) return false;
            const isSilentSuperadmin =
              (m.user_id === 'superadmin-root' || String(m.user_pin || '').toUpperCase().trim() === SUPERADMIN_PIN) &&
              c.creator_id !== 'superadmin-root';
            return !isSilentSuperadmin;
          });

          // Deduplicar miembros repetidos en la misma comunidad (priorizando admin > moderador > participante)
          const roleRank = (r?: string) => (r === 'admin' ? 3 : r === 'moderador' ? 2 : 1);
          const uniqueMemberRows = new Map<string, any>();
          const duplicateRowIds: any[] = [];
          rawMembersForComm.forEach((m: any) => {
            const key = String(m.user_id || m.user_pin || '').toUpperCase().trim();
            if (!key) return;
            const existing = uniqueMemberRows.get(key);
            if (!existing) {
              uniqueMemberRows.set(key, m);
            } else if (roleRank(m.role) > roleRank(existing.role)) {
              if (existing.id) duplicateRowIds.push(existing.id);
              uniqueMemberRows.set(key, m);
            } else {
              if (m.id) duplicateRowIds.push(m.id);
            }
          });
          // Limpiar automáticamente filas duplicadas antiguas en Supabase si existieran
          if (duplicateRowIds.length > 0) {
            supabase.from('community_members').delete().in('id', duplicateRowIds).then(() => {});
          }

          const dbMembersForComm = Array.from(uniqueMemberRows.values()).map((m: any) => ({
            userId: m.user_id,
            userName: m.user_name,
            userAvatar: m.user_avatar || '/logo.svg',
            userPin: m.user_pin,
            role: (m.role as CommunityRole) || 'participante',
            joinedAt: m.joined_at ? new Date(m.joined_at).toLocaleDateString() : 'Miembro'
          }));

          // Asegurar que el creador SIEMPRE cuente como miembro administrador
          if (c.creator_id && !dbMembersForComm.some((m: any) => m.userId === c.creator_id)) {
            const creatorProf = profilesById.get(c.creator_id);
            const creatorEntry = {
              userId: c.creator_id,
              userName: creatorProf?.name || (isCreator ? currentUser.name : 'Creador'),
              userAvatar: creatorProf?.avatar || (isCreator ? currentUser.avatar : '/logo.svg'),
              userPin: creatorProf?.pin || (isCreator ? currentUser.pin : ''),
              role: 'admin' as CommunityRole,
              joinedAt: 'Creador'
            };
            dbMembersForComm.unshift(creatorEntry);
            // Respaldar al creador en community_members si no estaba guardado
            supabase.from('community_members').insert([{
              community_id: c.id,
              user_id: creatorEntry.userId,
              user_name: creatorEntry.userName,
              user_avatar: creatorEntry.userAvatar,
              user_pin: creatorEntry.userPin,
              role: 'admin'
            }]).then(() => {});
          }

          // Si el usuario actual ya se había unido localmente antes de la persistencia en DB, incluirlo y sincronizarlo
          const alreadyListedForMe = dbMembersForComm.some(
            (m: any) =>
              m.userId === currentUser.id ||
              (m.userPin && m.userPin.toUpperCase().trim() === currentUser.pin.toUpperCase().trim())
          );
          if (hasJoinedLocally && !alreadyListedForMe && !isSuperadminUser) {
            dbMembersForComm.push({
              userId: currentUser.id,
              userName: currentUser.name,
              userAvatar: currentUser.avatar || '/logo.svg',
              userPin: currentUser.pin,
              role: 'participante',
              joinedAt: 'Miembro'
            });
            supabase.from('community_members').insert([{
              community_id: c.id,
              user_id: currentUser.id,
              user_name: currentUser.name,
              user_avatar: currentUser.avatar || '/logo.svg',
              user_pin: currentUser.pin,
              role: 'participante'
            }]).then(() => {});
          }

          // Superadmin / Fundador es un supervisor silencioso: tiene acceso y puede escribir en todas,
          // pero NO se suma a la lista ni al contador de miembros (salvo si él mismo la creó).
          const isMemberInDb = dbMembersForComm.some(
            (m: any) =>
              m.userId === currentUser.id ||
              (m.userPin && m.userPin.toUpperCase().trim() === currentUser.pin.toUpperCase().trim())
          );

          // Si es Superadmin / Fundador: acceso total como supervisor a todas las comunidades del sistema
          // Si es usuario regular: sólo las que creó, a las que se unió, o la comunitaria principal
          const isJoined = isSuperadminUser || isCreator || isMemberInDb || hasJoinedLocally || c.id === 'comm-bqto';

          return {
            id: c.id,
            name: c.name,
            description: c.description || '',
            category: c.category || 'General',
            icon: c.icon || '🫧',
            isPinned: false,
            isJoined: isJoined,
            isClosed: !!c.is_closed,
            isFrozen: !!c.is_frozen,
            creatorId: c.creator_id,
            bannedWords: c.banned_words || [],
            autoMuteDuration: c.auto_mute_duration || 'Silenciado por 24 horas',
            memberCount: Math.max(1, dbMembersForComm.length),
            activeNow: Math.max(1, dbMembersForComm.length),
            tags: [c.category || 'General'],
            members: dbMembersForComm
          };
        });

        setCommunities(mapped);
        setSelectedCommunity(prev => {
          if (prev && prev.id !== 'none') {
            const found = mapped.find(m => m.id === prev.id);
            if (found) return found;
          }
          return emptyCommunityFallback;
        });
      }
    };

    loadCommunities();

    // Suscripción Realtime a nuevas comunidades en Supabase
    const commChannel = supabase
      .channel('communities_realtime_stream')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'communities'
        },
        () => {
          loadCommunities();
        }
      )
      .subscribe();

    supabase.from('profiles').select('*').then(({ data }) => {
      if (data) {
        setManagedUsers(
          data.map((p: any) => ({
            id: p.id,
            name: p.name,
            pronouns: p.pronouns || 'Elle',
            avatar: p.avatar || '',
            pin: p.pin,
            cedulaHash: (p.cedula_hash || '').split('::')[0],
            referredByPin: p.referred_by_pin || 'RAIZ',
            referredByName: p.referred_by_name || 'Fundador',
            invitationsRemaining: p.invitations_remaining ?? 3,
            joinedDate: p.created_at ? new Date(p.created_at).toLocaleDateString() : 'Reciente',
            isEnabled: p.is_enabled !== false,
            city: p.city || 'Barquisimeto',
            status: (p.status || 'disponible') as any,
            reputationScore: p.reputation_score ?? 100,
            personalMessage: p.personal_message || '',
            reportsReceivedCount: 0,
            communitiesCreated: []
          }))
        );
        // Sincronizar en vivo los pases disponibles y fecha de nacimiento del usuario activo desde Supabase
        const myCleanPin = (currentUser?.pin || '').toUpperCase().trim();
        const myRow = data.find(
          (p: any) =>
            p.id === currentUser.id ||
            (myCleanPin && String(p.pin || '').toUpperCase().trim() === myCleanPin)
        );
        if (myRow) {
          const parsedBirthDate = String(myRow.cedula_hash || '').includes('::')
            ? (String(myRow.cedula_hash).split('::')[7] || undefined)
            : undefined;
          setCurrentUser((prev) => {
            const nextInvites =
              typeof myRow.invitations_remaining === 'number'
                ? myRow.invitations_remaining
                : prev.invitationsRemaining;
            const nextBirth = parsedBirthDate || prev.birthDate;
            if (prev.invitationsRemaining === nextInvites && prev.birthDate === nextBirth) return prev;
            const nextUser = { ...prev, invitationsRemaining: nextInvites, birthDate: nextBirth };
            try {
              localStorage.setItem('burbuja_user_session', JSON.stringify(nextUser));
            } catch {}
            return nextUser;
          });
        }
      }
    });

    supabase.from('reports').select('*').then(({ data }) => {
      if (data) {
        setReports(
          data.map((r: any) => ({
            id: r.id,
            reportedUserId: r.reported_user_id,
            reportedUserName: r.reported_user_name,
            reportedUserAvatar: r.reported_user_avatar || '',
            reportedUserPin: r.reported_user_pin,
            inviterPin: r.inviter_pin || '',
            inviterName: r.inviter_name || '',
            reason: r.reason,
            detail: r.detail,
            timestamp: r.created_at ? new Date(r.created_at).toLocaleDateString() : 'Reciente',
            status: r.status || 'pendiente',
            inviterAlerted: !!r.inviter_alerted
          }))
        );
      }
    });

    return () => {
      supabase.removeChannel(commChannel);
    };
  }, [isLoggedIn, isSuperadminOpen, currentUser.id, refreshTick]);

  // Sincronizar solicitudes de conexión y contactos para el usuario activo
  useEffect(() => {
    if (!currentUser?.pin) return;

    // 1. Cargar contactos guardados localmente para este usuario
    try {
      const savedContacts = localStorage.getItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`);
      if (savedContacts) {
        const parsed: Contact[] = JSON.parse(savedContacts);
        if (parsed.length > 0) {
          setContacts(parsed);
        }
      }
    } catch {}

    // 2. Cargar solicitudes pendientes de conectar burbujas dirigidas a este usuario
    const loadRequests = async () => {
      const cleanPin = currentUser.pin.toUpperCase().trim();
      const unhyphenated = cleanPin.replace(/[^A-Z0-9]/g, '');
      const localKey = `burbuja_requests_${cleanPin}`;
      const altLocalKey = `burbuja_requests_${unhyphenated}`;
      let localReqs: BubbleConnectionRequest[] = [];
      try {
        const k1 = JSON.parse(localStorage.getItem(localKey) || '[]');
        const k2 = JSON.parse(localStorage.getItem(altLocalKey) || '[]');
        localReqs = [...k1];
        k2.forEach((r: any) => {
          if (!localReqs.some(x => x.id === r.id || x.fromUserPin === r.fromUserPin)) {
            localReqs.push(r);
          }
        });
      } catch {}

      try {
        const { data, error } = await supabase
          .from('connection_requests')
          .select('*')
          .or(`to_user_pin.ilike.${cleanPin},to_user_pin.ilike.${unhyphenated}`)
          .eq('status', 'pendiente')
          .order('created_at', { ascending: false });

        if (!error && data) {
          const parsedCommInvites: CommunityInviteItem[] = [];
          const seenCommInviteKeys = new Set<string>();
          const remoteReqs: BubbleConnectionRequest[] = [];
          const seenSenderPins = new Set<string>();

          data.forEach((d: any) => {
            const intro = String(d.intro_message || '');
            const commMatch = intro.match(/^\[COMM_INVITE:([^|\]]+)\|([^|\]]+)\|([^\]]*)\]/);
            const ts = d.created_at ? new Date(d.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Reciente';
            const senderPinNorm = String(d.from_user_pin || d.from_user_id || '').toUpperCase().trim();
            if (commMatch) {
              const commKey = `${commMatch[1]}_${senderPinNorm}`;
              if (seenCommInviteKeys.has(commKey)) return;
              seenCommInviteKeys.add(commKey);
              let commName = commMatch[2];
              let commIcon = commMatch[3] || '🫧';
              try { commName = decodeURIComponent(commName); } catch {}
              try { commIcon = decodeURIComponent(commIcon); } catch {}
              parsedCommInvites.push({
                id: d.id,
                communityId: commMatch[1],
                communityName: commName,
                communityIcon: commIcon,
                fromUserName: d.from_user_name,
                fromUserAvatar: d.from_user_avatar || '/logo.svg',
                fromUserPin: d.from_user_pin,
                timestamp: ts
              });
              return;
            }
            // Evitar solicitudes duplicadas del mismo remitente
            if (senderPinNorm && seenSenderPins.has(senderPinNorm)) return;
            if (senderPinNorm) seenSenderPins.add(senderPinNorm);
            remoteReqs.push({
              id: d.id,
              fromUserId: d.from_user_id,
              fromUserName: d.from_user_name,
              fromUserAvatar: d.from_user_avatar || '/logo.svg',
              fromUserPronouns: d.from_user_pronouns || 'Comunidad',
              fromUserPin: d.from_user_pin,
              introMessage: intro || '¡Hola! Me gustaría conectar nuestras burbujas 🫧',
              timestamp: ts,
              distanceKm: d.distance_km,
              city: d.city,
              song: d.song
            });
          });

          setCommunityInvites(parsedCommInvites);

          const merged = [...remoteReqs];
          localReqs.forEach(lr => {
            const lrPin = String(lr.fromUserPin || '').toUpperCase().trim();
            if (!merged.some(m => m.id === lr.id || String(m.fromUserPin || '').toUpperCase().trim() === lrPin)) {
              merged.push(lr);
            }
          });
          setBubbleRequests(merged);
          return;
        }
      } catch (err) {
        console.warn('Error al cargar solicitudes de Supabase:', err);
      }

      setBubbleRequests(localReqs);
    };

    loadRequests();

    // 3. Descubrir conversaciones directas activas (mensajes recibidos o enviados) y calcular no leídos (n)
    const loadActiveDMs = async () => {
      const cleanMyPin = currentUser.pin.toUpperCase().trim();
      const unhyphenMyPin = cleanMyPin.replace(/[^A-Z0-9]/g, '');

      try {
        const { data: dmMessages, error } = await supabase
          .from('chat_messages')
          .select('*')
          .like('community_id', 'dm_%')
          .order('created_at', { ascending: false })
          .limit(250);

        if (!error && dmMessages && dmMessages.length > 0) {
          const relevant = dmMessages.filter(m => {
            const cid = (m.community_id || '').toUpperCase();
            return cid.includes(cleanMyPin) || cid.includes(unhyphenMyPin) || (currentUser.id && cid.includes(currentUser.id.toUpperCase()));
          });

          // Leer mapa de última lectura guardado en LocalStorage
          let lastReadMap: Record<string, string> = {};
          try {
            const stored = localStorage.getItem(`burbuja_dm_last_read_${cleanMyPin}`);
            if (stored) lastReadMap = JSON.parse(stored);
          } catch {}

          const statsByPin: Record<string, { unreadCount: number; lastMessage: string; lastMessageTime: string; lastInteractionAt: number }> = {};
          const otherPins = new Set<string>();
          const pendingZumps: { senderName: string; senderAvatar: string; createdAt: string }[] = [];

          let lastZumpSeenAt = '';
          try {
            lastZumpSeenAt = localStorage.getItem(`burbuja_last_zump_seen_${cleanMyPin}`) || '';
          } catch {}
          const lastZumpCutoff = lastZumpSeenAt
            ? new Date(lastZumpSeenAt).getTime()
            : Date.now() - 24 * 60 * 60 * 1000;

          const decryptedRelevant = await Promise.all(
            relevant.map(async (m) => ({
              ...m,
              text: await decryptChatText(m.community_id, m.text)
            }))
          );

          decryptedRelevant.forEach(m => {
            const parts = (m.community_id || '').replace(/^dm_/, '').split('_');
            let otherKey = '';
            for (const p of parts) {
              const cleanP = p.toUpperCase().trim();
              if (cleanP !== cleanMyPin && cleanP !== unhyphenMyPin && cleanP !== currentUser.id?.toUpperCase()) {
                otherKey = cleanP;
                break;
              }
            }
            if (!otherKey) return;
            otherPins.add(otherKey);

            if (!statsByPin[otherKey]) {
              const dmInvite = parseGameInvite(m.text);
              const commChatInvite = parseCommunityChatInvite(m.text);
              const previewText = dmInvite
                ? `${dmInvite.emoji} Invitación a ${dmInvite.gameName}`
                : commChatInvite
                ? `🫧 Invitación a "${commChatInvite.communityName}"`
                : m.text?.startsWith('[VIEW_ONCE]')
                ? '① Foto para ver una sola vez'
                : m.text?.startsWith('[BURBUJA_STICKER]')
                ? '🫧 Sticker'
                : (m.text || (m.image_url ? '📷 Foto' : m.audio_url ? '🎤 Nota de voz' : '')).replace(/^\[REPLY:[^\]]+\]\s*/, '');
              statsByPin[otherKey] = {
                unreadCount: 0,
                lastMessage: previewText,
                lastMessageTime: m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
                lastInteractionAt: m.created_at ? new Date(m.created_at).getTime() : 0
              };
            }

            const isSentByMe = m.sender_name === currentUser.name || (authService.isSuperadmin(currentUser) && m.sender_name === 'Burbuja LGBTIQ');
            if (!isSentByMe) {
              const lastReadAt = lastReadMap[otherKey] || lastReadMap[otherKey.replace(/[^A-Z0-9]/g, '')] || '1970-01-01T00:00:00.000Z';
              const msgTime = m.created_at || new Date().toISOString();
              const msgMs = new Date(msgTime).getTime();
              if (msgMs > new Date(lastReadAt).getTime()) {
                statsByPin[otherKey].unreadCount += 1;
              }

              // Detectar zumbidos recibidos mientras la app estaba cerrada
              const isZumpMsg = !!m.is_zump || m.text === '⚡ ¡ZUMBIDO!';
              if (isZumpMsg && msgMs > lastZumpCutoff) {
                pendingZumps.push({
                  senderName: m.sender_name || 'Un contacto',
                  senderAvatar: m.sender_avatar || '/logo.svg',
                  createdAt: msgTime
                });
              }
            }
          });

          // Reproducir vibración + temblor por cada zumbido acumulado al abrir la app
          if (pendingZumps.length > 0) {
            const newestZumpTime = pendingZumps[0].createdAt;
            try {
              localStorage.setItem(`burbuja_last_zump_seen_${cleanMyPin}`, newestZumpTime);
            } catch {}

            const count = Math.min(pendingZumps.length, 10);
            const senders = Array.from(new Set(pendingZumps.map(z => z.senderName))).join(', ');

            const firePendingZumps = () => {
              triggerZumpVibration(count);
              for (let i = 0; i < count; i++) {
                setTimeout(() => {
                  playZumpSound();
                  setIsZumping(true);
                  setTimeout(() => setIsZumping(false), 600);
                }, i * 850);
              }
            };

            firePendingZumps();
            // Fallback por si el navegador móvil bloqueó vibrate antes del primer toque del usuario
            const onFirstTap = () => {
              triggerZumpVibration(count);
              window.removeEventListener('pointerdown', onFirstTap);
              window.removeEventListener('touchstart', onFirstTap);
            };
            window.addEventListener('pointerdown', onFirstTap, { once: true });
            window.addEventListener('touchstart', onFirstTap, { once: true });

            triggerMsnToast({
              id: `toast-pending-zump-${Date.now()}`,
              title: count === 1 ? `⚡ ¡Zumbido de ${senders}!` : `⚡ ¡${count} Zumbidos pendientes!`,
              message: count === 1
                ? `${senders} te envió un zumbido mientras no estabas.`
                : `${senders} te enviaron ${count} zumbidos mientras no estabas.`,
              avatar: pendingZumps[0].senderAvatar
            });
          }

          // Actualizar contador y último mensaje del canal oficial
          const officialStats = statsByPin[SUPERADMIN_PIN] || statsByPin[SUPERADMIN_PIN.replace(/[^A-Z0-9]/g, '')] || statsByPin['SUPERADMIN-ROOT'];
          if (officialStats) {
            setOfficialUnreadCount(officialStats.unreadCount);
            setOfficialLastMessage(officialStats.lastMessage);
          } else {
            setOfficialUnreadCount(0);
          }

          // Asegurar que también consultamos el perfil oficial (Superadmin) para mantener su foto y estado al día
          otherPins.add(SUPERADMIN_PIN);

          if (otherPins.size > 0) {
            const pinsArray = Array.from(otherPins);
            const { data: profiles } = await supabase
              .from('profiles')
              .select('*')
              .in('pin', pinsArray);

            if (profiles && profiles.length > 0) {
              const adminProf = profiles.find(
                (p: any) => p.id === 'superadmin-root' || (p.pin || '').toUpperCase().trim() === SUPERADMIN_PIN
              );
              if (adminProf) {
                if (adminProf.avatar) setOfficialProfileAvatar(adminProf.avatar);
                if (adminProf.status) setOfficialProfileStatus(decodeStatusFromDb(adminProf.status));
              }
            }

            setContacts(prev => {
              let updated = [...prev];

              if (profiles && profiles.length > 0) {
                profiles.forEach((p: any) => {
                  const pPin = (p.pin || '').toUpperCase().trim();
                  const decodedSt = decodeStatusFromDb(p.status);
                  const existingIdx = updated.findIndex(
                    c => c.pin.toUpperCase().trim() === pPin || c.id === p.id
                  );
                  if (existingIdx === -1) {
                    if (pPin === SUPERADMIN_PIN && !authService.isSuperadmin(currentUser)) return;
                    updated.push({
                      id: p.id,
                      name: p.name,
                      pronouns: p.pronouns || 'Comunidad',
                      avatar: p.avatar || '/logo.svg',
                      pin: p.pin,
                      status: decodedSt.status,
                      customStatusLabel: decodedSt.customStatusLabel,
                      customStatusColor: decodedSt.customStatusColor,
                      personalMessage: p.personal_message || 'Conversación activa 🫧',
                      currentSong: p.current_song || '',
                      city: p.city || 'En tu cercanía',
                      allowWhatsAppBridge: !!p.allow_whatsapp_bridge,
                      stories: []
                    });
                  } else {
                    const cur = updated[existingIdx];
                    updated[existingIdx] = {
                      ...cur,
                      name: p.name || cur.name,
                      pronouns: p.pronouns || cur.pronouns,
                      avatar: p.avatar || cur.avatar,
                      status: decodedSt.status,
                      customStatusLabel: decodedSt.customStatusLabel,
                      customStatusColor: decodedSt.customStatusColor,
                      personalMessage: p.personal_message ?? cur.personalMessage,
                      currentSong: p.current_song ?? cur.currentSong,
                      city: p.city || cur.city
                    };
                  }
                });
              }

              // Calcular unreadCount, lastMessage y ordenar por interacción más reciente arriba
              updated = updated
                .map(c => {
                  const cleanPin = (c.pin || '').toUpperCase().trim();
                  const unhyphenPin = cleanPin.replace(/[^A-Z0-9]/g, '');
                  const cleanId = (c.id || '').toUpperCase().trim();
                  const stats = statsByPin[cleanPin] || statsByPin[unhyphenPin] || statsByPin[cleanId];
                  if (stats) {
                    return {
                      ...c,
                      unreadCount: stats.unreadCount,
                      lastMessage: stats.lastMessage,
                      lastMessageTime: stats.lastMessageTime,
                      lastInteractionAt: Math.max(c.lastInteractionAt || 0, stats.lastInteractionAt || 0)
                    };
                  }
                  return {
                    ...c,
                    unreadCount: 0
                  };
                })
                .sort((a, b) => {
                  const diff = (b.lastInteractionAt || 0) - (a.lastInteractionAt || 0);
                  if (diff !== 0) return diff;
                  return (a.name || '').localeCompare(b.name || '');
                });

              if (currentUser?.pin) {
                try {
                  localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
                } catch {}
              }
              return updated;
            });
          }
        }
      } catch (e) {
        console.warn('Error al descubrir conversaciones directas:', e);
      }
    };

    loadActiveDMs();

    // 4. Suscripción en tiempo real a solicitudes entrantes y mensajes directos
    const channel = supabase
      .channel(`realtime_user_${currentUser.pin.toUpperCase()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'connection_requests'
        },
        (payload: any) => {
          const d = payload.new;
          const cleanMyPin = currentUser.pin.toUpperCase().trim();
          const unhyphenMyPin = cleanMyPin.replace(/[^A-Z0-9]/g, '');
          const destPin = (d?.to_user_pin || '').toUpperCase().trim();
          const destUnhyphen = destPin.replace(/[^A-Z0-9]/g, '');

          if (d && d.status === 'pendiente' && (destPin === cleanMyPin || destUnhyphen === unhyphenMyPin)) {
            const introStr = String(d.intro_message || '');
            const commMatch = introStr.match(/^\[COMM_INVITE:([^|\]]+)\|([^|\]]+)\|([^\]]*)\]/);
            if (commMatch) {
              let commName = commMatch[2];
              let commIcon = commMatch[3] || '🫧';
              try { commName = decodeURIComponent(commName); } catch {}
              try { commIcon = decodeURIComponent(commIcon); } catch {}
              const newInvite: CommunityInviteItem = {
                id: d.id,
                communityId: commMatch[1],
                communityName: commName,
                communityIcon: commIcon,
                fromUserName: d.from_user_name,
                fromUserAvatar: d.from_user_avatar || '/logo.svg',
                fromUserPin: d.from_user_pin,
                timestamp: 'Ahora'
              };
              setCommunityInvites(prev => prev.some(x => x.id === newInvite.id) ? prev : [newInvite, ...prev]);
              triggerMsnToast({
                id: `toast-comm-inv-${Date.now()}`,
                title: '¡Invitación a Comunidad! 🫧',
                message: `${newInvite.fromUserName} te invitó a "${newInvite.communityName}".`,
                avatar: newInvite.fromUserAvatar
              });
              return;
            }

            const incoming: BubbleConnectionRequest = {
              id: d.id,
              fromUserId: d.from_user_id,
              fromUserName: d.from_user_name,
              fromUserAvatar: d.from_user_avatar || '/logo.svg',
              fromUserPronouns: d.from_user_pronouns || 'Comunidad',
              fromUserPin: d.from_user_pin,
              introMessage: d.intro_message || '¡Hola! Me gustaría conectar nuestras burbujas 🫧',
              timestamp: 'Ahora',
              distanceKm: d.distance_km,
              city: d.city,
              song: d.song
            };
            setBubbleRequests(prev => {
              if (prev.some(r => r.id === incoming.id || r.fromUserPin === incoming.fromUserPin)) return prev;
              return [incoming, ...prev];
            });
            triggerMsnToast({
              id: `toast-incoming-req-${Date.now()}`,
              title: '¡Nueva Solicitud para Conectar! 🫧',
              message: `${incoming.fromUserName} (${incoming.fromUserPin}) quiere conectar contigo.`,
              avatar: incoming.fromUserAvatar
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages'
        },
        (payload: any) => {
          const m = payload.new;
          const cleanMyPin = currentUser.pin.toUpperCase().trim();
          const unhyphenMyPin = cleanMyPin.replace(/[^A-Z0-9]/g, '');

          if (m && m.community_id && m.community_id.startsWith('comm_deleted_')) {
            const deletedCommId = m.community_id.slice('comm_deleted_'.length);
            const actorPin = String(m.sender_pronouns || '').toUpperCase().trim();
            const targetComm = communitiesRef.current.find((c) => c.id === deletedCommId);
            if (targetComm && actorPin !== cleanMyPin) {
              const wasMember =
                !!targetComm.isJoined ||
                !!targetComm.members?.some((mem) => mem.userId === currentUser.id);
              if (wasMember) {
                triggerMsnToast({
                  id: `toast-comm-del-${deletedCommId}`,
                  title: '🫧 Comunidad eliminada',
                  message: `La comunidad "${m.text || targetComm.name}" fue eliminada por ${m.sender_name || 'un administrador'}.`,
                  avatar: m.sender_avatar || '/logo.svg'
                });
              }
              setCommunities((prev) => prev.filter((c) => c.id !== deletedCommId));
              setPosts((prev) => prev.filter((p) => p.communityId !== deletedCommId));
              setSelectedCommunity((prev) => (prev.id === deletedCommId ? emptyCommunityFallback : prev));
            }
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('post_like_')) {
            const likedPostId = m.community_id.slice('post_like_'.length);
            const actorPin = String(m.sender_pronouns || '').toUpperCase().trim();
            const targetPost = postsRef.current.find(p => p.id === likedPostId);
            const isMyPost =
              targetPost &&
              String(targetPost.creatorPin || '').toUpperCase().trim() === cleanMyPin;
            if (isMyPost && actorPin !== cleanMyPin && m.sender_name !== currentUser.name) {
              triggerMsnToast({
                id: `toast-like-${Date.now()}`,
                title: '❤️ Nuevo like en tu post',
                message: `${m.sender_name || 'Alguien'} le dio like a tu publicación.`,
                avatar: m.sender_avatar || '/logo.svg'
              });
            }
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('post_comment_')) {
            const commentedPostId = m.community_id.slice('post_comment_'.length);
            const actorPin = String(m.sender_pronouns || '').toUpperCase().trim();
            const targetPost = postsRef.current.find(p => p.id === commentedPostId);
            const isMyPost =
              targetPost &&
              String(targetPost.creatorPin || '').toUpperCase().trim() === cleanMyPin;
            if (isMyPost && actorPin !== cleanMyPin && m.sender_name !== currentUser.name) {
              const snippet = String(m.text || '').trim().slice(0, 70);
              triggerMsnToast({
                id: `toast-comment-${Date.now()}`,
                title: '💬 Nuevo comentario en tu post',
                message: `${m.sender_name || 'Alguien'} comentó: "${snippet}"`,
                avatar: m.sender_avatar || '/logo.svg'
              });
            }
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('story_react_')) {
            const reactedStoryId = m.community_id.slice('story_react_'.length);
            const actorPin = String(m.sender_pronouns || '').toUpperCase().trim();
            const isMyStory = myStoriesRef.current.some(s => s.id === reactedStoryId);
            if (isMyStory && actorPin !== cleanMyPin && m.sender_name !== currentUser.name) {
              triggerMsnToast({
                id: `toast-story-react-${Date.now()}`,
                title: '✨ Reacción en tu historia',
                message: `${m.sender_name || 'Alguien'} reaccionó a tu historia con ${m.text || '💖'}`,
                avatar: m.sender_avatar || '/logo.svg'
              });
            }
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('post_flag_')) {
            const flaggedPostId = m.community_id.slice('post_flag_'.length);
            try {
              const flagInfo = JSON.parse(m.text || '{}');
              setPosts((prev) =>
                prev.map((p) =>
                  p.id === flaggedPostId
                    ? {
                        ...p,
                        isHiddenUnderReview: !!flagInfo.hidden,
                        hiddenReason: flagInfo.hidden ? flagInfo.reason : undefined,
                        hiddenByName: flagInfo.hidden ? flagInfo.by : undefined
                      }
                    : p
                )
              );
            } catch {}
            return;
          }

          if (m && m.community_id === 'global_broadcast') {
            try {
              const incomingBc = JSON.parse(m.text) as GlobalBroadcast;
              if (incomingBc && incomingBc.id) {
                setGlobalBroadcasts(prev => (prev.some(b => b.id === incomingBc.id) ? prev : [incomingBc, ...prev]));
                const senderPin = String(m.sender_pronouns || '').toUpperCase().trim();
                if (!senderPin || senderPin !== cleanMyPin) {
                  setActiveBroadcastBanner(incomingBc);
                  if (incomingBc.urgency === 'alerta_seguridad') {
                    triggerZumpVibration(1);
                  }
                  triggerMsnToast({
                    id: `toast-bc-live-${incomingBc.id}`,
                    title: incomingBc.urgency === 'alerta_seguridad' ? `🚨 ${incomingBc.title}` : `📢 ${incomingBc.title}`,
                    message: incomingBc.message,
                    avatar: '/logo.svg'
                  });
                }
              }
            } catch {}
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('post_')) {
            try {
              const incomingPost = JSON.parse(m.text) as CommunityPost;
              if (incomingPost && incomingPost.id) {
                setPosts(prev => (prev.some(p => p.id === incomingPost.id) ? prev : [incomingPost, ...prev]));
              }
            } catch {}
            return;
          }

          if (m && m.community_id && m.community_id.startsWith('dm_')) {
            const cid = m.community_id.toUpperCase();
            if (cid.includes(cleanMyPin) || cid.includes(unhyphenMyPin)) {
              decryptChatText(m.community_id, m.text).then((decryptedText) => {
                // Pre-guardar en caché local del chat para que al abrirlo el mensaje salga en 0ms
                try {
                  const dmKey = `burbuja_dm_${m.community_id}`;
                  const existingRaw = localStorage.getItem(dmKey);
                  const existingList: ChatMessage[] = existingRaw ? JSON.parse(existingRaw) : [];
                  if (!existingList.some((x) => x.id === m.id)) {
                    const isViewOnce = !!m.is_view_once || (m.image_url && m.image_url.startsWith('view_once:')) || (decryptedText && decryptedText.startsWith('[VIEW_ONCE]'));
                    const cleanImageUrl = m.image_url?.startsWith('view_once:') ? m.image_url.replace('view_once:', '') : m.image_url;
                    const cleanText = decryptedText?.startsWith('[VIEW_ONCE]') ? decryptedText.replace('[VIEW_ONCE]', '').trim() : decryptedText;
                    existingList.push({
                      id: m.id,
                      communityId: m.community_id,
                      senderName: m.sender_name,
                      senderAvatar: m.sender_avatar || '/logo.svg',
                      senderPronouns: m.sender_pronouns || '',
                      text: cleanText,
                      isZump: !!m.is_zump || decryptedText === '⚡ ¡ZUMBIDO!',
                      isViewOnce,
                      isViewed: !!m.is_viewed,
                      deliveryStatus: 'delivered',
                      timestamp: m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ahora',
                      audioUrl: m.audio_url,
                      audioDurationSeconds: m.audio_duration_seconds,
                      imageUrl: cleanImageUrl
                    });
                    localStorage.setItem(dmKey, JSON.stringify(existingList.slice(-60)));
                  }
                } catch {}

                // Subir de inmediato a este contacto al principio de la lista al enviar o recibir mensaje
                const msgTs = m.created_at ? new Date(m.created_at).getTime() : Date.now();
                const dmParts = (m.community_id || '').replace(/^dm_/i, '').split('_');
                const peerPinKey = dmParts
                  .map((p: string) => p.toUpperCase().trim())
                  .find((p: string) => p && p !== cleanMyPin && p !== unhyphenMyPin);
                if (peerPinKey) {
                  const dmPreview = (decryptedText || '')
                    .replace(/^\[REPLY:[^\]]+\]\s*/, '')
                    .replace(/^\[VIEW_ONCE\]\s*/, '');
                  const timeLabel = m.created_at
                    ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  setContacts(prev =>
                    prev
                      .map(c => {
                        const cPin = (c.pin || '').toUpperCase().trim();
                        if (cPin === peerPinKey || cPin.replace(/[^A-Z0-9]/g, '') === peerPinKey) {
                          return {
                            ...c,
                            lastMessage: dmPreview || c.lastMessage,
                            lastMessageTime: timeLabel,
                            lastInteractionAt: Math.max(c.lastInteractionAt || 0, msgTs)
                          };
                        }
                        return c;
                      })
                      .sort((a, b) => {
                        const diff = (b.lastInteractionAt || 0) - (a.lastInteractionAt || 0);
                        if (diff !== 0) return diff;
                        return (a.name || '').localeCompare(b.name || '');
                      })
                  );
                }

                const isSentByMe = m.sender_name === currentUser.name || (authService.isSuperadmin(currentUser) && m.sender_name === 'Burbuja LGBTIQ');
                if (!isSentByMe) {
                  const isIncomingZump = !!m.is_zump || decryptedText === '⚡ ¡ZUMBIDO!';
                  if (isIncomingZump) {
                    playZumpSound();
                    triggerZumpVibration(1);
                    setIsZumping(true);
                    setTimeout(() => setIsZumping(false), 700);
                    try {
                      localStorage.setItem(`burbuja_last_zump_seen_${cleanMyPin}`, m.created_at || new Date().toISOString());
                    } catch {}
                  }

                  // Notificación sonora y visual (formato especial si es invitación a jugar o a comunidad)
                  const dmGameInvite = parseGameInvite(decryptedText);
                  const dmCommInvite = parseCommunityChatInvite(decryptedText);
                  if (dmGameInvite) {
                    triggerMsnToast({
                      id: `toast-game-dm-${Date.now()}`,
                      title: '🎮 Invitación a jugar',
                      message: `${m.sender_name} te ha invitado a jugar ${dmGameInvite.emoji} ${dmGameInvite.gameName}.`,
                      avatar: m.sender_avatar || '/logo.svg'
                    });
                  } else if (dmCommInvite) {
                    triggerMsnToast({
                      id: `toast-comm-dm-${Date.now()}`,
                      title: '🫧 Invitación a comunidad',
                      message: `${m.sender_name} te ha invitado a unirte a "${dmCommInvite.communityName}".`,
                      avatar: m.sender_avatar || '/logo.svg'
                    });
                  } else {
                    const cleanPreview = (decryptedText || '').replace(/^\[REPLY:[^\]]+\]\s*/, '').replace(/^\[VIEW_ONCE\]\s*/, '');
                    triggerMsnToast({
                      id: `toast-dm-${Date.now()}`,
                      title: isIncomingZump ? `⚡ ¡Zumbido de ${m.sender_name}!` : `Mensaje de ${m.sender_name} 💬`,
                      message: isIncomingZump ? 'Te ha enviado un zumbido para llamar tu atención.' : (cleanPreview || 'Te ha enviado una foto o nota de voz.'),
                      avatar: m.sender_avatar || '/logo.svg'
                    });
                  }
                  loadActiveDMs();
                }
              });
            }
          }
          // Mensajes en vivo y invitaciones de partida en comunidades donde participo
          if (
            m &&
            m.community_id &&
            !m.community_id.startsWith('dm_') &&
            !m.community_id.startsWith('post_') &&
            !m.community_id.startsWith('story_') &&
            !m.community_id.startsWith('game_state_') &&
            !m.community_id.startsWith('radar_geo_') &&
            !m.community_id.startsWith('comm_deleted_') &&
            !m.community_id.startsWith('comm_read_') &&
            !m.community_id.startsWith('msg_react_') &&
            !m.community_id.startsWith('post_flag_') &&
            m.community_id !== 'global_broadcast'
          ) {
            const incomingCommMsg: ChatMessage = {
              id: m.id,
              communityId: m.community_id,
              senderName: m.sender_name || 'Miembro',
              senderAvatar: m.sender_avatar || '/logo.svg',
              senderPronouns: m.sender_pronouns || '',
              text: m.text || '',
              timestamp: m.created_at
                ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Ahora',
              isZump: !!m.is_zump,
              audioUrl: m.audio_url || undefined,
              audioDurationSeconds: m.audio_duration_seconds || undefined,
              imageUrl: m.image_url || undefined
            };
            setChatMessages((prev) =>
              prev.some((x) => x.id === incomingCommMsg.id) ? prev : [...prev, incomingCommMsg]
            );

            const commGameInvite = parseGameInvite(m.text);
            if (commGameInvite) {
              const targetComm = communitiesRef.current.find(
                (c) => c.id === m.community_id && c.isJoined
              );
              const isSentByMe =
                m.sender_name === currentUser.name ||
                (authService.isSuperadmin(currentUser) && m.sender_name === 'Burbuja LGBTIQ');
              if (targetComm && !isSentByMe) {
                triggerMsnToast({
                  id: `toast-game-comm-${Date.now()}`,
                  title: `🎮 Partida en ${targetComm.name}`,
                  message: `${m.sender_name} ha empezado una partida de ${commGameInvite.emoji} ${commGameInvite.gameName} ¡Únete!`,
                  avatar: m.sender_avatar || '/logo.svg'
                });
              }
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_messages'
        },
        (payload: any) => {
          const m = payload.new;
          if (!m?.community_id || !String(m.community_id).startsWith('game_state_')) return;
          const roomId = String(m.community_id).slice('game_state_'.length);
          const cleanMyPin = currentUser.pin.toUpperCase().trim();
          const actorPin = String(m.sender_pronouns || '').toUpperCase().trim();

          // Solo avisar si el jugador NO está dentro de la sala de juego en este momento
          if ((window as any).__burbujaActiveGameRoomId === roomId) return;
          if (!cleanMyPin || actorPin === cleanMyPin || m.sender_name === currentUser.name) return;

          // Verificar que el usuario actual está sentado en esa partida
          if (String(m.text || '').toUpperCase().includes(cleanMyPin)) {
            triggerMsnToast({
              id: `toast-game-move-${Date.now()}`,
              title: '🎮 ¡Tu turno en la sala!',
              message: `${m.sender_name || 'Tu rival'} ha hecho una jugada. ¡Vuelve a la sala!`,
              avatar: m.sender_avatar || '/logo.svg'
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles'
        },
        (payload: any) => {
          const updated = payload.new;
          if (!updated) return;
          const cleanMyPin = currentUser.pin.toUpperCase().trim();
          const updatedPin = (updated.pin || '').toUpperCase().trim();
          if (updatedPin === cleanMyPin || updated.id === currentUser.id) return;

          const decoded = decodeStatusFromDb(updated.status);
          const newStatus = decoded.status;

          if (updated.id === 'superadmin-root' || updatedPin === SUPERADMIN_PIN) {
            if (updated.avatar) setOfficialProfileAvatar(updated.avatar);
            if (updated.status) setOfficialProfileStatus(decoded);
          }

          setContacts(prev => {
            const match = prev.find(
              c => (c.id && c.id === updated.id) || (updatedPin && c.pin?.toUpperCase().trim() === updatedPin)
            );
            if (!match) return prev;
            const sameStatus =
              match.status === newStatus &&
              (match.customStatusLabel || '') === (decoded.customStatusLabel || '') &&
              (match.customStatusColor || '') === (decoded.customStatusColor || '');

            if (!sameStatus && !match.isMuted) {
              triggerBubbleStatusNotification({
                id: `bubble-${Date.now()}-${Math.random()}`,
                userName: updated.name || match.name,
                userAvatar: updated.avatar || match.avatar || '/logo.svg',
                userPin: updated.pin,
                status: newStatus,
                message: decoded.customStatusLabel || getStatusLabelText(newStatus)
              });
            }

            const nextContacts = prev.map(c =>
              c.id === match.id
                ? {
                    ...c,
                    name: updated.name || c.name,
                    pronouns: updated.pronouns || c.pronouns,
                    avatar: updated.avatar || c.avatar,
                    personalMessage: updated.personal_message ?? c.personalMessage,
                    currentSong: updated.current_song ?? c.currentSong,
                    status: newStatus,
                    customStatusLabel: decoded.customStatusLabel,
                    customStatusColor: decoded.customStatusColor
                  }
                : c
            );
            if (currentUser?.pin) {
              try {
                localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(nextContacts));
              } catch {}
            }
            return nextContacts;
          });
        }
      )
      .subscribe();

    // 5. Suscripción Realtime a difusión instantánea de estados (Broadcast p2p)
    const statusBroadcastChannel = supabase
      .channel('burbuja_status_broadcast')
      .on('broadcast', { event: 'user_status_changed' }, ({ payload }) => {
        if (!payload || !payload.newStatus) return;
        const cleanMyPin = currentUser.pin.toUpperCase().trim();
        const incomingPin = (payload.userPin || '').toUpperCase().trim();
        if (incomingPin === cleanMyPin || payload.userId === currentUser.id) return;

        const decoded = decodeStatusFromDb(
          payload.newStatus,
          payload.customStatusLabel,
          payload.customStatusColor
        );
        const newStatus = decoded.status;

        setContacts(prev => {
          const match = prev.find(
            c => (c.id && c.id === payload.userId) || (incomingPin && c.pin?.toUpperCase().trim() === incomingPin)
          );
          if (!match) return prev;
          const sameStatus =
            match.status === newStatus &&
            (match.customStatusLabel || '') === (decoded.customStatusLabel || '') &&
            (match.customStatusColor || '') === (decoded.customStatusColor || '');
          if (sameStatus) return prev;

          if (!match.isMuted) {
            triggerBubbleStatusNotification({
              id: `bubble-${Date.now()}-${Math.random()}`,
              userName: payload.userName || match.name,
              userAvatar: payload.userAvatar || match.avatar || '/logo.svg',
              userPin: payload.userPin,
              status: newStatus,
              message: decoded.customStatusLabel || getStatusLabelText(newStatus)
            });
          }

          const nextContacts = prev.map(c =>
            c.id === match.id
              ? {
                  ...c,
                  status: newStatus,
                  customStatusLabel: decoded.customStatusLabel,
                  customStatusColor: decoded.customStatusColor
                }
              : c
          );
          if (currentUser?.pin) {
            try {
              localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(nextContacts));
            } catch {}
          }
          return nextContacts;
        });
      })
      .subscribe();

    const handleAppWakeSync = () => {
      if (document.visibilityState === 'visible') {
        loadActiveDMs();
        loadRequests();
      }
    };
    const handleWindowFocusSync = () => {
      loadActiveDMs();
      loadRequests();
    };
    document.addEventListener('visibilitychange', handleAppWakeSync);
    window.addEventListener('focus', handleWindowFocusSync);
    window.addEventListener('online', handleWindowFocusSync);

    // Sincronización periódica rápida (cada 4s) para mensajes sin leer Y solicitudes/invitaciones entrantes
    const dmPollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadActiveDMs();
        loadRequests();
      }
    }, 4000);

    return () => {
      document.removeEventListener('visibilitychange', handleAppWakeSync);
      window.removeEventListener('focus', handleWindowFocusSync);
      window.removeEventListener('online', handleWindowFocusSync);
      window.clearInterval(dmPollId);
      supabase.removeChannel(channel);
      supabase.removeChannel(statusBroadcastChannel);
    };
  }, [currentUser?.pin]);

  // Precargar las publicaciones recientes (7 días) de todas las comunidades para las previsualizaciones en vivo
  useEffect(() => {
    if (!isLoggedIn || communities.length === 0) return;
    let cancelled = false;
    const commIds = communities.map(c => c.id).filter(id => id && id !== 'none');

    Promise.all([
      ...commIds.map(async (cid) => mediaContentService.fetchCommunityPosts(cid)),
      (async () => {
        try {
          const { data } = await supabase
            .from('chat_messages')
            .select('community_id, text, created_at')
            .like('community_id', 'post_flag_%')
            .order('created_at', { ascending: true })
            .limit(100);
          return data || [];
        } catch {
          return [];
        }
      })()
    ]).then((results) => {
      if (cancelled) return;
      const flagRows = results.pop() as any[];
      const flagMap = new Map<string, { hidden: boolean; reason?: string; by?: string }>();
      flagRows.forEach((row) => {
        const pid = String(row.community_id || '').slice('post_flag_'.length);
        try {
          const parsed = JSON.parse(row.text || '{}');
          flagMap.set(pid, { hidden: !!parsed.hidden, reason: parsed.reason, by: parsed.by });
        } catch {}
      });

      const flat = (results as CommunityPost[][]).flat().map((p) => {
        const fl = flagMap.get(p.id);
        return fl
          ? { ...p, isHiddenUnderReview: fl.hidden, hiddenReason: fl.reason, hiddenByName: fl.by }
          : p;
      });
      if (flat.length === 0) return;
      setPosts(prev => {
        const byId = new Map<string, CommunityPost>();
        flat.forEach(p => byId.set(p.id, p));
        prev.forEach(p => {
          if (!byId.has(p.id)) byId.set(p.id, p);
        });
        return Array.from(byId.values());
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, communities.length]);

  // MSN Toasts state
  const [toasts, setToasts] = useState<MSNToast[]>([]);
  const [bufferedToastsCount, setBufferedToastsCount] = useState(0);

  // WLM Nudge / Zump State
  const [isZumping, setIsZumping] = useState(false);

  // Pull-to-Refresh suave sin recargar ni borrar la pantalla
  const [pullDistance, setPullDistance] = useState(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const pullStartYRef = useRef<number | null>(null);

  // Centro de notificaciones / actualizaciones (campanita en burbuja — hidratación instantánea)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [activityNotifications, setActivityNotifications] = useState<ActivityNotification[]>(() => {
    try {
      const pin = (authService.getSavedUser()?.pin || '').toUpperCase().trim();
      if (pin) {
        const saved = localStorage.getItem(`burbuja_activity_${pin}`);
        if (saved) return JSON.parse(saved);
      }
    } catch {}
    return [];
  });
  const postsRef = useRef<CommunityPost[]>([]);
  const myStoriesRef = useRef<StoryItem[]>([]);
  const communitiesRef = useRef<Community[]>([]);

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    myStoriesRef.current = myStories;
  }, [myStories]);

  useEffect(() => {
    communitiesRef.current = communities;
  }, [communities]);

  useEffect(() => {
    if (!currentUser?.pin) return;
    try {
      const saved = localStorage.getItem(`burbuja_activity_${currentUser.pin.toUpperCase()}`);
      if (saved) setActivityNotifications(JSON.parse(saved));
      else setActivityNotifications([]);
    } catch {
      setActivityNotifications([]);
    }
  }, [currentUser?.pin]);

  // Hidratar la campanita desde Supabase (likes, comentarios en mis posts, reacciones a mis historias, solicitudes e invitaciones)
  useEffect(() => {
    if (!isLoggedIn || !currentUser?.pin || currentUser.id === 'guest') return;
    let cancelled = false;
    const cleanMyPin = currentUser.pin.toUpperCase().trim();
    const readKey = `burbuja_activity_read_${cleanMyPin}`;
    const clearedKey = `burbuja_activity_cleared_${cleanMyPin}`;

    let readIds = new Set<string>();
    let clearedBeforeMs = 0;
    try {
      const rawRead = localStorage.getItem(readKey);
      if (rawRead) readIds = new Set(JSON.parse(rawRead));
      clearedBeforeMs = Number(localStorage.getItem(clearedKey) || '0') || 0;
    } catch {}

    const myPostIds = posts
      .filter((p) => String(p.creatorPin || '').toUpperCase().trim() === cleanMyPin)
      .map((p) => p.id);
    const myStoryIds = myStories.map((s) => s.id);

    const channelsToQuery = [
      ...myPostIds.map((id) => `post_like_${id}`),
      ...myPostIds.map((id) => `post_comment_${id}`),
      ...myStoryIds.map((id) => `story_react_${id}`)
    ];

    const buildFromPending = (): ActivityNotification[] => {
      const items: ActivityNotification[] = [];
      bubbleRequests.forEach((req) => {
        items.push({
          id: `req-${req.id}`,
          kind: 'request',
          title: 'Nueva solicitud de conexión 🫧',
          message: `${req.fromUserName} (${req.fromUserPin}) quiere conectar contigo.`,
          avatar: req.fromUserAvatar || '/logo.svg',
          timestamp: req.timestamp || 'Pendiente',
          read: readIds.has(`req-${req.id}`)
        });
      });
      communityInvites.forEach((inv) => {
        items.push({
          id: `inv-${inv.id}`,
          kind: 'invite',
          title: 'Invitación a comunidad 🫧',
          message: `${inv.fromUserName} te invitó a "${inv.communityName}".`,
          avatar: inv.fromUserAvatar || '/logo.svg',
          timestamp: inv.timestamp || 'Pendiente',
          read: readIds.has(`inv-${inv.id}`)
        });
      });
      return items;
    };

    const getNotifDedupKey = (item: ActivityNotification) =>
      `${item.kind}|${item.title.trim().toLowerCase()}|${item.message.trim().toLowerCase()}`;

    const mergeAndSave = (fetchedItems: ActivityNotification[]) => {
      if (cancelled) return;
      setActivityNotifications((prev) => {
        const byKey = new Map<string, ActivityNotification>();

        // Primero los elementos autoritativos de Supabase/estado (tienen IDs estables y communityId)
        fetchedItems.forEach((item) => {
          const key = getNotifDedupKey(item);
          if (!byKey.has(key)) {
            byKey.set(key, { ...item, read: item.read || readIds.has(item.id) });
          }
        });

        // Luego los locales que no estén duplicados (preservando estado leído si ya se abrió)
        prev.forEach((item) => {
          const key = getNotifDedupKey(item);
          const existing = byKey.get(key);
          if (!existing) {
            byKey.set(key, { ...item, read: item.read || readIds.has(item.id) });
          } else if (item.read || readIds.has(item.id)) {
            byKey.set(key, { ...existing, read: true });
          }
        });

        const merged = Array.from(byKey.values()).slice(0, 40);
        try {
          localStorage.setItem(`burbuja_activity_${cleanMyPin}`, JSON.stringify(merged));
        } catch {}
        return merged;
      });
    };

    const pendingItems = buildFromPending();
    if (channelsToQuery.length === 0) {
      if (pendingItems.length > 0) mergeAndSave(pendingItems);
      return;
    }

    supabase
      .from('chat_messages')
      .select('id, community_id, sender_name, sender_avatar, sender_pronouns, text, created_at')
      .in('community_id', channelsToQuery)
      .order('created_at', { ascending: false })
      .limit(35)
      .then(({ data, error }) => {
        if (cancelled || error || !data) {
          if (pendingItems.length > 0) mergeAndSave(pendingItems);
          return;
        }
        const dbItems: ActivityNotification[] = [];
        data.forEach((row: any) => {
          const createdMs = row.created_at ? new Date(row.created_at).getTime() : 0;
          if (clearedBeforeMs > 0 && createdMs > 0 && createdMs <= clearedBeforeMs) return;

          const actorPin = String(row.sender_pronouns || '').toUpperCase().trim();
          if (actorPin === cleanMyPin || row.sender_name === currentUser.name) return;

          const cid = String(row.community_id || '');
          const timeLabel = row.created_at
            ? new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Reciente';
          const nid = `db-${row.id}`;

          if (cid.startsWith('post_like_')) {
            const postId = cid.slice('post_like_'.length);
            const matchedPost = postsRef.current.find((p) => p.id === postId);
            dbItems.push({
              id: nid,
              kind: 'like',
              title: '❤️ Nuevo like en tu post',
              message: `${row.sender_name || 'Alguien'} le dio like a tu publicación.`,
              avatar: row.sender_avatar || '/logo.svg',
              timestamp: timeLabel,
              read: readIds.has(nid),
              communityId: matchedPost?.communityId,
              contactPin: actorPin || undefined,
              senderName: row.sender_name || undefined
            });
          } else if (cid.startsWith('post_comment_')) {
            const postId = cid.slice('post_comment_'.length);
            const matchedPost = postsRef.current.find((p) => p.id === postId);
            const snippet = String(row.text || '').trim().slice(0, 75);
            dbItems.push({
              id: nid,
              kind: 'comment',
              title: '💬 Nuevo comentario en tu post',
              message: `${row.sender_name || 'Alguien'} comentó: "${snippet}"`,
              avatar: row.sender_avatar || '/logo.svg',
              timestamp: timeLabel,
              read: readIds.has(nid),
              communityId: matchedPost?.communityId,
              contactPin: actorPin || undefined,
              senderName: row.sender_name || undefined
            });
          } else if (cid.startsWith('story_react_')) {
            dbItems.push({
              id: nid,
              kind: 'story_reaction',
              title: '✨ Reacción en tu historia',
              message: `${row.sender_name || 'Alguien'} reaccionó a tu historia con ${row.text || '💖'}`,
              avatar: row.sender_avatar || '/logo.svg',
              timestamp: timeLabel,
              read: readIds.has(nid),
              contactPin: actorPin || undefined,
              senderName: row.sender_name || undefined
            });
          }
        });
        mergeAndSave([...pendingItems, ...dbItems]);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, currentUser?.pin, currentUser?.id, posts.length, myStories.length, bubbleRequests.length, communityInvites.length, isNotificationsOpen, refreshTick]);

  const recordActivityNotification = (
    kind: ActivityNotification['kind'],
    title: string,
    message: string,
    avatar?: string,
    meta?: Partial<Pick<ActivityNotification, 'communityId' | 'contactPin' | 'senderName' | 'broadcastId'>>
  ) => {
    const newItem: ActivityNotification = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      title,
      message,
      avatar,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: false,
      ...meta
    };
    const newKey = `${kind}|${title.trim().toLowerCase()}|${message.trim().toLowerCase()}`;
    setActivityNotifications((prev) => {
      const deduped = prev.filter(
        (existing) =>
          `${existing.kind}|${existing.title.trim().toLowerCase()}|${existing.message.trim().toLowerCase()}` !== newKey
      );
      const next = [newItem, ...deduped].slice(0, 40);
      try {
        if (currentUser?.pin) {
          localStorage.setItem(`burbuja_activity_${currentUser.pin.toUpperCase()}`, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
  };

  const isDetoxActive = currentUser?.status === 'desconectado';

  const canPullRefresh =
    isLoggedIn &&
    !isDetoxActive &&
    !isPullRefreshing &&
    !activeDirectChatContact &&
    !isNotificationsOpen &&
    !isSuperadminOpen &&
    (!selectedCommunity || selectedCommunity.id === 'none' || activeTab !== 'comunidades');

  const handlePullTouchStart = (e: React.TouchEvent) => {
    if (!canPullRefresh || window.scrollY > 2) return;
    pullStartYRef.current = e.touches[0].clientY;
  };

  const handlePullTouchMove = (e: React.TouchEvent) => {
    if (pullStartYRef.current === null || !canPullRefresh) return;
    if (window.scrollY > 2) {
      pullStartYRef.current = null;
      setPullDistance(0);
      return;
    }
    const deltaY = e.touches[0].clientY - pullStartYRef.current;
    if (deltaY > 8) {
      setPullDistance(Math.min(84, Math.round(deltaY * 0.45)));
    } else {
      setPullDistance(0);
    }
  };

  const handlePullTouchEnd = () => {
    if (pullStartYRef.current === null) return;
    pullStartYRef.current = null;
    if (pullDistance >= 54) {
      setIsPullRefreshing(true);
      setPullDistance(54);
      setRefreshTick((t) => t + 1);
      window.dispatchEvent(new Event('focus'));
      window.setTimeout(() => {
        setIsPullRefreshing(false);
        setPullDistance(0);
      }, 900);
    } else {
      setPullDistance(0);
    }
  };

  const triggerMsnToast = (toast: MSNToast) => {
    // Registrar automáticamente actualizaciones relevantes en la campanita
    if (toast.id.startsWith('toast-like-')) {
      recordActivityNotification('like', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-comment-')) {
      recordActivityNotification('comment', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-story-react-')) {
      recordActivityNotification('story_reaction', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-incoming-req-')) {
      recordActivityNotification('request', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-comm-inv-')) {
      recordActivityNotification('invite', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-birthday-')) {
      recordActivityNotification('birthday', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-game-')) {
      recordActivityNotification('game', toast.title, toast.message, toast.avatar);
    } else if (toast.id.startsWith('toast-status-')) {
      recordActivityNotification('status', toast.title, toast.message, toast.avatar);
    }

    // Si el usuario está en modo Detox / Desconectado, silenciar notificaciones entrantes
    if (
      isDetoxActive &&
      (toast.id.startsWith('toast-dm-') ||
        toast.id.startsWith('toast-incoming-req-') ||
        toast.id.startsWith('toast-comm-inv-') ||
        toast.id.startsWith('toast-like-') ||
        toast.id.startsWith('toast-comment-') ||
        toast.id.startsWith('toast-story-react-') ||
        toast.id.startsWith('toast-fcm-') ||
        toast.id.startsWith('toast-push-'))
    ) {
      return;
    }
    playMsnOnlineChime();
    setToasts(prev => [...prev.slice(-2), toast]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== toast.id));
    }, 4500);
  };

  // Felicitación automática de ¡Feliz Cumpleaños! (una vez al año, con toast + push FCM + mensaje oficial)
  useEffect(() => {
    if (!isLoggedIn || !currentUser?.birthDate || !currentUser?.pin) return;
    const match = String(currentUser.birthDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return;

    const now = new Date();
    const todayMonth = String(now.getMonth() + 1).padStart(2, '0');
    const todayDay = String(now.getDate()).padStart(2, '0');
    if (match[2] !== todayMonth || match[3] !== todayDay) return;

    const cleanPin = currentUser.pin.toUpperCase().trim();
    const yearKey = `burbuja_bday_wished_${cleanPin}_${now.getFullYear()}`;
    try {
      if (localStorage.getItem(yearKey) === '1') return;
      localStorage.setItem(yearKey, '1');
    } catch {}

    const firstName = (currentUser.name || 'amigx').split(' ')[0];
    const bdayMsg = `🎂 ¡Feliz Cumpleaños, ${firstName}! Toda la comunidad Burbuja LGBTIQA+ te desea un día lleno de amor, orgullo y alegría 🏳️‍🌈✨`;

    triggerMsnToast({
      id: `toast-birthday-${now.getFullYear()}`,
      title: `🎂 ¡Feliz Cumpleaños, ${firstName}!`,
      message: 'Desde Burbuja LGBTIQA+ te deseamos un día maravilloso lleno de amor y orgullo 🏳️‍🌈🎉',
      avatar: '/logo.svg'
    });

    // Enviar notificación push FCM de cumpleaños desde la app
    pushNotificationService.sendBackgroundPush({
      targetPins: [cleanPin],
      title: `🎂 ¡Feliz Cumpleaños, ${firstName}!`,
      body: 'Desde Burbuja LGBTIQA+ te deseamos un día maravilloso lleno de amor y orgullo 🏳️‍🌈🎉',
      type: 'general',
      icon: '/bubble-icon-192.png',
      tag: `birthday-${cleanPin}-${now.getFullYear()}`
    });

    // Enviar mensaje oficial de cumpleaños al chat con Burbuja LGBTIQ (si no es la cuenta oficial)
    if (cleanPin !== SUPERADMIN_PIN) {
      const dmId = `dm_${[cleanPin, SUPERADMIN_PIN].sort().join('_')}`;
      encryptChatText(dmId, bdayMsg).then((encBdayMsg) => {
        supabase
          .from('chat_messages')
          .insert({
            id: `dm-bday-${cleanPin}-${now.getFullYear()}`,
            community_id: dmId,
            sender_name: 'Burbuja LGBTIQ',
            sender_avatar: '/logo.svg',
            sender_pronouns: 'Oficial',
            text: encBdayMsg
          })
          .then(() => {});
      });
    }
  }, [isLoggedIn, currentUser?.birthDate, currentUser?.pin, currentUser?.name]);

  // Status Handlers
  const handleUpdateStatus = (newStatus: UserStatus, customLabel?: string, customColor?: string) => {
    const wasDetox = currentUser.status === 'desconectado';
    const profileUpdates: Partial<UserProfile> = {
      status: newStatus,
      ...(customLabel !== undefined ? { customStatusLabel: customLabel } : {}),
      ...(customColor !== undefined ? { customStatusColor: customColor } : {})
    };

    setCurrentUser(prev => ({ ...prev, ...profileUpdates }));
    authService.updateProfile(currentUser.id, profileUpdates);

    // Difundir cambio de estado a otros usuarios conectados en tiempo real
    try {
      const encodedStatus = encodeStatusForDb(newStatus, customLabel, customColor);
      const statusBroadcastChannel = supabase.channel('burbuja_status_broadcast');
      statusBroadcastChannel.send({
        type: 'broadcast',
        event: 'user_status_changed',
        payload: {
          userId: currentUser.id,
          userName: currentUser.name,
          userAvatar: currentUser.avatar,
          userPin: currentUser.pin,
          newStatus: encodedStatus,
          customStatusLabel: customLabel,
          customStatusColor: customColor,
          prevStatus: currentUser.status
        }
      });
    } catch (e) {
      console.warn('Error al transmitir cambio de estado:', e);
    }

    // Reconnecting from Detox
    if (wasDetox && newStatus !== 'desconectado') {
      playMsnOnlineChime();
      triggerMsnToast({
        id: `toast-reconnect-${Date.now()}`,
        title: '¡De vuelta a la Burbuja!',
        message: bufferedToastsCount > 0 
          ? `Te pusiste al día. Tienes ${bufferedToastsCount} novedades comunitarias.` 
          : 'Reconectadx con éxito. Todos los canales restaurados.',
        avatar: currentUser.avatar
      });
      setBufferedToastsCount(0);
    } else if (newStatus === 'desconectado') {
      triggerMsnToast({
        id: `toast-detox-${Date.now()}`,
        title: 'Modo Desconectado Activo',
        message: 'Entrando en Modo Detox. Tus contactos te verán desconectadx.',
        avatar: currentUser.avatar
      });
    } else if (customLabel) {
      triggerMsnToast({
        id: `toast-status-${Date.now()}`,
        title: 'Estado Actualizado',
        message: `Ahora tus contactos te ven como: "${customLabel}"`,
        avatar: currentUser.avatar
      });
    }
  };

  const handleUpdatePersonalMessage = (msg: string) => {
    setCurrentUser(prev => ({ ...prev, personalMessage: msg }));
    authService.updateProfile(currentUser.id, { personalMessage: msg });
    triggerMsnToast({
      id: `toast-msg-${Date.now()}`,
      title: 'Mensaje Actualizado',
      message: `Tus contactos ahora leen: "${msg.slice(0, 30)}..."`,
      avatar: currentUser.avatar
    });
  };

  const handleUpdateProfile = (updates: Partial<UserProfile>) => {
    setCurrentUser(prev => ({ ...prev, ...updates }));
    authService.updateProfile(currentUser.id, updates);
    triggerMsnToast({
      id: `toast-profile-${Date.now()}`,
      title: '¡Perfil Actualizado! ✨',
      message: 'Tus cambios en foto, nombre, pronombres y música se han guardado en la nube.',
      avatar: updates.avatar || currentUser.avatar
    });
  };

  const handleToggleWhatsAppBridge = () => {
    const nextVal = !currentUser.allowWhatsAppBridge;
    setCurrentUser(prev => ({ ...prev, allowWhatsAppBridge: nextVal }));
    authService.updateProfile(currentUser.id, { allowWhatsAppBridge: nextVal });
  };

  const handleAddContact = (newContact: Contact) => {
    setContacts(prev => {
      if (prev.some(c => c.pin === newContact.pin)) return prev;
      const updated = [newContact, ...prev];
      if (currentUser?.pin) {
        try {
          localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
  };

  const handleSelectCommunity = (comm: Community) => {
    setSelectedCommunity(comm);
    if (!comm || comm.id === 'none') return;

    // Cargar publicaciones reales de la comunidad desde Supabase + caché local
    mediaContentService.fetchCommunityPosts(comm.id).then((loadedPosts) => {
      if (loadedPosts.length > 0) {
        setPosts(prev => {
          const others = prev.filter(p => p.communityId !== comm.id);
          return [...loadedPosts, ...others];
        });
      }
    });

    supabase
      .from('chat_messages')
      .select('*')
      .eq('community_id', comm.id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (data && data.length > 0) {
          setChatMessages(
            data.map((m: any) => ({
              id: m.id,
              communityId: m.community_id,
              senderName: m.sender_name,
              senderAvatar: m.sender_avatar || '',
              senderPronouns: m.sender_pronouns || '',
              text: m.text,
              timestamp: m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ahora',
              isZump: !!m.is_zump,
              isModerator: !!m.is_moderator,
              audioUrl: m.audio_url,
              audioDurationSeconds: m.audio_duration_seconds,
              imageUrl: m.image_url
            }))
          );
        } else {
          setChatMessages([]);
        }
      });
  };

  // Cargar historias de 24h activas de mis contactos y las mías desde Supabase
  useEffect(() => {
    if (!isLoggedIn || !currentUser?.pin) return;
    const pins = [currentUser.pin, SUPERADMIN_PIN, ...contacts.map(c => c.pin)].filter(Boolean);
    mediaContentService.fetchActiveStoriesByPins(pins).then((storiesByPin) => {
      const myPinKey = currentUser.pin.toUpperCase().trim();
      if (storiesByPin[myPinKey] && storiesByPin[myPinKey].length > 0) {
        setMyStories(storiesByPin[myPinKey]);
      }
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const activeOfficialFromDb = (storiesByPin[SUPERADMIN_PIN] || []).filter(
        (s) => s.id !== 'official-welcome-1' && (!s.createdAt || new Date(s.createdAt).getTime() > cutoff)
      );
      setOfficialStories(prev => {
        const merged = [...activeOfficialFromDb];
        prev.forEach(s => {
          const isStillFresh =
            s.id !== 'official-welcome-1' &&
            !!s.createdAt &&
            new Date(s.createdAt).getTime() > cutoff;
          if (isStillFresh && !merged.some(x => x.id === s.id)) {
            merged.push(s);
          }
        });
        try {
          localStorage.setItem('burbuja_official_stories', JSON.stringify(merged));
        } catch {}
        return merged;
      });
      setContacts(prev =>
        prev.map(c => {
          const k = (c.pin || '').toUpperCase().trim();
          if (storiesByPin[k] && storiesByPin[k].length > 0) {
            return { ...c, stories: storiesByPin[k] };
          }
          return c;
        })
      );
    });
  }, [isLoggedIn, currentUser.pin, contacts.length]);

  const handlePublishCommunityPost = async (payload: MediaStudioPayload) => {
    if (!selectedCommunity || selectedCommunity.id === 'none') return;

    const extractedTags = (payload.content.match(/#[\wáéíóúñÁÉÍÓÚÑ]+/g) || []).map(t => t.slice(1));
    const newPost: CommunityPost = {
      id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      communityId: selectedCommunity.id,
      type: payload.type,
      creatorName: currentUser.name,
      creatorAvatar: currentUser.avatar || '/logo.svg',
      creatorPin: currentUser.pin,
      title: payload.title,
      content: payload.content,
      mediaUrl: payload.mediaUrl,
      mediaUrls: payload.mediaUrls,
      videoUrl: payload.videoUrl,
      audioUrl: payload.audioUrl,
      audioDurationSeconds: payload.audioDurationSeconds,
      audioEffect: payload.audioEffect,
      musicTrack: payload.musicTrack,
      musicPreviewUrl: payload.musicPreviewUrl,
      tags: extractedTags,
      likes: 0,
      commentsCount: 0,
      postBg: payload.postBg,
      textColor: payload.textColor,
      textFont: payload.textFont,
      textFrame: payload.textFrame,
      filterCss: payload.filterCss,
      trimStart: payload.trimStart,
      trimEnd: payload.trimEnd,
      overlayText: payload.overlayText,
      overlayImageUrl: payload.overlayImageUrl,
      isSensitive: payload.isSensitive,
      allowRepost: payload.allowRepost !== false,
      pollQuestion: payload.pollQuestion,
      pollOptions: payload.pollOptions,
      createdAt: new Date().toISOString()
    };

    setPosts(prev => [newPost, ...prev]);
    await mediaContentService.publishCommunityPost(newPost);

    triggerMsnToast({
      id: `toast-post-${Date.now()}`,
      title: '¡Publicado en la Comunidad! 🫧',
      message: `Tu contenido ya es visible en ${selectedCommunity.name}.`,
      avatar: currentUser.avatar
    });
  };

  const handleCreateCommunity = (newCommunity: Community) => {
    setCommunities(prev => [newCommunity, ...prev]);
    setSelectedCommunity(newCommunity);
    setActiveTab('comunidades');

    try {
      const savedJoined = JSON.parse(localStorage.getItem(`burbuja_joined_communities_${currentUser.id}`) || '[]');
      if (!savedJoined.includes(newCommunity.id)) {
        localStorage.setItem(`burbuja_joined_communities_${currentUser.id}`, JSON.stringify([...savedJoined, newCommunity.id]));
      }
    } catch {}

    supabase.from('communities').insert([{
      id: newCommunity.id,
      name: newCommunity.name,
      description: newCommunity.description,
      category: newCommunity.category,
      is_closed: !!newCommunity.isClosed,
      pin_code: newCommunity.pinCode || null,
      icon: newCommunity.icon || '🫧',
      creator_id: currentUser.id
    }]).then(() => {
      // Registrar automáticamente al creador como miembro administrador en Supabase
      supabase.from('community_members').insert([{
        community_id: newCommunity.id,
        user_id: currentUser.id,
        user_name: currentUser.name,
        user_avatar: currentUser.avatar || '/logo.svg',
        user_pin: currentUser.pin,
        role: 'admin'
      }]).then(() => {});
    });
    triggerMsnToast({
      id: `toast-comm-${Date.now()}`,
      title: '¡Comunidad Creada!',
      message: `Eres 👑 Administrador de "${newCommunity.name}".`,
      avatar: newCommunity.icon
    });
  };

  const handleUpdateCommunity = (communityId: string, updates: Partial<Community>) => {
    setCommunities(prev =>
      prev.map(c => (c.id === communityId ? { ...c, ...updates } : c))
    );
    setSelectedCommunity(prev => (prev.id === communityId ? { ...prev, ...updates } : prev));
    if (managingCommunity?.id === communityId) {
      setManagingCommunity(prev => (prev ? { ...prev, ...updates } : null));
    }
  };

  const handleUpdateMemberRole = (communityId: string, userId: string, newRole: CommunityRole) => {
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId && c.members) {
          const updatedMembers = c.members.map(m =>
            m.userId === userId ? { ...m, role: newRole } : m
          );
          return { ...c, members: updatedMembers };
        }
        return c;
      })
    );
    setSelectedCommunity(prev => {
      if (prev.id === communityId && prev.members) {
        return {
          ...prev,
          members: prev.members.map(m => (m.userId === userId ? { ...m, role: newRole } : m))
        };
      }
      return prev;
    });
    if (managingCommunity?.id === communityId && managingCommunity.members) {
      setManagingCommunity(prev =>
        prev
          ? {
              ...prev,
              members: prev.members?.map(m => (m.userId === userId ? { ...m, role: newRole } : m))
            }
          : null
      );
    }
    triggerMsnToast({
      id: `toast-role-${Date.now()}`,
      title: 'Rol Comunitario Actualizado',
      message: `El rol ahora es: ${newRole === 'admin' ? '👑 Administrador' : newRole === 'moderador' ? '🛡️ Moderador' : '💬 Participante'}.`,
      avatar: currentUser.avatar
    });
  };

  const handleMuteMember = (communityId: string, userId: string, muteDurationText: string | null) => {
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId && c.members) {
          const updatedMembers = c.members.map(m =>
            m.userId === userId ? { ...m, isMutedUntil: muteDurationText || undefined } : m
          );
          return { ...c, members: updatedMembers };
        }
        return c;
      })
    );
    setSelectedCommunity(prev => {
      if (prev.id === communityId && prev.members) {
        return {
          ...prev,
          members: prev.members.map(m =>
            m.userId === userId ? { ...m, isMutedUntil: muteDurationText || undefined } : m
          )
        };
      }
      return prev;
    });
    if (managingCommunity?.id === communityId && managingCommunity.members) {
      setManagingCommunity(prev =>
        prev
          ? {
              ...prev,
              members: prev.members?.map(m =>
                m.userId === userId ? { ...m, isMutedUntil: muteDurationText || undefined } : m
              )
            }
          : null
      );
    }
    triggerMsnToast({
      id: `toast-mute-${Date.now()}`,
      title: muteDurationText ? 'Miembro Silenciado' : 'Silencio Revocado',
      message: muteDurationText ? `El usuario ha sido vetado: ${muteDurationText}.` : 'El usuario puede volver a participar en el chat.',
      avatar: currentUser.avatar
    });
  };

  const handleRemoveMember = (communityId: string, userId: string) => {
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId && c.members) {
          const updatedMembers = c.members.filter(m => m.userId !== userId);
          return { ...c, members: updatedMembers, memberCount: Math.max(1, c.memberCount - 1) };
        }
        return c;
      })
    );
    setSelectedCommunity(prev => {
      if (prev.id === communityId && prev.members) {
        return {
          ...prev,
          members: prev.members.filter(m => m.userId !== userId),
          memberCount: Math.max(1, prev.memberCount - 1)
        };
      }
      return prev;
    });
    if (managingCommunity?.id === communityId && managingCommunity.members) {
      setManagingCommunity(prev =>
        prev
          ? {
              ...prev,
              members: prev.members?.filter(m => m.userId !== userId),
              memberCount: Math.max(1, prev.memberCount - 1)
            }
          : null
      );
    }
    triggerMsnToast({
      id: `toast-kick-${Date.now()}`,
      title: 'Miembro Expulsado',
      message: 'Se ha sacado al usuario de la comunidad de forma segura.',
      avatar: currentUser.avatar
    });
  };

  const handleAcceptRequest = (communityId: string, requestId: string) => {
    let acceptedUser: { id: string; name: string; avatar: string; pin: string } | null = null;
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId) {
          const req = c.pendingRequests?.find(r => r.id === requestId);
          if (req) {
            acceptedUser = { id: req.userId, name: req.userName, avatar: req.userAvatar, pin: req.userPin };
            const updatedRequests = (c.pendingRequests || []).filter(r => r.id !== requestId);
            const newMember: CommunityMember = {
              userId: req.userId,
              userName: req.userName,
              userAvatar: req.userAvatar,
              userPin: req.userPin,
              role: 'participante',
              joinedAt: 'Recién aceptado'
            };
            return {
              ...c,
              pendingRequests: updatedRequests,
              members: [...(c.members || []), newMember],
              memberCount: c.memberCount + 1
            };
          }
        }
        return c;
      })
    );
    if (selectedCommunity.id === communityId) {
      setSelectedCommunity(prev => {
        const req = prev.pendingRequests?.find(r => r.id === requestId);
        if (req) {
          return {
            ...prev,
            pendingRequests: (prev.pendingRequests || []).filter(r => r.id !== requestId),
            members: [
              ...(prev.members || []),
              {
                userId: req.userId,
                userName: req.userName,
                userAvatar: req.userAvatar,
                userPin: req.userPin,
                role: 'participante',
                joinedAt: 'Recién aceptado'
              }
            ],
            memberCount: prev.memberCount + 1
          };
        }
        return prev;
      });
    }
    triggerMsnToast({
      id: `toast-accepted-${Date.now()}`,
      title: 'Solicitud Aprobada',
      message: 'El participante ha sido admitido en el espacio seguro.',
      avatar: acceptedUser ? (acceptedUser as any).avatar : currentUser.avatar
    });
  };

  const handleRejectRequest = (communityId: string, requestId: string) => {
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId) {
          return {
            ...c,
            pendingRequests: (c.pendingRequests || []).filter(r => r.id !== requestId)
          };
        }
        return c;
      })
    );
    if (selectedCommunity.id === communityId) {
      setSelectedCommunity(prev => ({
        ...prev,
        pendingRequests: (prev.pendingRequests || []).filter(r => r.id !== requestId)
      }));
    }
    triggerMsnToast({
      id: `toast-reject-${Date.now()}`,
      title: 'Solicitud Denegada',
      message: 'Se rechazó la solicitud de ingreso.',
      avatar: currentUser.avatar
    });
  };

  const handleAddMemberByPin = (communityId: string, pin: string): boolean => {
    const contactMatch = contacts.find(c => c.pin.toUpperCase() === pin.toUpperCase());
    if (!contactMatch) return false;

    let added = false;
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId) {
          const alreadyMember = c.members?.some(m => m.userId === contactMatch.id || m.userPin === contactMatch.pin);
          if (alreadyMember) return c;
          added = true;
          const newMember: CommunityMember = {
            userId: contactMatch.id,
            userName: contactMatch.name,
            userAvatar: contactMatch.avatar,
            userPin: contactMatch.pin,
            role: 'participante',
            joinedAt: 'Invitado por PIN'
          };
          return {
            ...c,
            members: [...(c.members || []), newMember],
            memberCount: c.memberCount + 1
          };
        }
        return c;
      })
    );

    if (added && selectedCommunity.id === communityId) {
      setSelectedCommunity(prev => ({
        ...prev,
        members: [
          ...(prev.members || []),
          {
            userId: contactMatch.id,
            userName: contactMatch.name,
            userAvatar: contactMatch.avatar,
            userPin: contactMatch.pin,
            role: 'participante',
            joinedAt: 'Invitado por PIN'
          }
        ],
        memberCount: prev.memberCount + 1
      }));
    }
    return added;
  };

  const handleOpenReportMember = (member: CommunityMember) => {
    const contactRef: Contact = {
      id: member.userId,
      name: member.userName,
      pronouns: 'Elle',
      avatar: member.userAvatar,
      pin: member.userPin,
      referredByPin: 'BL-9842K',
      referredByName: 'Alex Rivera',
      status: 'disponible',
      personalMessage: 'Miembro de comunidad',
      currentSong: '',
      allowWhatsAppBridge: false,
      stories: []
    };
    setIsCommunityRolesOpen(false);
    setReportTargetContact(contactRef);
  };

  const handleTogglePinCommunity = (communityId: string) => {
    let nowPinned = false;
    let targetName = '';
    setCommunities(prev => {
      const targetComm = prev.find(c => c.id === communityId);
      const willPin = !targetComm?.isPinned;
      nowPinned = willPin;
      targetName = targetComm?.name || '';

      const updated = prev.map(c => {
        if (c.id === communityId) {
          return { ...c, isPinned: willPin };
        }
        // Solo se puede fijar uno: si se fija este, cualquier otro se des-fija
        if (willPin) {
          return { ...c, isPinned: false };
        }
        return c;
      });

      try {
        const pinnedIds = willPin ? [communityId] : [];
        localStorage.setItem('burbuja_pinned_communities', JSON.stringify(pinnedIds));
      } catch {}

      return updated;
    });

    triggerMsnToast({
      id: `toast-pin-${Date.now()}`,
      title: nowPinned ? '📌 Grupo Fijado' : '📌 Grupo Desfijado',
      message: nowPinned
        ? `"${targetName}" ahora aparecerá fijado de primero.`
        : `"${targetName}" vuelve al orden habitual.`,
      avatar: currentUser.avatar
    });
  };

  const handleSendMessage = (
    text: string, 
    isZump: boolean = false,
    media?: { audioUrl?: string; audioDurationSeconds?: number; imageUrl?: string }
  ) => {
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      communityId: selectedCommunity.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar || '/logo.svg',
      senderPronouns: currentUser.pronouns || '',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isZump,
      audioUrl: media?.audioUrl,
      audioDurationSeconds: media?.audioDurationSeconds,
      imageUrl: media?.imageUrl
    };
    setChatMessages(prev => [...prev, newMsg]);

    // Persistir mensaje grupal en Supabase para que no desaparezca al salir y volver a entrar
    if (selectedCommunity.id && selectedCommunity.id !== 'none') {
      supabase
        .from('chat_messages')
        .insert([{
          id: newMsg.id,
          community_id: selectedCommunity.id,
          sender_name: newMsg.senderName,
          sender_avatar: newMsg.senderAvatar,
          sender_pronouns: newMsg.senderPronouns,
          text: newMsg.text,
          is_zump: !!isZump,
          audio_url: media?.audioUrl || null,
          audio_duration_seconds: media?.audioDurationSeconds || null,
          image_url: media?.imageUrl || null
        }])
        .then(({ error }) => {
          if (error) console.warn('Error guardando mensaje grupal en Supabase:', error.message);
        });
    }

    // Actualizar última actividad para que el grupo suba al primer lugar de los no fijados
    const nowIso = new Date().toISOString();
    setCommunities(prev =>
      prev.map(c => (c.id === selectedCommunity.id ? { ...c, lastActivityAt: nowIso } : c))
    );
    setSelectedCommunity(prev => (prev.id === selectedCommunity.id ? { ...prev, lastActivityAt: nowIso } : prev));

    // Notificación push en segundo plano a los miembros de la comunidad
    if (selectedCommunity.id && selectedCommunity.id !== 'none') {
      pushNotificationService.sendBackgroundPush({
        targetCommunityId: selectedCommunity.id,
        excludePin: currentUser.pin,
        title: 'Burbuja LGBTIQA+',
        body: isZump
          ? `${currentUser.name} ha enviado un zumbido ⚡ en ${selectedCommunity.name}`
          : `${currentUser.name} ha mandado un mensaje en ${selectedCommunity.name}.`,
        type: isZump ? 'zump' : 'community_message',
        icon: '/bubble-icon-192.png',
        tag: `comm-${selectedCommunity.id}`,
        communityId: selectedCommunity.id,
        senderPin: currentUser.pin,
      });
    }
  };

  const handleTriggerZump = () => {
    setIsZumping(true);
    setTimeout(() => setIsZumping(false), 700);
  };

  const handlePublishMyStory = async (payload: MediaStudioPayload) => {
    const newStory: StoryItem = {
      id: `story-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: payload.type === 'poll' ? 'text' : payload.type,
      mediaUrl: payload.mediaUrl || '',
      mediaUrls: payload.mediaUrls,
      videoUrl: payload.videoUrl,
      audioUrl: payload.audioUrl,
      audioDurationSeconds: payload.audioDurationSeconds,
      audioEffect: payload.audioEffect,
      caption: payload.content,
      postBg: payload.postBg,
      textColor: payload.textColor,
      textFont: payload.textFont,
      textFrame: payload.textFrame,
      filterCss: payload.filterCss,
      trimStart: payload.trimStart,
      trimEnd: payload.trimEnd,
      overlayText: payload.overlayText,
      overlayImageUrl: payload.overlayImageUrl,
      musicTrack: payload.musicTrack,
      musicPreviewUrl: payload.musicPreviewUrl,
      isSensitive: payload.isSensitive,
      allowRepost: payload.allowRepost !== false,
      timestamp: 'Justo ahora',
      createdAt: new Date().toISOString(),
      reactions: []
    };

    if (payload.isOfficialStory) {
      setOfficialStories(prev => {
        const updated = [newStory, ...prev];
        try {
          localStorage.setItem('burbuja_official_stories', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      await mediaContentService.publishStory(SUPERADMIN_PIN, 'Burbuja LGBTIQ', '/logo.svg', newStory);
      setIsOfficialStoryCreation(false);
      triggerMsnToast({
        id: `toast-off-story-${Date.now()}`,
        title: '📢 Estado Oficial Publicado',
        message: 'Tu estado ahora es visible para toda la comunidad, te tengan o no agregado.',
        avatar: '/logo.svg'
      });
    } else {
      setMyStories(prev => {
        const updated = [newStory, ...prev];
        try {
          localStorage.setItem(`burbuja_my_stories_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
        return updated;
      });
      await mediaContentService.publishStory(currentUser.pin, currentUser.name, currentUser.avatar, newStory);
      triggerMsnToast({
        id: `toast-story-${Date.now()}`,
        title: 'Historia Publicada (24h)',
        message: 'Tu historia ya está visible para tu red de contactos.',
        avatar: currentUser.avatar
      });
    }
  };

  // Compartir una publicación de comunidad en mis Historias (24h) con enlace para descubrir y unirse
  const handleSharePostToStory = async (post: CommunityPost, community: Community) => {
    const sharedStory: StoryItem = {
      id: `story-share-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type: post.type === 'poll' ? 'text' : post.type,
      mediaUrl: post.mediaUrl || '',
      mediaUrls: post.mediaUrls,
      videoUrl: post.videoUrl,
      audioUrl: post.audioUrl,
      audioDurationSeconds: post.audioDurationSeconds,
      audioEffect: post.audioEffect,
      caption: post.content || post.title || `Mira esta publicación en ${community.name} 🫧`,
      postBg: post.postBg,
      textColor: post.textColor,
      textFont: post.textFont,
      textFrame: post.textFrame,
      filterCss: post.filterCss,
      trimStart: post.trimStart,
      trimEnd: post.trimEnd,
      overlayText: post.overlayText,
      overlayImageUrl: post.overlayImageUrl,
      musicTrack: post.musicTrack,
      musicPreviewUrl: post.musicPreviewUrl,
      isSensitive: post.isSensitive,
      sharedFromCommunity: {
        id: community.id,
        name: community.name,
        icon: community.icon,
        postId: post.id,
        creatorName: post.creatorName
      },
      timestamp: 'Justo ahora',
      createdAt: new Date().toISOString(),
      reactions: []
    };

    setMyStories(prev => {
      const updated = [sharedStory, ...prev];
      try {
        localStorage.setItem(`burbuja_my_stories_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
    await mediaContentService.publishStory(currentUser.pin, currentUser.name, currentUser.avatar, sharedStory);
    triggerMsnToast({
      id: `toast-share-story-${Date.now()}`,
      title: '¡Compartido en tus Historias! 🫧',
      message: `Quien vea tu historia podrá tocar el botón para unirse a "${community.name}".`,
      avatar: currentUser.avatar
    });
  };

  // Abrir y unirse a una comunidad descubierta desde una Historia compartida
  const handleJoinCommunityFromStory = (communityId: string) => {
    const targetComm = communities.find(c => c.id === communityId);
    if (!targetComm) {
      setActiveTab('comunidades');
      setIsExploreOpen(true);
      return;
    }

    if (!targetComm.isJoined) {
      const updatedComm: Community = {
        ...targetComm,
        isJoined: true,
        memberCount: (targetComm.memberCount || 0) + 1,
        members: [
          ...(targetComm.members || []),
          {
            userId: currentUser.id,
            userName: currentUser.name,
            userAvatar: currentUser.avatar,
            userPin: currentUser.pin,
            role: 'participante',
            joinedAt: 'Hoy'
          }
        ]
      };
      setCommunities(prev => prev.map(c => (c.id === communityId ? updatedComm : c)));
      setActiveTab('comunidades');
      handleSelectCommunity(updatedComm);
      triggerMsnToast({
        id: `toast-join-story-${Date.now()}`,
        title: `¡Te uniste a ${targetComm.name}! 🌈`,
        message: 'Descubriste esta comunidad desde una historia de 24h.',
        avatar: currentUser.avatar
      });
    } else {
      setActiveTab('comunidades');
      handleSelectCommunity(targetComm);
    }
  };

  const handleDeleteMyStory = (storyId: string) => {
    mediaContentService.deleteStory(storyId);

    setMyStories(prev => {
      const updated = prev.filter(s => s.id !== storyId);
      try {
        localStorage.setItem(`burbuja_my_stories_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setOfficialStories(prev => {
      const updated = prev.filter(s => s.id !== storyId);
      try {
        localStorage.setItem('burbuja_official_stories', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setSelectedStoryContact(prev => {
      if (!prev) return null;
      const remaining = (prev.stories || []).filter(s => s.id !== storyId);
      return remaining.length > 0 ? { ...prev, stories: remaining } : null;
    });

    triggerMsnToast({
      id: `toast-del-story-${Date.now()}`,
      title: 'Historia eliminada 🗑️',
      message: 'Tu historia fue borrada correctamente.',
      avatar: currentUser.avatar
    });
  };

  const handleViewMyStory = () => {
    if (myStories.length === 0) return;
    const selfContact: Contact = {
      id: currentUser.id,
      name: currentUser.name,
      pronouns: currentUser.pronouns,
      avatar: currentUser.avatar,
      pin: currentUser.pin,
      status: currentUser.status,
      personalMessage: currentUser.personalMessage,
      currentSong: currentUser.currentSong,
      allowWhatsAppBridge: currentUser.allowWhatsAppBridge,
      stories: myStories
    };
    setSelectedStoryContact(selfContact);
  };

  const handleToggleBlockContact = (contact: Contact, reason?: string) => {
    const isNowBlocked = !contact.isBlockedByMe;
    setContacts(prev => {
      const updated = prev.map(c => {
        if (c.id === contact.id || (contact.pin && c.pin?.toUpperCase() === contact.pin.toUpperCase())) {
          return {
            ...c,
            isBlockedByMe: isNowBlocked,
            blockedAt: isNowBlocked ? 'Hoy' : undefined,
            blockReason: isNowBlocked ? (reason || 'Límites personales y tranquilidad') : undefined
          };
        }
        return c;
      });
      if (currentUser?.pin) {
        try {
          localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    setActiveDirectChatContact(prev => {
      if (!prev) return null;
      if (prev.id === contact.id || (contact.pin && prev.pin?.toUpperCase() === contact.pin.toUpperCase())) {
        return {
          ...prev,
          isBlockedByMe: isNowBlocked,
          blockedAt: isNowBlocked ? 'Hoy' : undefined,
          blockReason: isNowBlocked ? (reason || 'Límites personales y tranquilidad') : undefined
        };
      }
      return prev;
    });

    triggerMsnToast({
      id: `toast-block-${Date.now()}`,
      title: contact.isBlockedByMe ? 'Contacto Desbloqueado' : 'Contacto Bloqueado',
      message: contact.isBlockedByMe 
        ? `Has restaurado la interacción con ${contact.name}.`
        : `Has bloqueado a ${contact.name}. Motivo registrado con transparencia en Seguridad.`,
      avatar: contact.avatar
    });
  };

  const handleToggleMuteContact = (contact: Contact) => {
    const nextMuted = !contact.isMuted;
    setContacts(prev => {
      const updated = prev.map(c => {
        if ((contact.pin && c.pin?.toUpperCase() === contact.pin.toUpperCase()) || (contact.id && c.id === contact.id)) {
          return { ...c, isMuted: nextMuted };
        }
        return c;
      });
      if (currentUser?.pin) {
        try {
          localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    setActiveDirectChatContact(prev => {
      if (!prev) return null;
      if ((contact.pin && prev.pin?.toUpperCase() === contact.pin.toUpperCase()) || (contact.id && prev.id === contact.id)) {
        return { ...prev, isMuted: nextMuted };
      }
      return prev;
    });

    triggerMsnToast({
      id: `toast-mute-${Date.now()}`,
      title: nextMuted ? 'Contacto Silenciado 🔕' : 'Notificaciones Activadas 🔔',
      message: nextMuted 
        ? `No recibirás avisos de conexión ni cambios de estado de ${contact.name}.`
        : `Volverás a recibir avisos de conexión y estado de ${contact.name}.`,
      avatar: contact.avatar
    });
  };

  const handleToggleRadarVisible = (active: boolean) => {
    setCurrentUser(prev => {
      const updated = {
        ...prev,
        radarVisible: active
      };
      try {
        localStorage.setItem('burbuja_user', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (currentUser?.id && currentUser.id !== 'guest') {
      authService.updateProfile(currentUser.id, { radarVisible: active });
    }

    triggerMsnToast({
      id: `toast-radar-${Date.now()}`,
      title: active ? 'Tu Burbuja está Activa 🫧' : 'Burbuja Oculta 🫥',
      message: active 
        ? 'Ahora eres visible y puedes explorar personas cercanas.'
        : 'Tu burbuja ahora está oculta para explorar.',
      avatar: currentUser.avatar
    });
  };

  const handleSendConnectionRequest = (target: Contact, introMessage: string) => {
    setSentRadarPins(prev => [...prev, target.pin]);

    const isAdminSending = authService.isSuperadmin(currentUser) || currentUser.pin === SUPERADMIN_PIN;
    const cleanTargetPin = target.pin.toUpperCase().trim();
    const unhyphenTargetPin = cleanTargetPin.replace(/[^A-Z0-9]/g, '');

    const newReq: BubbleConnectionRequest = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fromUserId: currentUser.id,
      fromUserName: isAdminSending ? 'Burbuja LGBTIQ' : currentUser.name,
      fromUserAvatar: isAdminSending ? '/logo.svg' : (currentUser.avatar || '/logo.svg'),
      fromUserPronouns: isAdminSending ? 'Oficial' : (currentUser.pronouns || 'Comunidad'),
      fromUserPin: isAdminSending ? SUPERADMIN_PIN : currentUser.pin,
      introMessage: introMessage?.trim() || '¡Hola! Me gustaría conectar nuestras burbujas en Burbuja LGBTIQA+ 🫧',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      distanceKm: target.distanceKm || 0.5,
      city: currentUser.city || 'Barquisimeto & Lara',
      song: currentUser.currentSong || ''
    };

    // 1. Guardar en Supabase tabla connection_requests (sin duplicar si ya existe pendiente)
    supabase
      .from('connection_requests')
      .select('id')
      .eq('from_user_pin', newReq.fromUserPin)
      .ilike('to_user_pin', cleanTargetPin)
      .eq('status', 'pendiente')
      .not('intro_message', 'like', '[COMM_INVITE:%')
      .limit(1)
      .then(({ data: existingPending }) => {
        if (existingPending && existingPending.length > 0) return;
        supabase
          .from('connection_requests')
          .insert([{
            id: newReq.id,
            from_user_id: newReq.fromUserId,
            from_user_name: newReq.fromUserName,
            from_user_avatar: newReq.fromUserAvatar,
            from_user_pronouns: newReq.fromUserPronouns,
            from_user_pin: newReq.fromUserPin,
            to_user_pin: cleanTargetPin,
            intro_message: newReq.introMessage,
            distance_km: newReq.distanceKm,
            city: newReq.city,
            song: newReq.song,
            status: 'pendiente'
          }])
          .then(({ error }) => {
            if (error) console.warn('Supabase insert connection request error:', error);
          });
      });

    // 2. Persistir en localStorage bajo múltiples claves para garantizar recepción inmediata
    try {
      const keys = [
        `burbuja_requests_${cleanTargetPin}`,
        `burbuja_requests_${unhyphenTargetPin}`
      ];
      if (target.id) keys.push(`burbuja_requests_${target.id}`);

      keys.forEach(k => {
        const existing: BubbleConnectionRequest[] = JSON.parse(localStorage.getItem(k) || '[]');
        if (!existing.some(r => r.fromUserPin === newReq.fromUserPin)) {
          existing.unshift(newReq);
          localStorage.setItem(k, JSON.stringify(existing));
        }
      });
    } catch (e) {
      console.warn('Error al guardar solicitud localmente:', e);
    }

    triggerMsnToast({
      id: `toast-conn-${Date.now()}`,
      title: '¡Solicitud para Conectar Burbujas enviada! 🫧',
      message: `Le enviaste una invitación a ${target.name}.`,
      avatar: target.avatar
    });
  };

  const handleInviteContactToCommunity = (target: Contact, community: Community) => {
    const cleanTargetPin = (target.pin || '').toUpperCase().trim();
    const myCleanPin = (currentUser.pin || '').toUpperCase().trim();
    if (!cleanTargetPin || !community?.id) return;

    const inviteReqId = `cinv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const encodedTag = `[COMM_INVITE:${community.id}|${encodeURIComponent(community.name)}|${encodeURIComponent(community.icon || '🫧')}]`;
    supabase
      .from('connection_requests')
      .insert([{
        id: inviteReqId,
        from_user_id: currentUser.id,
        from_user_name: currentUser.name,
        from_user_avatar: currentUser.avatar || '/logo.svg',
        from_user_pronouns: currentUser.pronouns || 'Comunidad',
        from_user_pin: currentUser.pin,
        to_user_pin: cleanTargetPin,
        intro_message: `${encodedTag} ${currentUser.name} te invita a la comunidad "${community.name}".`,
        status: 'pendiente'
      }])
      .then(({ error }) => {
        if (error) console.warn('Error enviando invitación de comunidad:', error);
      });

    // Enviar tarjeta interactiva (Aceptar / Rechazar) al chat privado 1 a 1
    if (myCleanPin && myCleanPin !== cleanTargetPin) {
      const dmId = `dm_${[myCleanPin, cleanTargetPin].sort().join('_')}`;
      const isFounder = authService.isSuperadmin(currentUser);
      const chatCardText = encodeCommunityChatInvite({
        communityId: community.id,
        communityName: community.name,
        communityIcon: community.icon || '🫧',
        status: 'pending',
        inviterName: isFounder ? 'Burbuja LGBTIQ' : currentUser.name,
        requestId: inviteReqId
      });

      encryptChatText(dmId, chatCardText).then((encCard) => {
        supabase
          .from('chat_messages')
          .insert({
            id: `dm-cinv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            community_id: dmId,
            sender_name: isFounder ? 'Burbuja LGBTIQ' : currentUser.name,
            sender_avatar: isFounder ? '/logo.svg' : (currentUser.avatar || '/logo.svg'),
            sender_pronouns: isFounder ? 'Oficial' : (currentUser.pronouns || ''),
            text: encCard
          })
          .then(() => {});
      });

      pushNotificationService.sendBackgroundPush({
        targetPins: [cleanTargetPin],
        excludePin: myCleanPin,
        title: '🫧 Invitación a comunidad',
        body: `${currentUser.name} te ha invitado a unirte a "${community.name}".`,
        type: 'direct_message',
        senderPin: myCleanPin,
        tag: `comm-invite-${community.id}-${cleanTargetPin}`
      });
    }

    triggerMsnToast({
      id: `toast-sent-cinv-${Date.now()}`,
      title: 'Invitación enviada 🫧',
      message: `Invitaste a ${target.name} a "${community.name}" (enviada al chat).`,
      avatar: target.avatar
    });
  };

  const handleAcceptCommunityInvite = (invite: CommunityInviteItem) => {
    setCommunityInvites(prev => prev.filter(x => x.id !== invite.id));
    supabase
      .from('connection_requests')
      .update({ status: 'aceptada' })
      .eq('id', invite.id)
      .then(() => {});

    // Evitar duplicar miembro si ya existe en community_members
    supabase
      .from('community_members')
      .select('id')
      .eq('community_id', invite.communityId)
      .eq('user_id', currentUser.id)
      .limit(1)
      .then(({ data: existingMem }) => {
        if (existingMem && existingMem.length > 0) return;
        supabase
          .from('community_members')
          .insert([{
            community_id: invite.communityId,
            user_id: currentUser.id,
            user_name: currentUser.name,
            user_avatar: currentUser.avatar || '/logo.svg',
            user_pin: currentUser.pin,
            role: 'participante'
          }])
          .then(() => {});
      });

    setCommunities(prev => {
      const exists = prev.some(c => c.id === invite.communityId);
      if (exists) {
        return prev.map(c => {
          if (c.id !== invite.communityId) return c;
          const existingMembers = c.members || [];
          const alreadyIn = existingMembers.some(
            m => m.userId === currentUser.id || (m.userPin && m.userPin.toUpperCase() === currentUser.pin.toUpperCase())
          );
          if (alreadyIn) return { ...c, isJoined: true };
          const nextMembers = [
            ...existingMembers,
            {
              userId: currentUser.id,
              userName: currentUser.name,
              userAvatar: currentUser.avatar || '/logo.svg',
              userPin: currentUser.pin,
              role: 'participante' as CommunityRole,
              joinedAt: 'Hoy'
            }
          ];
          return { ...c, isJoined: true, members: nextMembers, memberCount: nextMembers.length };
        });
      }
      return [
        {
          id: invite.communityId,
          name: invite.communityName,
          description: `Te uniste por invitación de ${invite.fromUserName}.`,
          category: 'General',
          icon: invite.communityIcon || '🫧',
          isPinned: false,
          isJoined: true,
          isClosed: false,
          memberCount: 2,
          activeNow: 1,
          tags: [],
          members: []
        },
        ...prev
      ];
    });

    const foundComm = communities.find(c => c.id === invite.communityId);
    if (foundComm) {
      handleSelectCommunity({ ...foundComm, isJoined: true });
    }

    triggerMsnToast({
      id: `toast-joined-cinv-${Date.now()}`,
      title: `¡Te uniste a ${invite.communityName}! 🎉`,
      message: 'Ya eres parte de esta comunidad.',
      avatar: invite.fromUserAvatar
    });
  };

  const handleRejectCommunityInvite = (invite: CommunityInviteItem) => {
    setCommunityInvites(prev => prev.filter(x => x.id !== invite.id));
    supabase
      .from('connection_requests')
      .update({ status: 'rechazada' })
      .eq('id', invite.id)
      .then(() => {});
  };

  const handleAcceptBubbleRequest = (req: BubbleConnectionRequest) => {
    const cleanIntro = (req.introMessage || '').replace(/^\[INVITACION_PIN\]\s*/i, '').trim();
    const isPinInvitation = (req.introMessage || '').includes('[INVITACION_PIN]');

    const newContact: Contact = {
      id: req.fromUserId,
      name: req.fromUserName,
      pronouns: req.fromUserPronouns,
      avatar: req.fromUserAvatar,
      pin: req.fromUserPin,
      status: 'disponible',
      personalMessage: isPinInvitation
        ? '¡Bienvenidx a mi Burbuja! ✨'
        : cleanIntro || '¡Acabamos de conectar burbujas! ✨',
      currentSong: req.song || '',
      distanceKm: req.distanceKm,
      city: req.city,
      allowWhatsAppBridge: false,
      stories: []
    };

    // Si era una invitación con tu PIN, activar inmediatamente la cuenta del nuevo usuario en Supabase
    if (req.fromUserPin) {
      supabase
        .from('profiles')
        .update({ is_enabled: true })
        .eq('pin', req.fromUserPin.toUpperCase().trim())
        .then(() => {});
    }

    setContacts(prev => {
      if (prev.some(c => c.pin === newContact.pin)) return prev;
      const updated = [newContact, ...prev];
      if (currentUser?.pin) {
        try {
          localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    setBubbleRequests(prev => prev.filter(r => r.id !== req.id));

    // Actualizar estado en Supabase (incluyendo posibles duplicados del mismo remitente)
    supabase
      .from('connection_requests')
      .update({ status: 'aceptada' })
      .eq('from_user_pin', req.fromUserPin)
      .ilike('to_user_pin', currentUser.pin.toUpperCase().trim())
      .eq('status', 'pendiente')
      .then(() => {});
    supabase
      .from('connection_requests')
      .update({ status: 'aceptada' })
      .eq('id', req.id)
      .then(() => {});

    // Eliminar de localStorage del usuario receptor
    try {
      const localKey = `burbuja_requests_${currentUser.pin.toUpperCase()}`;
      const existing: BubbleConnectionRequest[] = JSON.parse(localStorage.getItem(localKey) || '[]');
      const filtered = existing.filter(r => r.id !== req.id && r.fromUserPin !== req.fromUserPin);
      localStorage.setItem(localKey, JSON.stringify(filtered));
    } catch {}

    // Agregar recíprocamente al solicitante en su lista de contactos guardada
    try {
      const senderKey = `burbuja_contacts_${req.fromUserPin.toUpperCase()}`;
      const senderContacts: Contact[] = JSON.parse(localStorage.getItem(senderKey) || '[]');
      if (!senderContacts.some(c => c.pin === currentUser.pin)) {
        senderContacts.unshift({
          id: currentUser.id,
          name: currentUser.name,
          pronouns: currentUser.pronouns,
          avatar: currentUser.avatar,
          pin: currentUser.pin,
          status: currentUser.status,
          personalMessage: currentUser.personalMessage,
          currentSong: currentUser.currentSong,
          city: currentUser.city,
          allowWhatsAppBridge: currentUser.allowWhatsAppBridge,
          stories: []
        });
        localStorage.setItem(senderKey, JSON.stringify(senderContacts));
      }
    } catch {}

    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.6 }
    });

    triggerMsnToast({
      id: `toast-connected-${Date.now()}`,
      title: '¡Burbujas Conectadas! 🫧✨',
      message: `Ahora puedes chatear directamente con ${req.fromUserName}.`,
      avatar: req.fromUserAvatar
    });
  };

  const handleRejectBubbleRequest = (reqId: string) => {
    const targetReq = bubbleRequests.find(r => r.id === reqId);
    const senderPinNorm = String(targetReq?.fromUserPin || '').toUpperCase().trim();
    setBubbleRequests(prev =>
      prev.filter(r => r.id !== reqId && (!senderPinNorm || String(r.fromUserPin || '').toUpperCase().trim() !== senderPinNorm))
    );
    supabase
      .from('connection_requests')
      .update({ status: 'rechazada' })
      .eq('id', reqId)
      .then(() => {});
    if (senderPinNorm) {
      supabase
        .from('connection_requests')
        .update({ status: 'rechazada' })
        .eq('from_user_pin', targetReq!.fromUserPin)
        .ilike('to_user_pin', currentUser.pin.toUpperCase().trim())
        .eq('status', 'pendiente')
        .then(() => {});
    }

    try {
      const localKey = `burbuja_requests_${currentUser.pin.toUpperCase()}`;
      const existing: BubbleConnectionRequest[] = JSON.parse(localStorage.getItem(localKey) || '[]');
      const filtered = existing.filter(r => r.id !== reqId);
      localStorage.setItem(localKey, JSON.stringify(filtered));
    } catch {}

    triggerMsnToast({
      id: `toast-reject-bubble-${Date.now()}`,
      title: 'Solicitud descartada',
      message: 'La invitación para conectar burbujas ha sido retirada.',
      avatar: currentUser.avatar
    });
  };

  const handleRemoveContact = (contact: Contact) => {
    setContacts(prev => {
      const updated = prev.filter(c => c.pin !== contact.pin && c.id !== contact.id);
      if (currentUser?.pin) {
        try {
          localStorage.setItem(`burbuja_contacts_${currentUser.pin.toUpperCase()}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    triggerMsnToast({
      id: `toast-rem-contact-${Date.now()}`,
      title: 'Contacto Eliminado',
      message: `Has eliminado a ${contact.name} de tus contactos.`,
      avatar: contact.avatar
    });
  };

  const handleLeaveCommunity = (communityId: string) => {
    const comm = communities.find(c => c.id === communityId);
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === communityId) {
          return {
            ...c,
            isJoined: false,
            memberCount: Math.max(0, c.memberCount - 1),
            members: c.members?.filter(m => m.userId !== currentUser.id)
          };
        }
        return c;
      })
    );

    if (selectedCommunity?.id === communityId) {
      setSelectedCommunity(emptyCommunityFallback);
    }

    try {
      const savedJoined = JSON.parse(localStorage.getItem(`burbuja_joined_communities_${currentUser.id}`) || '[]');
      const filtered = savedJoined.filter((id: string) => id !== communityId);
      localStorage.setItem(`burbuja_joined_communities_${currentUser.id}`, JSON.stringify(filtered));
    } catch {}

    supabase
      .from('community_members')
      .delete()
      .eq('community_id', communityId)
      .eq('user_id', currentUser.id)
      .then(() => {});

    triggerMsnToast({
      id: `toast-leave-comm-${Date.now()}`,
      title: 'Comunidad Abandonada',
      message: `Has salido de "${comm?.name || 'la comunidad'}".`,
      avatar: currentUser.avatar
    });
  };

  const handleDeleteCommunity = async (communityId: string) => {
    const targetComm = communities.find((c) => c.id === communityId);
    const commName = targetComm?.name || 'la comunidad';
    const myCleanPin = (currentUser.pin || '').toUpperCase().trim();

    // 1. Avisar primero a TODOS los miembros (antes de borrar community_members) vía FCM + aviso en vivo
    try {
      await pushNotificationService.sendBackgroundPush({
        targetCommunityId: communityId,
        excludePin: myCleanPin,
        title: '🫧 Comunidad eliminada',
        body: `La comunidad "${commName}" fue eliminada por ${currentUser.name}.`,
        type: 'broadcast',
        communityId,
        senderPin: myCleanPin,
        tag: `comm-deleted-${communityId}`
      });
    } catch {}

    try {
      await supabase.from('chat_messages').insert({
        id: `comm-del-${communityId}-${Date.now()}`,
        community_id: `comm_deleted_${communityId}`,
        sender_name: currentUser.name,
        sender_avatar: currentUser.avatar || '/logo.svg',
        sender_pronouns: myCleanPin,
        text: commName
      });
    } catch {}

    // 2. Eliminar publicaciones, chat grupal, membresías y la comunidad en Supabase
    try {
      await Promise.all([
        supabase.from('chat_messages').delete().eq('community_id', `post_${communityId}`),
        supabase.from('chat_messages').delete().eq('community_id', communityId),
        supabase.from('community_members').delete().eq('community_id', communityId)
      ]);
      await supabase.from('communities').delete().eq('id', communityId);
    } catch (err) {
      console.warn('Error eliminando comunidad en Supabase:', err);
    }

    // 3. Limpiar estado local y cachés
    setCommunities((prev) => {
      const next = prev.filter((c) => c.id !== communityId);
      try {
        localStorage.setItem('burbuja_cached_communities_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    setPosts((prev) => prev.filter((p) => p.communityId !== communityId));
    setSelectedCommunity((prev) => (prev.id === communityId ? emptyCommunityFallback : prev));
    setManagingCommunity((prev) => (prev?.id === communityId ? null : prev));

    try {
      const savedJoined = JSON.parse(localStorage.getItem(`burbuja_joined_communities_${currentUser.id}`) || '[]');
      const filtered = savedJoined.filter((id: string) => id !== communityId);
      localStorage.setItem(`burbuja_joined_communities_${currentUser.id}`, JSON.stringify(filtered));
    } catch {}

    triggerMsnToast({
      id: `toast-delete-comm-${Date.now()}`,
      title: '🗑️ Comunidad eliminada',
      message: `"${commName}" fue eliminada y se avisó a sus miembros.`,
      avatar: currentUser.avatar || '/logo.svg'
    });
  };

  const handleToggleUserEnabled = (userId: string) => {
    setManagedUsers(prev => {
      const target = prev.find(u => u.id === userId);
      const nextEnabled = target ? !target.isEnabled : true;
      if (target) {
        supabase
          .from('profiles')
          .update({ is_enabled: nextEnabled })
          .eq('pin', target.pin.toUpperCase().trim())
          .then(() => {});
      }
      return prev.map(u => (u.id === userId ? { ...u, isEnabled: nextEnabled } : u));
    });
  };

  const handleGrantInvitations = (userId: string, count: number) => {
    setManagedUsers(prev => {
      const target = prev.find(u => u.id === userId);
      const nextCount = target ? Math.max(0, target.invitationsRemaining + count) : Math.max(0, count);
      if (target) {
        supabase
          .from('profiles')
          .update({ invitations_remaining: nextCount })
          .eq('pin', target.pin.toUpperCase().trim())
          .then(() => {});
      }
      return prev.map(u => (u.id === userId ? { ...u, invitationsRemaining: nextCount } : u));
    });
  };

  const handleDeleteCommunityPost = async (postId: string, communityId: string) => {
    setPosts(prev => prev.filter(p => p.id !== postId));
    await mediaContentService.deleteCommunityPost(postId, communityId);
    triggerMsnToast({
      id: `toast-del-post-${Date.now()}`,
      title: 'Publicación eliminada 🗑️',
      message: 'Tu publicación fue borrada de la comunidad.',
      avatar: currentUser.avatar
    });
  };

  const handleToggleCommunityFreeze = (commId: string) => {
    setCommunities(prev =>
      prev.map(c => (c.id === commId ? { ...c, isFrozen: !c.isFrozen } : c))
    );
  };

  // Cargar avisos globales del Superadmin desde Supabase (para mostrar pendientes al abrir la app)
  useEffect(() => {
    if (!isLoggedIn || !currentUser?.pin) return;
    const cleanMyPin = currentUser.pin.toUpperCase().trim();
    const seenKey = `burbuja_seen_broadcasts_${cleanMyPin}`;

    supabase
      .from('chat_messages')
      .select('*')
      .eq('community_id', 'global_broadcast')
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (error || !data || data.length === 0) return;

        let seenIds: string[] = [];
        try {
          seenIds = JSON.parse(localStorage.getItem(seenKey) || '[]');
        } catch {}

        const loaded: GlobalBroadcast[] = [];
        let firstUnseen: GlobalBroadcast | null = null;
        const cutoffMs = Date.now() - 72 * 60 * 60 * 1000;

        for (const row of data) {
          try {
            const bc = JSON.parse(row.text) as GlobalBroadcast;
            if (!bc || !bc.id) continue;
            loaded.push(bc);

            const createdMs = row.created_at ? new Date(row.created_at).getTime() : Date.now();
            const senderPin = String(row.sender_pronouns || '').toUpperCase().trim();
            if (!firstUnseen && createdMs > cutoffMs && !seenIds.includes(bc.id) && senderPin !== cleanMyPin) {
              firstUnseen = bc;
            }
          } catch {}
        }

        if (loaded.length > 0) {
          setGlobalBroadcasts(prev => {
            const merged = [...loaded];
            prev.forEach(p => {
              if (!merged.some(m => m.id === p.id)) merged.push(p);
            });
            return merged;
          });
        }

        if (firstUnseen) {
          setActiveBroadcastBanner(firstUnseen);
          triggerMsnToast({
            id: `toast-bc-open-${firstUnseen.id}`,
            title: firstUnseen.urgency === 'alerta_seguridad' ? `🚨 ${firstUnseen.title}` : `📢 ${firstUnseen.title}`,
            message: firstUnseen.message,
            avatar: '/logo.svg'
          });
        }
      });
  }, [isLoggedIn, currentUser?.pin]);

  const handleBanOrFlagPost = async (post: CommunityPost, community: Community, reason: string) => {
    // 1. Ocultar inmediatamente en estado local y caché
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, isHiddenUnderReview: true, hiddenReason: reason, hiddenByName: currentUser.name }
          : p
      )
    );

    // 2. Persistir en Supabase para ocultar automáticamente a TODOS los usuarios en tiempo real
    try {
      await supabase.from('chat_messages').insert([{
        id: `flag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        community_id: `post_flag_${post.id}`,
        sender_name: currentUser.name,
        sender_avatar: currentUser.avatar || '/logo.svg',
        sender_pronouns: (currentUser.pin || '').toUpperCase().trim(),
        text: JSON.stringify({ hidden: true, reason, by: currentUser.name, communityId: community.id })
      }]);
    } catch (err) {
      console.warn('Error guardando baneo temporal de post:', err);
    }

    // 3. Enviar reporte formal al panel del Superadmin para evaluación
    handleSubmitReport({
      reportedUserId: post.creatorPin || post.creatorName,
      reportedUserName: post.creatorName,
      reportedUserAvatar: post.creatorAvatar || '/logo.svg',
      reportedUserPin: post.creatorPin || 'N/A',
      inviterPin: currentUser.pin || 'N/A',
      inviterName: `Reportado por ${currentUser.name}`,
      reason,
      detail: `[Publicación oculta automáticamente en "${community.name}"] Contenido: "${(post.content || post.title || 'Media').slice(0, 120)}"`
    });
  };

  const handleRestoreFlaggedPost = async (postId: string, communityId: string) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, isHiddenUnderReview: false, hiddenReason: undefined, hiddenByName: undefined }
          : p
      )
    );
    try {
      await supabase.from('chat_messages').insert([{
        id: `unflag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        community_id: `post_flag_${postId}`,
        sender_name: currentUser.name,
        sender_avatar: currentUser.avatar || '/logo.svg',
        sender_pronouns: (currentUser.pin || '').toUpperCase().trim(),
        text: JSON.stringify({ hidden: false, communityId })
      }]);
    } catch {}
  };

  const handleDismissBroadcastBanner = (broadcastId: string) => {
    setActiveBroadcastBanner(null);
    if (!currentUser?.pin) return;
    const seenKey = `burbuja_seen_broadcasts_${currentUser.pin.toUpperCase().trim()}`;
    try {
      const existing: string[] = JSON.parse(localStorage.getItem(seenKey) || '[]');
      if (!existing.includes(broadcastId)) {
        localStorage.setItem(seenKey, JSON.stringify([broadcastId, ...existing].slice(0, 50)));
      }
    } catch {}
  };

  const handleSendBroadcast = async (broadcast: GlobalBroadcast) => {
    setGlobalBroadcasts(prev => [broadcast, ...prev]);

    // Persistir en Supabase para entrega en tiempo real y al abrir la app a TODOS los usuarios
    try {
      await supabase.from('chat_messages').insert([{
        id: broadcast.id,
        community_id: 'global_broadcast',
        sender_name: broadcast.authorName || 'Burbuja LGBTIQ (Oficial)',
        sender_avatar: '/logo.svg',
        sender_pronouns: (currentUser.pin || SUPERADMIN_PIN).toUpperCase().trim(),
        text: JSON.stringify(broadcast)
      }]);
    } catch (err) {
      console.warn('Error guardando aviso global en Supabase:', err);
    }

    triggerMsnToast({
      id: `toast-bc-${Date.now()}`,
      title: broadcast.urgency === 'alerta_seguridad' ? '🚨 Alerta de Seguridad enviada' : '📢 Comunicado Oficial enviado',
      message: broadcast.title,
      avatar: currentUser.avatar
    });
    pushNotificationService.sendBackgroundPush({
      broadcastAll: true,
      excludePin: currentUser.pin,
      title: broadcast.urgency === 'alerta_seguridad' ? `🚨 ${broadcast.title}` : `📢 ${broadcast.title}`,
      body: broadcast.message || 'Nuevo comunicado oficial en Burbuja LGBTIQA+',
      type: 'broadcast',
      tag: 'burbuja-broadcast',
      senderPin: currentUser.pin,
    });
  };

  const handleSubmitReport = (newRepData: Omit<UserReport, 'id' | 'timestamp' | 'status' | 'inviterAlerted'>) => {
    const newReport: UserReport = {
      ...newRepData,
      id: `rep-${Date.now()}`,
      timestamp: 'Recién emitido',
      status: 'investigando_cadena',
      inviterAlerted: true
    };
    setReports(prev => [newReport, ...prev]);
  };

  const handleUpdateReportStatus = (id: string, status: UserReport['status'], inviterAlerted?: boolean) => {
    setReports(prev =>
      prev.map(r => (r.id === id ? { ...r, status, ...(inviterAlerted !== undefined ? { inviterAlerted } : {}) } : r))
    );
  };

  const handleLogout = () => {
    pushNotificationService.detachTokenOnLogout();
    authService.logout();
    setCurrentUser(guestUser);
    setIsLoggedIn(false);
    setContacts([]);
    setIsAuthOpen(true);
    triggerMsnToast({
      id: `toast-logout-${Date.now()}`,
      title: 'Sesión cerrada',
      message: 'Has salido de tu cuenta de forma segura.',
      avatar: guestUser.avatar
    });
  };

  const handleDeleteAccountPermanently = () => {
    authService.logout();
    try {
      localStorage.removeItem('burbuja_pinned_communities');
    } catch {}

    setCurrentUser(guestUser);
    setIsLoggedIn(false);
    setContacts([]);
    setIsAuthOpen(true);
    triggerMsnToast({
      id: `toast-del-${Date.now()}`,
      title: 'Cuenta eliminada',
      message: 'Tu cuenta y datos locales han sido borrados de este dispositivo.',
      avatar: ''
    });
  };

  const handleJoinCommunity = (commToJoin: Community) => {
    setCommunities(prev =>
      prev.map(c => {
        if (c.id === commToJoin.id) {
          const newMember: CommunityMember = {
            userId: currentUser.id,
            userName: currentUser.name,
            userAvatar: currentUser.avatar,
            userPin: currentUser.pin,
            role: 'participante',
            joinedAt: 'Recién unidx'
          };
          const existingMembers = c.members || [];
          return {
            ...c,
            isJoined: true,
            memberCount: c.memberCount + 1,
            members: [...existingMembers, newMember]
          };
        }
        return c;
      })
    );

    playMsnOnlineChime();
    confetti({
      particleCount: 55,
      spread: 65,
      origin: { y: 0.6 }
    });

    try {
      const savedJoined = JSON.parse(localStorage.getItem(`burbuja_joined_communities_${currentUser.id}`) || '[]');
      if (!savedJoined.includes(commToJoin.id)) {
        localStorage.setItem(`burbuja_joined_communities_${currentUser.id}`, JSON.stringify([...savedJoined, commToJoin.id]));
      }
    } catch {}

    // Persistir membresía real en Supabase community_members (sin duplicar)
    supabase
      .from('community_members')
      .select('id')
      .eq('community_id', commToJoin.id)
      .eq('user_id', currentUser.id)
      .limit(1)
      .then(({ data: existingMem }) => {
        if (existingMem && existingMem.length > 0) return;
        supabase
          .from('community_members')
          .insert([{
            community_id: commToJoin.id,
            user_id: currentUser.id,
            user_name: currentUser.name,
            user_avatar: currentUser.avatar || '/logo.svg',
            user_pin: currentUser.pin,
            role: 'participante'
          }])
          .then(() => {});
      });

    triggerMsnToast({
      id: `toast-join-${Date.now()}`,
      title: '¡Te has unido a la comunidad! 🌈',
      message: `Ahora formas parte de "${commToJoin.name}". Ya la tienes en Mis Comunidades.`,
      avatar: commToJoin.icon
    });
  };

  const handleOpenDirectChat = (contact: Contact) => {
    setActiveDirectChatContact(contact);
    if (!currentUser?.pin) return;

    const cleanMyPin = currentUser.pin.toUpperCase().trim();
    const contactPin = (contact.pin || contact.id || '').toUpperCase().trim();
    const isOfficial = contact.id === 'superadmin-root' || contact.pin === SUPERADMIN_PIN || contact.name === 'Burbuja LGBTIQ';

    try {
      const stored = localStorage.getItem(`burbuja_dm_last_read_${cleanMyPin}`);
      const lastReadMap = stored ? JSON.parse(stored) : {};
      const nowIso = new Date().toISOString();
      lastReadMap[contactPin] = nowIso;
      lastReadMap[contactPin.replace(/[^A-Z0-9]/g, '')] = nowIso;
      if (contact.id) lastReadMap[contact.id.toUpperCase()] = nowIso;
      if (isOfficial) {
        lastReadMap[SUPERADMIN_PIN] = nowIso;
        lastReadMap['SUPERADMIN-ROOT'] = nowIso;
        setOfficialUnreadCount(0);
      }
      localStorage.setItem(`burbuja_dm_last_read_${cleanMyPin}`, JSON.stringify(lastReadMap));
    } catch {}

    // Resetear contador de no leídos de este contacto inmediatamente en la lista
    setContacts(prev =>
      prev.map(c => {
        if (
          (contact.pin && c.pin?.toUpperCase() === contact.pin.toUpperCase()) ||
          (contact.id && c.id === contact.id)
        ) {
          return { ...c, unreadCount: 0 };
        }
        return c;
      })
    );
  };

  const totalUnreadCount = contacts.reduce((sum, c) => sum + (c.unreadCount || 0), 0) + officialUnreadCount;

  const isPendingApproval =
    isLoggedIn &&
    currentUser.id !== 'guest' &&
    !authService.isSuperadmin(currentUser) &&
    currentUser.isEnabled === false;

  const [isCheckingApproval, setIsCheckingApproval] = useState(false);

  const checkApprovalNow = async () => {
    if (!currentUser?.pin || currentUser.id === 'guest') return;
    setIsCheckingApproval(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .select('is_enabled')
        .eq('pin', currentUser.pin.toUpperCase().trim())
        .limit(1);
      if (data && data[0] && data[0].is_enabled === true) {
        const unlocked = { ...currentUser, isEnabled: true };
        setCurrentUser(unlocked);
        try {
          localStorage.setItem('burbuja_user', JSON.stringify(unlocked));
        } catch {}
        confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
        triggerMsnToast({
          id: `toast-approved-${Date.now()}`,
          title: '¡Aceptación confirmada! 🫧✨',
          message: `${currentUser.referredByName || 'Tu contacto'} aprobó tu entrada a Burbuja LGBTIQA+.`,
          avatar: '/logo.svg'
        });
      }
    } catch {}
    finally {
      setIsCheckingApproval(false);
    }
  };

  useEffect(() => {
    if (!isPendingApproval) return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkApprovalNow();
      }
    }, 4500);
    return () => window.clearInterval(poll);
  }, [isPendingApproval, currentUser.pin]);

  // Pantalla de bloqueo mientras el dueño del PIN acepta la invitación
  if (isPendingApproval) {
    return (
      <div className="min-h-screen w-full bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl bg-white border border-purple-200 shadow-2xl p-6 text-center space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-br from-pink-500/15 via-purple-500/15 to-cyan-500/15 border border-purple-200 flex items-center justify-center">
            <img src="/logo.svg" alt="Burbuja" className="w-12 h-12 animate-pulse" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
              Cadena de Confianza 🛡️
            </span>
            <h2 className="text-lg font-black text-slate-900">
              En espera de la aceptación
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enviamos una notificación a{' '}
              <strong className="text-purple-700">
                {currentUser.referredByName || currentUser.referredByPin}
              </strong>{' '}
              ({currentUser.referredByPin}) para confirmar que te conoce y aprobar tu entrada a{' '}
              <strong>Burbuja LGBTIQA+</strong>.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-left space-y-1">
            <p className="text-[11px] font-bold text-slate-700">Tu cuenta creada:</p>
            <p className="text-xs text-slate-600">
              <strong>{currentUser.name}</strong> • PIN:{' '}
              <span className="font-mono font-bold text-pink-600">{currentUser.pin}</span>
            </p>
            <p className="text-[10px] text-slate-500">
              Apenas te acepte, entrarás automáticamente y quedarán conectados como contactos.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={isCheckingApproval}
              onClick={checkApprovalNow}
              className="keep-white w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 hover:brightness-110 text-white text-xs font-black shadow-md active:scale-95 transition-all disabled:opacity-60 cursor-pointer"
            >
              {isCheckingApproval ? 'Verificando...' : 'Verificar si ya me aceptó'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
            >
              Cerrar sesión / Usar otra cuenta
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Si el usuario está en modo Detox / Desconexión, pantalla completa limpia sin bordes ni contenedor reducido
  if (isLoggedIn && isDetoxActive) {
    return (
      <div className="min-h-screen w-full bg-black text-slate-100 flex flex-col">
        <DetoxStandbyView onReconnect={() => handleUpdateStatus('disponible')} />
        <BubbleStatusNotificationContainer
          notifications={bubbleStatusNotifications}
          onDismiss={(id) => setBubbleStatusNotifications(prev => prev.filter(n => n.id !== id))}
        />
        <MSNToastContainer toasts={toasts} onDismiss={(id) => setToasts(prev => prev.filter(t => t.id !== id))} />

        {/* Aviso flotante nativo: Presiona atrás otra vez para salir */}
        {showExitToast && (
          <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-full bg-slate-900/95 backdrop-blur-md text-white text-xs font-semibold shadow-2xl border border-slate-700 pointer-events-none animate-in fade-in zoom-in-95 duration-150 flex items-center gap-2">
            <img src="/logo.svg" alt="Burbuja" className="w-4 h-4 animate-pulse" />
            <span>Presiona atrás otra vez para salir</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onTouchStart={handlePullTouchStart}
      onTouchMove={handlePullTouchMove}
      onTouchEnd={handlePullTouchEnd}
      className={`min-h-screen transition-all duration-300 ${
        theme === 'light' ? 'light-mode bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'
      } flex flex-col justify-between`}
    >
      {/* Indicador flotante de Pull-to-Refresh (actualiza datos en vivo sin borrar la pantalla) */}
      {(pullDistance > 12 || isPullRefreshing) && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[60] pointer-events-none transition-all duration-150"
          style={{ top: `calc(max(env(safe-area-inset-top, 0px), 0.75rem) + ${Math.min(pullDistance, 56)}px)` }}
        >
          <div className="px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 border border-pink-300/70 dark:border-pink-500/40 shadow-lg backdrop-blur-md flex items-center gap-2">
            <span
              className={`w-3.5 h-3.5 rounded-full border-2 border-pink-500 border-t-transparent ${
                isPullRefreshing ? 'animate-spin' : ''
              }`}
            />
            <span className="text-[11px] font-black text-slate-800 dark:text-white">
              {isPullRefreshing
                ? 'Actualizando burbuja...'
                : pullDistance >= 54
                ? 'Suelta para actualizar 🫧'
                : 'Desliza para actualizar'}
            </span>
          </div>
        </div>
      )}
      {/* Banner de Servidor Local / Modo de Pruebas Ficticio */}
      {isLocalServer && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 py-1.5 text-[11px] font-bold text-amber-500 dark:text-amber-400 flex items-center justify-between z-50">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>Servidor Local: {useMockData ? 'Base de datos de prueba activa (Ficticia)' : 'Conectado a Supabase real'}</span>
          </div>
          <button
            type="button"
            onClick={handleToggleMockData}
            className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-600 dark:text-amber-300 transition-colors text-[10px] font-bold underline cursor-pointer"
          >
            {useMockData ? 'Cambiar a Supabase Real' : 'Cargar Base de Prueba'}
          </button>
        </div>
      )}

      {/* Barra Superior Fija (Header limpio y minimalista) */}
      {isLoggedIn && !isDetoxActive && (!selectedCommunity || selectedCommunity.id === 'none' || activeTab !== 'comunidades') && (
        <header className={`sticky top-0 z-30 transition-colors backdrop-blur-xl border-b ${
          theme === 'light'
            ? 'bg-white/90 border-slate-200/90 shadow-sm'
            : 'bg-slate-950/90 border-slate-800/80'
        } pt-[max(env(safe-area-inset-top,0px),0.5rem)] px-4 py-2.5`}>
          <div className="max-w-md mx-auto flex items-center justify-between">
            <Logo size="sm" />

            {/* Campanita dentro de una burbuja iridiscente para ver actualizaciones */}
            {(() => {
              const unreadActivity = activityNotifications.filter(n => !n.read).length;
              return (
                <button
                  type="button"
                  onClick={() => setIsNotificationsOpen(true)}
                  title="Ver actualizaciones y notificaciones"
                  className="relative w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-90 cursor-pointer border border-sky-300/70 dark:border-pink-400/40 shadow-[0_4px_16px_rgba(236,72,153,0.18),inset_0_2px_6px_rgba(255,255,255,0.85)]"
                  style={{
                    background:
                      theme === 'light'
                        ? 'radial-gradient(circle at 28% 25%, rgba(255,255,255,0.96) 0%, rgba(224,242,254,0.82) 52%, rgba(245,208,254,0.72) 100%)'
                        : 'radial-gradient(circle at 28% 25%, rgba(255,255,255,0.22) 0%, rgba(56,189,248,0.18) 50%, rgba(236,72,153,0.24) 100%)'
                  }}
                >
                  {/* Brillo de burbuja */}
                  <span className="pointer-events-none absolute top-1.5 left-2 w-2.5 h-1.5 rounded-full bg-white/80 rotate-[-28deg]" />
                  <Bell className={`w-4 h-4 ${unreadActivity > 0 ? 'text-pink-600 dark:text-pink-300 animate-pulse' : 'text-slate-700 dark:text-slate-200'}`} />
                  {unreadActivity > 0 && (
                    <span className="keep-white absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 text-white text-[9px] font-black flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-950">
                      {unreadActivity > 9 ? '9+' : unreadActivity}
                    </span>
                  )}
                </button>
              );
            })()}
          </div>
        </header>
      )}

      {/* Contenedor de Vistas Principales */}
      <main className="flex-1 max-w-md w-full mx-auto px-3.5 sm:px-4 pt-3 pb-24">
        {!isLoggedIn ? (
          <div className="py-12 px-4 text-center space-y-6">
            <div className="flex justify-center">
              <Logo size="lg" />
            </div>
            <div className="space-y-3 max-w-sm mx-auto">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-500/10 border border-pink-500/30 text-pink-400 text-xs font-bold">
                🫧 Red Social Privada por Invitación
              </span>
              <h2 className="text-2xl font-black text-slate-100 tracking-tight">
                Barquisimeto & Lara
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Un entorno seguro, libre de perfiles falsos y con trazabilidad de confianza para personas diversas.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 max-w-xs mx-auto space-y-2 text-left text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span>Acceso por <strong>PIN único</strong> o <strong>invitación</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-pink-400 shrink-0" />
                <span>Cédula protegida por <strong>Hash SHA-256</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0" />
                <span>Radar de proximidad con <strong>distancia segura</strong></span>
              </div>
            </div>

            <div className="space-y-2.5 max-w-xs mx-auto">
              <button
                onClick={() => setIsAuthOpen(true)}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 hover:from-pink-500 hover:to-cyan-500 text-white font-bold text-sm shadow-xl shadow-pink-600/25 active:scale-95 transition-all"
              >
                Iniciar Sesión / Crear Cuenta
              </button>

              <button
                type="button"
                onClick={() => setIsApkModalOpen(true)}
                className="w-full py-3 px-4 rounded-2xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 border border-purple-300 dark:border-purple-500/40 text-purple-900 dark:text-white text-xs font-bold flex items-center justify-between transition-all active:scale-95 shadow-sm group"
              >
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-purple-500 dark:text-purple-400" />
                  <span>Instalar App Burbuja (PWA)</span>
                </div>
                <span className="keep-white text-[9px] px-2 py-0.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-500 text-white font-black uppercase tracking-wider">
                  1 toque
                </span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 1. PESTAÑA: COMUNIDADES (Inicio predeterminado) */}
            {activeTab === 'comunidades' && (
              <CommunitiesTab
                communities={communities}
                posts={posts}
                chatMessages={chatMessages}
                selectedCommunity={selectedCommunity.id !== 'none' ? selectedCommunity : null}
                onSelectCommunity={(comm) => {
                  if (comm) handleSelectCommunity(comm);
                  else setSelectedCommunity(emptyCommunityFallback);
                }}
                onSendMessage={handleSendMessage}
                currentUser={currentUser}
                theme={theme}
                isZumping={isZumping}
                onTriggerZump={handleTriggerZump}
                onOpenSharePIN={() => setIsSharePINOpen(true)}
                onOpenCreateCommunity={() => setIsCreateCommunityOpen(true)}
                onOpenExplore={() => setIsExploreOpen(true)}
                onTogglePinCommunity={handleTogglePinCommunity}
                onOpenManageCommunity={(comm) => {
                  setManagingCommunity(comm || selectedCommunity);
                  setIsCommunityRolesOpen(true);
                }}
                onMuteMember={handleMuteMember}
                onAddContact={handleAddContact}
                onOpenReport={(contact) => setReportTargetContact(contact)}
                onPublishPost={handlePublishCommunityPost}
                onDeletePost={handleDeleteCommunityPost}
                onBanOrFlagPost={handleBanOrFlagPost}
                onRestoreFlaggedPost={handleRestoreFlaggedPost}
                onSharePostToStory={handleSharePostToStory}
                contacts={contacts}
                onInviteContactToCommunity={handleInviteContactToCommunity}
                communityInvites={communityInvites}
                onAcceptCommunityInvite={handleAcceptCommunityInvite}
                onRejectCommunityInvite={handleRejectCommunityInvite}
              />
            )}

            {/* 2. PESTAÑA: CONTACTOS / CHATS */}
            {activeTab === 'contactos' && (
              <ContactsTab
                currentUser={currentUser}
                contacts={
                  authService.isSuperadmin(currentUser)
                    ? contacts
                    : (contacts.some(c => c.id === 'superadmin-root' || c.pin === SUPERADMIN_PIN || c.name === 'Burbuja LGBTIQ')
                        ? contacts
                        : [officialBurbujaContact, ...contacts])
                }
                myStories={myStories}
                theme={theme}
                bubbleRequests={bubbleRequests}
                onAcceptBubbleRequest={handleAcceptBubbleRequest}
                onRejectBubbleRequest={handleRejectBubbleRequest}
                onRemoveContact={handleRemoveContact}
                onOpenAddContact={() => setIsAddContactOpen(true)}
                onOpenRadar={() => setIsRadarOpen(true)}
                onOpenDirectChat={handleOpenDirectChat}
                onViewStory={(contact) => setSelectedStoryContact(contact)}
                onOpenCreateStory={() => {
                  setIsOfficialStoryCreation(false);
                  setIsCreateStoryOpen(true);
                }}
                onViewMyStory={handleViewMyStory}
                onOpenReport={(contact) => setReportTargetContact(contact)}
                onToggleBlockContact={handleToggleBlockContact}
                onToggleMuteContact={handleToggleMuteContact}
                officialContact={officialBurbujaContact}
                isAdmin={authService.isSuperadmin(currentUser)}
                onOpenCreateOfficialStory={() => {
                  setIsOfficialStoryCreation(true);
                  setIsCreateStoryOpen(true);
                }}
              />
            )}

            {/* 3. PESTAÑA: PERFIL DEDICADO */}
            {activeTab === 'perfil' && (
              <ProfileTab
                currentUser={currentUser}
                theme={theme}
                onToggleTheme={handleToggleTheme}
                onOpenEditProfile={() => setIsProfileOpen(true)}
                onOpenSharePIN={() => setIsSharePINOpen(true)}
                onOpenSuperadmin={() => setIsSuperadminOpen(true)}
                onUpdateStatus={handleUpdateStatus}
                onUpdatePersonalMessage={handleUpdatePersonalMessage}
                onToggleRadarVisible={handleToggleRadarVisible}
                onToggleWhatsAppBridge={handleToggleWhatsAppBridge}
                onOpenWelcomeRules={() => {
                  setIsWelcomeRulesFirstLogin(false);
                  setShowWelcomeRules(true);
                }}
                onLogout={handleLogout}
                onDeleteAccount={handleDeleteAccountPermanently}
              />
            )}
          </>
        )}
      </main>

      {/* Banner emergente para activar notificaciones Push (Google FCM) */}
      <PushPermissionBanner
        currentUser={currentUser}
        isLoggedIn={isLoggedIn}
        theme={theme}
        onActivated={() => {
          playMsnOnlineChime();
          triggerMsnToast({
            id: `toast-fcm-enabled-${Date.now()}`,
            title: '🔔 Notificaciones activadas',
            message: 'Recibirás mensajes, ¡Zump! ⚡ y solicitudes aunque cierres la app.',
            avatar: '/logo.svg',
          });
        }}
      />

      {/* Barra de Navegación Inferior Fija (Estilo WhatsApp) */}
      {isLoggedIn && (
        <BottomNavBar
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          currentUser={currentUser}
          pendingRequestsCount={bubbleRequests.length + totalUnreadCount}
          theme={theme}
          isAdmin={authService.isSuperadmin(currentUser)}
          onOpenAdminMenu={() => setIsAdminMenuOpen(true)}
        />
      )}

      {/* 2. Notificaciones de Estado: Burbuja Flotante que Baja y Explota */}
      <BubbleStatusNotificationContainer
        notifications={bubbleStatusNotifications}
        onDismiss={(id) => setBubbleStatusNotifications(prev => prev.filter(n => n.id !== id))}
      />

      {/* 3. Notificaciones Retro MSN */}
      <MSNToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts(prev => prev.filter(t => t.id !== id))}
      />

      {/* 4. Modales Globales */}
      <GlobalModals
        currentUser={currentUser}
        contacts={contacts}
        availableContacts={contacts}
        theme={theme}
        reports={reports}
        managingCommunity={managingCommunity}
        selectedCommunity={selectedCommunity}
        communities={communities}
        managedUsers={managedUsers}
        globalBroadcasts={globalBroadcasts}
        onToggleUserEnabled={handleToggleUserEnabled}
        onGrantInvitations={handleGrantInvitations}
        onToggleCommunityFreeze={handleToggleCommunityFreeze}
        onSendBroadcast={handleSendBroadcast}
        isProfileOpen={isProfileOpen}
        isSharePINOpen={isSharePINOpen}
        isAddContactOpen={isAddContactOpen}
        selectedStoryContact={selectedStoryContact}
        isCreateStoryOpen={isCreateStoryOpen}
        reportTargetContact={reportTargetContact}
        isAuthOpen={isAuthOpen}
        isSuperadminOpen={isSuperadminOpen}
        isCreateCommunityOpen={isCreateCommunityOpen}
        isCommunityRolesOpen={isCommunityRolesOpen}
        isRadarOpen={isRadarOpen}
        activeDirectChatContact={activeDirectChatContact}
        sentRequestsPins={sentRadarPins}
        onCloseRadar={() => setIsRadarOpen(false)}
        onToggleRadarVisible={handleToggleRadarVisible}
        onSendConnectionRequest={handleSendConnectionRequest}
        onCloseDirectChat={() => setActiveDirectChatContact(null)}
        onDeleteContact={handleRemoveContact}
        onBlockContact={(contact, reason) => handleToggleBlockContact(contact, reason)}
        onToggleMuteContact={handleToggleMuteContact}
        onOpenReportContact={(contact) => setReportTargetContact(contact)}
        onToggleTheme={handleToggleTheme}
        onOpenSharePIN={() => setIsSharePINOpen(true)}
        onCloseProfile={() => setIsProfileOpen(false)}
        onCloseSharePIN={() => setIsSharePINOpen(false)}
        onCloseAddContact={() => {
          setIsAddContactOpen(false);
          setInitialAddContactPin('');
        }}
        initialAddContactPin={initialAddContactPin}
        onAddContact={handleAddContact}
        onCloseStoryViewer={() => setSelectedStoryContact(null)}
        onCloseCreateStory={() => {
          setIsCreateStoryOpen(false);
          setIsOfficialStoryCreation(false);
        }}
        onPublishStory={handlePublishMyStory}
        onDeleteStory={handleDeleteMyStory}
        onJoinCommunityFromStory={handleJoinCommunityFromStory}
        isAdmin={authService.isSuperadmin(currentUser)}
        isOfficialStoryCreation={isOfficialStoryCreation}
        onCloseReport={() => setReportTargetContact(null)}
        onSubmitReport={handleSubmitReport}
        onCloseAuth={() => setIsAuthOpen(false)}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setIsLoggedIn(true);
          setIsAuthOpen(false);
          if (authService.isSuperadmin(user)) {
            setIsSuperadminOpen(true);
          }
        }}
        onCloseSuperadmin={() => setIsSuperadminOpen(false)}
        onUpdateReportStatus={handleUpdateReportStatus}
        onCloseCreateCommunity={() => setIsCreateCommunityOpen(false)}
        onCreateCommunity={handleCreateCommunity}
        onCloseCommunityRoles={() => {
          setIsCommunityRolesOpen(false);
          setManagingCommunity(null);
        }}
        onUpdateCommunity={handleUpdateCommunity}
        onUpdateMemberRole={handleUpdateMemberRole}
        onMuteMember={handleMuteMember}
        onRemoveMember={handleRemoveMember}
        onAcceptRequest={handleAcceptRequest}
        onRejectRequest={handleRejectRequest}
        onAddMemberByPin={handleAddMemberByPin}
        onOpenReportMember={handleOpenReportMember}
        onToggleWhatsAppBridge={handleToggleWhatsAppBridge}
        onUpdateStatus={handleUpdateStatus}
        onUpdateProfile={handleUpdateProfile}
        onLeaveCommunity={handleLeaveCommunity}
        onDeleteCommunity={handleDeleteCommunity}
        onAcceptCommunityChatInvite={(communityId, communityName, communityIcon, requestId) => {
          handleAcceptCommunityInvite({
            id: requestId || `cinv-chat-${Date.now()}`,
            communityId,
            communityName,
            communityIcon,
            fromUserName: activeDirectChatContact?.name || 'Un contacto',
            fromUserAvatar: activeDirectChatContact?.avatar || '/logo.svg',
            fromUserPin: activeDirectChatContact?.pin || '',
            timestamp: 'Ahora'
          });
        }}
        onRejectCommunityChatInvite={(requestId) => {
          if (requestId) {
            setCommunityInvites((prev) => prev.filter((x) => x.id !== requestId));
            supabase
              .from('connection_requests')
              .update({ status: 'rechazada' })
              .eq('id', requestId)
              .then(() => {});
          }
        }}
        onOpenCommunityById={(communityId) => {
          const targetComm = communities.find((c) => c.id === communityId);
          setActiveTab('comunidades');
          if (targetComm) {
            handleSelectCommunity(targetComm);
          }
        }}
      />

      {/* Modal de Explorar Comunidades */}
      <ExploreCommunitiesModal
        isOpen={isExploreOpen}
        onClose={() => setIsExploreOpen(false)}
        communities={communities}
        posts={posts}
        currentUser={currentUser}
        theme={theme}
        onJoinCommunity={handleJoinCommunity}
        onSelectCommunity={(comm) => {
          setIsExploreOpen(false);
          handleSelectCommunity(comm);
          setActiveTab('comunidades');
        }}
      />

      {/* Modal de Descarga de APK Android */}
      <ApkDownloadModal
        isOpen={isApkModalOpen}
        onClose={() => setIsApkModalOpen(false)}
      />

      {/* Menú Inferior de Control Admin */}
      <AdminBottomMenu
        isOpen={isAdminMenuOpen}
        onClose={() => setIsAdminMenuOpen(false)}
        onOpenCreateCommunity={() => setIsCreateCommunityOpen(true)}
        onOpenBroadcast={() => setIsBroadcastModalOpen(true)}
        onOpenCreateOfficialStory={() => {
          setIsOfficialStoryCreation(true);
          setIsCreateStoryOpen(true);
        }}
        onOpenContactsAsAdmin={() => {
          setActiveTab('contactos');
          triggerMsnToast({
            id: `toast-admin-chat-${Date.now()}`,
            title: 'Modo Burbuja LGBTIQ Activo',
            message: 'Tus chats se enviarán con la identidad oficial de la plataforma.',
            avatar: '/logo.svg'
          });
        }}
        onOpenSuperadmin={() => setIsSuperadminOpen(true)}
        theme={theme}
      />

      {/* Modal de Transmisión de Difusión Global */}
      <BroadcastModal
        isOpen={isBroadcastModalOpen}
        onClose={() => setIsBroadcastModalOpen(false)}
        onSendBroadcast={handleSendBroadcast}
      />

      {/* Aviso Global / Alerta Oficial recibida por los usuarios */}
      {activeBroadcastBanner && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className={`w-full max-w-sm rounded-3xl p-5 shadow-2xl border-2 space-y-4 animate-in zoom-in-95 ${
              activeBroadcastBanner.urgency === 'alerta_seguridad'
                ? 'bg-slate-950 border-rose-500/80'
                : 'bg-slate-950 border-pink-500/70'
            }`}
            style={{ backgroundColor: '#020617', color: '#ffffff' }}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-xl shadow-lg ${
                  activeBroadcastBanner.urgency === 'alerta_seguridad'
                    ? 'bg-rose-600'
                    : 'bg-gradient-to-tr from-pink-600 to-purple-600'
                }`}
              >
                {activeBroadcastBanner.urgency === 'alerta_seguridad' ? '🚨' : '📢'}
              </div>
              <div className="min-w-0 flex-1 text-left">
                <span
                  className={`inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full mb-0.5 ${
                    activeBroadcastBanner.urgency === 'alerta_seguridad'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-pink-500/20 text-pink-300'
                  }`}
                >
                  {activeBroadcastBanner.urgency === 'alerta_seguridad' ? 'Alerta de Seguridad' : 'Comunicado Oficial'}
                </span>
                <h3 className="text-base font-black leading-tight" style={{ color: '#ffffff' }}>
                  {activeBroadcastBanner.title}
                </h3>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-left">
              <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: '#e2e8f0' }}>
                {activeBroadcastBanner.message}
              </p>
            </div>

            <div className="flex items-center justify-between text-[11px]" style={{ color: '#94a3b8' }}>
              <span>{activeBroadcastBanner.authorName || 'Burbuja LGBTIQ (Oficial)'}</span>
              <span>{activeBroadcastBanner.sentAt}</span>
            </div>

            <button
              type="button"
              onClick={() => handleDismissBroadcastBanner(activeBroadcastBanner.id)}
              className={`w-full py-3 rounded-2xl font-black text-sm shadow-lg active:scale-95 transition-transform cursor-pointer ${
                activeBroadcastBanner.urgency === 'alerta_seguridad'
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-gradient-to-r from-pink-600 to-purple-600'
              }`}
              style={{ color: '#ffffff' }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Centro de Actualizaciones y Notificaciones (Campanita en Burbuja) */}
      <NotificationsDrawer
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={activityNotifications}
        onMarkAllRead={() => {
          setActivityNotifications((prev) => {
            const next = prev.map((n) => ({ ...n, read: true }));
            try {
              if (currentUser?.pin) {
                const pin = currentUser.pin.toUpperCase();
                localStorage.setItem(`burbuja_activity_${pin}`, JSON.stringify(next));
                localStorage.setItem(`burbuja_activity_read_${pin}`, JSON.stringify(next.map((n) => n.id)));
              }
            } catch {}
            return next;
          });
        }}
        onClearAll={() => {
          setActivityNotifications([]);
          try {
            if (currentUser?.pin) {
              const pin = currentUser.pin.toUpperCase();
              localStorage.removeItem(`burbuja_activity_${pin}`);
              localStorage.setItem(`burbuja_activity_cleared_${pin}`, String(Date.now()));
            }
          } catch {}
        }}
        onSelectNotification={(item) => {
          setActivityNotifications((prev) => {
            const next = prev.map((n) => (n.id === item.id ? { ...n, read: true } : n));
            try {
              if (currentUser?.pin) {
                const pin = currentUser.pin.toUpperCase();
                localStorage.setItem(`burbuja_activity_${pin}`, JSON.stringify(next));
                const prevRead: string[] = JSON.parse(localStorage.getItem(`burbuja_activity_read_${pin}`) || '[]');
                if (!prevRead.includes(item.id)) {
                  localStorage.setItem(`burbuja_activity_read_${pin}`, JSON.stringify([item.id, ...prevRead].slice(0, 120)));
                }
              }
            } catch {}
            return next;
          });
          setIsNotificationsOpen(false);

          // Navegación directa al lugar exacto donde ocurrió la acción
          if (item.kind === 'story_reaction') {
            setActiveTab('contactos');
            if (myStories.length > 0) {
              handleViewMyStory();
            }
            return;
          }

          if (item.kind === 'like' || item.kind === 'comment') {
            setActiveTab('comunidades');
            const targetComm =
              (item.communityId ? communities.find((c) => c.id === item.communityId) : null) ||
              communities.find((c) => posts.some((p) => p.communityId === c.id && p.creatorPin?.toUpperCase() === currentUser.pin?.toUpperCase())) ||
              communities.find((c) => c.isJoined);
            if (targetComm) {
              handleSelectCommunity(targetComm);
            }
            return;
          }

          if (item.kind === 'invite') {
            setActiveTab('comunidades');
            const targetComm = item.communityId
              ? communities.find((c) => c.id === item.communityId)
              : communities.find((c) => item.message.toLowerCase().includes(c.name.toLowerCase()));
            if (targetComm && targetComm.isJoined) {
              handleSelectCommunity(targetComm);
            }
            return;
          }

          if (item.kind === 'request' || item.kind === 'birthday') {
            setActiveTab('contactos');
            return;
          }

          if (item.kind === 'game' || item.kind === 'status' || item.kind === 'general') {
            // 1. Verificar si corresponde a un Aviso Global
            const matchedBroadcast = globalBroadcasts.find(
              (b) => (item.broadcastId && b.id === item.broadcastId) || item.title.includes(b.title)
            );
            if (matchedBroadcast) {
              setActiveBroadcastBanner(matchedBroadcast);
              return;
            }

            // 2. Verificar si corresponde a una Comunidad
            const matchedComm =
              (item.communityId ? communities.find((c) => c.id === item.communityId) : null) ||
              communities.find(
                (c) =>
                  item.title.toLowerCase().includes(c.name.toLowerCase()) ||
                  item.message.toLowerCase().includes(c.name.toLowerCase())
              );
            if (matchedComm) {
              setActiveTab('comunidades');
              handleSelectCommunity(matchedComm);
              return;
            }

            // 3. Verificar si corresponde a un Contacto (DM, Zumbido, Juego 1 a 1 o cambio de estado)
            const allContacts = [officialBurbujaContact, ...contacts];
            const matchedContact =
              (item.contactPin
                ? allContacts.find((c) => c.pin?.toUpperCase() === item.contactPin?.toUpperCase())
                : null) ||
              (item.senderName
                ? allContacts.find((c) => c.name.toLowerCase() === item.senderName?.toLowerCase())
                : null) ||
              allContacts.find(
                (c) =>
                  item.title.toLowerCase().includes(c.name.toLowerCase()) ||
                  item.message.toLowerCase().includes(c.name.toLowerCase())
              );
            if (matchedContact) {
              setActiveTab('contactos');
              handleOpenDirectChat(matchedContact);
              return;
            }

            setActiveTab('contactos');
          }
        }}
      />

      {/* Banner / Modal de Reglas y Condiciones en el primer inicio de sesión */}
      <WelcomeRulesModal
        isOpen={showWelcomeRules && isLoggedIn}
        userName={currentUser.name}
        isFirstLogin={isWelcomeRulesFirstLogin}
        onAccept={handleAcceptWelcomeRules}
        onClose={() => setShowWelcomeRules(false)}
      />

      {/* Aviso flotante nativo: Presiona atrás otra vez para salir */}
      {showExitToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-full bg-slate-900/95 backdrop-blur-md text-white text-xs font-semibold shadow-2xl border border-slate-700 pointer-events-none animate-in fade-in zoom-in-95 duration-150 flex items-center gap-2">
          <img src="/logo.svg" alt="Burbuja" className="w-4 h-4 animate-pulse" />
          <span>Presiona atrás otra vez para salir</span>
        </div>
      )}
    </div>
  );
}

export default App;
