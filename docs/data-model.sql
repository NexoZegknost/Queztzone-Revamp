-- Bản thiết kế, chưa phải migration. Giải thích ở docs/data-model.md.

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  description text not null default '',
  published boolean not null default false,
  time_limit_minutes integer check (time_limit_minutes > 0), -- null: không giới hạn
  closes_at timestamptz,                                     -- null: không có hạn nộp
  show_answers text not null default 'after_submit'
    check (show_answers in ('after_submit', 'after_close', 'never')),
  created_at timestamptz not null default now(),
  check (show_answers <> 'after_close' or closes_at is not null)
);
create index on public.quizzes (owner_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  position integer not null,
  type text not null check (type in ('multiple_choice')), -- thêm dạng mới: mở rộng danh sách này
  prompt text not null,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  points numeric not null default 1 check (points > 0),
  unique (quiz_id, position) deferrable initially immediate
);

-- Đáp án nằm ở bảng riêng để câu lệnh đọc câu hỏi không bao giờ kéo theo đáp án.
create table public.question_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  answer jsonb not null check (jsonb_typeof(answer) = 'object'),
  explanation text not null default ''
);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  student_name text not null check (student_name <> ''),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'), -- {question_id: câu trả lời}
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric check (score >= 0),
  check ((submitted_at is null) = (score is null))
);
create index on public.attempts (quiz_id);

-- Khi đã có người làm bài thì không đổi được câu hỏi. Đáp án và lời giải vẫn sửa được.
create function public.lock_questions_with_attempts() returns trigger
language plpgsql set search_path = '' as $$
declare
  target uuid := case when tg_op = 'INSERT' then new.quiz_id else old.quiz_id end;
begin
  -- Khóa dòng đề để không ai bắt đầu làm bài giữa lúc đang sửa.
  -- Không tìm thấy đề nghĩa là cả đề đang bị xóa, khi đó cho phép.
  perform 1 from public.quizzes where id = target for update;
  if found and exists (select 1 from public.attempts where quiz_id = target) then
    raise exception 'quiz already has attempts' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger lock_questions before insert or update or delete on public.questions
  for each row execute function public.lock_questions_with_attempts();

-- Quyền: anon không có gì, giáo viên chỉ thấy đề của mình, server làm phần còn lại.
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.question_keys enable row level security;
alter table public.attempts enable row level security;

revoke all on public.quizzes, public.questions, public.question_keys, public.attempts
  from anon, authenticated, service_role;

grant select, delete on public.quizzes, public.questions, public.question_keys, public.attempts
  to authenticated;
grant insert (title, description, published, time_limit_minutes, closes_at, show_answers),
      update (title, description, published, time_limit_minutes, closes_at, show_answers)
  on public.quizzes to authenticated;
grant insert, update (position, type, prompt, content, points) on public.questions to authenticated;
grant insert, update (answer, explanation) on public.question_keys to authenticated;

grant select on public.quizzes, public.questions, public.question_keys to service_role;
grant select, insert, update on public.attempts to service_role;

create policy "owner manages quizzes" on public.quizzes for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owner manages questions" on public.questions for all to authenticated
  using (quiz_id in (select id from public.quizzes where owner_id = (select auth.uid())))
  with check (quiz_id in (select id from public.quizzes where owner_id = (select auth.uid())));

-- Truy vấn con chịu RLS của bảng questions nên chỉ trả về câu hỏi của chính giáo viên.
create policy "owner manages keys" on public.question_keys for all to authenticated
  using (question_id in (select id from public.questions))
  with check (question_id in (select id from public.questions));

create policy "owner reads attempts" on public.attempts for select to authenticated
  using (quiz_id in (select id from public.quizzes where owner_id = (select auth.uid())));
create policy "owner deletes attempts" on public.attempts for delete to authenticated
  using (quiz_id in (select id from public.quizzes where owner_id = (select auth.uid())));
