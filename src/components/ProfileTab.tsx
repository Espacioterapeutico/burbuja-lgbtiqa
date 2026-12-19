import React, { useState } from 'react';
import {
  Copy,
  Check,
  Share2,
  Camera,
  ShieldCheck,
  Music,
  Moon,
  Sun,
  LogOut,
  Smartphone,
  Edit3,
  MessageCircle,
  Sparkles,
  Plus,
  X,
  Bell,
  BellOff,
  ChevronDown,
  QrCode,
  Radio
} from 'lucide-react';
import type { UserProfile, UserStatus, StandardUserStatus, CustomStatusItem } from '../types';
import { parseMusicLink } from '../utils/musicParser';
import { SUPERADMIN_PIN } from '../services/authService';
import { pushNotificationService, type PushPermissionState } from '../services/pushNotificationService';
import { ApkDownloadModal } from './ApkDownloadModal';
import { getStatusConfig } from './StatusBadge';
import confetti from 'canvas-confetti';

interface ProfileTabProps {
  currentUser: UserProfile;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenEditProfile: () => void;
  onOpenSharePIN: () => void;
  onOpenSuperadmin?: () => void;
  onOpenWelcomeRules?: () => void;
  onUpdateStatus: (status: UserStatus, customLabel?: string, customColor?: string) => void;
  onUpdatePersonalMessage: (msg: string) => void;
  onToggleRadarVisible?: (active: boolean) => void;
  onToggleWhatsAppBridge?: () => void;
  onLogout: () => void;
  onDeleteAccount?: () => void;
}

const STANDARD_STATUSES: { key: StandardUserStatus; label: string; dotColor: string; icon: string }[] = [
  { key: 'disponible', label: 'Disponible', dotColor: 'bg-emerald-500', icon: '🟢' },
  { key: 'ausente', label: 'Ausente', dotColor: 'bg-amber-500', icon: '🟠' },
  { key: 'ocupado', label: 'Ocupadx', dotColor: 'bg-rose-500', icon: '🔴' },
  { key: 'en_fiesta', label: 'De Fiesta', dotColor: 'bg-cyan-500', icon: '🪩' },
  { key: 'en_crisis', label: 'En Crisis', dotColor: 'bg-purple-500', icon: '💜' },
  { key: 'desconectado', label: 'Modo Detox (Silenciar)', dotColor: 'bg-slate-400', icon: '📵' }
];

const COLOR_PRESETS = [
  { name: 'Púrpura Queer', hex: '#a855f7' },
  { name: 'Rosa Neón', hex: '#ec4899' },
  { name: 'Cian Caribe', hex: '#06b6d4' },
  { name: 'Azul Eléctrico', hex: '#3b82f6' },
  { name: 'Verde Menta', hex: '#10b981' },
  { name: 'Amarillo Neón', hex: '#eab308' },
  { name: 'Naranja Fuego', hex: '#f97316' },
  { name: 'Rojo Pasión', hex: '#ef4444' }
];

export const ProfileTab: React.FC<ProfileTabProps> = ({
  currentUser,
  theme,
  onToggleTheme,
  onOpenEditProfile,
  onOpenSharePIN,
  onOpenSuperadmin,
  onOpenWelcomeRules,
  onUpdateStatus,
  onUpdatePersonalMessage,
  onToggleRadarVisible,
  onToggleWhatsAppBridge,
  onLogout,
  onDeleteAccount
}) => {
  const [copiedPin, setCopiedPin] = useState(false);
  const [isEditingMsg, setIsEditingMsg] = useState(false);
  const [draftMsg, setDraftMsg] = useState(currentUser.personalMessage);
  const [isApkModalOpen, setIsApkModalOpen] = useState(false);

  // Bloques desplegables (ambos cerrados por defecto para mantener la vista limpia)
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);

  // Estado de notificaciones Push (Google FCM en segundo plano)
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() =>
    pushNotificationService.getPermissionState()
  );
  const [isPushOptedOut, setIsPushOptedOut] = useState<boolean>(() =>
    pushNotificationService.isUserOptedOut()
  );
  const [isPushLoading, setIsPushLoading] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  const isPushActive = pushPermission === 'granted' && !isPushOptedOut;

  const handleTogglePushNotifications = async () => {
    if (isPushLoading) return;
    setIsPushLoading(true);
    setPushFeedback(null);

    try {
      if (isPushActive) {
        await pushNotificationService.disableForCurrentDevice();
        setIsPushOptedOut(true);
        setPushFeedback('Notificaciones en segundo plano pausadas en este dispositivo.');
      } else {
        const result = await pushNotificationService.requestAndSaveToken(
          currentUser.id,
          currentUser.pin
        );
        setPushPermission(pushNotificationService.getPermissionState());
        if (result.ok) {
          setIsPushOptedOut(false);
          setPushFeedback('¡Listo! Recibirás alertas incluso con la app cerrada 🔔');
        } else {
          setPushFeedback(result.reason || 'No se pudieron activar las notificaciones.');
        }
      }
    } finally {
      setIsPushLoading(false);
    }
  };

  // Estados personalizados
  const [customStatuses, setCustomStatuses] = useState<CustomStatusItem[]>(() => {
    try {
      const saved = localStorage.getItem('burbuja_custom_statuses');
      if (saved) return JSON.parse(saved);
    } catch {}
    return (
      currentUser.customStatuses || [
        { id: 'cs-estudiando', label: 'Estudiando 📚', color: '#3b82f6' },
        { id: 'cs-gym', label: 'En el gym 💪', color: '#10b981' },
        { id: 'cs-relax', label: 'Descansando ☕', color: '#ec4899' }
      ]
    );
  });

  const [isCreatingCustomStatus, setIsCreatingCustomStatus] = useState(false);
  const [newStatusText, setNewStatusText] = useState('');
  const [newStatusColor, setNewStatusColor] = useState('#ec4899');

  const isSuperadmin = currentUser.id === 'superadmin-root' || currentUser.pin === SUPERADMIN_PIN;
  const parsedMusic = parseMusicLink(currentUser.currentSong);

  const curStatusConfig = getStatusConfig(
    currentUser.status,
    currentUser.customStatusLabel,
    currentUser.customStatusColor
  );

  const handleCopyPin = () => {
    navigator.clipboard?.writeText(currentUser.pin);
    setCopiedPin(true);
    confetti({ particleCount: 24, spread: 45, origin: { y: 0.7 } });
    setTimeout(() => setCopiedPin(false), 2000);
  };

  const handleSaveMsg = () => {
    onUpdatePersonalMessage(draftMsg.trim());
    setIsEditingMsg(false);
  };

  const handleSaveAndApplyCustomStatus = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const label = newStatusText.trim();
    if (!label) return;

    const newItem: CustomStatusItem = {
      id: `cs-${Date.now()}`,
      label,
      color: newStatusColor,
      createdAt: new Date().toISOString()
    };

    const updated = [
      newItem,
      ...customStatuses.filter((cs) => cs.label.toLowerCase() !== label.toLowerCase())
    ].slice(0, 8);
    setCustomStatuses(updated);
    try {
      localStorage.setItem('burbuja_custom_statuses', JSON.stringify(updated));
    } catch {}

    onUpdateStatus('personalizado', label, newStatusColor);
    confetti({ particleCount: 25, spread: 45, origin: { y: 0.7 } });
    setIsCreatingCustomStatus(false);
    setIsStatusDropdownOpen(false);
    setNewStatusText('');
  };

  const handleDeleteCustomStatus = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customStatuses.filter((cs) => cs.id !== id);
    setCustomStatuses(updated);
    try {
      localStorage.setItem('burbuja_custom_statuses', JSON.stringify(updated));
    } catch {}
  };

  return (
    <div className="space-y-4 pb-28 animate-in fade-in duration-200 text-left">
      {/* Header compacto */}
      <div className="flex items-center justify-between px-1 pt-1">
        <h1 className={`text-xl font-black ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
          Mi Perfil
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className={`p-2 rounded-2xl border transition-all active:scale-95 shadow-sm cursor-pointer ${
              theme === 'light'
                ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                : 'bg-slate-900 border-slate-800 hover:border-pink-500/50 text-slate-200'
            }`}
            title={theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-500" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenEditProfile}
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-pink-600 hover:bg-pink-500 text-white keep-white text-xs font-bold shadow-md transition-all active:scale-95 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Editar</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BLOQUE 1: FOTO DE PERFIL + NOMBRE + PIN + MENSAJE + ÍCONO DE QR       */}
      {/* ===================================================================== */}
      <div
        className={`relative rounded-3xl p-5 border shadow-lg transition-all overflow-hidden ${
          theme === 'light'
            ? 'bg-white border-slate-200/90 shadow-slate-200/60'
            : 'bg-slate-900/90 border-slate-800 shadow-black/40'
        }`}
      >
        <div className="flex items-start gap-3.5">
          {/* Foto de perfil */}
          <div className="relative shrink-0">
            <img
              src={currentUser.avatar || '/default-avatar.svg'}
              alt={currentUser.name}
              onClick={onOpenEditProfile}
              className="w-18 h-18 rounded-3xl object-cover border-2 border-pink-500 shadow-md cursor-pointer"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/default-avatar.svg';
              }}
            />
            <button
              type="button"
              onClick={onOpenEditProfile}
              className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-pink-600 text-white keep-white border-2 border-white dark:border-slate-900 shadow cursor-pointer"
              title="Cambiar foto"
            >
              <Camera className="w-3 h-3" />
            </button>
          </div>

          {/* Nombre, PIN y Mensaje */}
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2
                className={`text-base font-black leading-tight truncate ${
                  theme === 'light' ? 'text-slate-900' : 'text-white'
                }`}
              >
                {currentUser.name}
              </h2>
              {currentUser.pronouns && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-600 dark:text-pink-300">
                  {currentUser.pronouns}
                </span>
              )}
            </div>

            {/* PIN visible y copiable en 1 toque */}
            <button
              type="button"
              onClick={handleCopyPin}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl font-mono text-[11px] font-black border transition-all active:scale-95 cursor-pointer ${
                copiedPin
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                  : theme === 'light'
                  ? 'bg-slate-100 border-slate-200 text-slate-700 hover:border-pink-400'
                  : 'bg-slate-950 border-slate-700 text-pink-300 hover:border-pink-500/60'
              }`}
              title="Toca para copiar tu PIN"
            >
              <span>PIN: {currentUser.pin}</span>
              {copiedPin ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3 opacity-75" />}
            </button>

            {/* Mensaje personal editable inline */}
            {isEditingMsg ? (
              <div className="pt-1.5 space-y-1.5">
                <input
                  type="text"
                  autoFocus
                  value={draftMsg}
                  onChange={(e) => setDraftMsg(e.target.value)}
                  maxLength={90}
                  placeholder="Escribe tu frase o estado..."
                  className={`w-full rounded-xl px-2.5 py-1.5 text-xs focus:outline-none border ${
                    theme === 'light'
                      ? 'bg-slate-50 border-slate-300 text-slate-900 focus:border-pink-500'
                      : 'bg-slate-950 border-slate-700 text-white focus:border-pink-500'
                  }`}
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMsg(currentUser.personalMessage);
                      setIsEditingMsg(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-400 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMsg}
                    className="px-2.5 py-1 rounded-lg bg-pink-600 text-white keep-white text-[11px] font-bold cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftMsg(currentUser.personalMessage || '');
                  setIsEditingMsg(true);
                }}
                className="group flex items-start gap-1 text-left pt-0.5 cursor-pointer w-full"
                title="Toca para editar tu mensaje"
              >
                <p
                  className={`text-xs italic leading-snug line-clamp-2 ${
                    theme === 'light' ? 'text-slate-600' : 'text-slate-300'
                  }`}
                >
                  "{currentUser.personalMessage || 'Toca para agregar un mensaje...'}"
                </p>
                <Edit3 className="w-3 h-3 text-pink-500 shrink-0 mt-0.5 opacity-60 group-hover:opacity-100" />
              </button>
            )}
          </div>

          {/* Ícono de QR destacado -> Abre modal con QR y compartir */}
          <button
            type="button"
            onClick={onOpenSharePIN}
            className={`p-3 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-90 shrink-0 shadow-sm cursor-pointer ${
              theme === 'light'
                ? 'bg-pink-50 hover:bg-pink-100 border-pink-200 text-pink-600'
                : 'bg-pink-500/15 hover:bg-pink-500/25 border-pink-500/40 text-pink-300'
            }`}
            title="Ver mi código QR y compartir"
          >
            <QrCode className="w-6 h-6" />
            <span className="text-[9px] font-black uppercase tracking-wider">Mi QR</span>
          </button>
        </div>

        {/* Canción favorita (compacta, si está configurada) */}
        {currentUser.currentSong && (
          <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
            {parsedMusic.type === 'spotify' && parsedMusic.embedUrl ? (
              <iframe
                src={parsedMusic.embedUrl}
                width="100%"
                height="80"
                frameBorder="0"
                allow="encrypted-media"
                className="rounded-2xl shadow-sm"
              />
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-pink-500/10 border border-pink-500/20 text-xs text-pink-600 dark:text-pink-300">
                <Music className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-medium">{parsedMusic.title || currentUser.currentSong}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* BLOQUE 2: ESTADOS EN FORMATO LISTA DESPLEGABLE (DROPDOWN)             */}
      {/* ===================================================================== */}
      <div
        className={`rounded-3xl border shadow-md overflow-hidden transition-all ${
          theme === 'light' ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsStatusDropdownOpen((prev) => !prev)}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor:
                  currentUser.status === 'personalizado' && currentUser.customStatusColor
                    ? `${currentUser.customStatusColor}22`
                    : theme === 'light'
                    ? '#f1f5f9'
                    : '#0f172a',
                borderColor:
                  currentUser.status === 'personalizado' && currentUser.customStatusColor
                    ? `${currentUser.customStatusColor}66`
                    : theme === 'light'
                    ? '#e2e8f0'
                    : '#1e293b'
              }}
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  currentUser.status === 'personalizado' ? '' : curStatusConfig.dotColor
                }`}
                style={
                  currentUser.status === 'personalizado' && currentUser.customStatusColor
                    ? { backgroundColor: currentUser.customStatusColor }
                    : undefined
                }
              />
            </div>

            <div className="min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Mi Estado Actual
              </span>
              <span
                className={`text-sm font-black truncate block ${
                  theme === 'light' ? 'text-slate-900' : 'text-white'
                }`}
              >
                {curStatusConfig.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-bold text-pink-500">Cambiar</span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                isStatusDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {/* Lista desplegable de Estados */}
        {isStatusDropdownOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 animate-in fade-in duration-150">
            <div className="space-y-1">
              {STANDARD_STATUSES.map((st) => {
                const isSelected = currentUser.status === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => {
                      onUpdateStatus(st.key);
                      setIsStatusDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-pink-500/15 border border-pink-500/40 text-pink-600 dark:text-pink-300'
                        : theme === 'light'
                        ? 'hover:bg-slate-100 text-slate-700 border border-transparent'
                        : 'hover:bg-slate-800/80 text-slate-200 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span>{st.icon}</span>
                      <span>{st.label}</span>
                    </span>
                    {isSelected && <Check className="w-4 h-4 text-pink-500" />}
                  </button>
                );
              })}
            </div>

            {/* Estados personalizados */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Estados Personalizados
                </span>
                {!isCreatingCustomStatus && (
                  <button
                    type="button"
                    onClick={() => setIsCreatingCustomStatus(true)}
                    className="text-[11px] font-bold text-pink-500 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Crear
                  </button>
                )}
              </div>

              {isCreatingCustomStatus ? (
                <form
                  onSubmit={handleSaveAndApplyCustomStatus}
                  className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <input
                    type="text"
                    value={newStatusText}
                    onChange={(e) => setNewStatusText(e.target.value)}
                    maxLength={28}
                    placeholder="Ej: Viendo serie 🍿, En la uni..."
                    className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                      theme === 'light'
                        ? 'bg-white border-slate-300 text-slate-900'
                        : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {COLOR_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setNewStatusColor(c.hex)}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          newStatusColor === c.hex ? 'border-white scale-115 shadow' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      />
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingCustomStatus(false)}
                      className="px-2.5 py-1 text-xs text-slate-400 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-xl bg-pink-600 text-white keep-white text-xs font-bold cursor-pointer"
                    >
                      Aplicar
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {customStatuses.map((cs) => {
                    const isSelected =
                      currentUser.status === 'personalizado' &&
                      currentUser.customStatusLabel === cs.label;
                    return (
                      <div
                        key={cs.id}
                        onClick={() => {
                          onUpdateStatus('personalizado', cs.label, cs.color);
                          setIsStatusDropdownOpen(false);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                          isSelected ? 'ring-2 ring-pink-500/60' : ''
                        }`}
                        style={{
                          backgroundColor: `${cs.color}18`,
                          borderColor: `${cs.color}55`,
                          color: theme === 'light' ? '#0f172a' : '#f8fafc'
                        }}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cs.color }} />
                        <span>{cs.label}</span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCustomStatus(cs.id, e)}
                          className="opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* BLOQUE 2.5: BURBUJA ACTIVA (RADAR DE PERSONAS CERCANAS)               */}
      {/* ===================================================================== */}
      {onToggleRadarVisible && (
        <button
          type="button"
          onClick={() => onToggleRadarVisible(!currentUser.radarVisible)}
          className={`w-full p-4 rounded-3xl border shadow-md flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer ${
            currentUser.radarVisible
              ? theme === 'light'
                ? 'bg-pink-50/90 border-pink-300 shadow-pink-200/50'
                : 'bg-pink-950/35 border-pink-500/50 shadow-pink-950/40'
              : theme === 'light'
              ? 'bg-white border-slate-200'
              : 'bg-slate-900/90 border-slate-800'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border transition-colors ${
                currentUser.radarVisible
                  ? 'bg-pink-500/20 border-pink-400/50 text-pink-500'
                  : theme === 'light'
                  ? 'bg-slate-100 border-slate-200 text-slate-400'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
              }`}
            >
              <Radio className={`w-4 h-4 ${currentUser.radarVisible ? 'animate-pulse' : ''}`} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-sm font-black truncate ${
                    theme === 'light' ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  Burbuja Activa
                </span>
                <span
                  className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider ${
                    currentUser.radarVisible
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {currentUser.radarVisible ? 'Visible' : 'Oculta'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {currentUser.radarVisible
                  ? 'Otras personas cercanas pueden encontrarte en el radar'
                  : 'Actívala para aparecer al explorar personas cercanas'}
              </p>
            </div>
          </div>

          {/* Switch visual */}
          <div
            className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
              currentUser.radarVisible
                ? 'bg-gradient-to-r from-pink-500 to-purple-500 justify-end'
                : theme === 'light'
                ? 'bg-slate-300 justify-start'
                : 'bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-md block transition-transform" />
          </div>
        </button>
      )}

      {/* ===================================================================== */}
      {/* BLOQUE 3: OPCIONES Y SEGURIDAD                                        */}
      {/* ===================================================================== */}
      <div
        className={`p-4 rounded-3xl border shadow-md ${
          theme === 'light' ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsSecurityOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-pink-500" />
            <span>Opciones y Seguridad</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
              isSecurityOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isSecurityOpen && (
          <div className="space-y-2.5 pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-150">
            {/* Compartir Pase de Invitación (PIN) */}
            <button
              type="button"
              onClick={onOpenSharePIN}
              className="w-full py-3 px-3.5 rounded-2xl bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-pink-500/15 hover:from-pink-500/20 hover:to-purple-500/20 border border-pink-500/40 text-pink-700 dark:text-pink-300 text-xs font-bold flex items-center justify-between transition-all active:scale-95 shadow-sm cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-pink-500/20 border border-pink-500/40 flex items-center justify-center text-pink-500">
                  <Share2 className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="font-extrabold text-pink-700 dark:text-pink-200 block text-xs">
                    Compartir Pase de Invitación
                  </span>
                  <span className="text-[10px] text-pink-600/80 dark:text-pink-400/80 block">
                    Invita a personas de confianza con tu QR y PIN
                  </span>
                </div>
              </div>
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-pink-500 text-white keep-white font-black uppercase tracking-wider shadow-sm">
                {currentUser.invitationsRemaining} pases
              </span>
            </button>

            {/* Reglas y Condiciones de Burbuja */}
            {onOpenWelcomeRules && (
              <button
                type="button"
                onClick={onOpenWelcomeRules}
                className="w-full py-2.5 px-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center justify-between transition-all active:scale-95 cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <span className="font-extrabold block text-xs">
                      Reglas y Condiciones
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      Pacto de convivencia, radar y red de confianza
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-black text-cyan-600 dark:text-cyan-400">Ver</span>
              </button>
            )}

            {/* Acceso a Superadmin */}
            {isSuperadmin && onOpenSuperadmin && (
              <button
                type="button"
                onClick={onOpenSuperadmin}
                className="w-full py-2.5 px-3 rounded-2xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-500/50 text-purple-200 text-xs font-bold flex items-center justify-between transition-all active:scale-95 shadow-sm cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-purple-400" />
                  <span>Portal de Superadmin y Auditoría</span>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-900/80 text-purple-300 border border-purple-700/60 font-mono">
                  Fundador
                </span>
              </button>
            )}

            {/* Instalar App */}
            <button
              type="button"
              onClick={() => setIsApkModalOpen(true)}
              className="w-full py-3 px-3.5 rounded-2xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/40 border border-purple-200 dark:border-purple-500/40 text-purple-900 dark:text-purple-200 text-xs font-bold flex items-center justify-between transition-all active:scale-95 shadow-sm cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-400/40 flex items-center justify-center text-purple-600 dark:text-purple-400">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="font-extrabold text-slate-900 dark:text-purple-100 block text-xs">
                    Instalar App Burbuja
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-purple-300/80 block">
                    Android, iPhone y PC • Siempre actualizada
                  </span>
                </div>
              </div>
              <span className="keep-white text-[10px] px-2.5 py-1 rounded-full bg-gradient-to-r from-pink-500 to-purple-500 text-white font-black uppercase tracking-wider shadow-sm flex items-center gap-1 shrink-0">
                <Sparkles className="w-3 h-3" />
                <span>Instalar</span>
              </span>
            </button>

            {/* Notificaciones Push (FCM) */}
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={isPushLoading}
                onClick={handleTogglePushNotifications}
                className={`w-full py-2.5 px-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 transition-all active:scale-95 shadow-sm disabled:opacity-60 cursor-pointer ${
                  isPushActive
                    ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-300 dark:border-purple-500/50 text-purple-900 dark:text-purple-200'
                    : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-left min-w-0">
                  {isPushActive ? (
                    <Bell className="w-4 h-4 text-purple-500 dark:text-purple-400 shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="block">Notificaciones en Segundo Plano</span>
                    <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400 block leading-snug">
                      {pushPermission === 'unsupported'
                        ? 'Toca para ver cómo activarlas en tu dispositivo'
                        : pushPermission === 'denied'
                        ? 'Bloqueadas en el navegador (revisa permisos)'
                        : isPushActive
                        ? 'Alertas activas con la app minimizada o cerrada'
                        : 'Actívalas para recibir chats, ¡Zump! y solicitudes'}
                    </span>
                  </div>
                </div>
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold shrink-0 ${
                    isPushActive
                      ? 'bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-400/40'
                      : pushPermission === 'denied'
                      ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                      : 'bg-pink-500 text-white keep-white'
                  }`}
                >
                  {isPushLoading
                    ? '...'
                    : isPushActive
                    ? 'Activo'
                    : pushPermission === 'denied'
                    ? 'Bloqueado'
                    : pushPermission === 'unsupported'
                    ? 'Info'
                    : 'Activar'}
                </span>
              </button>
              {pushFeedback && (
                <p className="text-[11px] px-2 text-purple-700 dark:text-purple-300 font-medium leading-snug">
                  {pushFeedback}
                </p>
              )}
            </div>

            {/* Puente Seguro de WhatsApp */}
            {onToggleWhatsAppBridge && (
              <button
                type="button"
                onClick={onToggleWhatsAppBridge}
                className={`w-full py-2.5 px-3 rounded-2xl border text-xs font-bold flex items-center justify-between transition-all active:scale-95 shadow-sm cursor-pointer ${
                  currentUser.allowWhatsAppBridge
                    ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-500" />
                  <span>Puente de Notificaciones WhatsApp</span>
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    currentUser.allowWhatsAppBridge
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-700/20 text-slate-500'
                  }`}
                >
                  {currentUser.allowWhatsAppBridge ? 'Activo' : 'Inactivo'}
                </span>
              </button>
            )}

            {/* Cerrar Sesión */}
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 px-3 rounded-2xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-950 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión de mi cuenta</span>
            </button>

            {/* Eliminar Cuenta Definitivamente */}
            {onDeleteAccount && (
              <button
                type="button"
                onClick={onDeleteAccount}
                className="w-full py-1.5 text-[11px] text-slate-400 hover:text-rose-500 transition-colors text-center cursor-pointer"
              >
                Eliminar mi cuenta definitivamente
              </button>
            )}
          </div>
        )}
      </div>

      <ApkDownloadModal
        isOpen={isApkModalOpen}
        onClose={() => setIsApkModalOpen(false)}
      />
    </div>
  );
};
