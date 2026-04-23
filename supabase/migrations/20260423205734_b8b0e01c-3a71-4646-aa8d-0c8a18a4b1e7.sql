
-- Cria o usuário admin se ainda não existir
DO $$
DECLARE
  new_user_id uuid;
  existing_user_id uuid;
BEGIN
  SELECT id INTO existing_user_id FROM auth.users WHERE email = 'richard@sistema.com';

  IF existing_user_id IS NULL THEN
    new_user_id := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token,
      raw_app_meta_data, raw_user_meta_data, is_super_admin
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      new_user_id,
      'authenticated',
      'authenticated',
      'richard@sistema.com',
      crypt('147258369', gen_salt('bf')),
      now(), now(), now(),
      '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      false
    );

    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      new_user_id,
      jsonb_build_object('sub', new_user_id::text, 'email', 'richard@sistema.com', 'email_verified', true),
      'email',
      new_user_id::text,
      now(), now(), now()
    );

    existing_user_id := new_user_id;
  ELSE
    -- Atualiza a senha caso o usuário já exista
    UPDATE auth.users
    SET encrypted_password = crypt('147258369', gen_salt('bf')),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        updated_at = now()
    WHERE id = existing_user_id;
  END IF;

  -- Garante o papel de admin
  INSERT INTO public.user_roles (user_id, role)
  VALUES (existing_user_id, 'admin')
  ON CONFLICT DO NOTHING;
END $$;
