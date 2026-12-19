begin;

-- One row per student, per day, per activity.
create table if not exists public.student_activity (
  user_id  uuid    not null references auth.users(id) on delete cascade,
  day      date    not null,
  activity text    not null check (activity in ('opened', 'practice', 'material')),
  count    integer not null default 1,
  primary key (user_id, day, activity)
);
create index if not exists student_activity_day_idx on public.student_activity (day);

-- No direct access from the website. Only the two functions below can use it.
alter table public.student_activity enable row level security;
revoke all on public.student_activity from public, anon, authenticated;

-- Called by the site for the signed-in student. Admins are not counted.
create or replace function public.record_activity(p_activity text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Please log in.';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_user and p.role = 'admin') then
    return;
  end if;
  insert into public.student_activity as s (user_id, day, activity)
  values (v_user, (now() at time zone 'Asia/Kolkata')::date, p_activity)
  on conflict (user_id, day, activity)
  do update set count = least(s.count + 1, 10000);
end;
$$;

-- Called by the admin Analytics page.
create or replace function public.admin_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_from  date := v_today - (v_days - 1);
  v_since date;
  v_result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'Administrator access only.';
  end if;

  select min(day) into v_since from public.student_activity;

  with students as (
    select u.id,
           coalesce(nullif(p.full_name, ''), u.raw_user_meta_data->>'full_name', u.email) as name,
           (u.created_at at time zone 'Asia/Kolkata')::date as joined,
           (u.last_sign_in_at at time zone 'Asia/Kolkata')::date as last_login
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email_confirmed_at is not null
      and p.role is distinct from 'admin'
  ),
  activity as (
    select a.user_id, a.day, a.activity, a.count
    from public.student_activity a
    join students s on s.id = a.user_id
  ),
  tests as (
    select t.student_id, t.exam_id, t.percentage,
           (t.created_at at time zone 'Asia/Kolkata')::date as day
    from public.attempts t
    join students s on s.id = t.student_id
  ),
  active_days as (
    select distinct user_id, day from activity
  ),
  totals as (
    select
      count(distinct user_id) filter (where day = v_today)      as dau,
      count(distinct user_id) filter (where day > v_today - 7)  as wau,
      count(distinct user_id) filter (where day > v_today - 30) as mau,
      count(*)                filter (where day > v_today - 30) as student_days
    from active_days
  ),
  last_seen as (
    select s.id, s.name,
           greatest(
             s.last_login,
             (select max(a.day) from activity a where a.user_id = s.id),
             (select max(t.day) from tests t where t.student_id = s.id)
           ) as last_active
    from students s
  )
  select jsonb_build_object(
    'today', v_today,
    'days', v_days,
    'tracking_since', v_since,
    'total_students', (select count(*) from students),
    'new_students',   (select count(*) from students where joined >= v_from),
    'dau', t.dau,
    'wau', t.wau,
    'mau', t.mau,
    -- Average daily active students as a percentage of monthly active students.
    'stickiness', round(100.0 * t.student_days / nullif(t.mau * least(30, v_today - v_since + 1), 0), 1),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        -- Null means tracking had not started, which is different from zero.
        'active', case when d.day >= v_since then (select count(*) from active_days a where a.day = d.day) end,
        'new_students', (select count(*) from students s where s.joined = d.day),
        'tests', (select count(*) from tests x where x.day = d.day)
      ) order by d.day)
      from (select v_from + n as day from generate_series(0, v_days - 1) n) d
    ),
    'features', jsonb_build_object(
      'active',   (select count(distinct user_id) from activity where day >= v_from),
      'practice', (select count(distinct user_id) from activity where day >= v_from and activity = 'practice'),
      'material', (select count(distinct user_id) from activity where day >= v_from and activity = 'material'),
      'tests',    (select count(distinct student_id) from tests where day >= v_from)
    ),
    -- Students who joined since tracking began and came back on or after day N.
    'retention', (
      select jsonb_agg(jsonb_build_object(
        'day', n,
        'eligible', (select count(*) from students s where s.joined >= v_since and s.joined <= v_today - n),
        'returned', (select count(*) from students s where s.joined >= v_since and s.joined <= v_today - n
                     and exists (select 1 from active_days a where a.user_id = s.id and a.day >= s.joined + n))
      ) order by n)
      from unnest(array[1, 7, 30]) n
    ),
    'exams', (
      select coalesce(jsonb_agg(to_jsonb(e) order by e.attempts desc, e.title), '[]'::jsonb)
      from (
        select x.id, x.title, x.published,
               count(y.student_id) as attempts,
               count(distinct y.student_id) as students,
               round(avg(y.percentage)::numeric, 1) as average_percentage
        from public.exams x
        left join tests y on y.exam_id = x.id and y.day >= v_from
        group by x.id, x.title, x.published
      ) e
    ),
    'inactive_count', (select count(*) from last_seen where last_active is null or last_active < v_today - 14),
    'inactive_students', (
      select coalesce(jsonb_agg(to_jsonb(i) order by i.last_active desc nulls last, i.name), '[]'::jsonb)
      from (
        select name, last_active from last_seen
        where last_active is null or last_active < v_today - 14
        order by last_active desc nulls last, name
        limit 50
      ) i
    )
  )
  into v_result
  from totals t;

  return v_result;
end;
$$;

-- Signed-in users can call these. admin_analytics still rejects non-admins.
revoke all on function public.record_activity(text) from public, anon;
revoke all on function public.admin_analytics(integer) from public, anon;
grant execute on function public.record_activity(text) to authenticated;
grant execute on function public.admin_analytics(integer) to authenticated;

commit;
