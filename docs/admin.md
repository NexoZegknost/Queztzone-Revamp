# Quản trị

Trang `/quan-tri` có hai mục: duyệt Lecturer và ẩn bài kiểm tra có nội dung xấu.

## Quy tắc

**Quản trị viên** (`users.is_admin`) chỉ đặt được bằng lệnh `go run . admin` ở server, cách làm ở [backend/README.md](../backend/README.md#đặt-quản-trị-viên). Trang web không có đường nào cấp quyền này. Quản trị viên cũng là Lecturer.

**Duyệt Lecturer:**

- Chọn vai trò Lecturer là gửi yêu cầu (`users.lecturer_request = 'pending'`). Trong lúc chờ, tài khoản vẫn là Learner và rút yêu cầu được.
- Không duyệt thì yêu cầu thành `rejected`. Người đó không tự xin lại được, nhưng quản trị viên vẫn duyệt lại được.
- Thu hồi quyền của một Lecturer cũng thành `rejected`, có tác dụng ngay, và mọi bài đang mở của người đó chuyển sang riêng tư. Dữ liệu được giữ. Duyệt lại thì người đó tự công bố lại từng bài.
- Không thu hồi được quyền của quản trị viên khác trên trang.
- Lecturer có từ trước khi có trang này vẫn giữ quyền.

**Ẩn bài:**

- Quản trị viên xem được nội dung mọi bài công khai và hạn chế: lời giới thiệu, quy tắc, các câu gói có thể bốc và lời giải. Bài riêng tư thì không xem được.
- Bài bị ẩn chuyển sang riêng tư, và Lecturer thấy lý do. Họ sửa được nhưng không công bố lại được cho tới khi quản trị viên bỏ ẩn. Bỏ ẩn xong bài vẫn riêng tư, Lecturer tự công bố.
- Như mọi bài riêng tư, lượt đang làm dở vẫn làm tiếp và kết quả cũ vẫn xem được.
- Constraint `exams_hidden_is_private` giữ bài bị ẩn luôn riêng tư, nên chỗ nào chặn `access = 'private'` cũng chặn bài bị ẩn mà không cần kiểm tra thêm.

## API

Quy ước chung như [api.md](api.md). Mọi đường dẫn cần phiên của quản trị viên (`401 not_signed_in`, `403 admin_only`). Hai danh sách trả mỗi lần 100 dòng từ `offset`, `q` để tìm.

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/admin/users?show=pending\|lecturer\|rejected&q=&offset=` | | `{ users, total }` |
| `PUT /api/admin/users/{id}/lecturer` | `{ approved }` | `{}`, hoặc `409 user_changed` nếu tài khoản không còn ở trạng thái đó |
| `GET /api/admin/exams?show=public\|restricted\|hidden&q=&offset=` | | `{ exams, total }` |
| `GET /api/admin/exams/{id}` | | bài kèm `description`, `rules`, `questions` |
| `PUT /api/admin/exams/{id}` | `{ hiddenReason }`, `null` để bỏ ẩn | `{}` |

## Chưa có

- Người làm bài chưa có nút báo cáo nội dung xấu, quản trị viên phải tự xem.
- Không gửi email khi có yêu cầu mới hay khi được duyệt.
- Ảnh trong bài bị ẩn vẫn mở được nếu biết đúng địa chỉ ảnh.
