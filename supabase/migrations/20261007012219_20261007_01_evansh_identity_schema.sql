/*
# EvanSh — identidade e schema inicial unificado

1. Objetivo
- Cria a base oficial do EvanSh para usuários autenticados, regionais, missões, ministérios, contatos e notificações.
- Consolida os nomes usados pelo aplicativo atual sem apagar dados nem depender dos dois schemas antigos.

2. Novas tabelas e colunas
- `regionals`: nome, auditoria de criação e ativação.
- `ministries`: nome, auditoria de criação e ativação.
- `users`: perfil ligado a `auth.users`, nome de exibição, e-mail, telefone, foto, cargo canônico, regional, ministério, missão e situação ativa.
- `missions`: nome, descrição, estratégia, pontos estratégicos, Instagram, regional, ministério e situação ativa.
- `contacts`: dados do evangelizado, status, endereço, localização JSON, coordenadas compatíveis, missão, autor e datas.
- `notifications`: destinatário, título, corpo, ação relacionada, missão, leitura e data.

3. Segurança
- Ativa RLS em todas as tabelas.
- Cria exatamente quatro políticas por tabela: SELECT, INSERT, UPDATE e DELETE.
- Todas as políticas de negócio usam sessão autenticada, `auth.uid()` e escopo de cargo.
- O cargo e os vínculos administrativos não podem ser alterados diretamente pelo navegador; a função protegida `update_user_access` valida o autor da operação.
- O primeiro cadastro sempre recebe `user` por padrão.

4. Escopos de acesso
- `admin`: acesso administrativo global.
- `regional_coordinator`: dados da própria regional.
- `mission_coordinator`: dados da própria missão.
- `sector_coordinator`: dados do próprio ministério.
- `user`: seus dados e os contatos da missão vinculada.

5. Compatibilidade
- Mantém `display_name`, `ministry`, `body`, `action_id` e `location` para o aplicativo atual.
- Também mantém `name`, `latitude` e `longitude` onde são úteis para integrações futuras.
- Nenhuma tabela, coluna ou dado existente é removido.
*/

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.regionals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ministries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL,
  name text,
  phone text,
  photo_url text,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator', 'user')),
  regional_id uuid REFERENCES public.regionals(id) ON DELETE SET NULL,
  ministry_id uuid REFERENCES public.ministries(id) ON DELETE SET NULL,
  ministry text,
  mission_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  strategy text,
  strategy_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  instagram_url text,
  regional_id uuid REFERENCES public.regionals(id) ON DELETE SET NULL,
  ministry_id uuid REFERENCES public.ministries(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_mission_id_fkey') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  email text,
  instagram text,
  address text,
  details text,
  observation text,
  location jsonb,
  latitude double precision,
  longitude double precision,
  status text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'acompanhamento', 'engajado', 'perdido', 'Primeiro Contato')),
  evangelized_at timestamptz,
  mission_id uuid REFERENCES public.missions(id) ON DELETE CASCADE NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  message text,
  read boolean NOT NULL DEFAULT false,
  action_id text,
  mission_id uuid REFERENCES public.missions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_regional_id_idx ON public.users(regional_id);
CREATE INDEX IF NOT EXISTS users_mission_id_idx ON public.users(mission_id);
CREATE INDEX IF NOT EXISTS users_ministry_id_idx ON public.users(ministry_id);
CREATE INDEX IF NOT EXISTS missions_regional_id_idx ON public.missions(regional_id);
CREATE INDEX IF NOT EXISTS missions_ministry_id_idx ON public.missions(ministry_id);
CREATE INDEX IF NOT EXISTS contacts_mission_id_idx ON public.contacts(mission_id);
CREATE INDEX IF NOT EXISTS contacts_created_by_idx ON public.contacts(created_by);
CREATE INDEX IF NOT EXISTS notifications_user_id_created_at_idx ON public.notifications(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT role FROM public.users WHERE id = auth.uid() AND is_active = true $$;

CREATE OR REPLACE FUNCTION public.can_access_mission(target_mission_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.current_app_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.mission_id = target_mission_id)
    OR EXISTS (SELECT 1 FROM public.users u JOIN public.missions m ON m.regional_id = u.regional_id WHERE u.id = auth.uid() AND u.role = 'regional_coordinator' AND m.id = target_mission_id)
    OR EXISTS (SELECT 1 FROM public.users u JOIN public.missions m ON m.ministry_id = u.ministry_id WHERE u.id = auth.uid() AND u.role = 'sector_coordinator' AND m.id = target_mission_id)
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'mission_coordinator' AND u.mission_id = target_mission_id);
$$;

CREATE OR REPLACE FUNCTION public.update_user_access(target_user_id uuid, target_role text, target_regional_id uuid, target_ministry_id uuid, target_mission_id uuid, target_is_active boolean)
RETURNS public.users LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE actor public.users;
DECLARE changed public.users;
BEGIN
  SELECT * INTO actor FROM public.users WHERE id = auth.uid() AND is_active = true;
  IF actor.id IS NULL OR actor.role NOT IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator') THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF target_role NOT IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator', 'user') THEN RAISE EXCEPTION 'invalid role'; END IF;
  IF actor.role <> 'admin' AND target_role IN ('admin', 'regional_coordinator') THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF actor.role = 'regional_coordinator' AND target_regional_id IS DISTINCT FROM actor.regional_id THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF actor.role = 'mission_coordinator' AND target_mission_id IS DISTINCT FROM actor.mission_id THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF actor.role = 'sector_coordinator' AND target_ministry_id IS DISTINCT FROM actor.ministry_id THEN RAISE EXCEPTION 'not authorized'; END IF;
  UPDATE public.users SET role = target_role, regional_id = target_regional_id, ministry_id = target_ministry_id, mission_id = target_mission_id, is_active = target_is_active, updated_at = now() WHERE id = target_user_id RETURNING * INTO changed;
  RETURN changed;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_user_access(uuid, text, uuid, uuid, uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_user_access(uuid, text, uuid, uuid, uuid, boolean) TO authenticated;

ALTER TABLE public.regionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE UPDATE (role, is_active, regional_id, ministry_id, mission_id) ON public.users FROM authenticated;
GRANT UPDATE (display_name, name, phone, photo_url, email, ministry) ON public.users TO authenticated;

DROP POLICY IF EXISTS "regionals_select_scoped" ON public.regionals;
CREATE POLICY "regionals_select_scoped" ON public.regionals FOR SELECT TO authenticated USING (public.current_app_role() IN ('admin', 'regional_coordinator'));
DROP POLICY IF EXISTS "regionals_insert_admin" ON public.regionals;
CREATE POLICY "regionals_insert_admin" ON public.regionals FOR INSERT TO authenticated WITH CHECK (public.current_app_role() = 'admin');
DROP POLICY IF EXISTS "regionals_update_admin" ON public.regionals;
CREATE POLICY "regionals_update_admin" ON public.regionals FOR UPDATE TO authenticated USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
DROP POLICY IF EXISTS "regionals_delete_admin" ON public.regionals;
CREATE POLICY "regionals_delete_admin" ON public.regionals FOR DELETE TO authenticated USING (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS "ministries_select_authenticated" ON public.ministries;
CREATE POLICY "ministries_select_authenticated" ON public.ministries FOR SELECT TO authenticated USING (public.current_app_role() IS NOT NULL);
DROP POLICY IF EXISTS "ministries_insert_admin" ON public.ministries;
CREATE POLICY "ministries_insert_admin" ON public.ministries FOR INSERT TO authenticated WITH CHECK (public.current_app_role() = 'admin');
DROP POLICY IF EXISTS "ministries_update_admin" ON public.ministries;
CREATE POLICY "ministries_update_admin" ON public.ministries FOR UPDATE TO authenticated USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
DROP POLICY IF EXISTS "ministries_delete_admin" ON public.ministries;
CREATE POLICY "ministries_delete_admin" ON public.ministries FOR DELETE TO authenticated USING (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS "users_select_scoped" ON public.users;
CREATE POLICY "users_select_scoped" ON public.users FOR SELECT TO authenticated USING (id = auth.uid() OR public.current_app_role() = 'admin' OR (public.current_app_role() = 'regional_coordinator' AND regional_id = (SELECT regional_id FROM public.users WHERE id = auth.uid())) OR (public.current_app_role() = 'mission_coordinator' AND mission_id = (SELECT mission_id FROM public.users WHERE id = auth.uid())) OR (public.current_app_role() = 'sector_coordinator' AND ministry_id = (SELECT ministry_id FROM public.users WHERE id = auth.uid())));
DROP POLICY IF EXISTS "users_insert_self" ON public.users;
CREATE POLICY "users_insert_self" ON public.users FOR INSERT TO authenticated WITH CHECK (id = auth.uid() AND role = 'user');
DROP POLICY IF EXISTS "users_update_scoped" ON public.users;
CREATE POLICY "users_update_scoped" ON public.users FOR UPDATE TO authenticated USING (id = auth.uid() OR public.current_app_role() = 'admin' OR (public.current_app_role() = 'regional_coordinator' AND regional_id = (SELECT regional_id FROM public.users WHERE id = auth.uid())) OR (public.current_app_role() = 'mission_coordinator' AND mission_id = (SELECT mission_id FROM public.users WHERE id = auth.uid())) OR (public.current_app_role() = 'sector_coordinator' AND ministry_id = (SELECT ministry_id FROM public.users WHERE id = auth.uid()))) WITH CHECK (id = auth.uid() OR public.current_app_role() IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator'));
DROP POLICY IF EXISTS "users_delete_admin" ON public.users;
CREATE POLICY "users_delete_admin" ON public.users FOR DELETE TO authenticated USING (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS "missions_select_scoped" ON public.missions;
CREATE POLICY "missions_select_scoped" ON public.missions FOR SELECT TO authenticated USING (public.can_access_mission(id));
DROP POLICY IF EXISTS "missions_insert_scoped" ON public.missions;
CREATE POLICY "missions_insert_scoped" ON public.missions FOR INSERT TO authenticated WITH CHECK (public.current_app_role() = 'admin' OR (public.current_app_role() = 'regional_coordinator' AND regional_id = (SELECT regional_id FROM public.users WHERE id = auth.uid())) OR (public.current_app_role() = 'sector_coordinator' AND ministry_id = (SELECT ministry_id FROM public.users WHERE id = auth.uid())));
DROP POLICY IF EXISTS "missions_update_scoped" ON public.missions;
CREATE POLICY "missions_update_scoped" ON public.missions FOR UPDATE TO authenticated USING (public.can_access_mission(id) AND public.current_app_role() IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator')) WITH CHECK (public.can_access_mission(id));
DROP POLICY IF EXISTS "missions_delete_scoped" ON public.missions;
CREATE POLICY "missions_delete_scoped" ON public.missions FOR DELETE TO authenticated USING (public.can_access_mission(id) AND public.current_app_role() IN ('admin', 'regional_coordinator', 'sector_coordinator'));

DROP POLICY IF EXISTS "contacts_select_scoped" ON public.contacts;
CREATE POLICY "contacts_select_scoped" ON public.contacts FOR SELECT TO authenticated USING (public.can_access_mission(mission_id));
DROP POLICY IF EXISTS "contacts_insert_scoped" ON public.contacts;
CREATE POLICY "contacts_insert_scoped" ON public.contacts FOR INSERT TO authenticated WITH CHECK (public.can_access_mission(mission_id) AND created_by = auth.uid());
DROP POLICY IF EXISTS "contacts_update_scoped" ON public.contacts;
CREATE POLICY "contacts_update_scoped" ON public.contacts FOR UPDATE TO authenticated USING (public.can_access_mission(mission_id)) WITH CHECK (public.can_access_mission(mission_id));
DROP POLICY IF EXISTS "contacts_delete_scoped" ON public.contacts;
CREATE POLICY "contacts_delete_scoped" ON public.contacts FOR DELETE TO authenticated USING (public.can_access_mission(mission_id));

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "notifications_insert_scoped" ON public.notifications;
CREATE POLICY "notifications_insert_scoped" ON public.notifications FOR INSERT TO authenticated WITH CHECK (public.current_app_role() IN ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator') AND (mission_id IS NULL OR public.can_access_mission(mission_id)));
DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());
