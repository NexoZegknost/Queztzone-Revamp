-- File nghe trong đề. Đường dẫn là /audio/<id>.mp3 hoặc /audio/<id>.m4a.
create table public.audio (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.users (id) on delete set null, -- giữ dòng để còn dọn được file
  byte_size integer not null check (byte_size between 1 and 4194304), -- tối đa 4 MB
  created_at timestamptz not null default now()
);
create index on public.audio (owner_id);
alter table public.audio enable row level security;
