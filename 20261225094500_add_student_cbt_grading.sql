-- Server-side grading for the existing JIS CONSULT HUB Supabase project.
create schema if not exists jis_cbt_private;
revoke all on schema jis_cbt_private from public, anon, authenticated;

create table jis_cbt_private.papers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  subject_id bigint not null references public.subjects(id) on delete cascade,
  started_at timestamptz not null default now(),
  questions jsonb not null,
  unique (student_id, subject_id)
);

alter table jis_cbt_private.papers enable row level security;
revoke all on table jis_cbt_private.papers from public, anon, authenticated;

alter table public.exam_attempts
  add column cbt_paper_id uuid unique,
  add column submission_review jsonb,
  add constraint cbt_review_requires_submission
    check (submission_review is null or submitted_at is not null);

-- The existing admin and owner read policies continue to cover the results.
drop policy if exists "Students create their attempts" on public.exam_attempts;

create index jis_cbt_student_history_idx on public.exam_attempts (student_id, id desc)
  where submitted_at is not null;

create function public.jis_cbt_start(p_subject_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id uuid := auth.uid();
  v_paper jis_cbt_private.papers%rowtype;
  v_questions jsonb;
  v_missing_keys integer;
begin
  if not exists (
    select 1 from public.profiles where id = v_student_id and role = 'student'
  ) then
    raise exception 'Student access is required.' using errcode = '42501';
  end if;

  select * into v_paper from jis_cbt_private.papers
    where student_id = v_student_id and subject_id = p_subject_id;

  if not found then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id::text,
      'question_text', q.question_text,
      'option_a', q.option_a,
      'option_b', q.option_b,
      'option_c', q.option_c,
      'option_d', q.option_d,
      'correct_option', k.correct_option,
      'explanation', k.explanation
    ) order by q.id), '[]'::jsonb), count(*) filter (where k.question_id is null)
      into v_questions, v_missing_keys
      from public.questions q
      left join public.question_keys k on k.question_id = q.id
      where q.subject_id = p_subject_id and q.is_published is true;

    if v_missing_keys > 0 then
      raise exception 'A published question is missing an answer key.' using errcode = 'P0001';
    end if;

    if jsonb_array_length(v_questions) = 0 then
      return jsonb_build_object('questions', '[]'::jsonb);
    end if;

    insert into jis_cbt_private.papers (student_id, subject_id, questions)
      values (v_student_id, p_subject_id, v_questions)
      on conflict (student_id, subject_id) do update set subject_id = excluded.subject_id
      returning * into v_paper;
  end if;

  return jsonb_build_object(
    'paper_id', v_paper.id,
    'questions', (
      select jsonb_agg(jsonb_build_object(
        'id', item->>'id',
        'question_text', item->>'question_text',
        'option_a', item->>'option_a',
        'option_b', item->>'option_b',
        'option_c', item->>'option_c',
        'option_d', item->>'option_d'
      ) order by position)
      from jsonb_array_elements(v_paper.questions) with ordinality as q(item, position)
    )
  );
end;
$function$;

create function public.jis_cbt_submit(p_paper_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id uuid := auth.uid();
  v_paper jis_cbt_private.papers%rowtype;
  v_attempt_id bigint;
  v_score integer;
  v_review jsonb;
begin
  if not exists (
    select 1 from public.profiles where id = v_student_id and role = 'student'
  ) then
    raise exception 'Student access is required.' using errcode = '42501';
  end if;

  -- Serialize submissions for the same paper, including retries from another tab.
  select * into v_paper from jis_cbt_private.papers
    where id = p_paper_id and student_id = v_student_id
    for update;

  if not found then
    select id into v_attempt_id from public.exam_attempts
      where cbt_paper_id = p_paper_id and student_id = v_student_id and submitted_at is not null;

    if not found then
      raise exception 'Exam could not be found.' using errcode = 'P0002';
    end if;

    return jsonb_build_object('attempt_id', v_attempt_id::text);
  end if;

  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Invalid exam answers.' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_each(p_answers) as answer(question_id, choice)
    where choice not in ('"A"'::jsonb, '"B"'::jsonb, '"C"'::jsonb, '"D"'::jsonb)
      or not exists (
        select 1 from jsonb_array_elements(v_paper.questions) as question(item)
        where item->>'id' = answer.question_id
      )
  ) then
    raise exception 'Invalid exam answers.' using errcode = '22023';
  end if;

  select count(*) filter (where p_answers->>(item->>'id') = item->>'correct_option'),
    jsonb_agg(item || jsonb_build_object('selected_option', p_answers->>(item->>'id')) order by position)
    into v_score, v_review
    from jsonb_array_elements(v_paper.questions) with ordinality as q(item, position);

  insert into public.exam_attempts (
    student_id, subject_id, score, total_questions, started_at, submitted_at, cbt_paper_id, submission_review
  )
    values (v_student_id, v_paper.subject_id, v_score, jsonb_array_length(v_paper.questions),
      v_paper.started_at, now(), p_paper_id, v_review)
    returning id into v_attempt_id;

  delete from jis_cbt_private.papers where id = p_paper_id;

  return jsonb_build_object('attempt_id', v_attempt_id::text);
end;
$function$;

revoke all on function public.jis_cbt_start(bigint) from public, anon, authenticated;
revoke all on function public.jis_cbt_submit(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.jis_cbt_start(bigint) to authenticated;
grant execute on function public.jis_cbt_submit(uuid, jsonb) to authenticated;
