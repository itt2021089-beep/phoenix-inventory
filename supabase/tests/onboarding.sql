-- Onboarding, access and offboarding (migration onboarding_offboarding).
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/onboarding.sql
--
-- One transaction, rolled back. Fake people only. Never run it against PROD: it uses up form
-- and CHG numbers even though it rolls back.

begin;

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  if p_user is null then set local role anon; else set local role authenticated; end if;
end $$;

create function pg_temp.expect_error(p_sql text, p_like text, p_label text) returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL: % -- expected an error like "%", got none', p_label, p_like;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  if sqlerrm not ilike p_like then
    raise exception 'FAIL: % -- expected an error like "%", got "%"', p_label, p_like, sqlerrm;
  end if;
end $$;

create function pg_temp.check(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FAIL: %', p_label; end if;
end $$;

grant execute on function pg_temp.act_as(uuid), pg_temp.expect_error(text, text, text),
  pg_temp.check(boolean, text) to anon, authenticated;

insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('e0000000-0000-0000-0000-000000000002', 'viewer@example.test');
insert into public.profiles (id, full_name, role) values
  ('e0000000-0000-0000-0000-000000000001', 'Test Admin', 'admin'),
  ('e0000000-0000-0000-0000-000000000002', 'Test Viewer', 'viewer');

do $$
declare
  admin_id  uuid := 'e0000000-0000-0000-0000-000000000001';
  viewer_id uuid := 'e0000000-0000-0000-0000-000000000002';
  today   date := (now() at time zone 'Asia/Colombo')::date;
  lap     smallint := (select id from categories where tag_prefix = 'LAP');
  sales   smallint := (select id from departments where name = 'Sales');
  email   smallint := (select id from access_types where name = 'Email');
  crm     smallint := (select id from access_types where name like 'CRM%');
  r jsonb; e1 uuid; e2 uuid; l1 uuid; l2 uuid; tags text[]; acc bigint[]; n int; person jsonb;
begin
  person := jsonb_build_object('full_name', 'Test Joiner', 'nid', '199900000071',
    'department_id', sales, 'joined_on', today - 5);

  -- Viewers read, and write nothing.
  perform pg_temp.act_as(viewer_id);
  perform pg_temp.check((select count(*) from access_types) >= 5, 'a viewer reads the access types');
  perform pg_temp.expect_error(format('select onboard_employee(%L)', person), '%not allowed%', 'viewer onboards');
  perform pg_temp.expect_error('select grant_access(''[]'')', '%not allowed%', 'viewer grants');
  perform pg_temp.expect_error('select revoke_access(1)', '%not allowed%', 'viewer revokes');
  perform pg_temp.expect_error('select set_access_details(1, ''x'')', '%not allowed%', 'viewer edits access');
  perform pg_temp.expect_error(format('select offboard_employee(%L)', admin_id), '%not allowed%', 'viewer offboards');
  perform pg_temp.expect_error('insert into access_types (name) values (''X'')', '%row-level security%', 'viewer adds a type');

  perform pg_temp.act_as(admin_id);
  -- Onboard: person, access and form together.
  r := onboard_employee(person,
    jsonb_build_array(jsonb_build_object('access_type_id', email, 'details', ' joiner@example.test '),
                      jsonb_build_object('access_type_id', crm, 'details', '')),
    '{"requested_by": "Test HR", "requested_on": "", "it_notes": " "}');
  e1 := (r ->> 'employee_id')::uuid;
  perform pg_temp.check(r ->> 'form_no' ~ '^UOF-[0-9]{4,}$', 'the form gets a number');
  perform pg_temp.check((select form_type = 'onboarding' and form_date = today - 5 and requested_by = 'Test HR'
      and requested_on is null and it_notes is null from user_forms where employee_id = e1), 'the form is filled in');
  perform pg_temp.check((select count(*) = 2 and bool_and(granted_on = today - 5 and grant_form_id is not null)
      from employee_access where employee_id = e1), 'both accesses are granted from the start date, on the form');
  perform pg_temp.check((select details = 'joiner@example.test' from employee_access
      where employee_id = e1 and access_type_id = email), 'details are trimmed');
  -- A refused access rolls the person back too.
  perform pg_temp.expect_error(format('select onboard_employee(%L, %L)',
      person || '{"nid": "199900000072"}', '[{"access_type_id": 32000}]'), '%Unknown access type%', 'unknown type');
  perform pg_temp.check(not exists (select 1 from employees where nid = '199900000072'), 'nobody was half added');
  perform pg_temp.expect_error(format('select onboard_employee(%L)', person), '%duplicate%', 'the same NID twice');

  -- No form and no access.
  r := onboard_employee(person || '{"nid": "199900000073", "full_name": "Test Other"}');
  e2 := (r ->> 'employee_id')::uuid;
  perform pg_temp.check(r ->> 'form_no' is null and not exists (select 1 from user_forms where employee_id = e2),
    'the form is optional');

  -- Grant, edit, revoke, grant again.
  perform grant_access(jsonb_build_array(
    jsonb_build_object('employee_id', e2, 'access_type_id', email, 'details', 'a@example.test')));
  perform pg_temp.check((select granted_on is null from employee_access where employee_id = e2), 'no date means not known');
  perform pg_temp.expect_error(format('select grant_access(%L)', jsonb_build_array(
    jsonb_build_object('employee_id', e2, 'access_type_id', email))), '%already has Email%', 'the same access twice');
  select array_agg(id) into acc from employee_access where employee_id = e2;
  perform set_access_details(acc[1], 'b@example.test');
  perform pg_temp.check((select details = 'b@example.test' from employee_access where id = acc[1]), 'details can be fixed');
  perform pg_temp.expect_error(format('select revoke_access(%s, %L)', acc[1], today + 1), '%future%', 'revoked in the future');
  perform revoke_access(acc[1]);
  perform pg_temp.check((select revoked_on = today from employee_access where id = acc[1]), 'revoked today');
  perform pg_temp.expect_error(format('select revoke_access(%s)', acc[1]), '%already revoked%', 'revoked twice');
  perform pg_temp.expect_error(format('select set_access_details(%s, %L)', acc[1], 'c'), '%not active%', 'old access is fixed');
  perform grant_access(jsonb_build_array(jsonb_build_object('employee_id', e2, 'access_type_id', email)));
  perform pg_temp.check((select count(*) from employee_access where employee_id = e2) = 2, 'given again is a new row');

  -- No direct writes to access, and only the notes and approval of a form can change.
  perform pg_temp.expect_error('update employee_access set revoked_on = null', '%permission denied%', 'direct access update');
  perform pg_temp.expect_error('delete from employee_access', '%permission denied%', 'access is never deleted');
  perform pg_temp.expect_error('delete from user_forms', '%permission denied%', 'forms are never deleted');
  perform pg_temp.expect_error('update user_forms set form_date = now()', '%permission denied%', 'a form''s date is fixed');
  update user_forms set it_notes = 'Email made', approved_by = 'Test Boss' where employee_id = e1;
  perform pg_temp.check((select it_notes = 'Email made' from user_forms where employee_id = e1), 'notes can be added later');

  -- Offboard.
  tags := add_assets(lap, 2, '{"make": "Dell"}');
  select id into l1 from assets where asset_tag = tags[1];
  select id into l2 from assets where asset_tag = tags[2];
  perform issue_assets(e1, jsonb_build_array(jsonb_build_object('asset_id', l1), jsonb_build_object('asset_id', l2)));
  select array_agg(id order by id) into acc from employee_access where employee_id = e1;

  perform pg_temp.expect_error(format('select offboard_employee(%L, %L)', e1, today + 1), '%future%', 'leaves in the future');
  perform pg_temp.expect_error(format('select offboard_employee(%L, %L)', e1, today - 6), '%before they joined%', 'left before joining');
  perform pg_temp.expect_error(format('select offboard_employee(%L, null, %L, %L)', e1,
      jsonb_build_array(jsonb_build_object('asset_id', l1)), acc), '%Still holds: ' || tags[2] || '%', 'one item forgotten');
  perform pg_temp.check((select assigned_employee_id = e1 from assets where id = l1)
      and (select count(*) from employee_access where employee_id = e1 and revoked_on is null) = 2
      and not exists (select 1 from user_forms where employee_id = e1 and form_type = 'offboarding'),
    'a refused offboarding changes nothing');
  perform pg_temp.expect_error(format('select offboard_employee(%L, null, %L)', e2,
      jsonb_build_array(jsonb_build_object('asset_id', l1))), '%not with Test Other%', 'someone else''s item');
  perform pg_temp.expect_error(format('select offboard_employee(%L, null, %L, %L)', e2, '[]', acc),
    '%not an active access%', 'someone else''s access');

  r := offboard_employee(e1, today, jsonb_build_array(jsonb_build_object('asset_id', l1),
      jsonb_build_object('asset_id', l2, 'next_status', 'faulty')), array[acc[1]],
      '{"condition": "good"}', '{"requested_by": "Test HR"}');
  perform pg_temp.check(r ->> 'form_no' like 'UOF-%' and r ->> 'handover_form_no' like 'HO-%', 'both forms are made');
  perform pg_temp.check((select status = 'left' and left_on = today from employees where id = e1), 'marked left');
  perform pg_temp.check((select count(*) from assets where id in (l1, l2) and assigned_employee_id is null) = 2, 'everything is back');
  perform pg_temp.check((select count(*) from change_log where asset_id in (l1, l2) and change_type = 'returned') = 2,
    'with a Returned row each');
  perform pg_temp.check((select revoked_on = today and revoke_form_id is not null from employee_access where id = acc[1]),
    'the ticked access is revoked on the form');
  perform pg_temp.check((select count(*) = 1 and min(systems) like 'CRM%' from v_access_after_leaving where employee_id = e1),
    'access left active shows in the warning');
  perform revoke_access(acc[2]);
  perform pg_temp.check(not exists (select 1 from v_access_after_leaving where employee_id = e1), 'revoking it clears the warning');
  perform pg_temp.expect_error(format('select offboard_employee(%L)', e1), '%already left%', 'offboarded twice');
  perform pg_temp.expect_error(format('select grant_access(%L)', jsonb_build_array(
    jsonb_build_object('employee_id', e1, 'access_type_id', email))), '%has left%', 'access for a leaver');

  -- Someone who holds nothing: no handover form.
  r := offboard_employee(e2);
  perform pg_temp.check(r ->> 'handover_form_no' is null and r ->> 'form_no' is not null, 'nothing held, no handover form');

  select count(*) into n from audit_log where table_name = 'employee_access';
  perform pg_temp.check(n >= 6, 'access changes are audited');
  raise notice 'onboarding: all checks passed';
end $$;

rollback;
