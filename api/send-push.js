import crypto from 'node:crypto';

const DEFAULT_SUPABASE_URL = 'https://xszbrilstoutiyksdasl.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_jOUIW8UWnTkWbAKbGhLTJA_P6eHnrcH';
const APP_BASE_URL = 'https://burbuja-lgbtiqa.vercel.app';

function toAbsoluteUrl(pathOrUrl) {
  const s = String(pathOrUrl || '/').trim();
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  return `${APP_BASE_URL}${s.startsWith('/') ? '' : '/'}${s}`;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function getServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
    const parsed = JSON.parse(raw);
    return {
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: (parsed.private_key || '').replace(/\\n/g, '\n'),
    };
  }

  if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = signer
    .sign(serviceAccount.privateKey)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    throw new Error(`OAuth2 token error (${tokenRes.status}): ${text}`);
  }

  const tokenData = await tokenRes.json();
  return tokenData.access_token;
}

async function supabaseFetch(path, options = {}) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_KEY;

  const authHeaders = {
    apikey: supabaseKey,
    'Content-Type': 'application/json',
  };
  if (supabaseKey.startsWith('eyJ')) {
    authHeaders.Authorization = `Bearer ${supabaseKey}`;
  }

  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...authHeaders,
      ...(options.headers || {}),
    },
  });

  return res;
}

async function resolveTargetTokens({ targetPins, targetCommunityId, excludePin, broadcastAll }) {
  const cleanExclude = (excludePin || '').toUpperCase().trim();
  let pinsToQuery = Array.isArray(targetPins)
    ? targetPins.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean)
    : [];

  if (targetCommunityId && pinsToQuery.length === 0) {
    const membersRes = await supabaseFetch(
      `community_members?select=user_pin&community_id=eq.${encodeURIComponent(targetCommunityId)}`
    );
    if (membersRes.ok) {
      const members = await membersRes.json();
      pinsToQuery = members
        .map((m) => String(m.user_pin || '').toUpperCase().trim())
        .filter(Boolean);
    }
  }

  if (cleanExclude) {
    pinsToQuery = pinsToQuery.filter((p) => p !== cleanExclude);
  }

  // Excluir usuarios que estén en estado Detox / Desconectado para no molestarlos con push
  const mutedStatuses = new Set(['desconectado', 'detox', 'offline']);
  let mutedPins = new Set();
  try {
    const statusRes = await supabaseFetch(
      `profiles?select=pin,status&status=in.(desconectado,detox,offline)`
    );
    if (statusRes.ok) {
      const mutedRows = await statusRes.json();
      mutedPins = new Set(
        mutedRows
          .filter((r) => mutedStatuses.has(String(r.status || '').toLowerCase().trim()))
          .map((r) => String(r.pin || '').toUpperCase().trim())
          .filter(Boolean)
      );
    }
  } catch {
    // Si falla la consulta de estado, continuamos sin bloquear entregas normales
  }

  if (mutedPins.size > 0 && pinsToQuery.length > 0) {
    pinsToQuery = pinsToQuery.filter((p) => !mutedPins.has(p));
  }

  let queryPath = 'user_fcm_tokens?select=token,user_pin';
  if (broadcastAll) {
    if (cleanExclude) {
      queryPath += `&user_pin=neq.${encodeURIComponent(cleanExclude)}`;
    }
  } else {
    if (pinsToQuery.length === 0) return [];
    const inList = pinsToQuery.map((p) => `"${p.replace(/"/g, '')}"`).join(',');
    queryPath += `&user_pin=in.(${encodeURIComponent(inList)})`;
  }

  const tokensRes = await supabaseFetch(queryPath);
  if (!tokensRes.ok) {
    const errText = await tokensRes.text();
    throw new Error(`Supabase tokens error (${tokensRes.status}): ${errText}`);
  }

  const rows = await tokensRes.json();
  const filteredRows = mutedPins.size > 0
    ? rows.filter((r) => !mutedPins.has(String(r.user_pin || '').toUpperCase().trim()))
    : rows;
  const uniqueTokens = [...new Set(filteredRows.map((r) => r.token).filter(Boolean))];
  return uniqueTokens;
}

async function normalizeIncomingBody(rawBody) {
  // Soporte automático para Supabase Database Webhooks (INSERT en chat_messages o connection_requests)
  if (rawBody && rawBody.type === 'INSERT' && rawBody.record && rawBody.table) {
    const rec = rawBody.record;

    if (rawBody.table === 'connection_requests') {
      const fromName = String(rec.from_user_name || 'Alguien').trim();
      const intro = String(rec.intro_message || '');
      const isPinInvite = intro.includes('[INVITACION_PIN]');
      const commMatch = intro.match(/^\[COMM_INVITE:([^|\]]+)\|([^|\]]+)/);
      let bodyText = `${fromName} ha solicitado ser tu amigx.`;
      if (isPinInvite) {
        bodyText = `${fromName} se ha unido con tu PIN y espera tu aceptación.`;
      } else if (commMatch) {
        let commName = 'una comunidad';
        try {
          commName = decodeURIComponent(commMatch[2]);
        } catch {
          commName = commMatch[2];
        }
        bodyText = `${fromName} te invitó a la comunidad ${commName}.`;
      }
      return {
        targetPins: rec.to_user_pin ? [rec.to_user_pin] : [],
        excludePin: rec.from_user_pin || '',
        title: 'Burbuja LGBTIQA+',
        body: bodyText,
        type: 'connection_request',
        icon: '/bubble-icon-192.png',
        tag: `req-${rec.to_user_pin || 'general'}`,
        senderPin: rec.from_user_pin || '',
      };
    }

    if (rawBody.table === 'chat_messages') {
      const communityId = String(rec.community_id || '');
      const senderName = String(rec.sender_name || '').trim();
      const isZump = !!rec.is_zump || rec.text === '⚡ ¡ZUMBIDO!';

      // Buscar PIN del remitente para excluirlo y no auto-notificarlo
      let senderPin = '';
      if (senderName) {
        const lowerSender = senderName.toLowerCase();
        if (lowerSender === 'burbuja lgbtiq' || lowerSender.includes('fundador')) {
          senderPin = 'BL-94X7A';
        } else {
          const profRes = await supabaseFetch(
            `profiles?select=pin&name=eq.${encodeURIComponent(senderName)}&limit=1`
          );
          if (profRes.ok) {
            const profs = await profRes.json();
            if (profs?.[0]?.pin) senderPin = String(profs[0].pin).toUpperCase().trim();
          }
        }
      }

      // Ignorar canales internos de metadatos (posts, historias, likes, comentarios, reacciones, tableros de juegos)
      if (
        communityId.startsWith('post_') ||
        communityId.startsWith('story_') ||
        communityId.startsWith('game_state_')
      ) {
        return { targetPins: [] };
      }

      if (communityId.startsWith('dm_')) {
        const pins = communityId
          .slice(3)
          .split('_')
          .map((p) => p.toUpperCase().trim())
          .filter(Boolean);
        const rawText = String(rec.text || '');
        const storyReactMatch = rawText.match(/Reaccionó a tu historia con\s+(.+)$/);
        const gameInviteMatch = rawText.match(/^\[GAME_INVITE:([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^\]]+)\]/);
        let dmBody = `${senderName || 'Alguien'} te envió un mensaje.`;
        if (isZump) {
          dmBody = `${senderName || 'Alguien'} te ha enviado un zumbido ⚡`;
        } else if (storyReactMatch) {
          dmBody = `${senderName || 'Alguien'} reaccionó a tu historia con ${storyReactMatch[1].trim()}`;
        } else if (gameInviteMatch) {
          let gName = 'un juego';
          let gEmoji = '🎮';
          try {
            gName = decodeURIComponent(gameInviteMatch[2]);
            gEmoji = decodeURIComponent(gameInviteMatch[3]);
          } catch {}
          dmBody = `${senderName || 'Alguien'} te ha invitado a jugar ${gEmoji} ${gName}.`;
        }
        return {
          targetPins: pins,
          excludePin: senderPin,
          title: 'Burbuja LGBTIQA+',
          body: dmBody,
          type: isZump ? 'zump' : 'direct_message',
          icon: '/bubble-icon-192.png',
          tag: `dm-${communityId}`,
          communityId,
          senderPin,
        };
      }

      let communityName = 'tu comunidad';
      if (communityId) {
        const commRes = await supabaseFetch(
          `communities?select=name&id=eq.${encodeURIComponent(communityId)}&limit=1`
        );
        if (commRes.ok) {
          const comms = await commRes.json();
          if (comms?.[0]?.name) communityName = String(comms[0].name);
        }
      }

      const rawCommText = String(rec.text || '');
      const commGameMatch = rawCommText.match(/^\[GAME_INVITE:([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^\]]+)\]/);
      let commBody = isZump
        ? `${senderName || 'Alguien'} te ha enviado un zumbido ⚡`
        : `Tienes nuevos mensajes en la comunidad ${communityName}.`;
      if (commGameMatch) {
        let gName = 'un juego';
        let gEmoji = '🎮';
        try {
          gName = decodeURIComponent(commGameMatch[2]);
          gEmoji = decodeURIComponent(commGameMatch[3]);
        } catch {}
        commBody = `${senderName || 'Alguien'} ha empezado una partida de ${gEmoji} ${gName} en ${communityName} ¡Únete!`;
      }

      return {
        targetCommunityId: communityId,
        excludePin: senderPin,
        title: 'Burbuja LGBTIQA+',
        body: commBody,
        type: isZump ? 'zump' : 'community_message',
        icon: '/bubble-icon-192.png',
        tag: commGameMatch ? `comm-game-${communityId}` : `comm-${communityId}`,
        communityId,
        senderPin,
      };
    }
  }

  return rawBody || {};
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
      return res.status(500).json({
        error: 'FIREBASE_SERVICE_ACCOUNT_JSON no está configurado en las variables de entorno del servidor.',
      });
    }

    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const body = await normalizeIncomingBody(rawBody);
    const {
      targetPins,
      targetCommunityId,
      excludePin,
      broadcastAll,
      title,
      body: messageBody,
      type = 'general',
      url = '/',
      icon = '/bubble-icon-192.png',
      tag = 'burbuja-notification',
      communityId = '',
      senderPin = '',
    } = body;

    if (!title || !messageBody) {
      return res.status(400).json({ error: 'Faltan campos requeridos: title y body.' });
    }

    const tokens = await resolveTargetTokens({
      targetPins,
      targetCommunityId,
      excludePin,
      broadcastAll,
    });

    if (tokens.length === 0) {
      return res.status(200).json({ ok: true, sent: 0, message: 'Sin tokens registrados para los destinatarios.' });
    }

    const accessToken = await getGoogleAccessToken(serviceAccount);
    const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${serviceAccount.projectId}/messages:send`;

    const invalidTokens = [];
    let sentCount = 0;

    await Promise.all(
      tokens.map(async (token) => {
        const uniqueTag = `${String(tag)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const absIcon = toAbsoluteUrl(icon);
        const absBadge = toAbsoluteUrl('/bubble-badge-96.png');
        const absLink = toAbsoluteUrl(url);
        const fcmPayload = {
          message: {
            token,
            notification: {
              title: String(title).slice(0, 120),
              body: String(messageBody).slice(0, 240),
            },
            data: {
              title: String(title).slice(0, 120),
              body: String(messageBody).slice(0, 240),
              type: String(type),
              url: absLink,
              icon: absIcon,
              tag: uniqueTag,
              communityId: String(communityId),
              senderPin: String(senderPin),
            },
            webpush: {
              headers: {
                Urgency: 'high',
                TTL: '86400',
              },
              notification: {
                title: String(title).slice(0, 120),
                body: String(messageBody).slice(0, 240),
                icon: absIcon,
                badge: absBadge,
                tag: uniqueTag,
                data: {
                  url: absLink,
                  type: String(type),
                  communityId: String(communityId),
                  senderPin: String(senderPin),
                },
              },
              fcm_options: {
                link: absLink,
              },
            },
          },
        };

        const fcmRes = await fetch(fcmEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(fcmPayload),
        });

        if (fcmRes.ok) {
          sentCount += 1;
        } else {
          const errBody = await fcmRes.text();
          if (errBody.includes('UNREGISTERED') || errBody.includes('NOT_FOUND') || fcmRes.status === 404) {
            invalidTokens.push(token);
          }
        }
      })
    );

    if (invalidTokens.length > 0) {
      await Promise.all(
        invalidTokens.map((badToken) =>
          supabaseFetch(`user_fcm_tokens?token=eq.${encodeURIComponent(badToken)}`, {
            method: 'DELETE',
          }).catch(() => {})
        )
      );
    }

    return res.status(200).json({
      ok: true,
      sent: sentCount,
      total: tokens.length,
      cleaned: invalidTokens.length,
    });
  } catch (err) {
    console.error('[api/send-push] Error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Error interno enviando push FCM',
    });
  }
}
