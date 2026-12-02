import { initializeApp, getApps, getApp } from 'firebase/app';
import { getMessaging, isSupported, type Messaging } from 'firebase/messaging';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDTLkY_qygH2-ASsRzZK3NyvvT6BfhmYiE',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'burbuja-lgbtiq.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'burbuja-lgbtiq',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'burbuja-lgbtiq.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '492079709998',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:492079709998:web:ae68ab1ccb12ec3683c4bf',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-1B4F6JY2BD',
};

export const FIREBASE_VAPID_KEY =
  import.meta.env.VITE_FIREBASE_VAPID_KEY ||
  'BN2gwoNa-E1GwtFrDflWrpWuYNShuuJrBEyD5cjdS5wQHQlciGFhtslF5J4k3nEb-l6jqakBpiCOW4gA0JzeOEA';

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

let messagingInstance: Messaging | null = null;

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  try {
    const supported = await isSupported();
    if (!supported) return null;
    if (!messagingInstance) {
      messagingInstance = getMessaging(firebaseApp);
    }
    return messagingInstance;
  } catch (err) {
    console.warn('[FCM] Firebase Messaging no soportado en este entorno:', err);
    return null;
  }
}
