-- RIGHT MARK online-test passes (Razorpay). Additive and safe to run twice.
-- Money is always in paise (integer). The browser never decides a price or a payment.
-- Only the Edge Functions (service_role) create orders and grant access.

-- 1. Plans -------------------------------------------------------------------
create table if not exists public.plans (
  code text primary key check (code ~ '^[a-z][a-z_]*$'),
  name text not null,
  amount_paise integer not null check (amount_paise > 0),
  kind text not null check (kind in ('day_end_ist', 'days')),
  days integer,
  active boolean not null default true,
  sort_order integer not null default 0,
  constraint plans_kind_days check (
    (kind = 'days' and days > 0) or (kind = 'day_end_ist' and days is null)
  )
);
alter table public.plans enable row level security;

drop policy if exists "plans are public to read" on public.plans;
create policy "plans are public to read" on public.plans
  for select to anon, authenticated using (active or public.is_admin());
drop policy if exists "admin manages plans" on public.plans;
create policy "admin manages plans" on public.plans
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.plans (code, name, amount_paise, kind, days, sort_order) values
  ('daily',   'Day pass (until 12:00 AM)', 1900, 'day_end_ist', null, 1),
  ('monthly', 'Monthly pass (30 days)',    9900, 'days',        30,   2)
on conflict (code) do nothing;

-- 2. Access table (already exists, empty) --------------------------------------
alter table public.online_test_access
  add column if not exists plan_code text references public.plans (code),
  add column if not exists valid_from timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists refund_id text,
  add column if not exists refunded_at timestamptz;

alter table public.online_test_access drop constraint if exists online_test_access_status_check;
alter table public.online_test_access add constraint online_test_access_status_check
  check (status in ('pending', 'paid', 'review', 'refunded'));
alter table public.online_test_access drop constraint if exists online_test_access_amount_check;
alter table public.online_test_access add constraint online_test_access_amount_check
  check (amount > 0);
alter table public.online_test_access drop constraint if exists online_test_access_paid_complete;
alter table public.online_test_access add constraint online_test_access_paid_complete check (
  status not in ('paid', 'refunded')
  or (razorpay_payment_id is not null and valid_from is not null and access_expires_at > valid_from)
);
create index if not exists online_test_access_student_idx
  on public.online_test_access (student_id, status, access_expires_at);

-- Students may read their own rows. Nobody but the server writes.
revoke all on public.online_test_access from anon;
revoke insert, update, delete, truncate on public.online_test_access from authenticated;
drop policy if exists "Admins can view all access" on public.online_test_access;
create policy "Admins can view all access" on public.online_test_access
  for select to authenticated using (public.is_admin());

-- 3. Pass window ---------------------------------------------------------------
-- day_end_ist : from payment time until the next 12:00 AM India time.
-- days        : N days from payment time. Renewing early starts when the current
--               days-pass ends, so no paid time is lost (p_stack_from).
create or replace function public.pass_window(
  p_plan text, p_paid_at timestamptz, p_stack_from timestamptz default null
) returns table (valid_from timestamptz, valid_until timestamptz)
language plpgsql stable set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  select * into pl from public.plans where code = p_plan;
  if not found then raise exception 'unknown plan %', p_plan; end if;
  if pl.kind = 'day_end_ist' then
    valid_from := p_paid_at;
    valid_until := ((p_paid_at at time zone 'Asia/Kolkata')::date + 1)::timestamp
                   at time zone 'Asia/Kolkata';
  else
    valid_from := greatest(p_paid_at, coalesce(p_stack_from, p_paid_at));
    valid_until := valid_from + make_interval(days => pl.days);
  end if;
  return next;
end $$;

-- 4. Grant access (called only by the Edge Functions) ---------------------------
-- Idempotent: the same payment delivered twice grants once. A payment whose amount
-- or currency differs from the order is parked as 'review' and grants nothing.
create or replace function public.grant_online_access(
  p_order_id text, p_payment_id text, p_amount_paise integer, p_currency text,
  p_paid_at timestamptz default now()
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  r public.online_test_access%rowtype;
  pl public.plans%rowtype;
  stack timestamptz;
  w record;
begin
  if coalesce(p_order_id, '') = '' or coalesce(p_payment_id, '') = '' then
    return 'bad_input';
  end if;
  select * into r from public.online_test_access where razorpay_order_id = p_order_id for update;
  if not found then return 'unknown_order'; end if;
  if r.status = 'paid' then
    return case when r.razorpay_payment_id = p_payment_id
                then 'already_granted' else 'order_paid_by_other_payment' end;
  end if;
  if r.status = 'refunded' then return 'refunded'; end if;
  if exists (select 1 from public.online_test_access
             where razorpay_payment_id = p_payment_id and id <> r.id) then
    return 'payment_reused';
  end if;
  if r.amount <> p_amount_paise or r.currency <> upper(coalesce(p_currency, '')) then
    update public.online_test_access set status = 'review', razorpay_payment_id = p_payment_id
      where id = r.id;
    return 'amount_mismatch';
  end if;
  select * into pl from public.plans where code = r.plan_code;
  if not found then return 'unknown_plan'; end if;
  if pl.kind = 'days' then
    select max(a.access_expires_at) into stack
      from public.online_test_access a join public.plans p on p.code = a.plan_code
      where a.student_id = r.student_id and a.status = 'paid'
        and p.kind = 'days' and a.access_expires_at > p_paid_at;
  end if;
  select * into w from public.pass_window(r.plan_code, p_paid_at, stack);
  update public.online_test_access
     set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = p_paid_at,
         valid_from = w.valid_from, access_expires_at = w.valid_until
   where id = r.id;
  return 'granted';
end $$;

revoke all on function public.grant_online_access(text, text, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.grant_online_access(text, text, integer, text, timestamptz) to service_role;
revoke all on function public.pass_window(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.pass_window(text, timestamptz, timestamptz) to service_role;

-- 5. Checks for the signed-in student ---------------------------------------------
create or replace function public.my_online_access()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(access_expires_at) from public.online_test_access
  where student_id = auth.uid() and status = 'paid'
    and valid_from <= now() and access_expires_at > now();
$$;

-- For the next step (locking online tests): admins always pass.
create or replace function public.can_take_online_tests()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.my_online_access() is not null;
$$;

revoke all on function public.my_online_access() from public, anon;
grant execute on function public.my_online_access() to authenticated, service_role;
revoke all on function public.can_take_online_tests() from public, anon;
grant execute on function public.can_take_online_tests() to authenticated, service_role;
