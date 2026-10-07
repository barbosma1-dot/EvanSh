-- =====================================================================
-- EvanSh — NÍVEIS IGUAIS AO PO SHALOM + catálogo de funções/ministérios + RLS
-- (substitui a versão anterior; idempotente; pode ser rodada de novo)
-- Rodar no SQL Editor do Supabase do EvanSh (como postgres).
--
-- Níveis (users.role) — os mesmos do PO/PA/Wop/Benfeitor/Portal:
--   admin                 técnico (fora da hierarquia; nenhuma função gera admin)
--   regional_coordinator  escopo: sua regional      (antigo "coordinator")
--   mission_coordinator   escopo: sua missão        (antigo "leader")
--   sector_coordinator    escopo: sua missão; edita só o que criou
--   user                  escopo: sua missão; edita só o que criou (antigo "member")
-- Função (users.funcao) = RÓTULO do catálogo (38). Nunca concede privilégio.
-- Área (users.area: financeiro|apostolico|formativo|nulo) — só admin altera.
--
-- [CONFIRMAR] e-mails em evansh_admins (o PO cita 3 admins oficiais; aqui só 2).
-- [CONFIRMAR] áreas nulas do catálogo (Casa CVida, Alimentação CVida, Pastor GO).
-- [CONFIRMAR] a área ainda NÃO filtra contatos (contatos não têm setor/ministério).
-- =====================================================================
begin;

-- 0. Colunas usadas pelo app (no-op se já existem)
alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists photo_url text;
alter table public.users add column if not exists ministry text;
alter table public.users add column if not exists phone text;
alter table public.users add column if not exists role text default 'user';
alter table public.users add column if not exists funcao text;
alter table public.users add column if not exists area text;
alter table public.users add column if not exists mission_id uuid;
alter table public.users add column if not exists regional_id uuid;
alter table public.users add column if not exists updated_at timestamptz default now();
alter table public.missions add column if not exists regional_id uuid;
alter table public.missions add column if not exists created_by uuid;
alter table public.contacts add column if not exists created_by uuid;
alter table public.contacts add column if not exists mission_id uuid;
alter table public.ministries add column if not exists area text;
alter table public.ministries add column if not exists ordem int;

-- 1. Cargos antigos -> 5 níveis do PO (rodando como postgres: triggers não bloqueiam)
alter table public.users drop constraint if exists users_role_check;
update public.users set role = case role
    when 'coordinator' then 'regional_coordinator'
    when 'leader'      then 'mission_coordinator'
    when 'member'      then 'user'
    else role end
 where role in ('coordinator','leader','member');
update public.users set role = 'user'
 where role is null or role not in ('admin','regional_coordinator','mission_coordinator','sector_coordinator','user');
alter table public.users alter column role set default 'user';
alter table public.users alter column role set not null;
alter table public.users add constraint users_role_check
  check (role in ('admin','regional_coordinator','mission_coordinator','sector_coordinator','user'));
alter table public.users drop constraint if exists users_area_check;
alter table public.users add constraint users_area_check
  check (area is null or area in ('financeiro','apostolico','formativo'));
alter table public.ministries drop constraint if exists ministries_area_check;
alter table public.ministries add constraint ministries_area_check
  check (area is null or area in ('financeiro','apostolico','formativo'));

-- 2. Catálogo de funções (38) — mesma ordem do PO. Só leitura para o app.
create table if not exists public.evansh_funcoes (
  ordem int primary key,
  nome text not null unique,
  nivel_acesso_sugerido text not null
    check (nivel_acesso_sugerido in ('regional_coordinator','mission_coordinator','sector_coordinator','user')),
  area text check (area is null or area in ('financeiro','apostolico','formativo')),
  ministerio text
);
insert into public.evansh_funcoes (ordem, nome, nivel_acesso_sugerido, area, ministerio) values
  (1,'Responsável Regional','regional_coordinator',NULL,NULL),
  (2,'Ecônomo Regional','regional_coordinator','financeiro',NULL),
  (3,'Animador Apostólico Regional','regional_coordinator','apostolico',NULL),
  (4,'Animador Formativo Regional','regional_coordinator','formativo',NULL),
  (5,'Responsável Local','mission_coordinator',NULL,NULL),
  (6,'Ecônomo Local','mission_coordinator','financeiro',NULL),
  (7,'CAP (Coordenador Apostólico)','mission_coordinator','apostolico',NULL),
  (8,'Formador Comunitário CVida','mission_coordinator','formativo',NULL),
  (9,'Coord. Colegiado CAL','mission_coordinator','formativo',NULL),
  (10,'Coord. Providência','sector_coordinator','financeiro','Providência'),
  (11,'Coord. Financeiro','sector_coordinator','financeiro','Financeiro'),
  (12,'Coord. Jurídico','sector_coordinator','financeiro','Jurídico'),
  (13,'Coord. Estrutura do Centro de Evang.','sector_coordinator','financeiro','Estrutura do Centro de Evang.'),
  (14,'Coord. Setores Produtivos (Lanchonete/Livraria)','sector_coordinator','financeiro','Setores Produtivos (Lanchonete/Livraria)'),
  (15,'Coord. Benfeitor da Paz','sector_coordinator','financeiro','Benfeitor da Paz'),
  (16,'Coord. Comunhão de Bens','sector_coordinator','financeiro','Comunhão de Bens'),
  (17,'Coord. Liturgia','sector_coordinator','apostolico','Liturgia'),
  (18,'Coord. Artes (Música, Teatro, Dança)','sector_coordinator','apostolico','Artes (Música, Teatro, Dança)'),
  (19,'Coord. Eventos','sector_coordinator','apostolico','Eventos'),
  (20,'Coord. Comunicação','sector_coordinator','apostolico','Comunicação'),
  (21,'Coord. Pastoreio','sector_coordinator','apostolico','Pastoreio'),
  (22,'Coord. Centro de Evangelização','sector_coordinator','apostolico','Centro de Evangelização'),
  (23,'Coord. PJJ','sector_coordinator','apostolico','PJJ'),
  (24,'Coord. Primeiro Anúncio','sector_coordinator','apostolico','Primeiro Anúncio'),
  (25,'Coord. Evangelização de Rua','sector_coordinator','apostolico','Evangelização de Rua'),
  (26,'Coord. Oração e Aconselhamento','sector_coordinator','apostolico','Oração e Aconselhamento'),
  (27,'Coord. Servos de Seminário','sector_coordinator','apostolico','Servos de Seminário'),
  (28,'Coord. Intercessão','sector_coordinator','apostolico','Intercessão'),
  (29,'Coord. Promoção Humana','sector_coordinator','apostolico','Promoção Humana'),
  (30,'Secretaria Vocacional','sector_coordinator',NULL,NULL),
  (31,'Secretaria Comunitária','sector_coordinator',NULL,NULL),
  (32,'Formador Comunitário CAL','sector_coordinator','formativo',NULL),
  (33,'Coord. Casa CVida','sector_coordinator',NULL,NULL),
  (34,'Coord. Alimentação CVida','sector_coordinator',NULL,NULL),
  (35,'Ecônomo Casa CVida','sector_coordinator','financeiro',NULL),
  (36,'Pastor Grupo de Oração','sector_coordinator',NULL,NULL),
  (37,'Núcleo','user',NULL,NULL),
  (38,'Membro','user',NULL,NULL)
on conflict (ordem) do update set nome = excluded.nome,
  nivel_acesso_sugerido = excluded.nivel_acesso_sugerido, area = excluded.area, ministerio = excluded.ministerio;
alter table public.evansh_funcoes enable row level security;
drop policy if exists evansh_funcoes_select on public.evansh_funcoes;
create policy evansh_funcoes_select on public.evansh_funcoes for select to authenticated using (true);

-- 3. Os 20 ministérios (ordem 10–29) na tabela ministries, sem duplicar nomes existentes
insert into public.ministries (name, area, ordem)
select f.ministerio, f.area, f.ordem from public.evansh_funcoes f
 where f.ministerio is not null
   and not exists (select 1 from public.ministries m where lower(btrim(m.name)) = lower(btrim(f.ministerio)));
update public.ministries m set area = f.area, ordem = f.ordem
  from public.evansh_funcoes f
 where f.ministerio is not null and lower(btrim(m.name)) = lower(btrim(f.ministerio))
   and (m.area is distinct from f.area or m.ordem is distinct from f.ordem);

-- 4. Admins técnicos (nenhuma função gera admin)
create table if not exists public.evansh_admins (email text primary key);
alter table public.evansh_admins enable row level security;  -- sem policy: só postgres/service role
insert into public.evansh_admins(email) values
  ('barbosma1@gmail.com'),
  ('barbosma3@gmail.com')
on conflict do nothing;

-- 5. Funções auxiliares (SECURITY DEFINER, search_path fixo: sem recursão de RLS)
create or replace function public.ev_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select role from public.users where id = auth.uid()), 'user')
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
  select case r when 'admin' then 99 when 'regional_coordinator' then 3
    when 'mission_coordinator' then 2 when 'sector_coordinator' then 1 else 0 end
$$;
create or replace function public.ev_mission_regional(m uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select regional_id from public.missions where id = m
$$;
-- Gerencia a missão: admin; coord. regional (sua regional); coord. de missão (sua missão)
create or replace function public.ev_can_manage_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_is_admin() or (m is not null and (
    (public.ev_role() = 'regional_coordinator' and public.ev_regional_id() is not null
       and public.ev_mission_regional(m) = public.ev_regional_id())
    or (public.ev_role() = 'mission_coordinator' and m = public.ev_mission_id())))
$$;
-- Vê os dados da missão: quem gerencia, ou quem pertence a ela (inclui coord. de setor e user)
create or replace function public.ev_can_read_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_can_manage_mission(m) or (m is not null and m = public.ev_mission_id())
$$;
-- Gerencia este usuário (alvo)?
create or replace function public.ev_can_manage_user(target uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.ev_is_admin() or exists (
    select 1 from public.users t where t.id = target and (
      (public.ev_role() = 'regional_coordinator' and public.ev_regional_id() is not null
         and t.regional_id = public.ev_regional_id())
      or (public.ev_role() = 'mission_coordinator' and public.ev_mission_id() is not null
         and t.mission_id = public.ev_mission_id())))
$$;

-- 6. INSERT do próprio perfil: ninguém forja nível, função, área nem regional
create or replace function public.ev_users_before_insert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return new; end if;  -- postgres / service role
  new.role := 'user';
  new.funcao := null;
  new.area := null;
  new.regional_id := null;
  if exists (select 1 from public.evansh_admins a where lower(a.email) = lower(new.email)) then
    new.role := 'admin';
  end if;
  return new;
end $$;
drop trigger if exists ev_users_before_insert on public.users;
create trigger ev_users_before_insert before insert on public.users
  for each row execute function public.ev_users_before_insert();

-- 7. UPDATE: promoção só para nível ESTRITAMENTE abaixo do ator e só em quem ele gerencia;
--    função e área: só admin ("ninguém edita a própria área nem a de outros")
create or replace function public.ev_users_before_update() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare actor text := public.ev_role();
begin
  if auth.uid() is null or actor = 'admin' then return new; end if;
  new.id := old.id;
  new.email := old.email;
  new.funcao := old.funcao;
  new.area := old.area;
  if new.role is distinct from old.role then
    if not public.ev_can_manage_user(old.id)
       or public.ev_role_level(new.role) >= public.ev_role_level(actor)
       or public.ev_role_level(old.role) >= public.ev_role_level(actor) then
      raise exception 'Sem permissão para alterar este nível' using errcode = '42501';
    end if;
  end if;
  if new.regional_id is distinct from old.regional_id then
    if actor <> 'regional_coordinator' or not public.ev_can_manage_user(old.id)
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

-- 8. RLS: remove policies permissivas e recria por nível
do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public'
             and tablename in ('regionals','ministries','users','missions','contacts','notifications')
  loop execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- garante RLS ligada (sem isso as policies abaixo não valem)
alter table public.regionals enable row level security;
alter table public.ministries enable row level security;
alter table public.users enable row level security;
alter table public.missions enable row level security;
alter table public.contacts enable row level security;
alter table public.notifications enable row level security;

-- users
create policy users_select on public.users for select to authenticated using (
  id = auth.uid() or public.ev_can_manage_user(id) or public.ev_can_read_mission(mission_id));
create policy users_insert on public.users for insert to authenticated with check (id = auth.uid());
create policy users_update on public.users for update to authenticated
  using (id = auth.uid() or public.ev_can_manage_user(id))
  with check (id = auth.uid() or public.ev_can_manage_user(id));
create policy users_delete on public.users for delete to authenticated using (public.ev_is_admin());

-- regionals / ministries: leitura para logados; escrita só admin
create policy regionals_select on public.regionals for select to authenticated using (true);
create policy regionals_write on public.regionals for all to authenticated
  using (public.ev_is_admin()) with check (public.ev_is_admin());
create policy ministries_select on public.ministries for select to authenticated using (true);
create policy ministries_write on public.ministries for all to authenticated
  using (public.ev_is_admin()) with check (public.ev_is_admin());

-- missions: leitura para logados (escolher missão); criar/excluir: admin ou coord. regional da regional;
-- editar: quem gerencia a missão
create policy missions_select on public.missions for select to authenticated using (true);
create policy missions_insert on public.missions for insert to authenticated with check (
  public.ev_is_admin() or (public.ev_role() = 'regional_coordinator'
    and regional_id is not null and regional_id = public.ev_regional_id()));
create policy missions_update on public.missions for update to authenticated
  using (public.ev_can_manage_mission(id)) with check (public.ev_can_manage_mission(id));
create policy missions_delete on public.missions for delete to authenticated using (
  public.ev_is_admin() or (public.ev_role() = 'regional_coordinator'
    and regional_id is not null and regional_id = public.ev_regional_id()));

-- contacts: lê quem vê a missão; cria na própria missão; edita/exclui: gerência da missão ou o criador
create policy contacts_select on public.contacts for select to authenticated
  using (public.ev_can_read_mission(mission_id));
create policy contacts_insert on public.contacts for insert to authenticated with check (
  created_by = auth.uid() and public.ev_can_read_mission(mission_id));
create policy contacts_update on public.contacts for update to authenticated
  using (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)))
  with check (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)));
create policy contacts_delete on public.contacts for delete to authenticated
  using (public.ev_can_manage_mission(mission_id) or (created_by = auth.uid() and public.ev_can_read_mission(mission_id)));

-- notifications: cada um vê as suas; gerência pode notificar quem gerencia
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());
create policy notifications_insert on public.notifications for insert to authenticated
  with check (user_id = auth.uid() or public.ev_can_manage_user(user_id));

commit;
-- Depois de rodar: NOTIFY pgrst, 'reload schema';
