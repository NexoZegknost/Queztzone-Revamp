-- Lớp học: Learner vào lớp bằng mã, Lecturer giao bài cho cả lớp.
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) on delete cascade,
  title text not null check (title <> ''),
  code text not null unique check (code ~ '^LH-[A-HJ-NP-Z2-9]{8}$'),
  open boolean not null default true, -- false: ngừng nhận học sinh mới
  created_at timestamptz not null default now()
);
create index on public.classes (owner_id);

create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index on public.class_members (user_id);

create table public.class_exams (
  class_id uuid not null references public.classes (id) on delete cascade,
  exam_id uuid not null references public.exams (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (class_id, exam_id)
);
create index on public.class_exams (exam_id);

alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.class_exams enable row level security;
