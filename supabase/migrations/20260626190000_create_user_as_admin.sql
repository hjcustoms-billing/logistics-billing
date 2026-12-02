-- 관리자가 서비스 키 없이도 임의 비밀번호(예: hanjoo1234)로 사용자 생성
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.create_user_as_admin(
  p_email text,
  p_password text,
  p_display_name text,
  p_role public.app_role DEFAULT 'user'::public.app_role
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, public, extensions
AS $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_caller_role public.app_role;
  v_active_admin_count int;
  v_email text := lower(btrim(p_email));
  v_name text := btrim(p_display_name);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  SELECT count(*)::int INTO v_active_admin_count
  FROM public.profiles
  WHERE role = 'admin' AND is_active = true;

  IF v_caller_role IS DISTINCT FROM 'admin' AND v_active_admin_count > 0 THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다';
  END IF;

  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION '이메일이 필요합니다';
  END IF;
  IF p_password IS NULL OR length(p_password) < 6 THEN
    RAISE EXCEPTION '비밀번호가 너무 짧습니다';
  END IF;
  IF v_name IS NULL OR v_name = '' THEN
    RAISE EXCEPTION '이름이 필요합니다';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION '이미 가입된 이메일입니다';
  END IF;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    is_sso_user
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', v_name, 'name', v_name),
    now(),
    now(),
    false
  );

  INSERT INTO auth.identities (
    provider_id,
    user_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    v_email,
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email),
    'email',
    now(),
    now(),
    now()
  );

  INSERT INTO public.profiles (id, email, display_name, role, is_active)
  VALUES (v_user_id, v_email, v_name, p_role, true)
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    role = EXCLUDED.role,
    is_active = true;

  RETURN v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_user_as_admin(text, text, text, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_user_as_admin(text, text, text, public.app_role) TO authenticated;
