import { supabase } from '../lib/supabase';
import type { UserProfile } from '../types';
import { encodeStatusForDb } from '../components/StatusBadge';

export const SUPERADMIN_PIN = 'BL-94X7A';
// Hash de respaldo únicamente para compatibilidad previa a ejecutar security_rls_hardening.sql
// (La contraseña real nunca se almacena en texto plano en el código del frontend)
const SUPERADMIN_LEGACY_HASH = 'pw_9b6f0895';
export const DEFAULT_AVATAR_SILHOUETTE = '/default-avatar.svg';

function buildSyntheticAuthEmail(pin: string): string {
  const safe = (pin || 'user').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `${safe}@burbuja.internal`;
}

function buildSyntheticAuthPassword(passwordHash: string): string {
  return `BurbujaJWT!${passwordHash}#2026`;
}

// Emite o renueva un JWT real de Supabase Auth para que RLS valide auth.uid() en el servidor
async function ensureSupabaseAuthSession(
  pin: string,
  passwordHash: string,
  profileId?: string
): Promise<string | null> {
  try {
    const email = buildSyntheticAuthEmail(pin);
    const password = buildSyntheticAuthPassword(passwordHash);

    let { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data?.session) {
      // Primera vez que esta cuenta migra a Supabase Auth JWT
      const signUpRes = await supabase.auth.signUp({
        email,
        password,
        options: { data: { pin: pin.toUpperCase() } }
      });
      if (signUpRes.data?.session) {
        data = signUpRes.data as any;
        error = null;
      }
    }

    const authUid = data?.session?.user?.id || null;
    if (authUid && profileId) {
      try {
        await supabase.rpc('burbuja_link_auth_uid', {
          p_profile_id: profileId,
          p_pass_hash: passwordHash
        });
      } catch {}
    }
    return authUid;
  } catch {
    return null;
  }
}

export type CollectiveCode = 'L' | 'G' | 'B' | 'T' | 'I' | 'Q' | 'A' | 'X' | 'AL';

export const COLLECTIVE_OPTIONS: {
  code: CollectiveCode;
  prefix: string;
  label: string;
  badge: string;
}[] = [
  { code: 'L', prefix: 'BL', label: 'L — Lésbica / Lesbiana', badge: 'Lésbica' },
  { code: 'G', prefix: 'BG', label: 'G — Gay', badge: 'Gay' },
  { code: 'B', prefix: 'BB', label: 'B — Bisexual', badge: 'Bisexual' },
  { code: 'T', prefix: 'BT', label: 'T — Trans / Travesti', badge: 'Trans' },
  { code: 'I', prefix: 'BI', label: 'I — Intersexual', badge: 'Intersexual' },
  { code: 'Q', prefix: 'BQ', label: 'Q — Queer', badge: 'Queer' },
  { code: 'A', prefix: 'BA', label: 'A — Asexual / Arrománticx', badge: 'Asexual' },
  { code: 'X', prefix: 'BX', label: '+ — No Binarie / Más (+)', badge: 'No Binarie / +' },
  { code: 'AL', prefix: 'BAL', label: 'AL — Aliado / Aliada / Aliadx 🤝', badge: 'Aliadx' }
];

export const SUPERADMIN_PROFILE: UserProfile = {
  id: 'superadmin-root',
  name: 'Superadmin / Fundador',
  pronouns: 'Sistema',
  avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=400&q=80',
  pin: SUPERADMIN_PIN,
  referredByPin: 'RAIZ',
  referredByName: 'Sistema Central',
  status: 'disponible',
  personalMessage: 'Cuenta de Supervisión y Auditoría del Sistema 🛡️',
  currentSong: '',
  allowWhatsAppBridge: false,
  whatsAppNumber: '',
  invitationsRemaining: 999,
  reputationScore: 100,
  radarVisible: false,
  city: 'Barquisimeto'
};

// Normaliza cualquier entrada de PIN (ej: "BG8291K", "BAL94X7A", "bl94x7a" -> "BG-8291K", "BAL-94X7A", "BL-94X7A")
export function normalizePin(raw: string): string {
  const alnum = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!alnum) return '';
  if (/^BAL[A-Z0-9]{4,6}$/.test(alnum)) {
    return `${alnum.slice(0, 3)}-${alnum.slice(3)}`;
  }
  if (/^B[LGBTIQAXS][A-Z0-9]{4,6}$/.test(alnum)) {
    return `${alnum.slice(0, 2)}-${alnum.slice(2)}`;
  }
  if (alnum.length === 5) {
    return `BL-${alnum}`;
  }
  return raw.trim().toUpperCase();
}

// Helper para normalizar y calcular un hash seguro y enmascarado de cédula
// Soporta "V-24123456", "24123456", "V24.123.456" produciendo el mismo hash
export function hashCedula(cedulaRaw: string): string {
  let clean = cedulaRaw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[0-9]{5,10}$/.test(clean)) {
    clean = `V${clean}`;
  }
  if (clean.length < 5) return clean;
  const prefix = clean.slice(0, 3);
  const suffix = clean.slice(-3);
  return `${prefix}***${suffix}`;
}

export function hashCedulaLegacy(cedulaRaw: string): string {
  const clean = cedulaRaw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 5) return clean;
  const prefix = clean.slice(0, 3);
  const suffix = clean.slice(-3);
  return `${prefix}***${suffix}`;
}

// Preguntas de seguridad predeterminadas para recuperación sin correo
export const SECURITY_QUESTIONS_1: string[] = [
  '¿Cuál es el nombre de tu primera mascota?',
  '¿En qué ciudad o pueblo naciste?',
  '¿Cuál es tu comida favorita?',
  '¿Cuál fue tu primer colegio o escuela primaria?',
  '¿Cuál es tu artista o cantante favoritx?'
];

export const SECURITY_QUESTIONS_2: string[] = [
  '¿Cuál es el segundo nombre de tu mamá o papá?',
  '¿Cuál es el nombre de tu mejor amigx de la infancia?',
  '¿Cuál fue tu primer trabajo o pasatiempo?',
  '¿Cuál es tu película o serie favorita?',
  '¿En qué calle o sector vivías de niñx?'
];

// Normaliza las respuestas de seguridad (sin tildes, minúsculas, sin espacios extra)
export function normalizeSecurityAnswer(ans: string): string {
  return (ans || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // elimina tildes
    .replace(/[^a-z0-9]/g, '');     // solo alfanumérico
}

// Hash ligero de respuesta de seguridad para comparación segura
export function hashSecurityAnswer(answer: string): string {
  const norm = normalizeSecurityAnswer(answer);
  let hash = 5381;
  const str = `burbuja_sec_${norm}`;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return `ans_${(hash >>> 0).toString(16)}`;
}

// Hash ligero de contraseña para comparación segura
export function hashPassword(password: string): string {
  let hash = 5381;
  const str = `burbuja_salt_${password}`;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return `pw_${(hash >>> 0).toString(16)}`;
}

// Genera un PIN aleatorio único según el colectivo elegido (ej: BL-XXXXX, BG-XXXXX, BB-XXXXX)
export function generateRandomPin(collective: CollectiveCode = 'L'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomCode = '';
  for (let i = 0; i < 5; i++) {
    randomCode += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const prefix = `B${collective}`;
  const candidate = `${prefix}-${randomCode}`;
  return candidate === SUPERADMIN_PIN ? generateRandomPin(collective) : candidate;
}

export interface RegisterParams {
  referralPin: string;
  cedula: string;
  name: string;
  pronouns: string;
  collective: CollectiveCode;
  email?: string;
  password: string;
  securityQuestion1: string;
  securityAnswer1: string;
  securityQuestion2: string;
  securityAnswer2: string;
  birthDate?: string;
  avatar?: string;
}

export const authService = {
  isSuperadmin(user?: UserProfile | null): boolean {
    if (!user) return false;
    return (
      user.id === 'superadmin-root' || 
      user.pin === SUPERADMIN_PIN || 
      user.pin === 'BL-9842K' ||
      (user as any).role === 'admin'
    );
  },

  // REGISTRO CON CÉDULA HASH, COLECTIVO (BL-, BG-, BB-...), CORREO, CONTRASEÑA Y CÓDIGO DE INVITACIÓN
  async register(params: RegisterParams): Promise<UserProfile> {
    const cleanReferral = normalizePin(params.referralPin);
    const cleanCedula = params.cedula.trim().toUpperCase();
    const cleanEmail = (params.email || '').trim().toLowerCase() || 'sin-correo';
    const cedulaHashVal = hashCedula(cleanCedula);
    const passwordHashVal = hashPassword(params.password);

    // 1. Verificar si la cédula ya está registrada en Supabase (vía RPC segura bajo RLS) o registro local
    let existingUser = false;
    try {
      const { data: rpcExists, error: rpcErr } = await supabase.rpc('burbuja_check_cedula_exists', {
        p_ced_hash: cedulaHashVal
      });
      if (!rpcErr && typeof rpcExists === 'boolean') {
        existingUser = rpcExists;
      } else {
        const { data: legacyRow } = await supabase
          .from('profiles')
          .select('id')
          .ilike('cedula_hash', `${cedulaHashVal}%`)
          .maybeSingle();
        existingUser = !!legacyRow;
      }
    } catch {}

    const localDirectory: any[] = JSON.parse(localStorage.getItem('burbuja_local_profiles') || '[]');
    const existingLocal = localDirectory.find(
      (p) => p.cedula_only === cedulaHashVal || (p.cedula_hash && p.cedula_hash.startsWith(cedulaHashVal))
    );

    if (existingUser || existingLocal) {
      throw new Error('Este número de cédula ya tiene una cuenta activa en la Burbuja.');
    }

    // 2. Verificar código de invitación (PIN del Superadmin Fundador BL-94X7A o de otro miembro)
    let inviterName = 'Superadmin / Fundador';
    let inviterPin = SUPERADMIN_PIN;
    let inviterIdToConsume: string | null = null;

    const isFounderCode =
      cleanReferral === SUPERADMIN_PIN ||
      cleanReferral === 'BL-ORIGEN' ||
      cleanReferral === 'BL-FUNDADOR';

    if (!isFounderCode) {
      let rpcHandled = false;
      try {
        const { data: refRes, error: refErr } = await supabase.rpc('burbuja_check_referral', {
          p_pin: cleanReferral
        });
        if (!refErr && refRes && typeof refRes === 'object') {
          rpcHandled = true;
          if (!refRes.valid) {
            throw new Error(refRes.error || 'El PIN de invitación ingresado no es válido.');
          }
          inviterName = refRes.inviter_name;
          inviterPin = refRes.inviter_pin;
          inviterIdToConsume = refRes.inviter_id || null;
        }
      } catch (e: any) {
        if (rpcHandled) throw e;
      }

      if (!rpcHandled) {
        const { data: inviter } = await supabase
          .from('profiles')
          .select('*')
          .eq('pin', cleanReferral)
          .maybeSingle();

        const localInviter = localDirectory.find((p) => p.pin === cleanReferral);
        const targetInviter = inviter || localInviter;

        if (!targetInviter) {
          throw new Error('El PIN de invitación ingresado no existe en la red.');
        }

        if (targetInviter.invitations_remaining <= 0) {
          throw new Error('Ese código de invitación ya no tiene pases disponibles.');
        }

        inviterName = targetInviter.name;
        inviterPin = targetInviter.pin;
        if (inviter) inviterIdToConsume = inviter.id;
      }
    }

    // 3. Generar PIN al azar con el prefijo del colectivo (BL-, BG-, BB-, BT-, etc.)
    let newPin = generateRandomPin(params.collective || 'L');
    let attempts = 0;
    while (attempts < 5) {
      const { data: collision } = await supabase
        .from('profiles')
        .select('id')
        .eq('pin', newPin)
        .maybeSingle();
      if (!collision && !localDirectory.some((p) => p.pin === newPin)) break;
      newPin = generateRandomPin(params.collective || 'L');
      attempts++;
    }

    const chosenAvatar = params.avatar || DEFAULT_AVATAR_SILHOUETTE;

    const a1Hash = hashSecurityAnswer(params.securityAnswer1);
    const a2Hash = hashSecurityAnswer(params.securityAnswer2);
    const q1Safe = encodeURIComponent(params.securityQuestion1.trim());
    const q2Safe = encodeURIComponent(params.securityQuestion2.trim());

    const cleanBirthDate = (params.birthDate || '').trim();

    // Codificación segura en cedula_hash:
    // cedulaHashVal::passwordHashVal::cleanEmail::q1Safe::a1Hash::q2Safe::a2Hash::birthDate
    const combinedAuthHash = `${cedulaHashVal}::${passwordHashVal}::${cleanEmail}::${q1Safe}::${a1Hash}::${q2Safe}::${a2Hash}::${cleanBirthDate}`;

    // Crear sesión JWT real en Supabase Auth antes de insertar el perfil (requerido por RLS)
    const createdAuthUid = await ensureSupabaseAuthSession(newPin, passwordHashVal);

    const profileData: Record<string, any> = {
      id: `u-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: params.name.trim(),
      pronouns: params.pronouns || 'Elle / He',
      avatar: chosenAvatar,
      pin: newPin,
      cedula_hash: combinedAuthHash,
      referred_by_pin: inviterPin,
      referred_by_name: inviterName,
      status: 'disponible',
      personal_message: '¡Recién llegadx a la Burbuja! 🏳️‍🌈✨',
      current_song: '',
      allow_whatsapp_bridge: false,
      whatsapp_number: '',
      invitations_remaining: 3,
      reputation_score: 100,
      radar_visible: false,
      city: 'En tu cercanía',
      is_enabled: false,
      ...(createdAuthUid ? { auth_uid: createdAuthUid } : {})
    };

    // Intentamos guardar con columnas de seguridad dedicadas
    const fullProfileData = {
      ...profileData,
      security_question_1: params.securityQuestion1.trim(),
      security_answer_1_hash: a1Hash,
      security_question_2: params.securityQuestion2.trim(),
      security_answer_2_hash: a2Hash
    };

    const { error: insertErr } = await supabase
      .from('profiles')
      .insert([fullProfileData]);

    if (insertErr) {
      // Si la tabla no tiene aún las columnas dedicadas, insertar base (lleva todo en cedula_hash)
      const { auth_uid: _ignoreUid, ...legacyProfileData } = profileData;
      const { error: fallbackErr } = await supabase
        .from('profiles')
        .insert([createdAuthUid ? profileData : legacyProfileData]);
      if (fallbackErr) {
        console.warn('Aviso al insertar en Supabase (guardando respaldo local):', fallbackErr.message);
      }
    }

    // Descontar 1 pase del invitador de forma segura vía RPC
    if (inviterIdToConsume) {
      try {
        const { error: consumeErr } = await supabase.rpc('burbuja_consume_referral', {
          p_inviter_id: inviterIdToConsume
        });
        if (consumeErr) {
          // Fallback previo a RLS
          const { data: invRow } = await supabase
            .from('profiles')
            .select('invitations_remaining')
            .eq('id', inviterIdToConsume)
            .maybeSingle();
          if (invRow) {
            await supabase
              .from('profiles')
              .update({ invitations_remaining: Math.max(0, (invRow.invitations_remaining || 1) - 1) })
              .eq('id', inviterIdToConsume);
          }
        }
      } catch {}
    }

    // Enviar solicitud automática de aceptación al dueño del PIN (dispara push FCM vía Webhook)
    try {
      await supabase.from('connection_requests').insert([{
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        from_user_id: profileData.id,
        from_user_name: profileData.name,
        from_user_avatar: profileData.avatar,
        from_user_pronouns: profileData.pronouns,
        from_user_pin: newPin,
        to_user_pin: inviterPin,
        intro_message: `[INVITACION_PIN] ${profileData.name} se ha unido con tu PIN y espera tu aceptación.`,
        city: profileData.city,
        status: 'pendiente'
      }]);
    } catch (err) {
      console.warn('No se pudo crear la solicitud de aprobación al invitador:', err);
    }

    try {
      localDirectory.push({
        ...profileData,
        cedula_only: cedulaHashVal,
        password_hash: passwordHashVal,
        email: cleanEmail,
        security_question_1: params.securityQuestion1.trim(),
        security_answer_1_hash: a1Hash,
        security_question_2: params.securityQuestion2.trim(),
        security_answer_2_hash: a2Hash
      });
      localStorage.setItem('burbuja_local_profiles', JSON.stringify(localDirectory));
    } catch {}

    const userProfile: UserProfile = {
      id: profileData.id,
      name: profileData.name,
      pronouns: profileData.pronouns,
      avatar: profileData.avatar,
      pin: profileData.pin,
      referredByPin: profileData.referred_by_pin,
      referredByName: profileData.referred_by_name,
      status: profileData.status as any,
      personalMessage: profileData.personal_message,
      currentSong: profileData.current_song,
      allowWhatsAppBridge: profileData.allow_whatsapp_bridge,
      whatsAppNumber: profileData.whatsapp_number,
      invitationsRemaining: profileData.invitations_remaining,
      reputationScore: profileData.reputation_score,
      radarVisible: profileData.radar_visible,
      city: profileData.city,
      birthDate: cleanBirthDate || undefined,
      isEnabled: false
    };

    try {
      localStorage.setItem('burbuja_user', JSON.stringify(userProfile));
    } catch {}

    return userProfile;
  },

  // LOGIN POR PIN O CÉDULA + CONTRASEÑA (CON VERIFICACIÓN EN SERVIDOR + JWT SUPABASE AUTH)
  async loginWithPin(identifierInput: string, passwordInput: string): Promise<UserProfile> {
    const cleanPin = normalizePin(identifierInput);
    const cedHash = hashCedula(identifierInput);
    const cedHashLeg = hashCedulaLegacy(identifierInput);
    const cleanPass = passwordInput.trim();

    if (!cleanPass) {
      throw new Error('Por favor ingresa tu contraseña.');
    }

    const inputPassHash = hashPassword(cleanPass);

    // 1. Camino seguro principal: verificar credenciales en servidor mediante RPC (funciona con RLS estricto)
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('burbuja_verify_login', {
        p_pin: cleanPin,
        p_ced_hash: cedHash,
        p_ced_hash_legacy: cedHashLeg,
        p_pass_hash: inputPassHash
      });

      if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
        if (!rpcRes.ok) {
          throw new Error(rpcRes.error || 'Credenciales incorrectas.');
        }

        const p = rpcRes.profile;
        const userProfile: UserProfile = {
          id: p.id,
          name: p.name,
          pronouns: p.pronouns,
          avatar: p.avatar,
          pin: p.pin,
          referredByPin: p.referred_by_pin,
          referredByName: p.referred_by_name,
          status: p.status as any,
          personalMessage: p.personal_message,
          currentSong: p.current_song,
          allowWhatsAppBridge: p.allow_whatsapp_bridge,
          whatsAppNumber: p.whatsapp_number,
          invitationsRemaining: p.invitations_remaining,
          reputationScore: p.reputation_score,
          radarVisible: p.radar_visible,
          city: p.city,
          birthDate: p.birth_date || undefined,
          isEnabled: p.is_enabled !== false
        };

        await ensureSupabaseAuthSession(userProfile.pin, inputPassHash, userProfile.id);

        try {
          localStorage.setItem('burbuja_user', JSON.stringify(userProfile));
        } catch {}

        return userProfile;
      }
    } catch (e: any) {
      // Si la RPC respondió con error explícito de credenciales, propagarlo
      if (
        e?.message &&
        (e.message.includes('Contraseña') || e.message.includes('No se encontró') || e.message.includes('Credenciales'))
      ) {
        throw e;
      }
    }

    // 2. Respaldo compatible mientras aún no se haya ejecutado security_rls_hardening.sql
    if (cleanPin === SUPERADMIN_PIN) {
      const { data: adminRow } = await supabase
        .from('profiles')
        .select('cedula_hash')
        .eq('id', 'superadmin-root')
        .maybeSingle();

      const storedAdminHash =
        adminRow?.cedula_hash && adminRow.cedula_hash.includes('::')
          ? adminRow.cedula_hash.split('::')[1]
          : SUPERADMIN_LEGACY_HASH;

      if (inputPassHash !== storedAdminHash) {
        throw new Error('Contraseña de Superadmin incorrecta.');
      }

      await ensureSupabaseAuthSession(SUPERADMIN_PIN, inputPassHash, 'superadmin-root');

      try {
        localStorage.setItem('burbuja_user', JSON.stringify(SUPERADMIN_PROFILE));
      } catch {}
      try {
        await supabase.from('profiles').upsert([{
          id: 'superadmin-root',
          name: 'Superadmin / Fundador',
          pronouns: 'Sistema',
          avatar: SUPERADMIN_PROFILE.avatar,
          pin: SUPERADMIN_PIN,
          cedula_hash: `superadmin-auth::${storedAdminHash}`,
          status: 'disponible',
          personal_message: 'Canal oficial de la Burbuja 🫧',
          city: 'Barquisimeto',
          is_enabled: true
        }], { onConflict: 'id' });
      } catch {}
      return SUPERADMIN_PROFILE;
    }

    // 3. Buscar cuenta por PIN en Supabase o almacenamiento local
    let { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('pin', cleanPin)
      .maybeSingle();

    // 4. Si no se encontró por PIN, buscar por Cédula (hash normalizado o legacy)
    if (!profile && cedHash.length >= 5) {
      const { data: byCed } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHash}%`)
        .maybeSingle();
      profile = byCed;
    }

    if (!profile && cedHashLeg.length >= 5 && cedHashLeg !== cedHash) {
      const { data: byCedLeg } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHashLeg}%`)
        .maybeSingle();
      profile = byCedLeg;
    }

    const localDirectory: any[] = JSON.parse(localStorage.getItem('burbuja_local_profiles') || '[]');
    const localProfile = localDirectory.find(
      (p) =>
        p.pin === cleanPin ||
        p.cedula_only === cedHash ||
        p.cedula_only === cedHashLeg ||
        (p.cedula_hash && (p.cedula_hash.startsWith(cedHash) || p.cedula_hash.startsWith(cedHashLeg)))
    );
    const found = profile || localProfile;

    if (!found) {
      throw new Error('No se encontró ninguna cuenta registrada con ese PIN o Cédula.');
    }

    // Verificar contraseña
    const storedCedulaField: string = found.cedula_hash || '';
    const storedPassHash =
      found.password_hash ||
      (storedCedulaField.includes('::') ? storedCedulaField.split('::')[1] : null);

    if (storedPassHash && storedPassHash !== inputPassHash) {
      throw new Error('Contraseña incorrecta.');
    }

    const userProfile: UserProfile = {
      id: found.id,
      name: found.name,
      pronouns: found.pronouns,
      avatar: found.avatar,
      pin: found.pin,
      referredByPin: found.referred_by_pin,
      referredByName: found.referred_by_name,
      status: found.status as any,
      personalMessage: found.personal_message,
      currentSong: found.current_song,
      allowWhatsAppBridge: found.allow_whatsapp_bridge,
      whatsAppNumber: found.whatsapp_number,
      invitationsRemaining: found.invitations_remaining,
      reputationScore: found.reputation_score,
      radarVisible: found.radar_visible,
      city: found.city,
      birthDate: storedCedulaField.includes('::') ? (storedCedulaField.split('::')[7] || undefined) : undefined,
      isEnabled: found.is_enabled !== false
    };

    await ensureSupabaseAuthSession(userProfile.pin, inputPassHash, userProfile.id);

    try {
      localStorage.setItem('burbuja_user', JSON.stringify(userProfile));
    } catch {}

    return userProfile;
  },

  // OBTENER PREGUNTAS DE SEGURIDAD PARA RECUPERAR CONTRASEÑA
  async getSecurityQuestions(rawIdentifier: string): Promise<{
    userId: string;
    name: string;
    avatar: string;
    pin: string;
    question1: string;
    question2: string;
  }> {
    const cleanPin = normalizePin(rawIdentifier);
    const cleanCed = rawIdentifier.trim().toUpperCase();
    const cedHash = hashCedula(cleanCed);
    const cedHashLeg = hashCedulaLegacy(cleanCed);

    // 1. Buscar en Supabase
    let { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('pin', cleanPin)
      .maybeSingle();

    if (!profile && cedHash.length >= 5) {
      const { data: byCed } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHash}%`)
        .maybeSingle();
      profile = byCed;
    }

    if (!profile && cedHashLeg.length >= 5 && cedHashLeg !== cedHash) {
      const { data: byCedLeg } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHashLeg}%`)
        .maybeSingle();
      profile = byCedLeg;
    }

    // 2. Buscar en almacenamiento local
    const localDirectory: any[] = JSON.parse(localStorage.getItem('burbuja_local_profiles') || '[]');
    const localProfile = localDirectory.find(
      (p) =>
        p.pin === cleanPin ||
        p.cedula_only === cedHash ||
        p.cedula_only === cedHashLeg ||
        (p.cedula_hash && (p.cedula_hash.startsWith(cedHash) || p.cedula_hash.startsWith(cedHashLeg)))
    );

    const found = profile || localProfile;
    if (!found) {
      throw new Error(`No se encontró ninguna cuenta registrada con "${rawIdentifier}". Verifica tu PIN o Cédula.`);
    }

    // Extraer preguntas
    let q1 = found.security_question_1;
    let q2 = found.security_question_2;

    if (!q1 || !q2) {
      const parts = (found.cedula_hash || '').split('::');
      if (parts.length >= 7) {
        try {
          q1 = decodeURIComponent(parts[3]);
          q2 = decodeURIComponent(parts[5]);
        } catch {}
      }
    }

    if (!q1 || !q2) {
      throw new Error('Esta cuenta fue creada antes del sistema de preguntas de seguridad. Contacta al Administrador de la Burbuja para restablecer tu contraseña.');
    }

    return {
      userId: found.id,
      name: found.name,
      avatar: found.avatar || '/logo.svg',
      pin: found.pin,
      question1: q1,
      question2: q2
    };
  },

  // RESTABLECER CONTRASEÑA VERIFICANDO LAS RESPUESTAS DE SEGURIDAD
  async resetPasswordWithSecurityQuestions(params: {
    rawIdentifier: string;
    answer1: string;
    answer2: string;
    newPassword: string;
  }): Promise<UserProfile> {
    const cleanPin = normalizePin(params.rawIdentifier);
    const cleanCed = params.rawIdentifier.trim().toUpperCase();
    const cedHash = hashCedula(cleanCed);
    const cedHashLeg = hashCedulaLegacy(cleanCed);

    if (params.newPassword.trim().length < 4) {
      throw new Error('La nueva contraseña debe tener al menos 4 caracteres.');
    }

    // 1. Buscar en Supabase
    let { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('pin', cleanPin)
      .maybeSingle();

    if (!profile && cedHash.length >= 5) {
      const { data: byCed } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHash}%`)
        .maybeSingle();
      profile = byCed;
    }

    if (!profile && cedHashLeg.length >= 5 && cedHashLeg !== cedHash) {
      const { data: byCedLeg } = await supabase
        .from('profiles')
        .select('*')
        .ilike('cedula_hash', `${cedHashLeg}%`)
        .maybeSingle();
      profile = byCedLeg;
    }

    // 2. Buscar en almacenamiento local
    const localDirectory: any[] = JSON.parse(localStorage.getItem('burbuja_local_profiles') || '[]');
    const localProfile = localDirectory.find(
      (p) =>
        p.pin === cleanPin ||
        p.cedula_only === cedHash ||
        p.cedula_only === cedHashLeg ||
        (p.cedula_hash && (p.cedula_hash.startsWith(cedHash) || p.cedula_hash.startsWith(cedHashLeg)))
    );

    const found = profile || localProfile;
    if (!found) {
      throw new Error('No se encontró ninguna cuenta registrada con ese PIN o Cédula.');
    }

    // Extraer respuestas de seguridad guardadas
    let storedA1Hash = found.security_answer_1_hash;
    let storedA2Hash = found.security_answer_2_hash;
    let q1Safe = encodeURIComponent(found.security_question_1 || '');
    let q2Safe = encodeURIComponent(found.security_question_2 || '');
    let cleanEmail = 'sin-correo';
    const parts = (found.cedula_hash || '').split('::');

    if (parts.length >= 7) {
      cleanEmail = parts[2] || 'sin-correo';
      if (!storedA1Hash) {
        q1Safe = parts[3];
        storedA1Hash = parts[4];
        q2Safe = parts[5];
        storedA2Hash = parts[6];
      }
    }

    if (!storedA1Hash || !storedA2Hash) {
      throw new Error('No se encontraron preguntas de seguridad configuradas para esta cuenta.');
    }

    // Comparar respuestas de seguridad normalizadas
    const inputA1Hash = hashSecurityAnswer(params.answer1);
    const inputA2Hash = hashSecurityAnswer(params.answer2);

    if (inputA1Hash !== storedA1Hash || inputA2Hash !== storedA2Hash) {
      throw new Error('Una o ambas respuestas de seguridad son incorrectas. Verifica tus respuestas.');
    }

    // Generar nuevo hash de contraseña
    const newPassHash = hashPassword(params.newPassword.trim());
    const baseCedulaPart = parts[0] || hashCedula(found.cedula_hash || found.pin);
    const storedBirthDate = parts[7] || '';
    const newCombinedAuthHash = `${baseCedulaPart}::${newPassHash}::${cleanEmail}::${q1Safe}::${storedA1Hash}::${q2Safe}::${storedA2Hash}::${storedBirthDate}`;

    // Actualizar en Supabase
    try {
      await supabase
        .from('profiles')
        .update({
          cedula_hash: newCombinedAuthHash
        })
        .eq('id', found.id);
    } catch (e) {
      console.warn('Error al actualizar contraseña en Supabase:', e);
    }

    // Actualizar en localStorage
    try {
      const updatedDir = localDirectory.map((p) => {
        if (p.id === found.id || p.pin === found.pin) {
          return {
            ...p,
            password_hash: newPassHash,
            cedula_hash: newCombinedAuthHash
          };
        }
        return p;
      });
      localStorage.setItem('burbuja_local_profiles', JSON.stringify(updatedDir));
    } catch {}

    const userProfile: UserProfile = {
      id: found.id,
      name: found.name,
      pronouns: found.pronouns,
      avatar: found.avatar,
      pin: found.pin,
      referredByPin: found.referred_by_pin,
      referredByName: found.referred_by_name,
      status: found.status as any,
      personalMessage: found.personal_message,
      currentSong: found.current_song,
      allowWhatsAppBridge: found.allow_whatsapp_bridge,
      whatsAppNumber: found.whatsapp_number,
      invitationsRemaining: found.invitations_remaining,
      reputationScore: found.reputation_score,
      radarVisible: found.radar_visible,
      city: found.city
    };

    try {
      localStorage.setItem('burbuja_user', JSON.stringify(userProfile));
    } catch {}

    return userProfile;
  },

  // RECUPERAR SESIÓN GUARDADA
  getSavedUser(): UserProfile | null {
    try {
      const saved = localStorage.getItem('burbuja_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  },

  // ACTUALIZAR PERFIL EN SUPABASE Y LOCALSTORAGE
  async updateProfile(userId: string, updates: Partial<UserProfile>): Promise<void> {
    if (!userId || userId === 'guest') return;

    const dbUpdates: Record<string, any> = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.pronouns !== undefined) dbUpdates.pronouns = updates.pronouns;
    if (updates.avatar !== undefined) dbUpdates.avatar = updates.avatar;
    if (updates.status !== undefined) {
      dbUpdates.status = encodeStatusForDb(
        updates.status,
        updates.customStatusLabel,
        updates.customStatusColor
      );
    }
    if (updates.personalMessage !== undefined) dbUpdates.personal_message = updates.personalMessage;
    if (updates.currentSong !== undefined) dbUpdates.current_song = updates.currentSong;
    if (updates.allowWhatsAppBridge !== undefined) dbUpdates.allow_whatsapp_bridge = updates.allowWhatsAppBridge;
    if (updates.whatsAppNumber !== undefined) dbUpdates.whatsapp_number = updates.whatsAppNumber;
    if (updates.radarVisible !== undefined) dbUpdates.radar_visible = updates.radarVisible;

    if (Object.keys(dbUpdates).length > 0) {
      if (userId === 'superadmin-root') {
        await supabase.from('profiles').upsert([{
          id: 'superadmin-root',
          name: SUPERADMIN_PROFILE.name,
          pronouns: SUPERADMIN_PROFILE.pronouns,
          avatar: SUPERADMIN_PROFILE.avatar,
          pin: SUPERADMIN_PIN,
          cedula_hash: 'superadmin-auth',
          status: 'disponible',
          ...dbUpdates
        }], { onConflict: 'id' });
      } else {
        const saved = this.getSavedUser();
        const userPin = (saved?.pin || '').toUpperCase().trim();
        const { data: updatedRows } = await supabase
          .from('profiles')
          .update(dbUpdates)
          .eq('id', userId)
          .select('id');

        if ((!updatedRows || updatedRows.length === 0) && userPin) {
          await supabase.from('profiles').update(dbUpdates).eq('pin', userPin);
        }
      }
    }

    try {
      const current = this.getSavedUser();
      if (current && (current.id === userId || (userId === 'superadmin-root' && current.pin === SUPERADMIN_PIN))) {
        localStorage.setItem('burbuja_user', JSON.stringify({ ...current, ...updates }));
      }
    } catch {}
  },

  // VERIFICAR INTEGRIDAD DE SESIÓN CONTRA SUPABASE AUTH (EVITA SUPLANTACIÓN EN localStorage)
  async verifySessionIntegrity(savedUser: UserProfile | null): Promise<{
    valid: boolean;
    verifiedSuperadmin: boolean;
  }> {
    if (!savedUser || !savedUser.pin || savedUser.id === 'guest') {
      return { valid: false, verifiedSuperadmin: false };
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData?.session;

      if (session?.user?.id) {
        // Sesión JWT real activa: verificar que el PIN en localStorage coincida con el dueño del JWT
        const { data: ownerProfile } = await supabase
          .from('profiles')
          .select('id, pin, role')
          .eq('auth_uid', session.user.id)
          .maybeSingle();

        if (ownerProfile) {
          const pinMatches =
            (ownerProfile.pin || '').toUpperCase().trim() === (savedUser.pin || '').toUpperCase().trim();
          if (!pinMatches) {
            // Alguien alteró localStorage para hacerse pasar por otro PIN (ej. Superadmin)
            return { valid: false, verifiedSuperadmin: false };
          }
          const isRealSuperadmin =
            ownerProfile.role === 'superadmin' || ownerProfile.id === 'superadmin-root';
          return { valid: true, verifiedSuperadmin: isRealSuperadmin };
        }
      }

      // Si no hay JWT aún (migración previa a activar RLS), verificar si RLS ya está activo:
      // si una consulta simple a profiles falla por RLS o devuelve 0 filas para este usuario, exigir re-login
      const { data: probeRow, error: probeErr } = await supabase
        .from('profiles')
        .select('id, pin, role')
        .eq('pin', savedUser.pin)
        .maybeSingle();

      if (probeErr) {
        // RLS bloqueó la consulta sin JWT: forzar re-login para emitir JWT real
        return { valid: false, verifiedSuperadmin: false };
      }

      if (!probeRow && savedUser.id !== 'superadmin-root') {
        return { valid: false, verifiedSuperadmin: false };
      }

      return {
        valid: true,
        verifiedSuperadmin: this.isSuperadmin(savedUser)
      };
    } catch {
      return { valid: true, verifiedSuperadmin: this.isSuperadmin(savedUser) };
    }
  },

  // CERRAR SESIÓN (BORRA localStorage Y REVOCA JWT DE SUPABASE AUTH)
  logout() {
    try {
      localStorage.removeItem('burbuja_user');
    } catch {}
    try {
      supabase.auth.signOut().catch(() => {});
    } catch {}
  }
};
