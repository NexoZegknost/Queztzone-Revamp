-- Bản thiết kế, chưa phải migration. Giải thích ở docs/email-design.md, các bảng ở backend/migrations/0001_init.sql (PR 1).

---------- Số email đã gửi trong 24 giờ, từ 400 thì chỉ còn gửi email tổng kết ----------

select count(*) from public.sent_emails where sent_at > now() - interval '1 day';

-- Dọn sổ, chạy đầu mỗi lượt.
delete from public.sent_emails where sent_at < now() - interval '2 days';

---------- Nhận một email điểm để gửi ----------

-- Chọn một Learner có điểm đã công bố ở một bài, rồi gộp mọi lượt chưa báo của người đó ở bài đó
-- vào một email. Khóa dòng của Learner để hai lượt chạy không tách thành hai email.
with released as (
  select a.id, a.learner_id, a.exam_id,
         case e.show_score when 'after_close' then greatest(a.submitted_at, e.closes_at)
                           else a.submitted_at end as released_at
  from public.attempts a
  join public.exams e on e.id = a.exam_id
  where a.submitted_at is not null and a.result_emailed_at is null
    and a.retry_of is null -- lượt luyện lại câu sai không gửi email
    and e.email_scores
    and (e.show_score = 'after_submit' or public.exam_finished(e.id))
), next as (
  select r.learner_id, r.exam_id
  from released r
  join public.users u on u.id = r.learner_id
  where r.released_at > now() - interval '2 days'
    and u.email_notifications
    and (select count(*) from public.sent_emails
         where user_id = u.id and kind = 'score' and sent_at > now() - interval '1 day') < 10
  order by r.released_at
  limit 1
  for update of u skip locked
), logged as (
  insert into public.sent_emails (user_id, kind) select learner_id, 'score' from next
)
update public.attempts a set result_emailed_at = now()
from next, released r
where r.id = a.id and r.learner_id = next.learner_id and r.exam_id = next.exam_id
  and r.released_at > now() - interval '2 days'
  and a.result_emailed_at is null
returning a.id, a.exam_id, a.learner_id, a.submitted_at, a.score, a.max_score;

---------- Nhận một thư mời để gửi ----------

with next as (
  select i.id, e.owner_id
  from public.invitations i
  join public.exams e on e.id = i.exam_id
  where i.invited_at is null
    and e.access <> 'private' and (e.closes_at is null or e.closes_at > now())
    and not exists (select 1 from public.users u
                    where lower(u.email) = i.email and not u.email_notifications)
    and not exists (select 1 from public.invitations d join public.exams de on de.id = d.exam_id
                    where d.email = i.email and d.declined_at is not null and de.owner_id = e.owner_id)
    and (select count(*) from public.sent_emails
         where user_id = e.owner_id and kind = 'invite' and sent_at > now() - interval '1 day') < 100
  order by i.created_at
  limit 1
  for update of i skip locked
), logged as (
  insert into public.sent_emails (user_id, kind) select owner_id, 'invite' from next
)
update public.invitations i set invited_at = now()
from next where i.id = next.id
returning i.id, i.email;

---------- Nhận một thư nhắc để gửi ----------

with next as (
  select i.id, e.owner_id
  from public.invitations i
  join public.exams e on e.id = i.exam_id
  where i.reminded_at is null
    and i.invited_at < now() - interval '12 hours'
    and e.access <> 'private' and (e.opens_at is null or e.opens_at <= now())
    and e.closes_at > now() and e.closes_at < now() + interval '24 hours'
    and not exists (select 1 from public.users u
                    where lower(u.email) = i.email and not u.email_notifications)
    and not exists (select 1 from public.invitations d join public.exams de on de.id = d.exam_id
                    where d.email = i.email and d.declined_at is not null and de.owner_id = e.owner_id)
    and not exists (select 1 from public.attempts a
                    join public.users u on u.id = a.learner_id
                    where a.exam_id = i.exam_id and lower(u.email) = i.email and a.submitted_at is not null)
    and not exists (select 1 from public.joinkeys k
                    left join public.attempts a on a.id = k.attempt_id
                    where k.code = i.joinkey and k.used_at is not null
                      and (a.id is null or a.submitted_at is not null))
  order by e.closes_at
  limit 1
  for update of i skip locked
), logged as (
  insert into public.sent_emails (user_id, kind) select owner_id, 'remind' from next
)
update public.invitations i set reminded_at = now()
from next where i.id = next.id
returning i.id, i.email;

---------- Nhận một email tổng kết để gửi ----------

-- Trả về mốc cũ (since) để ghi lại nếu gửi lỗi, và 0 giờ hôm nay theo giờ Việt Nam (until).
with day as (
  select date_trunc('day', now(), 'Asia/Ho_Chi_Minh') as today
), next as (
  select u.id, u.digest_sent_at as since, day.today as until
  from public.users u, day
  where u.role = 'lecturer' and u.email_notifications
    and u.digest_sent_at < day.today
    and now() >= day.today + interval '7 hours'
  order by u.digest_sent_at
  limit 1
  for update of u skip locked
)
update public.users u set digest_sent_at = next.until
from next where u.id = next.id
returning u.id, u.email, u.name, next.since, next.until;

-- Số bài nộp của từng bài kiểm tra. Không có dòng nào thì không gửi email.
prepare digest_exams (uuid, timestamptz, timestamptz) as -- id, since, until ở trên
select e.title, count(*)
from public.exams e
join public.attempts a on a.exam_id = e.id
where e.owner_id = $1 and a.submitted_at >= $2 and a.submitted_at < $3 and a.retry_of is null
group by e.id
order by e.title;
