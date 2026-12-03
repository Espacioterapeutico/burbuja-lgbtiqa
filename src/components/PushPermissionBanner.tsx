import React, { useEffect, useState } from 'react';
import { Bell, X, Sparkles, CheckCircle2 } from 'lucide-react';
import type { UserProfile } from '../types';
import { pushNotificationService } from '../services/pushNotificationService';

const DISMISS_STORAGE_KEY = 'burbuja_push_banner_dismissed_at';
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 horas

interface PushPermissionBannerProps {
  currentUser: UserProfile;
  isLoggedIn: boolean;
  theme: 'light' | 'dark';
  onActivated?: () => void;
}

export const PushPermissionBanner: React.FC<PushPermissionBannerProps> = ({
  currentUser,
  isLoggedIn,
  theme,
  onActivated,
}) => {
  const [visible, setVisible] = useState(false);
  const [isIOSGuide, setIsIOSGuide] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!isLoggedIn || !currentUser?.id || currentUser.id === 'guest') {
      setVisible(false);
      return;
    }

    const iosNeedsInstall = pushNotificationService.isIOSNotStandalone();

    if (!iosNeedsInstall) {
      if (!pushNotificationService.isSupported()) {
        setVisible(false);
        return;
      }

      const permission = pushNotificationService.getPermissionState();
      if (permission !== 'default' || pushNotificationService.isUserOptedOut()) {
        setVisible(false);
        return;
      }
    }

    setIsIOSGuide(iosNeedsInstall);

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || '0');
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS) {
        setVisible(false);
        return;
      }
    } catch {}

    const timer = window.setTimeout(() => {
      setVisible(true);
    }, 1400);

    return () => window.clearTimeout(timer);
  }, [isLoggedIn, currentUser.id, currentUser.pin]);

  if (!visible) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {}
    setVisible(false);
  };

  const handleActivate = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setStatusMessage(null);

    try {
      const result = await pushNotificationService.requestAndSaveToken(
        currentUser.id,
        currentUser.pin
      );

      if (result.ok) {
        setIsSuccess(true);
        setStatusMessage('¡Notificaciones activadas! Ya recibirás alertas en segundo plano 🔔');
        onActivated?.();
        window.setTimeout(() => {
          setVisible(false);
        }, 2200);
      } else {
        setStatusMessage(result.reason || 'No se pudo activar el permiso de notificaciones.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div
        className={`relative overflow-hidden rounded-3xl border shadow-2xl backdrop-blur-xl p-4 ${
          theme === 'light'
            ? 'bg-white/95 border-purple-200 text-slate-800 shadow-purple-500/15'
            : 'bg-slate-900/95 border-purple-500/40 text-slate-100 shadow-purple-950/60'
        }`}
      >
        {/* Brillo decorativo superior */}
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-400" />

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de notificaciones"
          className="absolute top-3 right-3 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 pr-5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500 via-purple-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-purple-500/30 shrink-0">
            {isSuccess ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <Bell className="w-5 h-5 animate-bounce" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-black tracking-tight">
                {isSuccess
                  ? '¡Listo, burbuja conectada!'
                  : isIOSGuide
                    ? 'Notificaciones en iPhone 📲'
                    : 'Activa notificaciones en segundo plano'}
              </h3>
              {!isSuccess && <Sparkles className="w-3.5 h-3.5 text-pink-500 shrink-0" />}
            </div>

            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 mt-1">
              {statusMessage ||
                (isIOSGuide
                  ? 'Apple requiere instalar la app: en Safari toca Compartir (↑) → «Agregar a pantalla de inicio», ábrela desde ese ícono y activa notificaciones.'
                  : 'Recibe mensajes directos, ¡Zump! ⚡ y solicitudes de burbuja aunque tengas la app cerrada.')}
            </p>

            {!isSuccess && (
              <div className="flex items-center gap-2 mt-3">
                {!isIOSGuide && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleActivate}
                    className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 hover:brightness-110 text-white text-xs font-extrabold shadow-md shadow-purple-500/25 transition-all active:scale-95 disabled:opacity-60 flex items-center justify-center gap-1.5"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{isLoading ? 'Activando...' : 'Activar ahora'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleDismiss}
                  className={`${isIOSGuide ? 'flex-1' : ''} py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold transition-colors`}
                >
                  {isIOSGuide ? 'Entendido' : 'Luego'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
