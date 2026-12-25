-- Quản trị: duyệt Lecturer và ẩn bài kiểm tra. Lecturer có từ trước vẫn giữ quyền.
alter table public.users
  add column is_admin boolean not null default false, -- chỉ lệnh `go run . admin` đặt được
  add column lecturer_request text check (lecturer_request in ('pending', 'rejected')); -- null: chưa xin, hoặc đã được duyệt

-- Bài bị ẩn luôn ở chế độ riêng tư, nên mọi chỗ chặn bài riêng tư cũng chặn bài bị ẩn.
alter table public.exams
  add column hidden_reason text check (hidden_reason <> ''), -- null: không bị ẩn
  add constraint exams_hidden_is_private check (hidden_reason is null or access = 'private');
