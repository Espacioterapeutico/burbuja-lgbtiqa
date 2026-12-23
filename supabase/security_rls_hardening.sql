-- ============================================================================
-- BURBUJA LGBTIQA+ — BLINDAJE DE SEGURIDAD (SUPABASE AUTH + RPC + RLS ESTRICTO)
-- ============================================================================
-- Cómo aplicar:
--   1. En Supabase Dashboard -> Authentication -> Providers -> Email:
--      Desactiva "Confirm email" (para que el login interno @burbuja.internal
--      emita JWT de inmediato sin pedir correo electrónico real).
--   2. En Supabase Dashboard -> SQL Editor -> New Query:
--      Pega y ejecuta TODO este script. Es idempotente (puedes re-ejecutarlo).
-- ============================================================================

-- 1. Columnas de identidad real (JWT auth.uid) y rol en servidor
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_uid UUID,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'member';

CREATE INDEX IF NOT EXISTS idx_profiles_auth_uid ON public.profiles (auth_uid);

-- Asegurar cuenta raíz de Superadmin con rol de servidor y hash de contraseña en BD
-- (Nunca se guarda la contraseña en texto plano en el código del frontend)
INSERT INTO public.profiles (
  id, name, pronouns, avatar, pin, cedula_hash, status, personal_message, city, is_enabled, role
)
VALUES (
  'superadmin-root',
  'Superadmin / Fundador',
  'Sistema',
  'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=400&q=80',
  'BL-94X7A',
  'superadmin-auth::pw_9b6f0895',
  'disponible',
  'Cuenta de Supervisión y Auditoría del Sistema 🛡️',
  'Barquisimeto',
  true,
  'superadmin'
)
ON CONFLICT (id) DO UPDATE
SET
  role = 'superadmin',
  cedula_hash = CASE
    WHEN public.profiles.cedula_hash IS NULL
      OR public.profiles.cedula_hash = ''
      OR public.profiles.cedula_hash = 'superadmin-auth'
    THEN 'superadmin-auth::pw_9b6f0895'
    ELSE public.profiles.cedula_hash
  END;

-- ============================================================================
-- 2. FUNCIONES AUXILIARES DE SEGURIDAD (EVALUADAS EN SERVIDOR)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_burbuja_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE auth_uid = auth.uid()
      AND (role = 'superadmin' OR id = 'superadmin-root')
  );
$$;

CREATE OR REPLACE FUNCTION public.current_burbuja_pin()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pin
  FROM public.profiles
  WHERE auth_uid = auth.uid()
  LIMIT 1;
$$;

-- ============================================================================
-- 3. RPCs SEGURAS DE PRE-LOGIN (SIN EXPONER LA TABLA profiles A USUARIOS ANON)
-- ============================================================================

-- 3A. Verificar credenciales (PIN o Cédula + hash de contraseña) en servidor
CREATE OR REPLACE FUNCTION public.burbuja_verify_login(
  p_pin TEXT,
  p_ced_hash TEXT,
  p_ced_hash_legacy TEXT,
  p_pass_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
  v_stored_hash TEXT;
BEGIN
  SELECT * INTO v_row
  FROM public.profiles
  WHERE UPPER(pin) = UPPER(TRIM(COALESCE(p_pin, '')))
  LIMIT 1;

  IF NOT FOUND AND LENGTH(COALESCE(p_ced_hash, '')) >= 5 THEN
    SELECT * INTO v_row
    FROM public.profiles
    WHERE cedula_hash ILIKE (p_ced_hash || '%')
    LIMIT 1;
  END IF;

  IF NOT FOUND AND LENGTH(COALESCE(p_ced_hash_legacy, '')) >= 5 THEN
    SELECT * INTO v_row
    FROM public.profiles
    WHERE cedula_hash ILIKE (p_ced_hash_legacy || '%')
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No se encontró ninguna cuenta registrada con ese PIN o Cédula.');
  END IF;

  -- Extraer hash almacenado en cedula_hash (formato: cedula::pw_hash::...)
  IF POSITION('::' IN COALESCE(v_row.cedula_hash, '')) > 0 THEN
    v_stored_hash := SPLIT_PART(v_row.cedula_hash, '::', 2);
  ELSE
    v_stored_hash := NULL;
  END IF;

  IF v_stored_hash IS NOT NULL AND v_stored_hash <> '' AND v_stored_hash <> p_pass_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Contraseña incorrecta.');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'profile', jsonb_build_object(
      'id', v_row.id,
      'name', v_row.name,
      'pronouns', v_row.pronouns,
      'avatar', v_row.avatar,
      'pin', v_row.pin,
      'referred_by_pin', v_row.referred_by_pin,
      'referred_by_name', v_row.referred_by_name,
      'status', v_row.status,
      'personal_message', v_row.personal_message,
      'current_song', v_row.current_song,
      'allow_whatsapp_bridge', v_row.allow_whatsapp_bridge,
      'whatsapp_number', v_row.whatsapp_number,
      'invitations_remaining', v_row.invitations_remaining,
      'reputation_score', v_row.reputation_score,
      'radar_visible', v_row.radar_visible,
      'city', v_row.city,
      'is_enabled', v_row.is_enabled,
      'role', COALESCE(v_row.role, CASE WHEN v_row.id = 'superadmin-root' THEN 'superadmin' ELSE 'member' END),
      'birth_date', CASE WHEN POSITION('::' IN COALESCE(v_row.cedula_hash, '')) > 0 THEN NULLIF(SPLIT_PART(v_row.cedula_hash, '::', 8), '') ELSE NULL END
    )
  );
END;
$$;

-- 3B. Vincular el auth.uid() del JWT de Supabase al perfil verificado
CREATE OR REPLACE FUNCTION public.burbuja_link_auth_uid(
  p_profile_id TEXT,
  p_pass_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
  v_stored_hash TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_row FROM public.profiles WHERE id = p_profile_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF POSITION('::' IN COALESCE(v_row.cedula_hash, '')) > 0 THEN
    v_stored_hash := SPLIT_PART(v_row.cedula_hash, '::', 2);
  ELSE
    v_stored_hash := NULL;
  END IF;

  IF v_stored_hash IS NOT NULL AND v_stored_hash <> '' AND v_stored_hash <> p_pass_hash THEN
    RETURN false;
  END IF;

  UPDATE public.profiles
  SET auth_uid = auth.uid()
  WHERE id = p_profile_id;

  RETURN true;
END;
$$;

-- 3C. Verificar si una cédula ya existe (para registro sin abrir SELECT en profiles)
CREATE OR REPLACE FUNCTION public.burbuja_check_cedula_exists(p_ced_hash TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE cedula_hash ILIKE (p_ced_hash || '%')
  );
$$;

-- 3D. Verificar PIN de invitación (para registro sin abrir SELECT en profiles)
CREATE OR REPLACE FUNCTION public.burbuja_check_referral(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.profiles
  WHERE UPPER(pin) = UPPER(TRIM(COALESCE(p_pin, '')))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'error', 'El PIN de invitación ingresado no existe en la red.');
  END IF;

  IF COALESCE(v_row.invitations_remaining, 0) <= 0 THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Ese código de invitación ya no tiene pases disponibles.');
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'inviter_id', v_row.id,
    'inviter_name', v_row.name,
    'inviter_pin', v_row.pin,
    'invitations_remaining', v_row.invitations_remaining
  );
END;
$$;

-- 3E. Descontar 1 pase de invitación de forma segura al registrarse
CREATE OR REPLACE FUNCTION public.burbuja_consume_referral(p_inviter_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET invitations_remaining = GREATEST(0, COALESCE(invitations_remaining, 0) - 1)
  WHERE id = p_inviter_id;
END;
$$;

-- 3F. Consultar preguntas de seguridad (sin devolver hashes de respuestas)
CREATE OR REPLACE FUNCTION public.burbuja_get_security_questions(
  p_pin TEXT,
  p_ced_hash TEXT,
  p_ced_hash_legacy TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
  v_q1 TEXT;
  v_q2 TEXT;
BEGIN
  SELECT * INTO v_row
  FROM public.profiles
  WHERE UPPER(pin) = UPPER(TRIM(COALESCE(p_pin, '')))
  LIMIT 1;

  IF NOT FOUND AND LENGTH(COALESCE(p_ced_hash, '')) >= 5 THEN
    SELECT * INTO v_row FROM public.profiles WHERE cedula_hash ILIKE (p_ced_hash || '%') LIMIT 1;
  END IF;

  IF NOT FOUND AND LENGTH(COALESCE(p_ced_hash_legacy, '')) >= 5 THEN
    SELECT * INTO v_row FROM public.profiles WHERE cedula_hash ILIKE (p_ced_hash_legacy || '%') LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No se encontró ninguna cuenta con ese PIN o Cédula.');
  END IF;

  v_q1 := COALESCE(NULLIF(v_row.security_question_1, ''), NULLIF(SPLIT_PART(v_row.cedula_hash, '::', 4), ''));
  v_q2 := COALESCE(NULLIF(v_row.security_question_2, ''), NULLIF(SPLIT_PART(v_row.cedula_hash, '::', 6), ''));

  RETURN jsonb_build_object(
    'ok', true,
    'profile_id', v_row.id,
    'pin', v_row.pin,
    'name', v_row.name,
    'q1', v_q1,
    'q2', v_q2
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.burbuja_verify_login(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.burbuja_link_auth_uid(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.burbuja_check_cedula_exists(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.burbuja_check_referral(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.burbuja_consume_referral(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.burbuja_get_security_questions(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_burbuja_superadmin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_burbuja_pin() TO authenticated;

-- ============================================================================
-- 4. ACTIVAR ROW LEVEL SECURITY (RLS) EN TODAS LAS TABLAS
--    (Bloquea el 100% de lecturas/escrituras sin sesión autenticada)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connection_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_fcm_tokens ENABLE ROW LEVEL SECURITY;

-- --- PROFILES ---
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "profiles_insert_owner_or_admin" ON public.profiles;
CREATE POLICY "profiles_insert_owner_or_admin"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth_uid = auth.uid() OR public.is_burbuja_superadmin());

DROP POLICY IF EXISTS "profiles_update_owner_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_owner_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth_uid = auth.uid() OR public.is_burbuja_superadmin())
  WITH CHECK (auth_uid = auth.uid() OR public.is_burbuja_superadmin());

DROP POLICY IF EXISTS "profiles_delete_owner_or_admin" ON public.profiles;
CREATE POLICY "profiles_delete_owner_or_admin"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (auth_uid = auth.uid() OR public.is_burbuja_superadmin());

-- --- REPORTS (DENUNCIAS: SOLO SUPERADMIN PUEDE LEER/GESTIONAR) ---
DROP POLICY IF EXISTS "reports_insert_authenticated" ON public.reports;
CREATE POLICY "reports_insert_authenticated"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "reports_select_superadmin_only" ON public.reports;
CREATE POLICY "reports_select_superadmin_only"
  ON public.reports FOR SELECT
  TO authenticated
  USING (public.is_burbuja_superadmin());

DROP POLICY IF EXISTS "reports_update_superadmin_only" ON public.reports;
CREATE POLICY "reports_update_superadmin_only"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (public.is_burbuja_superadmin())
  WITH CHECK (public.is_burbuja_superadmin());

DROP POLICY IF EXISTS "reports_delete_superadmin_only" ON public.reports;
CREATE POLICY "reports_delete_superadmin_only"
  ON public.reports FOR DELETE
  TO authenticated
  USING (public.is_burbuja_superadmin());

-- --- COMMUNITIES ---
DROP POLICY IF EXISTS "communities_authenticated_all" ON public.communities;
CREATE POLICY "communities_authenticated_all"
  ON public.communities FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- --- COMMUNITY_MEMBERS ---
DROP POLICY IF EXISTS "community_members_authenticated_all" ON public.community_members;
CREATE POLICY "community_members_authenticated_all"
  ON public.community_members FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- --- CHAT_MESSAGES ---
DROP POLICY IF EXISTS "chat_messages_authenticated_all" ON public.chat_messages;
CREATE POLICY "chat_messages_authenticated_all"
  ON public.chat_messages FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- --- CONNECTION_REQUESTS ---
DROP POLICY IF EXISTS "connection_requests_authenticated_all" ON public.connection_requests;
CREATE POLICY "connection_requests_authenticated_all"
  ON public.connection_requests FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- --- USER_FCM_TOKENS (SOLO EL DUEÑO O SUPERADMIN) ---
DROP POLICY IF EXISTS "fcm_tokens_owner_or_admin" ON public.user_fcm_tokens;
CREATE POLICY "fcm_tokens_owner_or_admin"
  ON public.user_fcm_tokens FOR ALL
  TO authenticated
  USING (
    UPPER(user_pin) = UPPER(COALESCE(public.current_burbuja_pin(), ''))
    OR public.is_burbuja_superadmin()
  )
  WITH CHECK (
    UPPER(user_pin) = UPPER(COALESCE(public.current_burbuja_pin(), ''))
    OR public.is_burbuja_superadmin()
  );
