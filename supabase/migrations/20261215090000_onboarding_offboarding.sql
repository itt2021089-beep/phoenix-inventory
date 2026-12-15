-- Onboarding / offboarding (Sahan, 15/12/2026): the paper "User Onboarding / Offboarding Request
-- Form" becomes part of the app. The person and equipment parts of it already existed; this adds
--   access_types      the systems someone can be given access to (Email, CRM, VoIP, ...)
--   employee_access   who has, or had, which access, with the address / username / extension
--   user_forms        one numbered form (UOF-0001) per onboarding or offboarding: who asked, who
--                     approved, and the notes
-- and the actions: onboard_employee, grant_access / revoke_access / set_access_details, and
-- offboard_employee, which returns everything, revokes access and marks the person left in ONE
-- transaction.
--
-- Passwords are never stored here: viewers can read every one of these tables.
-- Access rows are never deleted. Revoking sets revoked_on; giving it again is a new row.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.access_types (
  id         smallint generated always as identity primary key,
  name       text    not null unique check (btrim(name) <> ''),
  is_active  boolean not null default true
);

insert into public.access_types (name) values
  ('Email'), ('CRM (uTip)'), ('VoIP (Square Talk)'), ('VoIP (Coperato)'), ('Other');

create sequence public.user_form_no_seq;

create table public.user_forms (
  id            bigint generated always as identity primary key,
  form_no       text not null unique
                default 'UOF-' || lpad(nextval('public.user_form_no_seq')::text, 4, '0'),
  form_type     text not null check (form_type in ('onboarding', 'offboarding')),
  employee_id   uuid not null references public.employees (id),
  -- The start date (onboarding) or the last working day (offboarding).
  form_date     date not null default (now() at time zone 'Asia/Colombo')::date,
  -- Names, not links: the boss asks for and approves things but is not in employees.
  requested_by  text,
  requested_on  date,
  approved_by   text,
  approved_on   date,
  it_notes      text,
  notes         text,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now()
);
create index user_forms_employee on public.user_forms (employee_id);
create trigger user_forms_updated before update on public.user_forms
  for each row execute function public.set_updated_at();

create table public.employee_access (
  id              bigint generated always as identity primary key,
  employee_id     uuid     not null references public.employees (id),
  access_type_id  smallint not null references public.access_types (id),
  details         text,                       -- address, username or extension. Never a password.
  granted_on      date,                       -- null = not known (they had it before this table)
  revoked_on      date,                       -- null = still active
  grant_form_id   bigint references public.user_forms (id),
  revoke_form_id  bigint references public.user_forms (id),
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  check (revoked_on >= granted_on)
);
-- One live row per person and system.
create unique index employee_access_live on public.employee_access (employee_id, access_type_id)
  where revoked_on is null;
create index employee_access_employee on public.employee_access (employee_id);
create trigger employee_access_updated before update on public.employee_access
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Grants, RLS and audit
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['access_types', 'user_forms', 'employee_access'] loop
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_viewer_or_admin())', t || '_read', t);
    execute format('create trigger %I after insert or update or delete on public.%I '
                   'for each row execute function public.write_audit_log()', t || '_audit', t);
  end loop;
end;
$$;

-- Settings edits the list of systems, like the other short lists (no delete).
grant insert, update on table public.access_types to authenticated;
create policy access_types_admin_insert on public.access_types for insert to authenticated
  with check (public.is_admin());
create policy access_types_admin_update on public.access_types for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- The notes and approval are often filled in after the form is made. Its number, person, type
-- and date are fixed: only these columns are granted. employee_access has no direct writes.
grant update (requested_by, requested_on, approved_by, approved_on, it_notes, notes)
  on table public.user_forms to authenticated;
create policy user_forms_admin_update on public.user_forms for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on sequence public.user_form_no_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers (no grants)
-- ---------------------------------------------------------------------------
create or replace function public._make_user_form(
  p_type text, p_employee_id uuid, p_date date, p_form jsonb)
returns public.user_forms
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.user_forms;
begin
  insert into public.user_forms (form_type, employee_id, form_date, requested_by, requested_on,
                                 approved_by, approved_on, it_notes, notes)
  values (p_type, p_employee_id, p_date,
          nullif(btrim(p_form ->> 'requested_by'), ''), nullif(p_form ->> 'requested_on', '')::date,
          nullif(btrim(p_form ->> 'approved_by'), ''),  nullif(p_form ->> 'approved_on', '')::date,
          nullif(btrim(p_form ->> 'it_notes'), ''),     nullif(btrim(p_form ->> 'notes'), ''))
  returning * into f;
  return f;
end;
$$;

create or replace function public._grant_access(
  p_employee_id uuid, p_access_type_id smallint, p_details text, p_date date, p_form_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  person public.employees;
  system text;
begin
  select * into person from public.employees where id = p_employee_id for update;
  if not found then raise exception 'Unknown person'; end if;
  if person.status = 'left' then
    raise exception '% has left, so they cannot be given access', person.full_name;
  end if;
  select name into system from public.access_types where id = p_access_type_id and is_active;
  if not found then raise exception 'Unknown access type'; end if;
  if exists (select 1 from public.employee_access
             where employee_id = p_employee_id and access_type_id = p_access_type_id
               and revoked_on is null) then
    raise exception '% already has %', person.full_name, system;
  end if;
  insert into public.employee_access (employee_id, access_type_id, details, granted_on, grant_form_id)
  values (p_employee_id, p_access_type_id, nullif(btrim(p_details), ''), p_date, p_form_id);
end;
$$;

revoke all on function public._make_user_form(text, uuid, date, jsonb),
  public._grant_access(uuid, smallint, text, date, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- onboard_employee: the person, their access and (optionally) the form, in one go.
--   p_person {full_name, nid, department_id, designation, contact_no, joined_on, notes}
--   p_access [{access_type_id, details}]
--   p_form   {requested_by, requested_on, approved_by, approved_on, it_notes, notes}, or null
--            for no form
-- Returns {employee_id, form_no}.
-- ---------------------------------------------------------------------------
create or replace function public.onboard_employee(
  p_person jsonb, p_access jsonb default '[]', p_form jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = public
set timezone = 'Asia/Colombo'
as $$
declare
  emp_id uuid;
  joined date := nullif(p_person ->> 'joined_on', '')::date;
  f      public.user_forms;
  item   jsonb;
begin
  perform public._require_admin();
  if nullif(btrim(p_person ->> 'full_name'), '') is null then
    raise exception 'Enter their full name';
  end if;

  insert into public.employees (full_name, nid, department_id, designation, contact_no, joined_on, notes)
  values (btrim(p_person ->> 'full_name'), p_person ->> 'nid',
          nullif(p_person ->> 'department_id', '')::smallint,
          nullif(btrim(p_person ->> 'designation'), ''), nullif(btrim(p_person ->> 'contact_no'), ''),
          joined, nullif(btrim(p_person ->> 'notes'), ''))
  returning id into emp_id;

  if jsonb_typeof(p_form) = 'object' then
    f := public._make_user_form('onboarding', emp_id, coalesce(joined, current_date), p_form);
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_access, '[]')) loop
    perform public._grant_access(emp_id, (item ->> 'access_type_id')::smallint, item ->> 'details',
                                 coalesce(joined, current_date), f.id);
  end loop;

  return jsonb_build_object('employee_id', emp_id, 'form_no', f.form_no);
end;
$$;

-- ---------------------------------------------------------------------------
-- grant_access: one or many at once (the quick table for people who already had access).
--   p_rows [{employee_id, access_type_id, details, granted_on?}]   no granted_on = not known
-- ---------------------------------------------------------------------------
create or replace function public.grant_access(p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
begin
  perform public._require_admin();
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Pick at least one access to grant';
  end if;
  for item in select * from jsonb_array_elements(p_rows) loop
    perform public._grant_access((item ->> 'employee_id')::uuid, (item ->> 'access_type_id')::smallint,
                                 item ->> 'details', nullif(item ->> 'granted_on', '')::date, null);
  end loop;
end;
$$;

create or replace function public.revoke_access(p_access_id bigint, p_date date default null)
returns void
language plpgsql
security definer
set search_path = public
set timezone = 'Asia/Colombo'
as $$
declare
  a public.employee_access;
  d date := coalesce(p_date, current_date);
begin
  perform public._require_admin();
  select * into a from public.employee_access where id = p_access_id for update;
  if not found then raise exception 'Unknown access'; end if;
  if a.revoked_on is not null then raise exception 'That access is already revoked'; end if;
  if d > current_date then raise exception 'The date cannot be in the future'; end if;
  -- Access dated ahead (a joiner added before their first day) closes on the day it began.
  update public.employee_access set revoked_on = greatest(d, a.granted_on) where id = a.id;
end;
$$;

-- Fixes a typed address, username or extension. The audit log keeps the old one.
create or replace function public.set_access_details(p_access_id bigint, p_details text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_admin();
  update public.employee_access set details = nullif(btrim(p_details), '')
  where id = p_access_id and revoked_on is null;
  if not found then raise exception 'That access is not active'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- offboard_employee: everything back, access revoked, marked Left, and the form, in ONE
-- transaction. If anything is refused, nothing changes.
--   p_items       as return_assets takes them; must cover everything the person holds (the
--                 employees_left_guard trigger refuses otherwise and names the tags)
--   p_access_ids  the live access to revoke. Any left out stays active, and Home warns about it.
--   p_return      {condition, data_backed_up, remarks, make_form}: the handover form part
--   p_form        {requested_by, ...} as for onboard_employee
-- Returns {form_no, handover_form_no}.
-- ---------------------------------------------------------------------------
create or replace function public.offboard_employee(
  p_employee_id uuid,
  p_last_day    date default null,
  p_items       jsonb default '[]',
  p_access_ids  bigint[] default '{}',
  p_return      jsonb default '{}',
  p_form        jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path = public
set timezone = 'Asia/Colombo'
as $$
declare
  person  public.employees;
  d       date := coalesce(p_last_day, current_date);
  f       public.user_forms;
  ho_no   text;
  ids     bigint[] := coalesce(p_access_ids, '{}');
begin
  perform public._require_admin();
  select * into person from public.employees where id = p_employee_id for update;
  if not found then raise exception 'Unknown person'; end if;
  if person.status = 'left' then raise exception '% has already left', person.full_name; end if;
  if d > current_date then
    raise exception 'The last working day cannot be in the future. Do this on the day they leave';
  end if;
  if d < person.joined_on then
    raise exception 'The last working day is before they joined (%)', to_char(person.joined_on, 'DD/MM/YYYY');
  end if;

  if jsonb_array_length(coalesce(p_items, '[]')) > 0 then
    if exists (select 1 from jsonb_array_elements(p_items) i
               join public.assets a on a.id = (i ->> 'asset_id')::uuid
               where a.assigned_employee_id is distinct from p_employee_id) then
      raise exception 'One of those items is not with %', person.full_name;
    end if;
    ho_no := public.return_assets(p_items, p_return ->> 'condition', p_return ->> 'data_backed_up',
                                  p_return ->> 'remarks',
                                  coalesce((p_return ->> 'make_form')::boolean, true), d);
  end if;

  if exists (select 1 from unnest(ids) x
             where not exists (select 1 from public.employee_access a
                               where a.id = x and a.employee_id = p_employee_id and a.revoked_on is null)) then
    raise exception 'One of those is not an active access of %', person.full_name;
  end if;

  f := public._make_user_form('offboarding', p_employee_id, d, coalesce(p_form, '{}'));
  -- Access granted after the last day (a late entry) is closed on the day it was granted.
  update public.employee_access
  set revoked_on = greatest(d, granted_on), revoke_form_id = f.id
  where id = any (ids);

  update public.employees set status = 'left', left_on = d where id = p_employee_id;

  return jsonb_build_object('form_no', f.form_no, 'handover_form_no', ho_no);
end;
$$;

revoke all on function
  public.onboard_employee(jsonb, jsonb, jsonb), public.grant_access(jsonb),
  public.revoke_access(bigint, date), public.set_access_details(bigint, text),
  public.offboard_employee(uuid, date, jsonb, bigint[], jsonb, jsonb) from public, anon;
grant execute on function
  public.onboard_employee(jsonb, jsonb, jsonb), public.grant_access(jsonb),
  public.revoke_access(bigint, date), public.set_access_details(bigint, text),
  public.offboard_employee(uuid, date, jsonb, bigint[], jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Home warning: someone who has left but still has a live login.
-- ---------------------------------------------------------------------------
create view public.v_access_after_leaving with (security_invoker = true) as
select e.id as employee_id, e.full_name, e.left_on,
       string_agg(t.name, ', ' order by t.name) as systems
from public.employees e
join public.employee_access a on a.employee_id = e.id and a.revoked_on is null
join public.access_types t on t.id = a.access_type_id
where e.status = 'left'
group by e.id;

revoke all on table public.v_access_after_leaving from anon, authenticated;
grant select on table public.v_access_after_leaving to authenticated;
