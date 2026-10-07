-- =====================================================================
-- EvanSh — Integração de usuário e NÍVEIS DE ACESSO (RLS)
-- Idempotente. Rodar no SQL Editor do Supabase do EvanSh (como postgres).
--
-- Níveis (hierarquia): admin (3) > coordinator (2) > leader (1) > member (0)
--   admin       Administrador Global
--   coordinator Coordenador de Regional  -> escopo: sua regional
--   leader      Responsável de Missão    -> escopo: sua missão
--   member      Missionário              -> escopo: sua missão; edita só o que criou
--
-- [CONFIRMAR] antes de rodar: o banco real é a união de supabase-schema.sql e
-- supabase_schema.sql. As colunas abaixo são criadas se faltarem; confira dados.
-- [CONFIRMAR] Trocar os e-mails de evansh_admins pelos admins reais.
-- Substitui as policies "Allow all for authenticated" por policies por nível.
-- =====================================================================
begin;

-- 0. Colunas usadas pelo app (no-op se já existem)
alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists photo_url text;
alter table public.users add column if not exists ministry text;
alter table public.users add column if not exists phone text;
alter table public.users add column if not exists role text default 'member';
alter table public.users add column if not exists mission_id uuid;
alter table public.users add column if not exists regional_id uuid;
alter table public.users add column if not exists updated_at timestamptz default now();
alter table public.missions add column if not exists regional_id uuid;
alter table public.missions add column if not exists created_by uuid;
alter table public.contacts add column if not exists created_by uuid;
alter table public.contacts add column if not exists mission_id uuid;

-- Normaliza cargos desconhecidos e fixa os 4 níveis
update public.users set role = 'member'
 where role is null or role not in ('admin','coordinator','leader','member');
alter table public.users alter column role set default 'member';
alter table public.users alter column role set not null;
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check
  check (role in ('admin','coordinator','leader','member'));

-- 1. Admins de bootstrap (substitui e-mails fixos no código do app)
create table if not exists public.evansh_admins (email text primary key);
alter table public.evansh_admins enable row level security;  -- sem policy: só service role/postgres
insert into public.evansh_admins(email) values
  ('barbosma1@gmail.com'),
  ('barbosma3@gmail.com')
on conflict do nothing;

-- 2. Funções auxiliares (SECURITY DEFINER, search_path fixo: sem recursão de RLS)
create or replace function public.ev_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select role from public.users where id = auth.uid()), 'member')
$$;
create or replace function public.ev_mission_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select mission_id from public.users where id = auth.uid()
$$;
create or replace function public.ev_regional_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select regional_id from public.users where id = auth.uid()
$$;
create or replace function public.ev_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_role() = 'admin'
$$;
create or replace function public.ev_role_level(r text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case r when 'admin' then 3 when 'coordinator' then 2 when 'leader' then 1 else 0 end
$$;
create or replace function public.ev_mission_regional(m uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select regional_id from public.missions where id = m
$$;
-- Pode gerenciar (ver/editar) esta missão? admin; coordenador da regional; líder da própria missão
create or replace function public.ev_can_manage_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_is_admin() or (m is not null and (
    (public.ev_role() = 'coordinator' and public.ev_regional_id() is not null
       and public.ev_mission_regional(m) = public.ev_regional_id())
    or (public.ev_role() = 'leader' and m = public.ev_mission_id())))
$$;
-- Pode ver os dados desta missão? (gerencia, ou é membro dela)
create or replace function public.ev_can_read_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_can_manage_mission(m) or (m is not null and m = public.ev_mission_id())
$$;
-- Pode gerenciar este usuário (alvo)?
create or replace function public.ev_can_manage_user(target uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_is_admin() or exists (
    select 1 from public.users t where t.id = target and (
      (public.ev_role() = 'coordinator' and public.ev_regional_id() is not null
         and t.regional_id = public.ev_regional_id())
      or (public.ev_role() = 'leader' and public.ev_mission_id() is not null
         and t.mission_id = public.ev_mission_id())))
$$;

-- 3. Trigger: ninguém forja cargo/escopo no INSERT do próprio perfil
create or replace function public.ev_users_before_insert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    return new;  -- service role / SQL Editor: sem restrição
  end if;
  new.role := 'member';
  new.regional_id := null;
  if exists (select 1 from public.evansh_admins a where lower(a.email) = lower(new.email)) then
    new.role := 'admin';
  end if;
  return new;
end $$;
drop trigger if exists ev_users_before_insert on public.users;
create trigger ev_users_before_insert before insert on public.users
  for each row execute function public.ev_users_before_insert();

-- 4. Trigger: regras de promoção e de escopo no UPDATE
create or replace function public.ev_users_before_update() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare actor text := public.ev_role();
begin
  if auth.uid() is null or actor = 'admin' then
    return new;
  end if;
  new.id := old.id;
  new.email := old.email;
  if new.role is distinct from old.role then
    -- só cargo ESTRITAMENTE abaixo do ator, e só em quem ele gerencia
    if not public.ev_can_manage_user(old.id)
       or public.ev_role_level(new.role) >= public.ev_role_level(actor)
       or public.ev_role_level(old.role) >= public.ev_role_level(actor) then
      raise exception 'Sem permissão para alterar este cargo' using errcode = '42501';
    end if;
  end if;
  if new.regional_id is distinct from old.regional_id then
    -- só coordenador (dentro da sua regional) ou admin vincula regional
    if actor <> 'coordinator' or not public.ev_can_manage_user(old.id)
       or new.regional_id is distinct from public.ev_regional_id() then
      raise exception 'Sem permissão para alterar a regional' using errcode = '42501';
    end if;
  end if;
  if new.mission_id is distinct from old.mission_id then
    -- o próprio usuário só escolhe missão se ainda não tem uma; depois, só quem o gerencia
    if not ((old.id = auth.uid() and old.mission_id is null)
            or public.ev_can_manage_user(old.id)) then
      raise exception 'Sem permissão para alterar a missão' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ev_users_before_update on public.users;
create trigger ev_users_before_update before update on public.users
  for each row execute function public.ev_users_before_update();

-- 5. RLS: remove policies permissivas e cria por nível
do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname='public'
             and tablename in ('regionals','ministries','users','missions','contacts','notifications')
  loop execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- users
create policy users_select on public.users for select to authenticated using (
  id = auth.uid() or public.ev_can_manage_user(id) or public.ev_can_read_mission(mission_id));
create policy users_insert on public.users for insert to authenticated with check (id = auth.uid());
create policy users_update on public.users for update to authenticated
  using (id = auth.uid() or public.ev_can_manage_user(id))
  with check (id = auth.uid() or public.ev_can_manage_user(id));
create policy users_delete on public.users for delete to authenticated using (public.ev_is_admin());

-- regionals / ministries: leitura geral logada; escrita só admin
create policy regionals_select on public.regionals for select to authenticated using (true);
create policy regionals_write on public.regionals for all to authenticated
  using (public.ev_is_admin()) with check (public.ev_is_admin());
create policy ministries_select on public.ministries for select to authenticated using (true);
create policy ministries_write on public.ministries for all to authenticated
  using (public.ev_is_admin()) with check (public.ev_is_admin());

-- missions: leitura geral logada (para escolher missão); criar/excluir: admin ou coordenador da regional;
-- editar: quem gerencia a missão (inclui o líder)
create policy missions_select on public.missions for select to authenticated using (true);
create policy missions_insert on public.missions for insert to authenticated with check (
  public.ev_is_admin() or (public.ev_role() = 'coordinator'
    and regional_id is not null and regional_id = public.ev_regional_id()));
create policy missions_update on public.missions for update to authenticated
  using (public.ev_can_manage_mission(id)) with check (public.ev_can_manage_mission(id));
create policy missions_delete on public.missions for delete to authenticated using (
  public.ev_is_admin() or (public.ev_role() = 'coordinator'
    and regional_id is not null and regional_id = public.ev_regional_id()));

-- contacts: lê quem vê a missão; cria na própria missão (ou onde gerencia);
-- edita/exclui: gerência da missão ou o criador
create policy contacts_select on public.contacts for select to authenticated
  using (public.ev_can_read_mission(mission_id));
create policy contacts_insert on public.contacts for insert to authenticated with check (
  created_by = auth.uid() and public.ev_can_read_mission(mission_id));
create policy contacts_update on public.contacts for update to authenticated
  using (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)))
  with check (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)));
create policy contacts_delete on public.contacts for delete to authenticated
  using (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)));

-- notifications: cada um vê/edita as suas; gerência pode notificar quem gerencia
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());
create policy notifications_insert on public.notifications for insert to authenticated
  with check (user_id = auth.uid() or public.ev_can_manage_user(user_id));

commit;
-- Recarregar o cache da API: NOTIFY pgrst, 'reload schema';
