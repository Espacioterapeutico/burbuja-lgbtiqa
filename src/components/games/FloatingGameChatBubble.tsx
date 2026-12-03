import React, { useState, useEffect, useRef } from 'react';
import { MessageCircle, X, Send } from 'lucide-react';
import type { UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { SUPERADMIN_PIN } from '../../services/authService';
import { encryptChatText, decryptChatText } from '../../utils/chatCrypto';

interface FloatingGameChatBubbleProps {
  chatChannelId: string;
  chatTitle: string;
  currentUser: UserProfile;
}

interface MiniChatMessage {
  id: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  timestamp: string;
}

export const FloatingGameChatBubble: React.FC<FloatingGameChatBubbleProps> = ({
  chatChannelId,
  chatTitle,
  currentUser
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<MiniChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  // Posición arrastrable estilo burbuja de Messenger
  const [pos, setPos] = useState({ x: 16, y: 84 }); // distancia desde bottom-right
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 16,
    origY: 84
  });
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setUnreadCount(0);
      requestAnimationFrame(() => {
        listEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!chatChannelId) return;
    let cancelled = false;

    supabase
      .from('chat_messages')
      .select('id, sender_name, sender_avatar, text, created_at')
      .eq('community_id', chatChannelId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(async ({ data, error }) => {
        if (cancelled || error || !data) return;
        const mapped: MiniChatMessage[] = await Promise.all(
          [...data].reverse().map(async (m: any) => {
            const dec = await decryptChatText(chatChannelId, m.text);
            return {
              id: m.id,
              senderName: m.sender_name || 'Miembro',
              senderAvatar: m.sender_avatar || '/logo.svg',
              text: String(dec || '').replace(/^\[REPLY:[^\]]+\]\s*/, ''),
              timestamp: m.created_at
                ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Ahora'
            };
          })
        );
        if (!cancelled) setMessages(mapped);
      });

    const channel = supabase
      .channel(`game_chat_${chatChannelId}_${Math.random().toString(36).slice(2, 6)}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `community_id=eq.${chatChannelId}`
        },
        async (payload: any) => {
          const m = payload.new;
          if (!m?.id) return;
          const dec = await decryptChatText(chatChannelId, m.text);
          const incoming: MiniChatMessage = {
            id: m.id,
            senderName: m.sender_name || 'Miembro',
            senderAvatar: m.sender_avatar || '/logo.svg',
            text: String(dec || '').replace(/^\[REPLY:[^\]]+\]\s*/, ''),
            timestamp: m.created_at
              ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Ahora'
          };
          setMessages((prev) => {
            if (prev.some((x) => x.id === incoming.id)) return prev;
            return [...prev.slice(-39), incoming];
          });
          if (!isOpenRef.current && incoming.senderName !== currentUser.name) {
            setUnreadCount((c) => c + 1);
          } else if (isOpenRef.current) {
            requestAnimationFrame(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }));
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [chatChannelId, currentUser.name]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || !chatChannelId) return;

    const isFounder =
      currentUser.pin === SUPERADMIN_PIN ||
      currentUser.id === 'superadmin-root' ||
      (currentUser.name || '').includes('Fundador');
    const msgId = `gchat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const senderName = isFounder ? 'Burbuja LGBTIQ' : currentUser.name;
    const senderAvatar = isFounder ? '/logo.svg' : (currentUser.avatar || '/logo.svg');

    const localMsg: MiniChatMessage = {
      id: msgId,
      senderName,
      senderAvatar,
      text: clean,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev.slice(-39), localMsg]);
    setInput('');
    requestAnimationFrame(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }));

    encryptChatText(chatChannelId, clean).then((encClean) => {
      supabase
        .from('chat_messages')
        .insert({
          id: msgId,
          community_id: chatChannelId,
          sender_name: senderName,
          sender_avatar: senderAvatar,
          sender_pronouns: isFounder ? 'Oficial' : (currentUser.pronouns || ''),
          text: encClean
        })
        .then(() => {});
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const dx = dragRef.current.startX - e.clientX;
    const dy = dragRef.current.startY - e.clientY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragRef.current.moved = true;
    }
    const maxW = Math.max(80, window.innerWidth - 72);
    const maxH = Math.max(120, window.innerHeight - 100);
    setPos({
      x: Math.max(10, Math.min(maxW, dragRef.current.origX + dx)),
      y: Math.max(16, Math.min(maxH, dragRef.current.origY + dy))
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (!wasMoved) {
      setIsOpen((prev) => !prev);
    }
  };

  return (
    <>
      {/* Ventana flotante de chat (estilo Messenger) */}
      {isOpen && (
        <div
          className="fixed bottom-20 right-3 z-[125] w-[calc(100vw-24px)] max-w-[320px] h-[340px] rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-pink-300/60 dark:border-pink-500/40 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 fade-in duration-150"
        >
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 text-white flex items-center justify-between shrink-0 keep-white">
            <div className="flex items-center gap-2 min-w-0">
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="text-xs font-black truncate">{chatTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-full bg-black/25 hover:bg-black/40 text-white cursor-pointer"
              title="Minimizar burbuja de chat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
            {messages.length === 0 && (
              <p className="text-center text-[11px] text-slate-400 py-8">
                Escribe aquí sin salirte de la partida 🫧
              </p>
            )}
            {messages.map((m) => {
              const isMe = m.senderName === currentUser.name;
              return (
                <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  {!isMe && (
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 ml-1 mb-0.5">
                      {m.senderName}
                    </span>
                  )}
                  <div
                    className={`max-w-[85%] px-2.5 py-1.5 rounded-2xl text-xs leading-snug ${
                      isMe
                        ? 'keep-white bg-pink-600 text-white rounded-br-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <span className={`block text-[8px] text-right mt-0.5 ${isMe ? 'text-pink-100' : 'text-slate-400'}`}>
                      {m.timestamp}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={listEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe en la partida..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className="keep-white p-2 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white cursor-pointer shrink-0"
              title="Enviar"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Burbuja flotante arrastrable estilo Messenger */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          right: `${pos.x}px`,
          bottom: `${pos.y}px`,
          background:
            'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.96) 0%, rgba(244,114,182,0.92) 45%, rgba(147,51,234,0.94) 100%)'
        }}
        title="Abrir o arrastrar chat en vivo"
        className="keep-white fixed z-[126] w-13 h-13 rounded-full border-2 border-white/80 shadow-[0_8px_28px_rgba(236,72,153,0.45)] flex items-center justify-center text-white touch-none cursor-grab active:cursor-grabbing active:scale-95 transition-transform"
      >
        <span className="pointer-events-none absolute top-2 left-2.5 w-3 h-1.5 rounded-full bg-white/75 rotate-[-28deg]" />
        {isOpen ? <X className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
        {!isOpen && unreadCount > 0 && (
          <span className="keep-white absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white shadow-md animate-bounce">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </>
  );
};
