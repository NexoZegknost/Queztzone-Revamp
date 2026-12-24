-- Lưu trong lúc làm bài. Mỗi lần lưu là một câu lệnh, một lượt đi về tới database.

-- Mở bài để làm hoặc làm tiếp.
-- $1 lượt làm, $2 client_id mới cho mỗi lần mở trang, $3 device_id lưu trong trình duyệt
-- opened: được làm. warned: được làm, thiết bị kia bị khóa, đây là lần nhắc duy nhất.
-- submit: vi phạm lần thứ hai, server phải chấm và nộp phần đã lưu trong cùng transaction này.
-- Không có dòng nào: bài đã nộp.
-- previous_client_id cho trình duyệt biết có nơi khác đã ghi hay chưa.
prepare open_attempt (uuid, uuid, uuid) as
with previous as (
  select id, client_id, device_conflicts,
         coalesce(device_id <> $3 and last_seen_at > now() - interval '60 seconds', false) as conflict
  from public.attempts
  where id = $1 and submitted_at is null
  for update
), decision as (
  select *, conflict and device_conflicts > 0 as violated from previous
)
update public.attempts a
set device_conflicts = a.device_conflicts + d.conflict::integer,
    client_id = case when d.violated then a.client_id else $2 end,
    device_id = case when d.violated then a.device_id else $3 end,
    last_seen_at = case when d.violated then a.last_seen_at else now() end
from decision d
where a.id = d.id
returning case when d.violated then 'submit' when d.conflict then 'warned' else 'opened' end as status,
          a.revision, d.client_id as previous_client_id;

-- Lưu các câu vừa đổi. Danh sách rỗng là tín hiệu trang vẫn đang mở.
-- $1 lượt làm, $2 client_id, $3 revision, $4 [{"position", "answer", "marked"}], $5 highlights (null: không đổi)
-- $6 true khi trang đang đóng, để thiết bị khác mở được ngay
-- Không trả về dòng nào nghĩa là không ghi: đã nộp, hết giờ, nơi khác đang giữ bài, hoặc lần lưu cũ đến muộn.
prepare save_attempt (uuid, uuid, bigint, jsonb, jsonb, boolean) as
with saved as (
  update public.attempts a
  set revision = $3, highlights = coalesce($5, a.highlights),
      last_seen_at = case when $6 then null else now() end
  from public.exams e
  where a.id = $1 and e.id = a.exam_id
    and a.submitted_at is null and a.client_id = $2 and a.revision < $3
    -- giờ hết bài, cộng 10 giây cho đường truyền; least bỏ qua giá trị null
    and coalesce(now() < least(a.started_at + make_interval(mins => e.time_limit_minutes), e.closes_at)
      + make_interval(mins => a.extra_minutes, secs => 10), true)
  returning a.id, a.mode
), changed as (
  update public.attempt_questions q
  set answer = case when q.locked_at is null and saved.mode <> 'arena'
        then c.answer else q.answer end, -- câu đã chốt giữ nguyên; đấu trường chỉ nhận qua lock_answer
      marked = c.marked
  from saved, jsonb_to_recordset($4) as c (position integer, answer jsonb, marked boolean)
  where q.attempt_id = saved.id and q.position = c.position
)
select id from saved;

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
