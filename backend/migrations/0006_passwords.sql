-- Đăng nhập bằng tên đăng nhập và mật khẩu, bên cạnh Google.
alter table public.users
  alter column google_sub drop not null,
  alter column email drop not null, -- luôn là địa chỉ đã xác nhận, vì trang gửi điểm và liên kết đặt lại mật khẩu tới đây
  add column username text unique,  -- chữ thường
  add column password_hash text,    -- Argon2id kèm muối riêng, không giải ngược được
  add column pending_email text,    -- địa chỉ tự khai, chờ người nhận bấm xác nhận
  add column onboarded boolean not null default true, -- false: chưa khai thông tin sau khi đăng ký
  add check ((username is null) = (password_hash is null)),
  add check (google_sub is not null or username is not null);
create index on public.users (lower(email));

create table public.email_tokens (
  token_hash bytea primary key, -- SHA-256 của mã trong liên kết
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('confirm', 'reset')),
  email text not null, -- mã hết tác dụng nếu tài khoản đã đổi sang địa chỉ khác
  expires_at timestamptz not null
);
create index on public.email_tokens (user_id);
alter table public.email_tokens enable row level security;

-- Các lần thử còn được tính, để giới hạn đăng nhập, đăng ký và gửi thư. Server xóa dòng hết hạn.
create table public.recent_tries (
  key text not null, -- việc, kèm địa chỉ IP, tên đăng nhập hoặc email
  expires_at timestamptz not null
);
create index on public.recent_tries (key, expires_at);
create index on public.recent_tries (expires_at);
alter table public.recent_tries enable row level security;

alter table public.sent_emails drop constraint sent_emails_kind_check,
  add constraint sent_emails_kind_check check (kind in ('invite', 'remind', 'score', 'account'));
