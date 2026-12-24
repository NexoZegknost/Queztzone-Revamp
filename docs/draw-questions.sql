-- Bốc câu cho một phần của gói. Kết quả: mỗi dòng là một đơn vị, tức một câu đơn hoặc cả một nhóm.
-- Server chạy lần lượt từng phần khi bắt đầu lượt làm. Bốc được ít hơn draw_count thì không cho bắt đầu.
-- $1 ngân hàng, $2 chương, $3 mức độ, $4 dạng câu, $5 cách bốc, $6 group_size, $7 draw_count,
-- $8 bài kiểm tra, $9 người làm (null nếu là khách)
prepare draw_part (uuid, uuid, smallint, text, text, integer, integer, uuid, uuid) as
with pool as (
  select q.number, q.type, q.status, q.group_id is not null as grouped,
         coalesce(q.group_id, q.id) as unit_id
  from public.questions q
  left join public.question_groups g on g.id = q.group_id
  where q.bank_id = $1 and q.status <> 'archived'
    and ($2 is null or coalesce(g.chapter_id, q.chapter_id) = $2)
    and ($3 is null or (case when g.id is null then q.level else g.level end) = $3)
)
select unit_id, grouped
from pool
group by unit_id, grouped
having bool_and(status = 'active') -- nhóm còn câu soạn dở thì chưa được bốc
  and ($4 is null or bool_and(type = $4))
  and ($5 = 'all' or case when grouped then count(*) = $6 else $6 is null end)
  and ($5 <> 'split' or not bool_or(number in (
    select seen.number
    from public.attempts a
    join public.attempt_questions aq on aq.attempt_id = a.id
    join public.questions seen on seen.id = aq.question_id
    where a.exam_id = $8 and a.learner_id = $9)))
order by random()
limit $7;
