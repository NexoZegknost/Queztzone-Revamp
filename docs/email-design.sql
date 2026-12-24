-- Bản thiết kế, chưa phải migration. Giải thích ở docs/email-design.md.

---------- Bảng thêm vào docs/data-model.sql ----------

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  joinkey text unique references public.joinkeys (code) on delete set null,
  invited_at timestamptz,  -- null: chờ gửi thư mời
  reminded_at timestamptz, -- null: chưa nhắc
  declined_at timestamptz, -- khác null: người này không muốn nhận thư mời nữa
  created_at timestamptz not null default now(),
  unique (exam_id, email)
);
create index on public.invitations (email);
alter table public.invitations enable row level security;

---------- Số email đã gửi trong 24 giờ, từ 400 thì dừng lượt chạy ----------

select (select count(*) from public.attempts where result_emailed_at > now() - interval '1 day')
     + (select count(*) from public.invitations where invited_at > now() - interval '1 day')
     + (select count(*) from public.invitations where reminded_at > now() - interval '1 day');

---------- Nhận một email kết quả để gửi ----------

with next as (
  select a.id
  from public.attempts a
  join public.users u on u.id = a.learner_id
  where a.submitted_at > now() - interval '2 days'
    and a.result_emailed_at is null
    and u.email_notifications
    and (select count(*) from public.attempts
         where learner_id = u.id and result_emailed_at > now() - interval '1 day') < 10
  order by a.submitted_at
  limit 1
  for update of a skip locked
)
update public.attempts a set result_emailed_at = now()
from next where a.id = next.id
returning a.id;

---------- Nhận một thư mời để gửi ----------

with next as (
  select i.id
  from public.invitations i
  join public.exams e on e.id = i.exam_id
  where i.invited_at is null
    and e.published and (e.closes_at is null or e.closes_at > now())
    and not exists (select 1 from public.users u
                    where lower(u.email) = i.email and not u.email_notifications)
    and not exists (select 1 from public.invitations d join public.exams de on de.id = d.exam_id
                    where d.email = i.email and d.declined_at is not null and de.owner_id = e.owner_id)
  order by i.created_at
  limit 1
  for update of i skip locked
)
update public.invitations i set invited_at = now()
from next where i.id = next.id
returning i.id, i.email;

---------- Nhận một thư nhắc để gửi ----------

with next as (
  select i.id
  from public.invitations i
  join public.exams e on e.id = i.exam_id
  where i.reminded_at is null and i.declined_at is null
    and i.invited_at < now() - interval '12 hours'
    and e.published and (e.opens_at is null or e.opens_at <= now())
    and e.closes_at > now() and e.closes_at < now() + interval '24 hours'
    and not exists (select 1 from public.users u
                    where lower(u.email) = i.email and not u.email_notifications)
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
)
update public.invitations i set reminded_at = now()
from next where i.id = next.id
returning i.id, i.email;
