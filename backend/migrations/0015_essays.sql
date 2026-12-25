-- Tự luận: bài đã nộp nhưng còn câu chờ giáo viên chấm thì chưa có điểm (score là null).
alter table public.attempts drop constraint attempts_check1; -- (submitted_at is null) = (score is null)
alter table public.attempts add constraint attempts_score_after_submit check (score is null or submitted_at is not null);
alter table public.attempts add column graded_at timestamptz; -- lúc câu tự luận cuối cùng được chấm; null: không phải chấm tay
create index attempts_ungraded on public.attempts (exam_id) where submitted_at is not null and score is null;

-- Nhận xét của giáo viên khi chấm.
alter table public.attempt_questions add column comment text not null default '' check (char_length(comment) <= 2000);
