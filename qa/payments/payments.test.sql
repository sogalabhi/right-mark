-- Tests for database/payments.sql. Everything runs in one transaction that is ALWAYS
-- rolled back (the last statement raises). Fixture users have fake, clearly labelled ids.
-- Passing run ends with:  ERROR:  RESULT: PASS - N checks (rolled back)
create or replace function pg_temp.chk(name text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', name; end if;
  perform set_config('t.n', (coalesce(nullif(current_setting('t.n', true), ''), '0')::int + 1)::text, true);
end $$;
create or replace function pg_temp.raises(stmt text, state text) returns boolean language plpgsql as $$
begin execute stmt; return false;
exception when others then return sqlstate = state; end $$;

do $$
declare
  ist constant text := 'Asia/Kolkata';
  a uuid := '00000000-0000-4000-8000-00000000a001';  -- TEST FIXTURE student A
  b uuid := '00000000-0000-4000-8000-00000000b002';  -- TEST FIXTURE student B
  c uuid := '00000000-0000-4000-8000-00000000c003';  -- TEST FIXTURE student C
  w record; res text; exp timestamptz; n int;
begin
  insert into auth.users (id) values (a), (b);

  -- ---- pass_window: daily ends at the next 12:00 AM IST -----------------------------
  select * into w from public.pass_window('daily', timestamptz '2026-12-31 10:00:00+05:30');
  perform pg_temp.chk('daily 10 AM -> next midnight IST', w.valid_until = timestamptz '2027-01-01 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2026-12-31 23:59:59+05:30');
  perform pg_temp.chk('daily 11:59:59 PM -> 1 second pass', w.valid_until = timestamptz '2027-01-01 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2027-01-01 00:00:00+05:30');
  perform pg_temp.chk('daily at exactly midnight -> full day', w.valid_until = timestamptz '2027-01-02 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2026-12-31 18:30:00+00');  -- = 00:00 IST Jan 1
  perform pg_temp.chk('daily UTC input at IST midnight', w.valid_until = timestamptz '2027-01-02 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2026-12-31 18:29:59+00');  -- = 23:59:59 IST Dec 31
  perform pg_temp.chk('daily UTC input 1s before IST midnight', w.valid_until = timestamptz '2027-01-01 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2028-02-28 22:00:00+05:30');
  perform pg_temp.chk('daily across leap day', w.valid_until = timestamptz '2028-02-29 00:00:00+05:30');
  select * into w from public.pass_window('daily', timestamptz '2026-12-31 10:00:00+05:30', timestamptz '2030-01-01 00:00:00+00');
  perform pg_temp.chk('daily never stacks', w.valid_until = timestamptz '2027-01-01 00:00:00+05:30');

  -- ---- pass_window: monthly = 30 days from the moment of purchase ------------------------
  select * into w from public.pass_window('monthly', timestamptz '2026-12-31 20:30:00+05:30');
  perform pg_temp.chk('monthly = +30 days exactly', w.valid_until = timestamptz '2027-01-30 20:30:00+05:30');
  select * into w from public.pass_window('monthly', timestamptz '2026-12-31 20:30:00+05:30', timestamptz '2027-01-10 12:00:00+05:30');
  perform pg_temp.chk('monthly renewal starts when current one ends', w.valid_from = timestamptz '2027-01-10 12:00:00+05:30' and w.valid_until = timestamptz '2027-02-09 12:00:00+05:30');
  select * into w from public.pass_window('monthly', timestamptz '2026-12-31 20:30:00+05:30', timestamptz '2026-12-01 00:00:00+05:30');
  perform pg_temp.chk('monthly ignores an already-expired stack', w.valid_from = timestamptz '2026-12-31 20:30:00+05:30');
  perform pg_temp.chk('unknown plan raises', pg_temp.raises($q$select * from public.pass_window('nope', now())$q$, 'P0001'));

  -- ---- grant_online_access ---------------------------------------------------------
  insert into public.online_test_access (student_id, razorpay_order_id, amount, plan_code) values
    (a, 'order_A1', 1900, 'daily'), (a, 'order_A2', 9900, 'monthly'), (a, 'order_A3', 9900, 'monthly'),
    (b, 'order_B1', 1900, 'daily'), (b, 'order_B2', 1900, 'daily');

  res := public.grant_online_access('order_A1', 'pay_A1', 1900, 'INR', timestamptz '2026-12-31 20:30:00+05:30');
  perform pg_temp.chk('first delivery grants', res = 'granted');
  select access_expires_at into exp from public.online_test_access where razorpay_order_id = 'order_A1';
  perform pg_temp.chk('granted row has midnight expiry', exp = timestamptz '2027-01-01 00:00:00+05:30');
  res := public.grant_online_access('order_A1', 'pay_A1', 1900, 'INR', timestamptz '2026-12-31 20:45:00+05:30');
  perform pg_temp.chk('webhook delivered twice is idempotent', res = 'already_granted');
  select access_expires_at into exp from public.online_test_access where razorpay_order_id = 'order_A1';
  perform pg_temp.chk('second delivery changes nothing', exp = timestamptz '2027-01-01 00:00:00+05:30');
  res := public.grant_online_access('order_A1', 'pay_OTHER', 1900, 'INR', now());
  perform pg_temp.chk('second payment on a paid order is not granted', res = 'order_paid_by_other_payment');

  res := public.grant_online_access('order_B1', 'pay_B1', 1800, 'INR', now());
  perform pg_temp.chk('wrong amount -> amount_mismatch', res = 'amount_mismatch');
  perform pg_temp.chk('mismatch parked in review, no access', (select status from public.online_test_access where razorpay_order_id = 'order_B1') = 'review'
                      and (select access_expires_at from public.online_test_access where razorpay_order_id = 'order_B1') is null);
  res := public.grant_online_access('order_B2', 'pay_B2', 1900, 'USD', now());
  perform pg_temp.chk('wrong currency -> amount_mismatch', res = 'amount_mismatch');
  res := public.grant_online_access('order_NOPE', 'pay_X', 1900, 'INR', now());
  perform pg_temp.chk('unknown order', res = 'unknown_order');
  res := public.grant_online_access('', 'pay_X', 1900, 'INR', now());
  perform pg_temp.chk('empty order id', res = 'bad_input');
  res := public.grant_online_access('order_A2', 'pay_A1', 9900, 'INR', now());
  perform pg_temp.chk('payment id cannot be reused on another order', res = 'payment_reused');

  res := public.grant_online_access('order_A2', 'pay_A2', 9900, 'INR', timestamptz '2026-12-31 20:30:00+05:30');
  perform pg_temp.chk('monthly granted', res = 'granted');
  res := public.grant_online_access('order_A3', 'pay_A3', 9900, 'INR', timestamptz '2027-01-05 09:00:00+05:30');
  perform pg_temp.chk('early monthly renewal granted', res = 'granted');
  select access_expires_at into exp from public.online_test_access where razorpay_order_id = 'order_A3';
  perform pg_temp.chk('renewal stacks after first monthly (60 days total)', exp = timestamptz '2027-03-01 20:30:00+05:30');

  -- refunded orders never grant, and never count as access
  update public.online_test_access set status = 'refunded', refund_id = 'rfnd_X', refunded_at = now() where razorpay_order_id = 'order_A1';
  res := public.grant_online_access('order_A1', 'pay_A1', 1900, 'INR', now());
  perform pg_temp.chk('refunded order stays refunded', res = 'refunded');

  -- ---- constraints --------------------------------------------------------------------
  perform pg_temp.chk('paid row without payment id rejected', pg_temp.raises(
    $q$update public.online_test_access set status='paid' where razorpay_order_id='order_B2'$q$, '23514'));
  perform pg_temp.chk('bad status rejected', pg_temp.raises(
    $q$update public.online_test_access set status='ok' where razorpay_order_id='order_B2'$q$, '23514'));
  perform pg_temp.chk('zero amount rejected', pg_temp.raises(
    $q$insert into public.online_test_access (student_id, amount, plan_code) values ('00000000-0000-4000-8000-00000000a001', 0, 'daily')$q$, '23514'));
  perform pg_temp.chk('duplicate order id rejected', pg_temp.raises(
    $q$insert into public.online_test_access (student_id, razorpay_order_id, amount, plan_code) values ('00000000-0000-4000-8000-00000000a001', 'order_A2', 1900, 'daily')$q$, '23505'));

  -- ---- my_online_access: only paid + current + own ----------------------------------------
  -- user C: times relative to now() so the check does not depend on the date it is run
  insert into auth.users (id) values (c);
  insert into public.online_test_access (student_id, razorpay_order_id, razorpay_payment_id, amount, status, plan_code, valid_from, paid_at, access_expires_at, refund_id) values
    (c, 'order_C1', 'pay_C1', 9900, 'paid',     'monthly', now() - interval '1 hour', now() - interval '1 hour', now() + interval '1 hour', null),
    (c, 'order_C2', 'pay_C2', 9900, 'paid',     'monthly', now() + interval '1 hour', now() - interval '1 hour', now() + interval '2 hours', null),
    (c, 'order_C3', 'pay_C3', 1900, 'refunded', 'daily',   now() - interval '1 hour', now() - interval '1 hour', now() + interval '5 hours', 'rfnd_C3');
  insert into public.online_test_access (student_id, razorpay_order_id, amount, plan_code) values (c, 'order_C4', 1900, 'daily');
  select access_expires_at into exp from public.online_test_access where razorpay_order_id = 'order_C1';
  perform set_config('request.jwt.claim.sub', c::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c)::text, true);
  perform pg_temp.chk('C: access = the current paid pass (not refunded, pending or future)', public.my_online_access() = exp);
  perform pg_temp.chk('C: can take online tests', public.can_take_online_tests() is true);
  update public.online_test_access set status = 'refunded', refund_id = 'rfnd_C1', refunded_at = now() where razorpay_order_id = 'order_C1';
  perform pg_temp.chk('C: refunding the current pass removes access', public.my_online_access() is null);
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a)::text, true);
  perform pg_temp.chk('A: sees no access from C or from refunded/expired rows of its own',
    public.my_online_access() is null or public.my_online_access() = (select max(access_expires_at) from public.online_test_access where student_id = a and status = 'paid' and valid_from <= now() and access_expires_at > now()));
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b)::text, true);
  perform pg_temp.chk('B: only review/pending rows -> no access', public.my_online_access() is null);
  perform pg_temp.chk('B: cannot take online tests', public.can_take_online_tests() is false);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  -- expired pass is not access
  insert into public.online_test_access (student_id, razorpay_order_id, razorpay_payment_id, amount, status, plan_code, valid_from, paid_at, access_expires_at)
    values (b, 'order_B9', 'pay_B9', 1900, 'paid', 'daily', now() - interval '2 days', now() - interval '2 days', now() - interval '1 day');
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b)::text, true);
  perform pg_temp.chk('B: expired pass is not access', public.my_online_access() is null);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  -- ---- privileges: the browser roles cannot write or grant ----------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a)::text, true);
  perform pg_temp.chk('student cannot insert a paid row', pg_temp.raises(
    $q$insert into public.online_test_access (student_id, amount, status, razorpay_payment_id, valid_from, access_expires_at) values ('00000000-0000-4000-8000-00000000a001', 1, 'paid', 'x', now(), now() + interval '1 year')$q$, '42501'));
  perform pg_temp.chk('student cannot extend own pass', pg_temp.raises(
    $q$update public.online_test_access set access_expires_at = now() + interval '10 years'$q$, '42501'));
  perform pg_temp.chk('student cannot call grant_online_access', pg_temp.raises(
    $q$select public.grant_online_access('order_B2','pay_Z',1900,'INR',now())$q$, '42501'));
  perform pg_temp.chk('student cannot call pass_window', pg_temp.raises(
    $q$select * from public.pass_window('daily', now())$q$, '42501'));
  select count(*) into n from public.online_test_access;
  perform pg_temp.chk('student sees only own rows', n = (select count(*) from public.online_test_access where student_id = a) and n > 0);
  perform pg_temp.chk('student cannot edit prices', pg_temp.raises(
    $q$update public.plans set amount_paise = 1$q$, '42501') or (select count(*) from public.plans where amount_paise = 1) = 0);
  reset role;
  set local role anon;
  perform pg_temp.chk('anon cannot read access rows', pg_temp.raises($q$select * from public.online_test_access$q$, '42501'));
  perform pg_temp.chk('anon can read plans', (select count(*) from public.plans) = 2);
  reset role;

  raise exception 'RESULT: PASS - % checks (rolled back)', current_setting('t.n');
end $$;
