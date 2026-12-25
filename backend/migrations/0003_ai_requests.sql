-- Các lần gọi AI, để giới hạn theo ngày. Server xóa dòng cũ hơn một ngày.
create table public.ai_requests (
  user_id uuid not null references public.users (id) on delete cascade,
  requested_at timestamptz not null default now()
);
create index on public.ai_requests (requested_at);
create index on public.ai_requests (user_id);
alter table public.ai_requests enable row level security;
