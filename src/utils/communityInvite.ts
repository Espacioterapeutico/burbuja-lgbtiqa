export type CommunityChatInviteStatus = 'pending' | 'accepted' | 'rejected';

export interface ParsedCommunityChatInvite {
  communityId: string;
  communityName: string;
  communityIcon: string;
  status: CommunityChatInviteStatus;
  inviterName: string;
  requestId?: string;
}

const PREFIX = '[COMM_CHAT_INVITE:';

export function encodeCommunityChatInvite(invite: ParsedCommunityChatInvite): string {
  const parts = [
    encodeURIComponent(invite.communityId),
    encodeURIComponent(invite.communityName),
    encodeURIComponent(invite.communityIcon || '🫧'),
    invite.status,
    encodeURIComponent(invite.inviterName || 'Un miembro'),
    encodeURIComponent(invite.requestId || '')
  ];
  return `${PREFIX}${parts.join('|')}]`;
}

export function parseCommunityChatInvite(rawText?: string | null): ParsedCommunityChatInvite | null {
  if (!rawText || !rawText.startsWith(PREFIX)) return null;
  const endIdx = rawText.indexOf(']');
  if (endIdx === -1) return null;
  const body = rawText.slice(PREFIX.length, endIdx);
  const parts = body.split('|');
  if (parts.length < 5) return null;

  try {
    const communityId = decodeURIComponent(parts[0]);
    const communityName = decodeURIComponent(parts[1]);
    const communityIcon = decodeURIComponent(parts[2] || '🫧');
    const rawStatus = parts[3];
    const status: CommunityChatInviteStatus =
      rawStatus === 'accepted' || rawStatus === 'rejected' ? rawStatus : 'pending';
    const inviterName = decodeURIComponent(parts[4] || 'Un miembro');
    const requestId = parts[5] ? decodeURIComponent(parts[5]) : undefined;
    if (!communityId || !communityName) return null;
    return { communityId, communityName, communityIcon, status, inviterName, requestId };
  } catch {
    return null;
  }
}
