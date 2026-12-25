-- Các lượt làm vừa bắt đầu, để giới hạn theo địa chỉ IP. Server xóa dòng cũ hơn một ngày.
create table public.attempt_starts (
  ip text not null,
  started_at timestamptz not null default now()
);
create index on public.attempt_starts (ip, started_at);
create index on public.attempt_starts (started_at);
alter table public.attempt_starts enable row level security;
