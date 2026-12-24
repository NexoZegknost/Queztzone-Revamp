-- Các phiên bản của một câu có chung mã; phiên bản hiện hành là bản có created_at mới nhất.
create index on public.questions (number, created_at);
