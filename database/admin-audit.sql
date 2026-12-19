-- Run once in the project's SQL editor. History begins at installation.
begin;
create table if not exists public.admin_change_history (
  event_id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor uuid not null,
  resource text not null,
  operation text not null,
  record_id text not null,
  exam_id text,
  label text
);
alter table public.admin_change_history enable row level security;
revoke all on public.admin_change_history from public, anon, authenticated;

-- Keep only identifiers, action and exam/material titles. Never copy keys, responses
-- or student profile contents into the log. Rolled-back writes leave no event.
create or replace function public.log_admin_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  item jsonb;
  action text := lower(tg_op);
  parent_id text;
begin
  if who is null or not exists (select 1 from public.profiles where id=who and role='admin') then
    return null;
  end if;
  item := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  if tg_op='UPDATE' then
    if to_jsonb(old)=item then return null; end if;
    if tg_table_name in ('exams','study_materials') and
       coalesce(item->>'published',item->>'is_published') is distinct from
       coalesce(to_jsonb(old)->>'published',to_jsonb(old)->>'is_published') then
      action := case when coalesce(item->>'published',item->>'is_published')='true' then 'publish' else 'unpublish' end;
    end if;
  end if;
  parent_id := item->>'exam_id';
  if tg_table_name='answer_keys' then
    select q.exam_id::text into parent_id from public.questions q where q.id::text=item->>'question_id';
  end if;
  insert into public.admin_change_history(actor,resource,operation,record_id,exam_id,label)
  values(who,tg_table_name,action,coalesce(item->>'question_id',item->>'id'),parent_id,
    case when tg_table_name in ('exams','study_materials') then left(item->>'title',180) end);
  return null;
end;
$$;
revoke all on function public.log_admin_change() from public, anon, authenticated;
do $$
declare resource text;
begin
  foreach resource in array array['exams','questions','answer_keys','study_materials','profiles'] loop
    execute format('drop trigger if exists audit_admin_change on public.%I',resource);
    execute format('create trigger audit_admin_change after insert or update or delete on public.%I for each row execute function public.log_admin_change()',resource);
  end loop;
end;
$$;

create or replace function public.admin_history_page(p_before bigint default null, p_resource text default null)
returns table(event_id text, occurred_at timestamptz, actor text, resource text,
              operation text, record_id text, exam_id text, label text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') then
    raise exception 'Administrator access only.' using errcode='42501';
  end if;
  return query
  select h.event_id::text,h.occurred_at,coalesce(nullif(p.full_name,''),h.actor::text),
         h.resource,h.operation,h.record_id,h.exam_id,h.label
  from public.admin_change_history h left join public.profiles p on p.id=h.actor
  where (p_before is null or h.event_id < p_before) and (p_resource is null or h.resource=p_resource)
  order by h.event_id desc limit 26;
end;
$$;
revoke all on function public.admin_history_page(bigint,text) from public,anon;
grant execute on function public.admin_history_page(bigint,text) to authenticated;
notify pgrst, 'reload schema';
commit;
