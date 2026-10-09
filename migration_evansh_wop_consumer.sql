-- EvanSh — receptor do feed do Wop (hub de usuários). BANCO DO EVANSH. Idempotente.
-- Modelo: o receptor do PA (pa_wop_*), adaptado ao EvanSh (public.users com role/regional_id/mission_id/funcao/area).
-- ORDEM: rode ANTES migration_evansh_niveis.sql (cria evansh_funcoes, ev_role_level, users.funcao, users.area). Este arquivo para com erro claro se faltar.
-- Regras (as mesmas do PA/PO): admin local nunca é alterado; nível maior ou igual com escopo não mapeado = nada muda;
--   nível menor cai para user; inativo vira user sem escopo e sem área; ausente do snapshot NÃO perde acesso;
--   função é só rótulo (nunca apaga: slug sem par ou vazio mantém a função atual); EvanSh não tem setor (coordenador de setor tem escopo de missão);
--   o EvanSh não cria usuário (só atualiza quem já entrou), casando por id (external_user_id) ou e-mail minúsculo.
-- Só service_role executa o motor (a Function do EvanSh chama com SUPABASE_SERVICE_ROLE_KEY). Admin do EvanSh só lê o status.
-- Rollback: rollback_evansh_wop_consumer.sql
begin;

do $$ begin
  if to_regclass('public.evansh_funcoes') is null or to_regprocedure('public.ev_role_level(text)') is null
     or to_regprocedure('public.ev_is_admin()') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'funcao')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'area') then
    raise exception 'Rode antes migration_evansh_niveis.sql (faltam evansh_funcoes, ev_role_level, ev_is_admin, users.funcao ou users.area)' using errcode = '55000';
  end if;
end $$;

-- ---------- estado, mapa, log ----------
create table if not exists public.evansh_sync_state (
  id int primary key default 1 check (id = 1),
  wop_cursor bigint not null default 0,
  wop_has_snapshot boolean not null default false,
  running_since timestamptz,
  last_sync_at timestamptz,
  last_ok_at timestamptz,
  last_status text,
  last_error text,
  last_mode text
);
insert into public.evansh_sync_state (id) values (1) on conflict do nothing;

create table if not exists public.evansh_wop_entity_map (
  entity_type text not null check (entity_type in ('regional', 'mission')),
  wop_id uuid not null,
  ev_id uuid,                 -- id local (vem de app_ref aprovado no Wop); nulo = ainda não vinculado
  name text,
  parent_id uuid,             -- missão: id da regional no Wop
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (entity_type, wop_id)
);

create table if not exists public.evansh_sync_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  level text not null default 'info',
  kind text not null,
  ref text,
  detail text
);

-- função do Wop (slug) -> função do EvanSh (mesma ordem e mesmo nome: conferido 38/38)
create table if not exists public.evansh_wop_funcao_map (slug text primary key, ordem int not null unique);
insert into public.evansh_wop_funcao_map (slug, ordem) values
  ('responsavel-regional',1),('economo-regional',2),('animador-apostolico-regional',3),('animador-formativo-regional',4),
  ('responsavel-local',5),('economo-local',6),('cap-coordenador-apostolico',7),('formador-comunitario-cvida',8),
  ('coord-colegiado-cal',9),('coord-providencia',10),('coord-financeiro',11),('coord-juridico',12),
  ('coord-estrutura-do-centro-de-evang',13),('coord-setores-produtivos-lanchonete-livraria',14),('coord-benfeitor-da-paz',15),
  ('coord-comunhao-de-bens',16),('coord-liturgia',17),('coord-artes-musica-teatro-danca',18),('coord-eventos',19),
  ('coord-comunicacao',20),('coord-pastoreio',21),('coord-centro-de-evangelizacao',22),('coord-pjj',23),
  ('coord-primeiro-anuncio',24),('coord-evangelizacao-de-rua',25),('coord-oracao-e-aconselhamento',26),
  ('coord-servos-de-seminario',27),('coord-intercessao',28),('coord-promocao-humana',29),('secretaria-vocacional',30),
  ('secretaria-comunitaria',31),('formador-comunitario-cal',32),('coord-casa-cvida',33),('coord-alimentacao-cvida',34),
  ('economo-casa-cvida',35),('pastor-grupo-de-oracao',36),('nucleo',37),('membro',38)
on conflict (slug) do update set ordem = excluded.ordem;

alter table public.evansh_sync_state enable row level security;
alter table public.evansh_wop_entity_map enable row level security;
alter table public.evansh_sync_log enable row level security;
alter table public.evansh_wop_funcao_map enable row level security;
revoke all on public.evansh_sync_state, public.evansh_wop_entity_map, public.evansh_sync_log, public.evansh_wop_funcao_map from anon, authenticated;

-- ---------- auxiliares ----------
create or replace function public.ev_log(p_level text, p_kind text, p_ref text default null, p_detail text default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.evansh_sync_log (level, kind, ref, detail) values (coalesce(p_level, 'info'), p_kind, left(p_ref, 80), left(p_detail, 200))
$$;

create or replace function public.ev_uuid(t text) returns uuid
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if t is null or btrim(t) = '' then return null; end if;
  return btrim(t)::uuid;
exception when others then return null;
end $$;

create or replace function public.ev_norm_area(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case translate(lower(btrim(coalesce(t, ''))), 'áâãàó', 'aaaao')
           when 'financeiro' then 'financeiro' when 'apostolico' then 'apostolico' when 'formativo' then 'formativo' else null end
$$;

create or replace function public.ev_wop_ev_id(p_type text, p_wop uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select ev_id from public.evansh_wop_entity_map where entity_type = p_type and wop_id = p_wop and active and ev_id is not null
$$;

-- ---------- catálogo (regional e missão; setor do Wop é ignorado) ----------
create or replace function public.ev_wop_apply_catalog(p_ev jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type text := p_ev->>'entity';
  v_w uuid := public.ev_uuid(p_ev->>'id');
  v_ext uuid := public.ev_uuid(p_ev->>'app_ref');
  v_parent uuid := public.ev_uuid(p_ev->>'parent_id');
  v_ev uuid; v_reg uuid; v_n int := 0; v_cnt int;
  v_name text := regexp_replace(btrim(coalesce(p_ev->>'name', '')), '\s+', ' ', 'g');
begin
  if v_type = 'sector' then return false; end if;   -- o EvanSh não tem setor
  if v_type not in ('regional', 'mission') or v_w is null then
    perform public.ev_log('warn', 'wop_catalogo_invalido', p_ev->>'id', v_type); return false;
  end if;
  if p_ev->>'op' = 'deactivate' then
    update public.evansh_wop_entity_map set active = false, updated_at = now() where entity_type = v_type and wop_id = v_w and active;
    return found;
  end if;
  if v_ext is not null then
    v_ev := case v_type when 'regional' then (select id from public.regionals where id = v_ext)
                        else (select id from public.missions where id = v_ext) end;
    if v_ev is null then perform public.ev_log('warn', 'wop_app_ref_inexistente', v_w::text, v_type); end if;
  end if;
  insert into public.evansh_wop_entity_map (entity_type, wop_id, ev_id, name, parent_id, active, updated_at)
  values (v_type, v_w, v_ev, nullif(v_name, ''), v_parent, true, now())
  on conflict (entity_type, wop_id) do update
    set ev_id = excluded.ev_id, name = excluded.name, parent_id = excluded.parent_id, active = true, updated_at = now();
  if v_ev is null then return false; end if;

  if v_type = 'regional' then
    update public.regionals set name = v_name
     where id = v_ev and v_name <> '' and name is distinct from v_name
       and not exists (select 1 from public.regionals x where x.id <> v_ev and x.name = v_name);
    get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
  else
    update public.missions set name = v_name
     where id = v_ev and v_name <> '' and name is distinct from v_name
       and not exists (select 1 from public.missions x where x.id <> v_ev and x.name = v_name and x.regional_id is not distinct from missions.regional_id);
    get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    v_reg := public.ev_wop_ev_id('regional', v_parent);
    if v_reg is not null then
      update public.missions set regional_id = v_reg where id = v_ev and regional_id is distinct from v_reg;
      get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    end if;
  end if;
  return v_n > 0;
end $$;

-- ---------- usuário ----------
create or replace function public.ev_wop_apply_user(p_ev jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ext text := btrim(coalesce(p_ev->>'external_user_id', ''));
  v_email text := lower(btrim(coalesce(p_ev->>'email', '')));
  u public.users; n int := 0; v_nivel text := p_ev->>'nivel'; v_area text; v_func text;
  v_reg uuid; v_mis uuid; v_ok boolean; v_cur int; v_new int;
  v_role text; v_r uuid; v_m uuid; v_cnt int; v_off boolean;
begin
  if v_ext = '' and v_email = '' then
    perform public.ev_log('warn', 'wop_usuario_sem_id', null); return jsonb_build_object('matched', null, 'changed', false);
  end if;
  if v_ext <> '' then
    select count(*) into n from public.users where id::text = v_ext;
    if n = 1 then select * into u from public.users where id::text = v_ext; end if;
  end if;
  if n = 0 and v_email <> '' then
    select count(*) into n from public.users where lower(email) = v_email;
    if n = 1 then select * into u from public.users where lower(email) = v_email; end if;
  end if;
  if n > 1 then
    perform public.ev_log('warn', 'wop_usuario_ambiguo', coalesce(nullif(v_ext, ''), p_ev->>'wop_user_id'));
    return jsonb_build_object('matched', null, 'changed', false);
  end if;
  if u.id is null then
    perform public.ev_log('info', 'wop_usuario_sem_perfil_no_evansh', p_ev->>'wop_user_id');
    return jsonb_build_object('matched', null, 'changed', false);
  end if;
  if u.role = 'admin' then
    perform public.ev_log('info', 'wop_admin_local_ignorado', u.id::text);
    return jsonb_build_object('matched', u.id, 'changed', false);
  end if;

  v_off := p_ev->>'op' = 'deactivate' or coalesce(p_ev->>'ativo', 'true') = 'false';
  if v_off then
    update public.users set role = 'user', regional_id = null, mission_id = null, area = null, updated_at = now()
     where id = u.id and (role, regional_id, mission_id, area) is distinct from ('user', null, null, null);
    get diagnostics v_cnt = row_count;
    return jsonb_build_object('matched', u.id, 'changed', v_cnt > 0);
  end if;

  if v_nivel is null or v_nivel not in ('regional_coordinator', 'mission_coordinator', 'sector_coordinator', 'user') then
    perform public.ev_log('warn', 'wop_nivel_invalido', u.id::text, v_nivel);
    return jsonb_build_object('matched', u.id, 'changed', false);
  end if;
  v_area := public.ev_norm_area(p_ev->>'area');

  if nullif(p_ev->>'funcao', '') is not null then
    select f.nome into v_func from public.evansh_wop_funcao_map m join public.evansh_funcoes f on f.ordem = m.ordem where m.slug = p_ev->>'funcao';
    if v_func is null then perform public.ev_log('warn', 'wop_funcao_sem_par', u.id::text, left(p_ev->>'funcao', 60)); end if;
  end if;
  v_func := coalesce(v_func, u.funcao);   -- função é só rótulo: nunca apaga

  v_reg := public.ev_wop_ev_id('regional', public.ev_uuid(p_ev->>'regional_id'));
  v_mis := public.ev_wop_ev_id('mission', public.ev_uuid(p_ev->>'mission_id'));
  v_ok := case v_nivel
            when 'regional_coordinator' then v_reg is not null
            when 'mission_coordinator'  then v_mis is not null
            when 'sector_coordinator'   then v_mis is not null   -- sem setor no EvanSh: escopo de missão
            else true end;
  v_cur := public.ev_role_level(u.role);
  v_new := public.ev_role_level(v_nivel);
  v_role := u.role; v_r := u.regional_id; v_m := u.mission_id;

  if v_ok then
    v_role := v_nivel;
    if v_nivel = 'regional_coordinator' then
      v_r := v_reg; v_m := null;
    elsif v_nivel in ('mission_coordinator', 'sector_coordinator') then
      v_m := v_mis; v_r := coalesce((select regional_id from public.missions where id = v_mis), v_reg);
    else
      v_m := coalesce(v_mis, u.mission_id);
      v_r := coalesce((select regional_id from public.missions where id = v_m), v_reg, u.regional_id);
    end if;
  elsif v_new < v_cur then
    v_role := 'user';
    perform public.ev_log('warn', 'wop_queda_sem_escopo_mapeado', u.id::text, v_nivel);
  else
    perform public.ev_log('warn', 'wop_escopo_nao_mapeado_sem_alteracao', u.id::text, v_nivel);
  end if;

  update public.users set role = v_role, regional_id = v_r, mission_id = v_m, area = v_area, funcao = v_func, updated_at = now()
   where id = u.id and (role, regional_id, mission_id, area, funcao) is distinct from (v_role, v_r, v_m, v_area, v_func);
  get diagnostics v_cnt = row_count;
  return jsonb_build_object('matched', u.id, 'changed', v_cnt > 0);
end $$;

-- ---------- eventos ----------
create or replace function public.ev_wop_apply_events(p_events jsonb, p_next_cursor bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e jsonb; v_cat int := 0; v_usr int := 0; v_err int := 0; v_ev jsonb := coalesce(p_events, '[]'::jsonb); r jsonb;
begin
  if jsonb_typeof(v_ev) <> 'array' then raise exception 'events deve ser array' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(v_ev)
            where value->>'type' = 'catalog' and value->>'op' = 'upsert'
            order by case value->>'entity' when 'regional' then 1 when 'mission' then 2 else 3 end, (value->>'seq')::bigint loop
    begin
      if public.ev_wop_apply_catalog(e) then v_cat := v_cat + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_catalogo', e->>'id', sqlerrm); end;
  end loop;
  for e in select value from jsonb_array_elements(v_ev)
            where value->>'type' = 'catalog' and value->>'op' = 'deactivate' order by (value->>'seq')::bigint loop
    begin
      if public.ev_wop_apply_catalog(e) then v_cat := v_cat + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_catalogo', e->>'id', sqlerrm); end;
  end loop;
  for e in select value from jsonb_array_elements(v_ev) where value->>'type' = 'user' order by (value->>'seq')::bigint loop
    begin
      r := public.ev_wop_apply_user(e);
      if (r->>'changed')::boolean then v_usr := v_usr + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_usuario', e->>'wop_user_id', sqlerrm); end;
  end loop;
  if v_err = 0 and p_next_cursor is not null then
    update public.evansh_sync_state set wop_cursor = greatest(wop_cursor, p_next_cursor) where id = 1;
  end if;
  return jsonb_build_object('catalog_changed', v_cat, 'users_changed', v_usr, 'errors', v_err);
end $$;

-- ---------- snapshot completo ----------
create or replace function public.ev_wop_apply_snapshot(p_snap jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  it jsonb; v_cat int := 0; v_usr int := 0; v_err int := 0; v_off int := 0; v_cnt int; v_absent int;
  a_reg uuid[] := '{}'; a_mis uuid[] := '{}'; a_usr uuid[] := '{}'; r jsonb;
  c jsonb := p_snap->'catalog'; v_users jsonb := coalesce(p_snap->'users', '[]'::jsonb);
begin
  if p_snap is null or c is null or p_snap->'cursor' is null then raise exception 'snapshot invalido' using errcode = '22023'; end if;
  if jsonb_array_length(coalesce(c->'regionals', '[]'::jsonb)) = 0 and jsonb_array_length(coalesce(c->'missions', '[]'::jsonb)) = 0
     and exists (select 1 from public.evansh_wop_entity_map where active) then
    perform public.ev_log('error', 'wop_snapshot_catalogo_vazio_recusado', null);
    raise exception 'snapshot_catalogo_vazio_recusado' using errcode = '22023';
  end if;

  for it in select value from jsonb_array_elements(coalesce(c->'regionals', '[]'::jsonb)) loop
    begin
      a_reg := a_reg || public.ev_uuid(it->>'id');
      if public.ev_wop_apply_catalog(it || jsonb_build_object('op', 'upsert', 'entity', 'regional')) then v_cat := v_cat + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_catalogo', it->>'id', sqlerrm); end;
  end loop;
  for it in select value from jsonb_array_elements(coalesce(c->'missions', '[]'::jsonb)) loop
    begin
      a_mis := a_mis || public.ev_uuid(it->>'id');
      if public.ev_wop_apply_catalog(it || jsonb_build_object('op', 'upsert', 'entity', 'mission')) then v_cat := v_cat + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_catalogo', it->>'id', sqlerrm); end;
  end loop;
  -- entidades que o Wop não tem mais: só marcadas inativas no mapa (nada é apagado no EvanSh)
  a_reg := array_remove(a_reg, null::uuid); a_mis := array_remove(a_mis, null::uuid);
  update public.evansh_wop_entity_map set active = false, updated_at = now() where entity_type = 'regional' and active and not (wop_id = any(a_reg));
  get diagnostics v_cnt = row_count; v_off := v_off + v_cnt;
  update public.evansh_wop_entity_map set active = false, updated_at = now() where entity_type = 'mission' and active and not (wop_id = any(a_mis));
  get diagnostics v_cnt = row_count; v_off := v_off + v_cnt;

  for it in select value from jsonb_array_elements(v_users) loop
    begin
      r := public.ev_wop_apply_user(it || jsonb_build_object('op', case when coalesce(it->>'ativo', 'true') = 'false' then 'deactivate' else 'upsert' end));
      if (r->>'matched') is not null then a_usr := a_usr || (r->>'matched')::uuid; end if;
      if (r->>'changed')::boolean then v_usr := v_usr + 1; end if;
    exception when others then v_err := v_err + 1; perform public.ev_log('error', 'wop_erro_usuario', it->>'wop_user_id', sqlerrm); end;
  end loop;
  -- NÃO desativa quem está ausente do snapshot (o Wop só conhece quem já entrou nele). Só informa quantos são.
  select count(*) into v_absent from public.users where role <> 'admin' and not (id = any(a_usr));
  if v_err = 0 then
    update public.evansh_sync_state set wop_cursor = (p_snap->>'cursor')::bigint, wop_has_snapshot = true where id = 1;
  end if;
  return jsonb_build_object('catalog_changed', v_cat, 'users_changed', v_usr, 'entities_deactivated', v_off,
                            'users_absent_in_wop', v_absent, 'errors', v_err);
end $$;

-- ---------- simulação: aplica o snapshot e desfaz tudo ----------
create or replace function public.ev_wop_dry_run(p_snap jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ub jsonb; v_ua jsonb; v_res jsonb; v_out jsonb; v_cmp jsonb; v_dem jsonb; v_unm jsonb;
begin
  begin
    select coalesce(jsonb_object_agg(id::text, jsonb_build_array(role, regional_id, mission_id, area, funcao)), '{}'::jsonb) into v_ub from public.users;
    v_res := public.ev_wop_apply_snapshot(p_snap);
    select coalesce(jsonb_object_agg(id::text, jsonb_build_array(role, regional_id, mission_id, area, funcao)), '{}'::jsonb) into v_ua from public.users;
    select jsonb_build_object(
             'changed',  count(*) filter (where b.v is distinct from a.v),
             'demoted',  count(*) filter (where public.ev_role_level(b.v->>0) > public.ev_role_level(a.v->>0)),
             'promoted', count(*) filter (where public.ev_role_level(b.v->>0) < public.ev_role_level(a.v->>0)),
             'scope_only', count(*) filter (where b.v is distinct from a.v and (b.v->>0) is not distinct from (a.v->>0)))
      into v_cmp from jsonb_each(v_ub) b(k, v) join jsonb_each(v_ua) a(k, v) on a.k = b.k;
    select coalesce(jsonb_agg(jsonb_build_object('user_id', k, 'de', bv->>0, 'para', av->>0)), '[]'::jsonb) into v_dem
      from (select b.k, b.v as bv, a.v as av from jsonb_each(v_ub) b(k, v) join jsonb_each(v_ua) a(k, v) on a.k = b.k
             where public.ev_role_level(b.v->>0) > public.ev_role_level(a.v->>0) order by b.k limit 30) q;
    select jsonb_build_object(
             'regional', count(*) filter (where entity_type = 'regional' and active and ev_id is null),
             'mission',  count(*) filter (where entity_type = 'mission'  and active and ev_id is null),
             'mapeadas', count(*) filter (where active and ev_id is not null))
      into v_unm from public.evansh_wop_entity_map;
    v_out := jsonb_build_object('dry_run', true, 'applied', v_res, 'users', v_cmp, 'demoted_sample', v_dem, 'catalog_unmapped', v_unm);
    raise exception using errcode = 'EV001', message = v_out::text;
  exception when sqlstate 'EV001' then
    v_out := sqlerrm::jsonb;
  end;
  perform public.ev_log('info', 'wop_dry_run', null, left(v_out::text, 190));
  return v_out;
end $$;

-- ---------- controle de execução ----------
create or replace function public.ev_sync_claim(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.evansh_sync_state;
begin
  delete from public.evansh_sync_log where at < now() - interval '30 days';
  select * into s from public.evansh_sync_state where id = 1 for update;
  if s.running_since is not null and s.running_since > now() - interval '5 minutes' then
    return jsonb_build_object('run', false, 'reason', 'running');
  end if;
  if not coalesce(p_force, false) and s.last_sync_at is not null and s.last_sync_at > now() - interval '60 seconds' then
    return jsonb_build_object('run', false, 'reason', 'recent');
  end if;
  update public.evansh_sync_state set running_since = now() where id = 1;
  return jsonb_build_object('run', true, 'cursor', s.wop_cursor, 'has_snapshot', s.wop_has_snapshot);
end $$;

create or replace function public.ev_sync_finish(p_status text, p_error text, p_mode text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.evansh_sync_state
     set running_since = null, last_sync_at = now(), last_status = p_status, last_error = left(p_error, 160), last_mode = p_mode,
         last_ok_at = case when p_status = 'ok' then now() else last_ok_at end
   where id = 1
$$;

-- status para a tela do admin do EvanSh (sem e-mails)
create or replace function public.ev_sync_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not coalesce(public.ev_is_admin(), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'state', (select to_jsonb(s) - 'id' from public.evansh_sync_state s where id = 1),
    'entidades', jsonb_build_object(
      'vinculadas', (select count(*) from public.evansh_wop_entity_map where active and ev_id is not null),
      'sem_vinculo', (select count(*) from public.evansh_wop_entity_map where active and ev_id is null)),
    'log', coalesce((select jsonb_agg(to_jsonb(l) - 'id' order by l.at desc)
                       from (select at, level, kind, ref, detail from public.evansh_sync_log order by at desc limit 15) l), '[]'::jsonb));
end $$;

-- ---------- permissões ----------
revoke all on function
  public.ev_log(text, text, text, text), public.ev_wop_ev_id(text, uuid), public.ev_wop_apply_catalog(jsonb), public.ev_wop_apply_user(jsonb),
  public.ev_wop_apply_events(jsonb, bigint), public.ev_wop_apply_snapshot(jsonb), public.ev_wop_dry_run(jsonb),
  public.ev_sync_claim(boolean), public.ev_sync_finish(text, text, text), public.ev_sync_status()
  from public, anon, authenticated;
grant execute on function
  public.ev_log(text, text, text, text), public.ev_wop_ev_id(text, uuid), public.ev_wop_apply_catalog(jsonb), public.ev_wop_apply_user(jsonb),
  public.ev_wop_apply_events(jsonb, bigint), public.ev_wop_apply_snapshot(jsonb), public.ev_wop_dry_run(jsonb),
  public.ev_sync_claim(boolean), public.ev_sync_finish(text, text, text), public.ev_sync_status()
  to service_role;
grant execute on function public.ev_sync_status() to authenticated;

commit;
