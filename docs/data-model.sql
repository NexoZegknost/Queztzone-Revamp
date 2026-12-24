-- Bản thiết kế, chưa phải migration. Giải thích ở docs/data-model.md.
-- Chỉ dùng tính năng chuẩn của Postgres, nên chạy được cả ở Postgres thường lẫn Supabase.

create table public.users (
  id uuid primary key default gen_random_uuid(),
  google_sub text not null unique, -- mã tài khoản Google, không đổi kể cả khi đổi email
  email text not null,
  name text not null,
  role text not null default 'learner' check (role in ('lecturer', 'learner')),
  created_at timestamptz not null default now()
);

create table public.sessions (
  token_hash bytea primary key, -- SHA-256 của token trong cookie, không lưu token gốc
  user_id uuid not null references public.users (id) on delete cascade,
  expires_at timestamptz not null
);
create index on public.sessions (user_id);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) on delete cascade,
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
  points numeric(6, 2) not null default 1 check (points > 0),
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
  learner_id uuid references public.users (id) on delete set null, -- null: khách
  learner_name text not null check (btrim(learner_name) <> ''),    -- khách ghi danh ở mỗi lượt
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'), -- {question_id: câu trả lời}
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric(8, 2) check (score >= 0),
  check ((submitted_at is null) = (score is null))
);
create index on public.attempts (quiz_id);
create index on public.attempts (learner_id);

-- File ảnh nằm ở kho ngoài database, tên file là id. Đề nhắc tới ảnh bằng ![mô tả](/images/<id>).
create table public.images (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.users (id) on delete set null, -- giữ dòng để còn dọn được file
  content_type text not null check (content_type in ('image/png', 'image/jpeg', 'image/webp')),
  byte_size integer not null check (byte_size between 1 and 2097152), -- tối đa 2 MB
  created_at timestamptz not null default now()
);
create index on public.images (owner_id);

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

-- Supabase mở các bảng trong schema public qua Data API. Bật RLS mà không tạo policy nào
-- thì Data API không đọc hay ghi được gì. Server Go kết nối bằng chủ sở hữu bảng nên không
-- bị ảnh hưởng.
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.question_keys enable row level security;
alter table public.attempts enable row level security;
alter table public.images enable row level security;
