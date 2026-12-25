-- Lecturer được xem và chép câu hỏi trong ngân hàng của người khác, không sửa được bản gốc.
create table public.bank_shares (
  bank_id uuid not null references public.banks (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bank_id, user_id)
);
create index on public.bank_shares (user_id);
alter table public.bank_shares enable row level security;

-- Đề đã tạo để in. paper chép nguyên câu hỏi và đáp án lúc tạo, để đáp án luôn khớp với tờ đề đã phát.
create table public.printed_papers (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  number integer not null, -- đợt in thứ mấy của bài, là phần đầu của mã đề
  paper jsonb not null check (jsonb_typeof(paper) = 'object'),
  created_at timestamptz not null default now(),
  unique (exam_id, number)
);
alter table public.printed_papers enable row level security;

-- Chỉ tăng: xóa một bộ đề in rồi thì mã đề của nó cũng không dùng lại, vì tờ đề có thể đã phát.
alter table public.exams add column print_count integer not null default 0;
