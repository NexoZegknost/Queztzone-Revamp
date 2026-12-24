# Thiết kế email thông báo

Trạng thái: **chờ duyệt**. Câu lệnh SQL nằm ở [email-design.sql](email-design.sql). Các bảng khác ở `backend/migrations/0001_init.sql` (PR 1), đăng nhập và quyền ở `docs/auth-design.md` (PR 5).

## Yêu cầu

- Gửi email thông báo cho Lecturer và Learner.
- Miễn phí, và chạy được khi chưa có tên miền riêng.

- Bản đầu gồm cả thư mời và thư nhắc hạn, theo lựa chọn ngày 25/12/2026.

Khách chỉ nhập họ tên nên không có địa chỉ để gửi, trừ khi được Lecturer mời qua email. Họ xem kết quả trên trang.

## Gửi những email nào

| Email | Người nhận | Khi nào |
|---|---|---|
| Thư mời | người được Lecturer mời, không cần có tài khoản | trong khoảng 30 phút sau khi mời, nếu bài không ở chế độ riêng tư |
| Nhắc sắp hết hạn | người được mời mà chưa nộp bài | trong 24 giờ cuối trước hạn, một lần |
| Báo điểm | Learner đã đăng nhập | trong khoảng 30 phút sau khi điểm được công bố, nếu bài bật email báo điểm |
| Tổng kết bài nộp | Lecturer | sau 7 giờ sáng, chỉ khi hôm trước có bài nộp |

Lecturer nhận một email tổng kết mỗi ngày, không phải mỗi bài một email. Một lớp 40 người nộp cùng lúc sẽ làm đầy hộp thư và tốn hạn mức gửi.

Để lại bản sau: báo đã có đáp án khi đáp án được công bố sau điểm.

### Tùy chỉnh email báo điểm

Khi tạo hoặc sửa bài kiểm tra, cạnh phần công bố điểm có công tắc **Gửi email báo điểm cho Learner**, mặc định bật (`exams.email_scores`).

| Công bố điểm (`exams.show_score`) | Email báo điểm |
|---|---|
| ngay sau khi nộp | sau khi nộp |
| ẩn cho tới khi hết hạn | sau khi bài đóng và không còn ai đang làm, kể cả người được cộng giờ |

- Việc bài đã kết thúc hay chưa do hàm `exam_finished` ở PR 1 trả lời ngay lúc gửi, nên Lecturer dời hạn thì email cũng dời theo.
- Lượt luyện lại câu sai không gửi email và không tính vào tổng kết.
- Nhiều lượt chưa báo của một Learner ở cùng một bài được gộp vào một email. Nhờ vậy, bài cho làm nhiều lần không gửi hàng loạt email lúc hết hạn.
- Learner đã tắt email trong tài khoản thì không nhận, dù bài có bật.
- Lecturer vẫn thấy điểm và nhận email tổng kết như thường.

### Nội dung

```text
Tiêu đề: Mời làm bài: Kiểm tra chương 1

Cô B mời bạn làm bài "Kiểm tra chương 1".
Mở lúc: 19:00 ngày 27/12/2026.
Hạn nộp: 21:00 ngày 27/12/2026.

Làm bài: https://…
Joinkey của bạn: K7MP2XQ4 (chỉ dùng được một lần, đừng chia sẻ)

Không muốn nhận thư từ cô B nữa: https://…
```

```text
Tiêu đề: Sắp hết hạn: Kiểm tra chương 1

Bài "Kiểm tra chương 1" sẽ đóng lúc 21:00 ngày 27/12/2026 và bạn chưa nộp bài.

Làm bài: https://…
Joinkey của bạn: K7MP2XQ4

Nếu bạn đã làm bài khi chưa đăng nhập, hãy bỏ qua thư này.
Không muốn nhận thư từ cô B nữa: https://…
```

```text
Tiêu đề: Kết quả: Kiểm tra chương 1

Chào Nguyễn Văn A,

Bạn được 8,5/10 điểm bài "Kiểm tra chương 1", nộp lúc 20:15 ngày 25/12/2026.

Xem lại bài làm: https://…

Tắt email thông báo: https://…/settings
```

Có nhiều lượt thì mỗi lượt một dòng:

```text
Bạn đã làm bài "Kiểm tra chương 1" 2 lượt:

- 20:15 ngày 25/12/2026: 8,5/10 điểm
- 20:40 ngày 25/12/2026: 9/10 điểm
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
- Dòng "Mở lúc" chỉ có khi bài chưa mở, dòng "Hạn nộp" chỉ có khi bài có hạn.
- Điểm viết theo kiểu Việt Nam và có thể âm, ví dụ `-1,5/10`.
- Dòng joinkey chỉ có khi bài bật joinkey. Bài có safekey thì thư ghi "cần mã khóa do giảng viên cung cấp".
- Liên kết không tự đăng nhập. Người nhận email báo điểm chuyển tiếp không mở được bài làm. Joinkey thì khác: ai có mã trước cũng dùng được, nên thư nhắc đừng chia sẻ.

## Mời làm bài

Trong trang của mỗi bài kiểm tra, Lecturer có mục **Người được mời**:

- **Thêm:** dán nhiều email một lúc, cách nhau bằng dấu phẩy hoặc xuống dòng. Trang báo địa chỉ sai và bỏ địa chỉ trùng. Trước khi thêm, hỏi xác nhận "Gửi thư mời tới 38 người?".
- **Danh sách:** mỗi người có một trạng thái là chờ gửi, đã mời, đã nhắc, đã nộp, không nhận thư.
- **Gửi lại:** xóa giờ mời để thư đi lại, vẫn dùng joinkey cũ.
- **Xóa:** xóa luôn joinkey nếu mã chưa dùng, trong cùng một transaction.

Quy tắc:

1. Bài đang riêng tư (`access = 'private'`) thì thư chờ tới khi Lecturer chuyển sang hạn chế hoặc công khai, bài đã đóng thì không gửi. Bài chưa tới giờ mở vẫn gửi thư ngay, kèm giờ mở để học sinh chuẩn bị. Thư nhắc chỉ gửi khi bài đang mở.
2. Nếu bài bật joinkey, mỗi người được tạo một mã khi thư được gửi. Muốn cho thêm lượt thì Lecturer phát thêm mã như bình thường.
3. Thư nhắc không gửi nếu thư mời mới đi chưa đủ 12 giờ, hoặc bài không có hạn.
4. "Đã nộp" được nhận ra bằng joinkey đã dùng, hoặc bằng tài khoản Google trùng email được mời. Khách làm bài không có joinkey thì không nhận ra được, nên thư nhắc có dòng bỏ qua.
5. Tối đa 200 người cho mỗi bài, và 100 thư mời trong 24 giờ cho mỗi Lecturer. Phần vượt chờ hôm sau, trang báo trước cho Lecturer. Lecturer chỉ mời được cho bài của mình.
6. Thư mời không cấp quyền: ai có link vẫn làm được bài theo các tùy chọn của bài.
7. Link làm bài chứa mã bài kiểm tra (`exams.code`) tại lúc gửi. Nếu Lecturer đổi mã, link trong thư đã gửi hết tác dụng. Thư nhắc hoặc thư gửi lại sẽ mang mã mới. Email báo điểm dẫn tới lượt làm nên không bị ảnh hưởng.

"Đã mời" nghĩa là Gmail đã nhận thư để gửi. Địa chỉ không tồn tại thì thư báo lỗi về hộp thư Gmail của trang, chưa hiện trên danh sách.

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
  M --> N[Learner, Lecturer, người được mời]
```

1. **Chốt bài quá giờ.** Nộp những bài đã hết giờ mà học sinh đã đóng trang, bằng đúng hàm nộp bài của server. Không có bước này thì các bài đó không bao giờ có email báo điểm.
2. **Tìm và nhận việc.** Một câu lệnh vừa chọn một email chưa gửi vừa ghi giờ gửi, dùng `for update skip locked`. Hai lượt chạy trùng nhau không gửi trùng. Thứ tự ưu tiên: thư nhắc, thư mời, tổng kết, báo điểm.
3. **Gửi.** Mỗi email tối đa 10 giây.
4. **Nếu lỗi,** trả lại giá trị cũ, ghi log và dừng lượt này. Lượt sau thử lại. Riêng khi máy chủ từ chối hẳn địa chỉ người nhận thì ghi log và gửi email tiếp theo, không thử lại, để một địa chỉ sai không chặn cả hàng. Email báo điểm quá 2 ngày kể từ lúc công bố (giờ nộp, hoặc giờ đóng bài nếu điểm bị ẩn) mà chưa gửi được thì bỏ.
5. Lặp lại bước 2 đến 4 cho tới khi hết việc hoặc đã chạy 1 phút.

Nếu server tắt đúng lúc đang gửi, email đó có thể mất. Chấp nhận được: kết quả luôn có trên trang, thư mời thì Lecturer gửi lại được.

Email tổng kết đếm các bài nộp từ lần tổng kết trước tới 0 giờ hôm nay, theo giờ Việt Nam.

### Hạn mức

- Tối đa 400 thư mời, thư nhắc và email báo điểm cộng lại trong 24 giờ, chừa phần còn lại của 500 cho email tổng kết. Phần vượt chờ lượt sau.
- Hiện ai cũng tự đăng ký làm Lecturer được, nên mỗi Lecturer chỉ gửi được 100 thư mời trong 24 giờ. Không có giới hạn này thì một người có thể dùng trang để gửi thư rác, làm hết hạn mức chung hoặc khiến Google khóa tài khoản.
- Mỗi email được ghi một dòng vào `sent_emails` khi bắt đầu gửi, và mọi hạn mức đếm theo sổ này. Xóa lời mời, xóa bài hay bấm gửi lại không làm mới hạn mức. Sổ không chứa địa chỉ hay nội dung, dòng cũ hơn 2 ngày bị xóa.
- Tên Lecturer và tên bài trong thư bị cắt còn 100 ký tự và bỏ xuống dòng, để khó chèn nội dung quảng cáo vào thư mời.
- Thư mời gửi tới người chưa từng liên lạc dễ bị coi là thư rác hơn các loại khác. Nên dặn học sinh kiểm tra mục thư rác, và gửi thử một lớp trước.
- Bài ẩn điểm tới khi hết hạn thì cả lớp có email cùng lúc. Lớp đông hơn phần hạn mức còn lại sẽ nhận dần trong hôm sau.
- Tối đa 10 email báo điểm trong 24 giờ cho mỗi Learner, để một người làm lại nhiều lần không dùng hết hạn mức chung.

### Lịch chạy

Dùng [Vercel Schedules](https://vercel.com/docs/schedules/limits). Gói Hobby cho chạy mỗi 15 phút và 5.000 lượt mỗi tháng, ở đây dùng khoảng 3.000. Tính năng này còn beta. Vercel Cron Jobs loại cũ trên Hobby [chỉ chạy một lần mỗi ngày](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), nên nếu phải quay về cách đó thì email báo điểm sẽ tới vào sáng hôm sau.

`POST /api/jobs/emails` kiểm tra `Authorization: Bearer <CRON_SECRET>`, thiếu hoặc sai thì trả `401`. Nếu server Go chạy ở nơi khác, dịch vụ hẹn giờ nào gọi được địa chỉ này cũng dùng được. Vercel chặn cổng SMTP 25 nhưng [cho dùng 465](https://vercel.com/kb/guide/serverless-functions-and-smtp).

## Tắt thông báo

Trong menu tài khoản có một công tắc "Nhận email thông báo", mặc định bật, áp dụng cho mọi loại email. Cuối email báo điểm và tổng kết có liên kết tới công tắc đó.

Người được mời có thể chưa có tài khoản, nên thư mời và thư nhắc có liên kết riêng `/invitations/<id>/decline`. Trang này có một nút xác nhận, vì phần mềm quét thư hay tự mở liên kết. Xác nhận xong thì người đó không nhận thư mời và thư nhắc nào nữa từ Lecturer này.

## Dữ liệu cần thêm

Các bảng nằm ở PR 1. Phần email dùng `users.email_notifications`, `users.digest_sent_at` (mốc tổng kết gần nhất), `attempts.result_emailed_at`, `exams.show_score`, `exams.email_scores` và bảng `sent_emails`.

Bảng `invitations`, mỗi dòng là một người được mời vào một bài: email, joinkey đã cấp, giờ mời, giờ nhắc, giờ từ chối. Các câu lệnh tìm email cần gửi nằm ở [email-design.sql](email-design.sql).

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
| Ghi nhận đã gửi | cột giờ gửi ngay trên lời mời, bài làm và tài khoản | bảng hàng đợi email riêng: thêm một nơi phải giữ khớp với dữ liệu thật |
| Người nhận thư mời | danh sách email cho từng bài | lớp học có danh sách cố định: tiện hơn khi mời lặp lại, nhưng cần thêm bảng và màn hình quản lý lớp |
| Tắt email | một công tắc chung | công tắc cho từng loại: chưa cần khi mới có bốn loại email, và Lecturer đã tắt được email báo điểm theo từng bài |

## Đã kiểm tra

Chạy bằng code nháp, các câu lệnh SQL trên Postgres 16 tạm thời:

- **Thư mời và thư nhắc:** nhiều lượt chạy cùng lúc không nhận trùng. Bài riêng tư, bài đã đóng, người đã tắt email và người đã từ chối Lecturer đó không có thư mời. Thư nhắc bỏ qua người đã nộp, kể cả khách nộp bằng joinkey, và vẫn tới người đang làm dở. Từ chối ở một bài thì bài khác của cùng Lecturer cũng không nhắc.
- **Hạn mức:** Lecturer thứ nhất dừng ở 100 thư mời, xóa lời mời rồi mời lại không gửi thêm được, còn Lecturer khác vẫn gửi được.
- **Báo điểm:** điểm còn ẩn thì không gửi. Bài đã đóng mà còn người được cộng giờ đang làm thì vẫn chờ, xong mới gửi. Lượt luyện lại câu sai không gửi. Ba lượt của một người gộp vào một email, kể cả khi bốn lượt chạy cùng lúc. Bài tắt email báo điểm, bài làm của khách và người đã tắt email bị bỏ qua. Giới hạn 10 email mỗi người có tác dụng.
- **Tổng kết:** trước 7 giờ sáng không gửi, lượt luyện lại không được đếm, bài nộp đúng 0 giờ được tính sang ngày sau, chạy lại không gửi lần hai.
- **Go với máy chủ SMTP giả lập qua TLS:** email tiếng Việt tới nguyên vẹn. Tên và tiêu đề chứa `Bcc:` không thêm được người nhận. Máy chủ không trả lời thì dừng đúng hạn.

Chưa thử với Gmail thật và chưa thử lịch chạy trên Vercel. Bước chốt bài quá giờ cũng chưa chạy thử, vì hàm nộp bài chưa được viết.
