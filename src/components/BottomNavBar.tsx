import React from 'react';
import { Compass, MessageCircle, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../types';

export type MainTab = 'comunidades' | 'contactos' | 'perfil';

interface BottomNavBarProps {
  activeTab: MainTab;
  onChangeTab: (tab: MainTab) => void;
  currentUser: UserProfile;
  pendingRequestsCount?: number;
  theme?: 'light' | 'dark';
  isAdmin?: boolean;
  onOpenAdminMenu?: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onChangeTab,
  currentUser,
  pendingRequestsCount = 0,
  theme = 'light',
  isAdmin = false,
  onOpenAdminMenu
}) => {
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3.5 sm:px-5 pb-[max(env(safe-area-inset-bottom,0px),0.75rem)] pt-1">
      <nav
        aria-label="Navegación principal"
        className={`pointer-events-auto max-w-md mx-auto rounded-[28px] px-2 py-1.5 backdrop-blur-2xl border transition-all ${
          theme === 'light'
            ? 'bg-white/88 border-pink-200/80 shadow-[0_10px_30px_rgba(236,72,153,0.16),0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)]'
            : 'bg-slate-900/88 border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.55),0_0_22px_rgba(236,72,153,0.14),inset_0_1px_0_rgba(255,255,255,0.12)]'
        }`}
      >
        <div className="flex items-center justify-around gap-1">
          {/* 1. COMUNIDADES (Pestaña principal por defecto) */}
          <button
            type="button"
            onClick={() => onChangeTab('comunidades')}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-2 rounded-2xl transition-all active:scale-95 group relative cursor-pointer ${
              activeTab === 'comunidades'
                ? 'bg-gradient-to-tr from-pink-500/15 via-purple-500/12 to-cyan-500/10 text-pink-600 dark:text-pink-400 font-extrabold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
            }`}
          >
            <div className={`p-0.5 rounded-xl transition-transform ${activeTab === 'comunidades' ? 'scale-110' : ''}`}>
              <Compass className="w-5 h-5 transition-transform group-hover:rotate-12" />
            </div>
            <span className="text-[10.5px] tracking-tight mt-0.5">
              Comunidades
            </span>
          </button>

          {/* 2. CONTACTOS / CHATS */}
          <button
            type="button"
            onClick={() => onChangeTab('contactos')}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-2 rounded-2xl transition-all active:scale-95 group relative cursor-pointer ${
              activeTab === 'contactos'
                ? 'bg-gradient-to-tr from-pink-500/15 via-purple-500/12 to-cyan-500/10 text-pink-600 dark:text-pink-400 font-extrabold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
            }`}
          >
            <div className="relative">
              <div className={`p-0.5 rounded-xl transition-transform ${activeTab === 'contactos' ? 'scale-110' : ''}`}>
                <MessageCircle className="w-5 h-5" />
              </div>
              {pendingRequestsCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-pink-600 text-white text-[9px] font-bold flex items-center justify-center animate-pulse shadow-md keep-white">
                  {pendingRequestsCount > 9 ? '9+' : pendingRequestsCount}
                </span>
              )}
            </div>
            <span className="text-[10.5px] tracking-tight mt-0.5">
              Contactos
            </span>
          </button>

          {/* 3. BOTÓN CENTRAL: MENÚ ADMIN (Para Administradores) */}
          {isAdmin && onOpenAdminMenu && (
            <button
              type="button"
              onClick={onOpenAdminMenu}
              className="flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-2xl transition-all active:scale-90 group relative cursor-pointer"
              title="Abrir Menú de Control Admin"
            >
              <div className="relative">
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-pink-600 via-purple-600 to-cyan-500 p-0.5 shadow-lg shadow-pink-500/25 group-hover:scale-105 transition-transform">
                  <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-white">
                    <ShieldCheck className="w-4 h-4 text-pink-400 group-hover:scale-110 transition-transform" />
                  </div>
                </div>
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-cyan-400 ring-2 ring-white dark:ring-slate-900 animate-ping pointer-events-none" />
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-cyan-400 ring-2 ring-white dark:ring-slate-900 pointer-events-none" />
              </div>
              <span className="text-[10px] font-black tracking-tight text-pink-600 dark:text-pink-400 mt-0.5">
                Admin
              </span>
            </button>
          )}

          {/* 4. PERFIL */}
          <button
            type="button"
            onClick={() => onChangeTab('perfil')}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-2 rounded-2xl transition-all active:scale-95 group relative cursor-pointer ${
              activeTab === 'perfil'
                ? 'bg-gradient-to-tr from-pink-500/15 via-purple-500/12 to-cyan-500/10 text-pink-600 dark:text-pink-400 font-extrabold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
            }`}
          >
            <div className={`relative p-0.5 rounded-full transition-all ${
              activeTab === 'perfil'
                ? 'ring-2 ring-pink-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 scale-110'
                : 'group-hover:opacity-90'
            }`}>
              <img
                src={currentUser.avatar || '/default-avatar.svg'}
                alt={currentUser.name}
                className="w-5 h-5 rounded-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/default-avatar.svg';
                }}
              />
            </div>
            <span className="text-[10.5px] tracking-tight mt-0.5">
              Mi Perfil
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
};
