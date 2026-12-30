-- Family workspace + offline-first sync schema (local migration draft).
-- Nothing in this file is applied to the hosted project until the owner approves `supabase db push`.
--
-- Design summary:
--   * one family workspace per user (workspace_members.user_id is unique);
--   * every item carries workspace_id, updated_by, updated_at, server-incremented version,
--     device_id and a soft-delete tombstone (deleted_at);
--   * RLS isolates workspaces through the security-definer helpers below;
--   * workspace/file management writes go through security-definer RPCs instead of direct
--     table writes, so members cannot promote themselves to owner.

-- ---------------------------------------------------------------------------
-- Tables: workspace, membership, invites
-- ---------------------------------------------------------------------------

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz,
  primary key (workspace_id, user_id),
  unique (user_id)
);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  code text not null unique,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_invites_workspace
  on public.workspace_invites (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Tables: synced records
-- ---------------------------------------------------------------------------

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  date date not null,
  title text not null check (char_length(btrim(title)) > 0),
  all_day boolean not null default true,
  start_time text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text check (end_time is null or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  notes text not null default '',
  color text not null default 'blue' check (color in ('blue', 'sage', 'clay', 'sand')),
  -- null = no reminder; 0 = at start; > 0 = minutes before the start.
  -- All-day events use 09:00 local time as their reminder anchor.
  reminder_offset_minutes integer check (
    reminder_offset_minutes is null
    or reminder_offset_minutes between 0 and 10080
  ),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz
);

create index if not exists idx_events_workspace_updated
  on public.events (workspace_id, updated_at);
create index if not exists idx_events_workspace_date
  on public.events (workspace_id, date);

create table if not exists public.day_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  date date not null,
  content text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz,
  unique (workspace_id, date)
);

create index if not exists idx_day_notes_workspace_updated
  on public.day_notes (workspace_id, updated_at);

create table if not exists public.week_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  week_key text not null,
  content text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz,
  unique (workspace_id, week_key)
);

create index if not exists idx_week_notes_workspace_updated
  on public.week_notes (workspace_id, updated_at);

create table if not exists public.pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null default '',
  content text not null default '',
  template text not null default 'grid' check (template in ('grid', 'lined', 'blank')),
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz
);

create index if not exists idx_pages_workspace_updated
  on public.pages (workspace_id, updated_at);

create table if not exists public.workspace_settings (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  value text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz,
  primary key (workspace_id, key)
);

create index if not exists idx_workspace_settings_workspace_updated
  on public.workspace_settings (workspace_id, updated_at);

create table if not exists public.workspace_holidays (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  dataset jsonb not null check (jsonb_typeof(dataset) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default '',
  version bigint not null default 1,
  device_id text not null default '',
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer; empty search_path; explicit grants)
-- ---------------------------------------------------------------------------

create or replace function public.user_display_name(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(u.email, '@', 1), ''),
    '用户'
  )
  from auth.users u
  where u.id = p_user_id;
$$;

revoke all on function public.user_display_name(uuid) from public, anon, authenticated;

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;

create or replace function public.is_workspace_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and w.owner_id = (select auth.uid())
  );
$$;

revoke all on function public.is_workspace_owner(uuid) from public, anon;
grant execute on function public.is_workspace_owner(uuid) to authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_updated_at() from public, anon;
grant execute on function public.touch_updated_at() to authenticated;

drop trigger if exists trg_workspaces_updated_at on public.workspaces;
create trigger trg_workspaces_updated_at
  before update on public.workspaces
  for each row execute function public.touch_updated_at();

-- Generic audit trigger for all synced record tables. The server owns updated_at,
-- updated_by, version and creation metadata; clients cannot spoof them.
create or replace function public.sync_row_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();
    new.updated_by := v_uid;
    new.updated_by_name := coalesce(public.user_display_name(v_uid), '');
    new.version := 1;
  elsif tg_op = 'UPDATE' then
    new.workspace_id := old.workspace_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
    new.updated_by := v_uid;
    new.updated_by_name := coalesce(public.user_display_name(v_uid), '');
    new.version := old.version + 1;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_row_audit() from public, anon;
grant execute on function public.sync_row_audit() to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs: workspace lifecycle, invites, members
-- ---------------------------------------------------------------------------

create or replace function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_workspace_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'invalid_workspace_name';
  end if;
  if exists (select 1 from public.workspace_members m where m.user_id = v_uid) then
    raise exception 'already_in_workspace';
  end if;

  insert into public.workspaces (name, owner_id)
  values (v_name, v_uid)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role, display_name)
  values (
    v_workspace_id,
    v_uid,
    'owner',
    coalesce(public.user_display_name(v_uid), '')
  );

  return v_workspace_id;
end;
$$;

revoke all on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

create or replace function public.create_workspace_invite(p_workspace_id uuid)
returns table (invite_id uuid, invite_code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_code text;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'not_workspace_owner';
  end if;

  -- Only one active invite per workspace: generating a new code revokes the old unused one.
  update public.workspace_invites wi
     set revoked_at = now()
   where wi.workspace_id = p_workspace_id
     and wi.used_at is null
     and wi.revoked_at is null;

  v_code := upper(encode(extensions.gen_random_bytes(8), 'hex'));
  v_expires := now() + interval '24 hours';

  insert into public.workspace_invites (workspace_id, code, created_by, expires_at)
  values (p_workspace_id, v_code, v_uid, v_expires)
  returning workspace_invites.id, workspace_invites.code, workspace_invites.expires_at
  into v_id, v_code, v_expires;

  return query select v_id, v_code, v_expires;
end;
$$;

revoke all on function public.create_workspace_invite(uuid) from public, anon;
grant execute on function public.create_workspace_invite(uuid) to authenticated;

create or replace function public.revoke_workspace_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  update public.workspace_invites wi
     set revoked_at = now()
   where wi.id = p_invite_id
     and wi.used_at is null
     and wi.revoked_at is null
     and public.is_workspace_owner(wi.workspace_id);

  if not found then
    raise exception 'invite_not_found';
  end if;
end;
$$;

revoke all on function public.revoke_workspace_invite(uuid) from public, anon;
grant execute on function public.revoke_workspace_invite(uuid) to authenticated;

create or replace function public.redeem_workspace_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  v_invite record;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if char_length(v_code) <> 16 then
    raise exception 'invalid_invite_code';
  end if;
  if exists (select 1 from public.workspace_members m where m.user_id = v_uid) then
    raise exception 'already_in_workspace';
  end if;

  select wi.*
    into v_invite
    from public.workspace_invites wi
   where wi.code = v_code
     for update;

  if not found then
    raise exception 'invalid_invite_code';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_already_used';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_revoked';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, display_name)
  values (
    v_invite.workspace_id,
    v_uid,
    'member',
    coalesce(public.user_display_name(v_uid), '')
  );

  update public.workspace_invites wi
     set used_at = now(),
         used_by = v_uid
   where wi.id = v_invite.id;

  update public.workspaces w
     set updated_at = now()
   where w.id = v_invite.workspace_id;

  return v_invite.workspace_id;
end;
$$;

revoke all on function public.redeem_workspace_invite(text) from public, anon;
grant execute on function public.redeem_workspace_invite(text) to authenticated;

create or replace function public.transfer_workspace_owner(
  p_workspace_id uuid,
  p_new_owner uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'not_workspace_owner';
  end if;
  if p_new_owner = v_uid then
    return;
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = p_new_owner
  ) then
    raise exception 'new_owner_not_member';
  end if;

  update public.workspace_members m
     set role = 'member'
   where m.workspace_id = p_workspace_id
     and m.user_id = v_uid;

  update public.workspace_members m
     set role = 'owner'
   where m.workspace_id = p_workspace_id
     and m.user_id = p_new_owner;

  update public.workspaces w
     set owner_id = p_new_owner,
         updated_at = now()
   where w.id = p_workspace_id
     and w.owner_id = v_uid;
end;
$$;

revoke all on function public.transfer_workspace_owner(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_owner(uuid, uuid) to authenticated;

create or replace function public.remove_workspace_member(
  p_workspace_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if v_uid <> p_user_id and not public.is_workspace_owner(p_workspace_id) then
    raise exception 'not_allowed';
  end if;

  select m.role
    into v_role
    from public.workspace_members m
   where m.workspace_id = p_workspace_id
     and m.user_id = p_user_id;

  if not found then
    raise exception 'member_not_found';
  end if;
  if v_role = 'owner' then
    raise exception 'owner_must_transfer_first';
  end if;

  -- Records created by the removed member stay in the workspace; created_by/updated_by
  -- keep the historical UUID while updated_by_name keeps their last display name.
  delete from public.workspace_members m
   where m.workspace_id = p_workspace_id
     and m.user_id = p_user_id;
end;
$$;

revoke all on function public.remove_workspace_member(uuid, uuid) from public, anon;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;

create or replace function public.touch_workspace_member(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  update public.workspace_members m
     set last_seen_at = now()
   where m.workspace_id = p_workspace_id
     and m.user_id = v_uid;
end;
$$;

revoke all on function public.touch_workspace_member(uuid) from public, anon;
grant execute on function public.touch_workspace_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.workspaces enable row level security;
revoke all on table public.workspaces from anon, authenticated;
grant select on table public.workspaces to authenticated;
grant update (name) on table public.workspaces to authenticated;

drop policy if exists workspaces_select_members on public.workspaces;
create policy workspaces_select_members
  on public.workspaces for select
  to authenticated
  using (public.is_workspace_member(id));

drop policy if exists workspaces_update_owner on public.workspaces;
create policy workspaces_update_owner
  on public.workspaces for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

alter table public.workspace_members enable row level security;
revoke all on table public.workspace_members from anon, authenticated;
grant select on table public.workspace_members to authenticated;

drop policy if exists workspace_members_select_family on public.workspace_members;
create policy workspace_members_select_family
  on public.workspace_members for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

alter table public.workspace_invites enable row level security;
revoke all on table public.workspace_invites from anon, authenticated;
grant select on table public.workspace_invites to authenticated;

drop policy if exists workspace_invites_select_owner on public.workspace_invites;
create policy workspace_invites_select_owner
  on public.workspace_invites for select
  to authenticated
  using (public.is_workspace_owner(workspace_id));

-- Synced record tables: members can select / insert / soft-update rows in their workspace.
-- Hard deletes are not granted to authenticated users; tombstones are cleared via deleted_at.
do $$
declare
  t text;
begin
  foreach t in array array[
    'events', 'day_notes', 'week_notes', 'pages',
    'workspace_settings', 'workspace_holidays'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);

    execute format('drop policy if exists %I on public.%I', 'sync_select_members', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))',
      'sync_select_members', t
    );

    execute format('drop policy if exists %I on public.%I', 'sync_insert_members', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_workspace_member(workspace_id))',
      'sync_insert_members', t
    );

    execute format('drop policy if exists %I on public.%I', 'sync_update_members', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))',
      'sync_update_members', t
    );

    execute format('drop trigger if exists %I on public.%I', 'trg_sync_row_audit', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.sync_row_audit()',
      'trg_sync_row_audit', t
    );
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Realtime publication (foreground push; RLS still applies)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'events', 'day_notes', 'week_notes', 'pages',
    'workspace_settings', 'workspace_holidays'
  ] loop
    if exists (
      select 1 from pg_publication p
      where p.pubname = 'supabase_realtime' and not p.puballtables
    ) and not exists (
      select 1 from pg_publication_tables pt
      where pt.pubname = 'supabase_realtime'
        and pt.schemaname = 'public'
        and pt.tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
