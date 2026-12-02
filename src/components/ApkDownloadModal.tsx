import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  CheckCircle2,
  Smartphone,
  Bell,
  Sparkles,
  RefreshCw,
  Share,
  MoreVertical,
} from 'lucide-react';
import {
  canPromptPwaInstall,
  isIOSDevice,
  isPwaInstalled,
  subscribePwaInstallState,
  triggerNativePwaInstall,
} from '../utils/pwaInstall';
import { useBackHandler } from '../utils/navigationManager';

interface ApkDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({ isOpen, onClose }) => {
  const [canPrompt, setCanPrompt] = useState(() => canPromptPwaInstall());
  const [installed, setInstalled] = useState(() => isPwaInstalled());
  const [installing, setInstalling] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isIOS = isIOSDevice();

  useBackHandler('pwa-install-modal', isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    setCanPrompt(canPromptPwaInstall());
    setInstalled(isPwaInstalled());
    setFeedback(null);

    return subscribePwaInstallState(() => {
      setCanPrompt(canPromptPwaInstall());
      setInstalled(isPwaInstalled());
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInstallNow = async () => {
    setInstalling(true);
    setFeedback(null);
    try {
      const outcome = await triggerNativePwaInstall();
      if (outcome === 'accepted') {
        setInstalled(true);
        setFeedback('¡Burbuja LGBTIQ+ se está instalando en tu dispositivo! 🎉');
      } else if (outcome === 'dismissed') {
        setFeedback('Instalación cancelada. Puedes volver a intentarlo cuando quieras.');
      } else {
        setFeedback(
          isIOS
            ? 'En iPhone usa el botón Compartir de Safari → "Agregar a pantalla de inicio".'
            : 'Usa el menú ⋮ de Chrome arriba a la derecha → "Instalar app".'
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra superior de acento */}
        <div className="h-1.5 w-full bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-400" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-pink-500 via-purple-500 to-cyan-500 flex items-center justify-center text-white shadow-md keep-white">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Instalar Burbuja LGBTIQ+
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                App Web Progresiva (PWA) • Android, iPhone y PC
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="p-5 space-y-4">
          {/* Beneficios */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-2xl bg-pink-50 dark:bg-pink-950/30 border border-pink-100 dark:border-pink-500/20">
              <Bell className="w-4 h-4 text-pink-500 mx-auto mb-1" />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 block leading-tight">
                Push en 2.º plano
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-500/20">
              <RefreshCw className="w-4 h-4 text-purple-500 mx-auto mb-1" />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 block leading-tight">
                Siempre al día
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-100 dark:border-cyan-500/20">
              <Sparkles className="w-4 h-4 text-cyan-500 mx-auto mb-1" />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 block leading-tight">
                Sin archivos APK
              </span>
            </div>
          </div>

          {installed ? (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/40 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
              <div>
                <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  ¡Ya estás usando la App instalada!
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300/80">
                  Recibirás todas las actualizaciones automáticamente sin volver a descargar nada.
                </p>
              </div>
            </div>
          ) : canPrompt ? (
            <button
              type="button"
              disabled={installing}
              onClick={handleInstallNow}
              className="keep-white w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 hover:brightness-110 text-white text-sm font-black shadow-lg shadow-purple-500/25 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{installing ? 'Instalando...' : 'Instalar App ahora (1 toque)'}</span>
            </button>
          ) : (
            <div className="space-y-3">
              {isIOS ? (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <p className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-pink-500" />
                    Cómo instalar en iPhone (Safari):
                  </p>
                  <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                    <li>
                      Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                    </li>
                    <li>
                      Elige <strong>«Agregar a pantalla de inicio»</strong> y pulsa <strong>Agregar</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <p className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MoreVertical className="w-4 h-4 text-purple-500" />
                    Cómo instalar en Android (Chrome):
                  </p>
                  <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                    <li>
                      Toca el menú <strong>⋮</strong> en la esquina superior derecha de Chrome.
                    </li>
                    <li>
                      Pulsa <strong>«Instalar app»</strong> o <strong>«Agregar a pantalla de inicio»</strong>.
                    </li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {feedback && (
            <p className="text-xs text-center font-semibold text-purple-700 dark:text-purple-300">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export const PwaInstallModal = ApkDownloadModal;
