import { supabase } from '../lib/supabase';

export const QUICK_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '🔥'] as const;

export interface MessageReactionItem {
  msgId: string;
  userPin: string;
  userName: string;
  emoji: string;
}

// Mapa: msgId -> lista de reacciones
export type ReactionsByMessage = Record<string, MessageReactionItem[]>;

export function getReactionsChannelId(chatChannelId: string): string {
  return `msg_react_${chatChannelId}`;
}

export async function fetchChannelReactions(chatChannelId: string): Promise<ReactionsByMessage> {
  if (!chatChannelId) return {};
  const { data, error } = await supabase
    .from('chat_messages')
    .select('sender_name, sender_pronouns, text')
    .eq('community_id', getReactionsChannelId(chatChannelId))
    .limit(400);

  if (error || !data) return {};
  const map: ReactionsByMessage = {};
  data.forEach((row: any) => {
    try {
      const parsed = JSON.parse(row.text || '{}');
      const msgId = String(parsed.msgId || '');
      const emoji = String(parsed.emoji || '');
      const userPin = String(row.sender_pronouns || '').toUpperCase().trim();
      if (!msgId || !emoji || !userPin) return;
      if (!map[msgId]) map[msgId] = [];
      map[msgId] = map[msgId].filter((r) => r.userPin !== userPin);
      map[msgId].push({
        msgId,
        userPin,
        userName: row.sender_name || userPin,
        emoji
      });
    } catch {}
  });
  return map;
}

export async function toggleMessageReaction(params: {
  chatChannelId: string;
  msgId: string;
  userPin: string;
  userName: string;
  userAvatar?: string;
  emoji: string;
  currentReactions: ReactionsByMessage;
}): Promise<ReactionsByMessage> {
  const cleanPin = (params.userPin || '').toUpperCase().trim();
  if (!cleanPin || !params.chatChannelId || !params.msgId) return params.currentReactions;

  const list = params.currentReactions[params.msgId] || [];
  const existing = list.find((r) => r.userPin === cleanPin);
  const rowId = `mreact_${params.msgId}_${cleanPin}`;
  const isRemoving = existing?.emoji === params.emoji;

  const nextList = isRemoving
    ? list.filter((r) => r.userPin !== cleanPin)
    : [
        ...list.filter((r) => r.userPin !== cleanPin),
        { msgId: params.msgId, userPin: cleanPin, userName: params.userName, emoji: params.emoji }
      ];

  const nextMap: ReactionsByMessage = {
    ...params.currentReactions,
    [params.msgId]: nextList
  };

  if (isRemoving) {
    supabase.from('chat_messages').delete().eq('id', rowId).then(() => {});
  } else {
    supabase
      .from('chat_messages')
      .upsert(
        {
          id: rowId,
          community_id: getReactionsChannelId(params.chatChannelId),
          sender_name: params.userName,
          sender_avatar: params.userAvatar || '/logo.svg',
          sender_pronouns: cleanPin,
          text: JSON.stringify({ msgId: params.msgId, emoji: params.emoji })
        },
        { onConflict: 'id' }
      )
      .then(() => {});
  }

  return nextMap;
}

export function groupReactions(items: MessageReactionItem[] = []): { emoji: string; count: number; users: string[]; hasMine: (pin: string) => boolean }[] {
  const byEmoji = new Map<string, { pins: Set<string>; users: string[] }>();
  items.forEach((it) => {
    if (!byEmoji.has(it.emoji)) {
      byEmoji.set(it.emoji, { pins: new Set(), users: [] });
    }
    const bucket = byEmoji.get(it.emoji)!;
    if (!bucket.pins.has(it.userPin)) {
      bucket.pins.add(it.userPin);
      bucket.users.push(it.userName);
    }
  });
  return Array.from(byEmoji.entries()).map(([emoji, bucket]) => ({
    emoji,
    count: bucket.pins.size,
    users: bucket.users,
    hasMine: (pin: string) => bucket.pins.has((pin || '').toUpperCase().trim())
  }));
}
