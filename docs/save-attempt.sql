-- Bản thiết kế cho luyện tập và đấu trường. Mở bài, lưu và nộp của chế độ kiểm tra đã có trong backend/attempts.go.

---------- Luyện tập và đấu trường ----------

-- Đấu trường: mở một câu và bắt đầu tính giờ. Mở lại câu cũ không tính lại từ đầu.
-- $1 lượt làm, $2 client_id, $3 vị trí câu
-- Không có dòng nào: câu trước chưa chốt và còn giờ, hoặc thiết bị khác đang giữ bài.
prepare open_question (uuid, uuid, integer) as
update public.attempt_questions q
set opened_at = coalesce(q.opened_at, now())
from public.attempts a
where a.id = $1 and a.client_id = $2 and a.submitted_at is null and a.mode = 'arena'
  and q.attempt_id = a.id and q.position = $3
  and not exists (
    select 1 from public.attempt_questions p
    where p.attempt_id = a.id and p.position < $3 and p.locked_at is null
      and (p.opened_at is null or now() < p.opened_at + make_interval(secs => a.question_seconds + 2)))
returning q.question_id, q.option_order, extract(epoch from now() - q.opened_at)::float8 as elapsed;

-- Chốt câu trả lời. Server chấm rồi ghi score trong cùng transaction, sau đó mới gửi đáp án.
-- $1 lượt làm, $2 client_id, $3 vị trí câu, $4 câu trả lời (null: bỏ qua)
-- Không có dòng nào: đã chốt, hết giờ, chưa mở câu, hoặc thiết bị khác đang giữ bài.
prepare lock_answer (uuid, uuid, integer, jsonb) as
update public.attempt_questions q
set answer = $4, locked_at = now()
from public.attempts a join public.exams e on e.id = a.exam_id
where a.id = $1 and a.client_id = $2 and a.submitted_at is null and a.mode <> 'exam'
  and q.attempt_id = a.id and q.position = $3 and q.locked_at is null
  and coalesce(now() < least(a.started_at + make_interval(mins => e.time_limit_minutes), e.closes_at)
    + make_interval(mins => a.extra_minutes, secs => 10), true)
  -- giờ của câu, cộng 2 giây cho đường truyền
  and (a.mode = 'practice' or now() < q.opened_at + make_interval(secs => a.question_seconds + 2))
returning q.question_id, q.points, q.penalty, q.thpt_scale, a.question_seconds,
          extract(epoch from now() - q.opened_at)::float8 as elapsed;

-- Bảng xếp hạng. $1 bài, $2 số dòng
prepare leaderboard (uuid, integer) as
select rank() over (order by score desc, duration_seconds, submitted_at) as place,
       id, learner_name, score, duration_seconds
from public.attempts
where exam_id = $1 and mode = 'arena' and submitted_at is not null
order by place
limit $2;
