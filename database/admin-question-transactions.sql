-- One RPC call = one transaction, including all CSV rows. Existing RLS policies still apply.
begin;
create or replace function public.admin_write_questions(
  p_exam_id text, p_action text, p_items jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  exam_id_arg public.exams.id%type := p_exam_id;
  target public.questions.id%type;
  item jsonb;
  next_position integer;
  points integer;
  answer integer;
  affected integer;
  completed integer := 0;
begin
  if not exists (select 1 from public.profiles where id=auth.uid() and role='admin') then
    raise exception 'Administrator access only.' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('insert','update','delete') or
     jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 or
     (p_action<>'insert' and jsonb_array_length(p_items)<>1) then
    raise exception 'Invalid question operation.';
  end if;

  -- Serialize allocations of display_order and prevent publication during a save.
  perform 1 from public.exams where id=exam_id_arg and published=false for update;
  if not found then raise exception 'Select an accessible unpublished draft.'; end if;
  if p_action='insert' then
    select coalesce(max(display_order),0) into next_position from public.questions where exam_id=exam_id_arg;
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    if p_action<>'insert' then
      target := item->>'id';
      perform 1 from public.questions where id=target and exam_id=exam_id_arg for update;
      if not found then raise exception 'Question not found in this draft.'; end if;
    end if;
    if p_action='delete' then
      delete from public.answer_keys where question_id=target;
      if exists(select 1 from public.answer_keys where question_id=target) then
        raise exception 'Answer key deletion blocked.';
      end if;
      delete from public.questions where id=target and exam_id=exam_id_arg;
      if not found then raise exception 'Question deletion blocked.'; end if;
      return 1;
    end if;

    points := item->>'marks';
    answer := item->>'correct_option';
    if points is null or points<1 or answer is null or answer not between 0 and 3 or
       exists (select 1 from unnest(array['question_text','option_a','option_b','option_c','option_d']) k
               where nullif(btrim(item->>k),'') is null) then
      raise exception 'Invalid question, options, marks or answer at row %.', completed+1;
    end if;

    if p_action='insert' then
      next_position := next_position+1;
      insert into public.questions(exam_id,question_text,option_a,option_b,option_c,option_d,marks,display_order)
        values(exam_id_arg,item->>'question_text',item->>'option_a',item->>'option_b',item->>'option_c',
               item->>'option_d',points,next_position)
        returning id into target;
    else
      update public.questions set question_text=item->>'question_text', option_a=item->>'option_a',
        option_b=item->>'option_b',option_c=item->>'option_c',option_d=item->>'option_d',marks=points
        where id=target and exam_id=exam_id_arg;
    end if;
    if not found then raise exception 'Question write blocked.'; end if;

    if p_action='update' and exists(select 1 from public.answer_keys where question_id=target) then
      update public.answer_keys set correct_option=answer,explanation=coalesce(item->>'explanation','')
        where question_id=target;
    else
      insert into public.answer_keys(question_id,correct_option,explanation)
        values(target,answer,coalesce(item->>'explanation',''));
    end if;
    get diagnostics affected = row_count;
    if affected<>1 then raise exception 'Answer key write blocked.'; end if;
    completed := completed+1;
  end loop;
  return completed;
end;
$$;
revoke all on function public.admin_write_questions(text,text,jsonb) from public,anon;
grant execute on function public.admin_write_questions(text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
