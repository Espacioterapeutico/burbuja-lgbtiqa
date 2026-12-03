import { getToken, onMessage, type MessagePayload } from 'firebase/messaging';
import { FIREBASE_VAPID_KEY, getFirebaseMessaging } from '../lib/firebase';
import { supabase } from '../lib/supabase';

const TOKEN_STORAGE_KEY = 'burbuja_fcm_token';
const PUSH_DISABLED_KEY = 'burbuja_push_manual_off';

export type PushPermissionState = NotificationPermission | 'unsupported';

export interface SendPushPayload {
  targetPins?: string[];
  targetCommunityId?: string;
  excludePin?: string;
  broadcastAll?: boolean;
  title: string;
  body: string;
  type?: 'direct_message' | 'community_message' | 'zump' | 'connection_request' | 'broadcast' | 'general';
  url?: string;
  icon?: string;
  tag?: string;
  communityId?: string;
  senderPin?: string;
}

function normalizePin(pin: string): string {
  return (pin || '').toUpperCase().trim();
}

function getDeviceInfo(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Browser/PWA';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari/PWA';
  if (/Windows/i.test(ua)) return 'Windows Desktop';
  if (/Mac/i.test(ua)) return 'macOS Desktop';
  if (/Linux/i.test(ua)) return 'Linux Desktop';
  return ua.slice(0, 60) || 'Web';
}

export const pushNotificationService = {
  isIOS(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isTouchMac = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    return /iPhone|iPad|iPod/i.test(ua) || isTouchMac;
  },

  isStandalonePWA(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return (
      nav.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches === true
    );
  },

  isIOSNotStandalone(): boolean {
    return this.isIOS() && !this.isStandalonePWA();
  },

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      window.isSecureContext
    );
  },

  getUnsupportedReason(): string {
    if (typeof window === 'undefined') return 'Entorno sin navegador.';
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isAndroid = /Android/i.test(ua);
    const isWebView = /; wv\)/i.test(ua) || (isAndroid && !('Notification' in window));
    const isIOS = this.isIOS();

    if (!window.isSecureContext) {
      return 'Debes abrir la app desde su enlace HTTPS (https://...) para activar notificaciones.';
    }
    if (isWebView) {
      return 'Estás en el APK (WebView de Android), que no soporta Web Push. Abre la web en Chrome e instálala como app (PWA) para recibir notificaciones en segundo plano.';
    }
    if (isIOS && !this.isStandalonePWA()) {
      return 'En iPhone, abre esta web en Safari, toca Compartir (↑) → "Agregar a pantalla de inicio" y abre Burbuja desde ese ícono para activar notificaciones en segundo plano.';
    }
    if (isIOS && (!('Notification' in window) || !('PushManager' in window))) {
      return 'En iPhone necesitas iOS 16.4 o superior y abrir Burbuja desde el ícono en tu Pantalla de Inicio (instalada desde Safari) para recibir notificaciones en segundo plano.';
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return 'Este navegador no soporta notificaciones push en segundo plano. Usa Safari (en pantalla de inicio), Chrome, Edge o Firefox.';
    }
    return 'Notificaciones push disponibles.';
  },

  getPermissionState(): PushPermissionState {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission;
  },

  isUserOptedOut(): boolean {
    try {
      return localStorage.getItem(PUSH_DISABLED_KEY) === 'true';
    } catch {
      return false;
    }
  },

  getSavedToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  },

  async registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (!this.isSupported()) return null;
    try {
      let reg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
      if (!reg) {
        reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
      } else {
        reg.update().catch(() => {});
      }
      // Esperar a que el Service Worker esté activo antes de solicitar token FCM (clave en iOS Safari)
      if (!reg.active) {
        const readyReg = await navigator.serviceWorker.ready;
        return readyReg || reg;
      }
      return reg;
    } catch (err) {
      console.warn('[FCM] Error registrando Service Worker:', err);
      return null;
    }
  },

  async requestAndSaveToken(
    userId: string,
    userPin: string
  ): Promise<{ ok: boolean; token?: string; reason?: string }> {
    if (!this.isSupported()) {
      return {
        ok: false,
        reason: this.getUnsupportedReason(),
      };
    }

    if (!FIREBASE_VAPID_KEY) {
      return { ok: false, reason: 'Falta configurar la clave VAPID de Firebase.' };
    }

    try {
      localStorage.removeItem(PUSH_DISABLED_KEY);
    } catch {}

    let permission: NotificationPermission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }

    if (permission !== 'granted') {
      return {
        ok: false,
        reason:
          permission === 'denied'
            ? 'Permiso bloqueado en el navegador. Actívalo en la configuración del sitio.'
            : 'No se concedió permiso de notificaciones.',
      };
    }

    const messaging = await getFirebaseMessaging();
    if (!messaging) {
      return { ok: false, reason: 'Firebase Cloud Messaging no está soportado en este navegador.' };
    }

    const swReg = await this.registerServiceWorker();
    if (!swReg) {
      return { ok: false, reason: 'No se pudo registrar el Service Worker de notificaciones.' };
    }

    try {
      const token = await getToken(messaging, {
        vapidKey: FIREBASE_VAPID_KEY,
        serviceWorkerRegistration: swReg,
      });

      if (!token) {
        return { ok: false, reason: 'Firebase no devolvió un token FCM válido.' };
      }

      const cleanPin = normalizePin(userPin);
      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } catch {}

      // Usar RPC SECURITY DEFINER (permite cerrar SELECT público sobre user_fcm_tokens en RLS)
      let { error } = await supabase.rpc('upsert_fcm_token', {
        p_user_id: userId,
        p_user_pin: cleanPin,
        p_token: token,
        p_device_info: getDeviceInfo(),
      });

      // Respaldo automático si la función RPC aún no fue ejecutada en Supabase
      if (error && (error.code === 'PGRST202' || /upsert_fcm_token/i.test(error.message))) {
        const fallback = await supabase.from('user_fcm_tokens').upsert(
          {
            user_id: userId,
            user_pin: cleanPin,
            token,
            device_info: getDeviceInfo(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'token' }
        );
        error = fallback.error;
      }

      if (error) {
        console.warn('[FCM] Error guardando token en Supabase:', error.message);
        return {
          ok: false,
          reason: `Permiso concedido, pero Supabase rechazó guardar el token (${error.message}). Revisa permisos de user_fcm_tokens.`,
        };
      }

      return { ok: true, token };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[FCM] Error obteniendo token:', message);
      return { ok: false, reason: `Error obteniendo token FCM: ${message}` };
    }
  },

  async syncIfGranted(userId: string, userPin: string): Promise<void> {
    if (!userId || userId === 'guest' || !userPin || userPin === 'BL-INVITADO') return;
    if (!this.isSupported()) return;
    if (this.isUserOptedOut()) return;
    if (Notification.permission !== 'granted') return;

    await this.requestAndSaveToken(userId, userPin);
  },

  async detachTokenOnLogout(): Promise<void> {
    try {
      let token = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!token && this.isSupported() && Notification.permission === 'granted' && FIREBASE_VAPID_KEY) {
        const messaging = await getFirebaseMessaging();
        const swReg = await this.registerServiceWorker();
        if (messaging && swReg) {
          token = await getToken(messaging, {
            vapidKey: FIREBASE_VAPID_KEY,
            serviceWorkerRegistration: swReg,
          }).catch(() => null);
        }
      }
      if (token) {
        const { error } = await supabase.rpc('delete_fcm_token', { p_token: token });
        if (error && (error.code === 'PGRST202' || /delete_fcm_token/i.test(error.message))) {
          await supabase.from('user_fcm_tokens').delete().eq('token', token);
        }
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch (err) {
      console.warn('[FCM] Error desvinculando token al cerrar sesión:', err);
    }
  },

  async disableForCurrentDevice(): Promise<void> {
    try {
      localStorage.setItem(PUSH_DISABLED_KEY, 'true');
      await this.detachTokenOnLogout();
    } catch (err) {
      console.warn('[FCM] Error desactivando token:', err);
    }
  },

  async subscribeForeground(
    callback: (payload: MessagePayload) => void
  ): Promise<(() => void) | null> {
    const messaging = await getFirebaseMessaging();
    if (!messaging) return null;
    try {
      return onMessage(messaging, callback);
    } catch (err) {
      console.warn('[FCM] Error suscribiendo mensajes en primer plano:', err);
      return null;
    }
  },

  async sendBackgroundPush(payload: SendPushPayload): Promise<void> {
    try {
      await fetch('/api/send-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      // Silencioso: en desarrollo local sin Vercel Functions no debe romper el flujo de chat
    }
  },
};
