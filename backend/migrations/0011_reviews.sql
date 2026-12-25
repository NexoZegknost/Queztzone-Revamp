-- Lịch ôn lại các câu từng làm sai. Chỉ có dòng khi đã ôn ít nhất một lần: câu sai chưa ôn được suy ra từ
-- attempt_questions, vì đáp án có thể được công bố rất lâu sau khi nộp.
create table public.reviews (
  user_id uuid not null references public.users (id) on delete cascade,
  question_number bigint not null, -- mã câu hỏi, nên lịch ôn giữ nguyên khi câu có phiên bản mới
  step smallint not null check (step >= 0), -- số lần liên tiếp ôn đúng
  due_on date,                     -- ngày ôn lại, giờ Việt Nam; null: đã thuộc
  reviewed_at timestamptz not null default now(),
  primary key (user_id, question_number)
);

-- Ngày có học, giờ Việt Nam, để tính chuỗi ngày và huy hiệu. Không suy ra từ attempts, vì Lecturer xóa bài hay
-- xóa lượt làm thì học sinh không nên mất chuỗi ngày.
create table public.study_days (
  user_id uuid not null references public.users (id) on delete cascade,
  day date not null,
  attempts integer not null default 0, -- số lượt đã nộp, không kể luyện lại câu sai
  reviews integer not null default 0,  -- số câu đã ôn
  mastered integer not null default 0, -- số câu thuộc hẳn trong ngày
  primary key (user_id, day)
);

insert into public.study_days (user_id, day, attempts)
select a.learner_id, ((a.started_at + make_interval(secs => a.duration_seconds)) at time zone 'Asia/Ho_Chi_Minh')::date,
       count(*) filter (where a.retry_of is null)
from public.attempts a
where a.learner_id is not null and a.submitted_at is not null
  and exists (select 1 from public.attempt_questions aq where aq.attempt_id = a.id and aq.answer is not null)
group by 1, 2;

alter table public.reviews enable row level security;
alter table public.study_days enable row level security;
