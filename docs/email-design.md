# Thiết kế email thông báo

Trạng thái: **chờ duyệt**. Các bảng nằm ở `docs/data-model.sql` (PR 1), đăng nhập và quyền ở `docs/auth-design.md` (PR 5).

## Yêu cầu

- Gửi email thông báo cho Lecturer và Learner.
- Miễn phí, và chạy được khi chưa có tên miền riêng.

Khách chỉ nhập họ tên nên không có địa chỉ để gửi. Họ xem kết quả trên trang.

## Gửi những email nào

Bản đầu, là đề xuất chờ xác nhận:

| Email | Người nhận | Khi nào |
|---|---|---|
| Kết quả bài làm | Learner đã đăng nhập | trong khoảng 30 phút sau khi nộp |
| Tổng kết bài nộp | Lecturer | sau 7 giờ sáng, chỉ khi hôm trước có bài nộp |

Lecturer nhận một email tổng kết mỗi ngày, không phải mỗi bài một email. Một lớp 40 người nộp cùng lúc sẽ làm đầy hộp thư và tốn hạn mức gửi.

Để lại bản sau:

| Email | Cần có trước |
|---|---|
| Mời làm bài kiểm tra, kèm joinkey riêng cho từng người | Lecturer nhập được danh sách email người nhận |
| Nhắc sắp hết hạn cho người chưa nộp | danh sách người được mời ở trên |
| Đã có đáp án sau khi bài kiểm tra đóng | chỉ cần thêm một loại email |

Hai email đầu cần danh sách, vì hiện trang chưa có lớp học và chỉ biết một Learner khi người đó làm bài.

### Nội dung

```text
Tiêu đề: Kết quả: Kiểm tra chương 1

Chào Nguyễn Văn A,

Bạn được 8,5/10 điểm bài "Kiểm tra chương 1", nộp lúc 20:15 ngày 25/12/2026.

Xem lại bài làm: https://…

Tắt email thông báo: https://…/settings
```

```text
Tiêu đề: 25 bài nộp mới ngày 25/12/2026

Chào cô B,

- Kiểm tra chương 1: 18 bài
- Ôn tập học kỳ: 7 bài

Xem kết quả: https://…

Tắt email thông báo: https://…/settings
```

- Chữ thuần, không HTML.
- Email không chứa câu hỏi, đáp án, safekey, và không liệt kê tên hay điểm của từng học sinh cho Lecturer. Muốn xem phải mở trang, nơi quyền được kiểm tra.
- Liên kết không tự đăng nhập. Người khác nhận được email chuyển tiếp cũng không mở được bài.

## Gửi bằng gì

Dùng một tài khoản Gmail lập riêng cho trang, gửi qua SMTP của Google.

| | Miễn phí | Khi chưa có tên miền |
|---|---|---|
| **Gmail** (chọn) | [khoảng 500 email mỗi ngày](https://support.google.com/mail/answer/22839) | gửi được cho mọi người |
| [Resend](https://resend.com/docs/knowledge-base/account-quotas-and-limits) | 100 mỗi ngày, 3.000 mỗi tháng | [chỉ gửi được cho chính chủ tài khoản](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) |
| [Brevo](https://www.brevo.com/free-smtp-server) | 300 mỗi ngày | [địa chỉ gửi bị thay bằng địa chỉ của Brevo](https://help.brevo.com/hc/en-us/articles/14925263522578), dễ bị coi là thư rác |

Code chỉ biết SMTP. Khi có tên miền thì đổi sang dịch vụ khác bằng biến môi trường, không sửa code.

Đổi lại, dùng Gmail có ba điểm yếu:

- Người nhận thấy địa chỉ `…@gmail.com`.
- Vượt hạn mức thì Google chặn gửi từ 1 đến 24 giờ. Google cũng có thể khóa tài khoản nếu thấy gửi bất thường, nên không dùng Gmail cá nhân của bạn.
- Cần "mật khẩu ứng dụng", cách mà Google [không khuyến khích](https://support.google.com/mail/answer/185833) và tự thu hồi khi đổi mật khẩu tài khoản.

## Cách gửi

Một việc chạy mỗi 15 phút tìm những email còn thiếu rồi gửi. Trang nộp bài không chờ email và không biết gì về email.

```mermaid
flowchart LR
  T[Lịch 15 phút] -->|POST /api/jobs/emails| G[Server Go]
  G -->|tìm email còn thiếu| P[(Postgres)]
  G -->|SMTP| M[Gmail]
  M --> N[Learner, Lecturer]
```

1. **Chốt bài quá giờ.** Nộp những bài đã hết giờ mà học sinh đã đóng trang, bằng đúng hàm nộp bài của server. Không có bước này thì các bài đó không bao giờ có email kết quả.
2. **Tìm và nhận việc.** Một câu lệnh vừa chọn một email chưa gửi vừa ghi giờ gửi, dùng `for update skip locked`. Hai lượt chạy trùng nhau không gửi trùng.
3. **Gửi.** Mỗi email tối đa 10 giây.
4. **Nếu lỗi,** trả lại giá trị cũ, ghi log và dừng lượt này. Lượt sau thử lại. Email kết quả quá 2 ngày chưa gửi được thì bỏ.
5. Lặp lại bước 2 đến 4 cho tới khi hết việc hoặc đã chạy 1 phút.

Nếu server tắt đúng lúc đang gửi, email đó có thể mất. Chấp nhận được, vì kết quả luôn có trên trang và mất một email tốt hơn gửi hai lần.

Email tổng kết đếm các bài nộp từ lần tổng kết trước tới 0 giờ hôm nay, theo giờ Việt Nam.

### Hạn mức

- Tối đa 400 email kết quả trong 24 giờ, chừa phần còn lại của 500 cho email tổng kết. Phần vượt chờ lượt sau.
- Tối đa 10 email kết quả trong 24 giờ cho mỗi Learner, để một người làm lại nhiều lần không dùng hết hạn mức chung.

### Lịch chạy

Dùng [Vercel Schedules](https://vercel.com/docs/schedules/limits). Gói Hobby cho chạy mỗi 15 phút và 5.000 lượt mỗi tháng, ở đây dùng khoảng 3.000. Tính năng này còn beta. Vercel Cron Jobs loại cũ trên Hobby [chỉ chạy một lần mỗi ngày](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), nên nếu phải quay về cách đó thì email kết quả sẽ tới vào sáng hôm sau.

`POST /api/jobs/emails` kiểm tra `Authorization: Bearer <CRON_SECRET>`, thiếu hoặc sai thì trả `401`. Nếu server Go chạy ở nơi khác, dịch vụ hẹn giờ nào gọi được địa chỉ này cũng dùng được. Vercel chặn cổng SMTP 25 nhưng [cho dùng 465](https://vercel.com/kb/guide/serverless-functions-and-smtp).

## Tắt thông báo

Trong menu tài khoản có một công tắc "Nhận email thông báo", mặc định bật, áp dụng cho mọi loại email. Cuối mỗi email có liên kết tới công tắc đó.

## Dữ liệu cần thêm

Ba cột, không có bảng mới. PR 1 đã có sẵn ba cột này:

```sql
alter table public.users
  add email_notifications boolean not null default true,
  add digest_sent_at timestamptz not null default now(); -- mốc tổng kết gần nhất của Lecturer

alter table public.attempts
  add result_emailed_at timestamptz; -- null: chưa gửi email kết quả
```

Nhận một email kết quả để gửi:

```sql
with next as (
  select a.id
  from public.attempts a
  join public.users u on u.id = a.learner_id
  where a.submitted_at > now() - interval '2 days'
    and a.result_emailed_at is null
    and u.email_notifications
    and (select count(*) from public.attempts
         where result_emailed_at > now() - interval '1 day') < 400
    and (select count(*) from public.attempts
         where learner_id = u.id and result_emailed_at > now() - interval '1 day') < 10
  order by a.submitted_at
  limit 1
  for update of a skip locked
)
update public.attempts a set result_emailed_at = now()
from next where a.id = next.id
returning a.id;
```

## Biến môi trường

Repository công khai, nên giá trị thật chỉ nằm trong `.env` ở máy và phần cài đặt của nơi chạy server.

| Biến | Ví dụ |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` (luôn dùng cổng 465, TLS) |
| `SMTP_USER` | địa chỉ Gmail của trang |
| `SMTP_PASSWORD` | bí mật, mật khẩu ứng dụng |
| `CRON_SECRET` | bí mật, chuỗi ngẫu nhiên từ 16 ký tự |

Thiếu `SMTP_HOST` thì server in email ra log thay vì gửi. Lúc phát triển không cần tài khoản nào và không gửi nhầm cho người thật.

Dùng `net/smtp`, `net/mail` và `mime` có sẵn trong Go, không thêm thư viện. Không dùng `smtp.SendMail` vì hàm đó không có giới hạn thời gian. Tên và tiêu đề phải đi qua `mail.Address` và `mime.QEncoding`, để tên người dùng hay tên bài kiểm tra không chèn thêm được người nhận.

## Việc bạn cần làm trên Google

Làm một lần, khi bắt đầu viết code gửi email.

1. Tạo một tài khoản Gmail mới cho trang.
2. Bật xác minh 2 bước cho tài khoản đó.
3. Tạo [mật khẩu ứng dụng](https://myaccount.google.com/apppasswords) rồi chép vào `SMTP_PASSWORD` trong `.env`. Không gửi mật khẩu này vào khung chat hay đưa lên GitHub.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Lúc gửi | việc chạy mỗi 15 phút | gửi ngay khi nộp: nhanh hơn, nhưng người nộp phải chờ Gmail, và cả lớp nộp cùng lúc sẽ mở hàng chục kết nối |
| Ghi nhận đã gửi | một cột ở `attempts` và một ở `users` | bảng hàng đợi email: cần khi có email mời, vì người được mời có thể chưa có tài khoản |
| Tắt email | một công tắc chung | công tắc cho từng loại: chưa cần khi mỗi quyền chỉ có một loại |

## Đã kiểm tra

Chạy bằng code nháp:

- **Postgres 16 tạm thời với bản đầu của PR 1:** tám lượt chạy cùng lúc nhận tám bài khác nhau. Bài của khách, bài chưa nộp và người đã tắt email bị bỏ qua. Giới hạn 10 email mỗi người có tác dụng. Tổng kết đếm đúng và lần thứ hai không gửi lại. Với bản mới của PR 1 (có ngân hàng câu hỏi), các câu lệnh vẫn chạy được, mới thử trên bảng trống.
- **Go với máy chủ SMTP giả lập qua TLS:** email tiếng Việt tới nguyên vẹn. Tên và tiêu đề chứa `Bcc:` không thêm được người nhận. Máy chủ không trả lời thì dừng đúng hạn.

Chưa thử với Gmail thật và chưa thử lịch chạy trên Vercel. Bước chốt bài quá giờ cũng chưa chạy thử, vì hàm nộp bài chưa được viết.
