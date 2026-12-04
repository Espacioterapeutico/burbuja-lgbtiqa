const DEFAULT_SUPABASE_URL = 'https://xszbrilstoutiyksdasl.supabase.co';
const SUPERADMIN_PIN = 'BL-94X7A';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const requesterPin = String(body.adminPin || '').toUpperCase().trim();
    if (requesterPin !== SUPERADMIN_PIN) {
      return res.status(403).json({ ok: false, error: 'No autorizado' });
    }

    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (!serviceKey) {
      return res.status(500).json({ ok: false, error: 'Falta SUPABASE_SERVICE_ROLE_KEY en Vercel' });
    }

    const response = await fetch(
      `${supabaseUrl}/rest/v1/user_fcm_tokens?select=user_pin,device_info,updated_at&order=updated_at.desc`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({ ok: false, error: `Supabase error (${response.status}): ${errText}` });
    }

    const rows = await response.json();
    const list = Array.isArray(rows) ? rows : [];

    const uniquePinsSet = new Set();
    const byPlatform = { android: 0, ios: 0, desktop: 0, other: 0 };

    const devices = list.map((row) => {
      const pin = String(row.user_pin || '').toUpperCase().trim();
      if (pin) uniquePinsSet.add(pin);
      const info = String(row.device_info || 'Desconocido');
      if (/android/i.test(info)) byPlatform.android += 1;
      else if (/ios|iphone|ipad|ipod/i.test(info)) byPlatform.ios += 1;
      else if (/windows|macos|linux|desktop/i.test(info)) byPlatform.desktop += 1;
      else byPlatform.other += 1;

      return {
        userPin: pin,
        deviceInfo: info,
        updatedAt: row.updated_at || null,
      };
    });

    return res.status(200).json({
      ok: true,
      totalDevices: devices.length,
      uniqueUsers: uniquePinsSet.size,
      byPlatform,
      activePins: Array.from(uniquePinsSet),
      devices,
    });
  } catch (err) {
    console.error('[api/fcm-stats] Error:', err);
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Error interno consultando FCM',
    });
  }
}
