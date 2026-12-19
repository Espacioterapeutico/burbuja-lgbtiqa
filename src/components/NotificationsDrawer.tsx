import React from 'react';
import {
  X,
  Bell,
  Heart,
  MessageCircle,
  Sparkles,
  UserPlus,
  Users,
  CheckCheck,
  Trash2,
  Cake,
  Gamepad2
} from 'lucide-react';
import { useBackHandler } from '../utils/navigationManager';

export interface ActivityNotification {
  id: string;
  kind: 'like' | 'comment' | 'story_reaction' | 'status' | 'request' | 'invite' | 'birthday' | 'game' | 'general';
  title: string;
  message: string;
  avatar?: string;
  timestamp: string;
  read: boolean;
  communityId?: string;
  contactPin?: string;
  senderName?: string;
  broadcastId?: string;
}

interface NotificationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: ActivityNotification[];
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onSelectNotification?: (item: ActivityNotification) => void;
}

const getKindBadge = (kind: ActivityNotification['kind']) => {
  switch (kind) {
    case 'like':
      return { icon: <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />, bg: 'bg-rose-500/15' };
    case 'comment':
      return { icon: <MessageCircle className="w-3.5 h-3.5 text-sky-500" />, bg: 'bg-sky-500/15' };
    case 'story_reaction':
      return { icon: <Sparkles className="w-3.5 h-3.5 text-amber-500" />, bg: 'bg-amber-500/15' };
    case 'request':
      return { icon: <UserPlus className="w-3.5 h-3.5 text-pink-500" />, bg: 'bg-pink-500/15' };
    case 'invite':
      return { icon: <Users className="w-3.5 h-3.5 text-purple-500" />, bg: 'bg-purple-500/15' };
    case 'birthday':
      return { icon: <Cake className="w-3.5 h-3.5 text-pink-500" />, bg: 'bg-pink-500/15' };
    case 'game':
      return { icon: <Gamepad2 className="w-3.5 h-3.5 text-indigo-500" />, bg: 'bg-indigo-500/15' };
    default:
      return { icon: <Bell className="w-3.5 h-3.5 text-cyan-500" />, bg: 'bg-cyan-500/15' };
  }
};

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAllRead,
  onClearAll,
  onSelectNotification
}) => {
  useBackHandler('notifications-drawer', isOpen, onClose, 42);

  if (!isOpen) return null;

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-slate-900/45 dark:bg-black/70 backdrop-blur-sm p-3 pt-[max(env(safe-area-inset-top,0px),0.75rem)] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[80dvh] rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-top-4 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900/90">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-pink-500/20 via-purple-500/20 to-cyan-400/25 border border-pink-400/40 flex items-center justify-center">
              <Bell className="w-4 h-4 text-pink-500" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>Actualizaciones</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-pink-600 text-white text-[10px] font-black keep-white">
                    {unreadCount}
                  </span>
                )}
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Likes, comentarios, reacciones y actividad reciente
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de acciones */}
        {notifications.length > 0 && (
          <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/40">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-[11px] font-bold text-pink-600 dark:text-pink-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Marcar todo leído
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="text-[11px] font-bold text-slate-500 hover:text-rose-500 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Limpiar
            </button>
          </div>
        )}

        {/* Lista */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {notifications.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-full bg-gradient-to-tr from-pink-100 via-purple-100 to-cyan-100 dark:from-pink-950/50 dark:to-cyan-950/50 border border-pink-200 dark:border-pink-800/50 flex items-center justify-center">
                <Bell className="w-6 h-6 text-pink-500/70" />
              </div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Todo tranquilo en tu burbuja 🫧
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Aquí verás likes, comentarios en tus posts, reacciones a tus historias y solicitudes.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const badge = getKindBadge(item.kind);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNotification?.(item)}
                  className={`w-full text-left flex items-start gap-3 p-3 rounded-2xl border transition-all cursor-pointer active:scale-[0.99] ${
                    item.read
                      ? 'bg-white dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-800/80'
                      : 'bg-pink-50/70 dark:bg-pink-950/25 border-pink-200 dark:border-pink-500/40 shadow-sm'
                  }`}
                >
                  <div className="relative shrink-0">
                    {item.avatar ? (
                      <img
                        src={item.avatar}
                        alt=""
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/logo.svg';
                        }}
                      />
                    ) : (
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center ${badge.bg}`}>
                        {badge.icon}
                      </div>
                    )}
                    <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-sm`}>
                      {badge.icon}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <span className="text-[10px] text-slate-400 shrink-0">{item.timestamp}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                      {item.message}
                    </p>
                  </div>

                  {!item.read && (
                    <span className="w-2 h-2 rounded-full bg-pink-500 shrink-0 mt-1.5" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
