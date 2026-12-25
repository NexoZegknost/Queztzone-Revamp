-- Đấu trường trực tiếp: Lecturer mở phòng, cả lớp cùng trả lời một câu vào một lúc.
alter table public.exams
  add column live boolean not null default false, -- chỉ vào được khi Lecturer đang mở phòng
  add check (not live or mode = 'arena');

create table public.live_rooms (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  question_seconds integer not null check (question_seconds > 0), -- chốt lúc mở phòng
  position integer not null default 0, -- câu đang thi; 0: phòng chờ
  opens_at timestamptz,  -- lúc câu đó hiện ra cho mọi người
  closes_at timestamptz, -- lúc hết giờ câu đó, sớm hơn nếu Lecturer đóng sớm
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((position = 0) = (opens_at is null)),
  check ((opens_at is null) = (closes_at is null))
);
create unique index on public.live_rooms (exam_id) where ended_at is null; -- mỗi bài một phòng đang mở
create index on public.live_rooms (exam_id, created_at);
alter table public.live_rooms enable row level security;

-- Người trong phòng là các lượt làm của phòng, và đều có cùng một đề.
alter table public.attempts add column room_id uuid references public.live_rooms (id) on delete cascade; -- null: tự thi
create index on public.attempts (room_id) where room_id is not null;
