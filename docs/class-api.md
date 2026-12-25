# API lớp học

Quy ước chung và dạng lỗi như [api.md](api.md). Lecturer tạo lớp, Learner vào lớp bằng mã, bài được giao cho cả lớp. Bảng `classes`, `class_members`, `class_exams` nằm ở `backend/migrations/0008_classes.sql`.

## Quy tắc

- **Mã lớp** gồm `LH-` và 8 ký tự ngẫu nhiên. Nhập mã ở trang chủ, mở `/lop/{mã}` hoặc quét mã QR. Nhập sai được đếm chung với các mã ngắn khác (60 lần trong 10 phút cho một địa chỉ IP). Vào lớp cần đăng nhập, khách không vào được.
- **Ngừng nhận học sinh** (`open: false`) hoặc đổi mã chỉ chặn người mới. Người trong lớp giữ nguyên.
- **Quyền vào bài giữ như cũ.** Giao bài không đổi `access`: bài riêng tư chưa hiện với học sinh, bài hạn chế và công khai hiện trong mục Lớp đang học. Ai có mã của bài hạn chế vẫn vào được dù không ở trong lớp.
- **Safekey** vẫn phải nhập.
- **Joinkey**: học sinh của lớp được làm một lượt không cần mã, giống người được mời có một mã. Các lượt sau cần mã. Người vừa ở trong lớp vừa được mời thì có thêm một lượt từ mã trong thư, nếu bài còn cho phép.
- **Kết quả** lấy lượt có tỉ lệ điểm cao nhất, không tính lượt luyện lại câu sai và lượt của khách. Lượt đã nộp mà chưa có điểm (chờ chấm) vẫn là đã nộp, nhưng không vào trung bình.
- Lecturer thấy điểm ngay, còn học sinh thấy theo `show_score` của bài.
- Bỏ giao, xóa học sinh khỏi lớp hoặc xóa lớp không xóa bài làm. Giao bài không tự gửi email, muốn gửi thì dùng mục Người được mời của bài.
- Tối đa 200 lớp mỗi Lecturer, 500 học sinh và 100 bài mỗi lớp.

| HTTP | `error` | Khi nào |
|---|---|---|
| 404 | `class_not_found` | sai mã, lớp ngừng nhận học sinh, hoặc lớp của Lecturer khác |
| 409 | `own_class` | Lecturer vào lớp của chính mình |
| 409 | `class_full`, `too_many_classes`, `too_many_class_exams` | vượt các mức tối đa ở trên |

## Người học

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/classes/{mã}` | | `FoundClass`, không cần đăng nhập |
| `POST /api/classes` | `{ code }` | `{}`, vào lớp; đã ở trong lớp thì không đổi gì |
| `GET /api/classes` | | `{ classes: JoinedClass[] }`, lớp mới vào trước, bài mới giao trước |
| `DELETE /api/classes/{id}` | | `{}`, rời lớp |

`POST /api/codes` với mã lớp trả về `{ kind: "class", classCode }` mà không kiểm tra lớp có tồn tại hay không.

## Lecturer

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/classes` | | `{ classes: ListedClass[] }`, mới nhất trước |
| `POST /api/manage/classes` | `{ title }` | `{ id }` |
| `GET /api/manage/classes/{id}` | | `OwnClass`, bài theo thứ tự giao |
| `PUT /api/manage/classes/{id}` | `{ title, open, newCode? }` | `{}` |
| `DELETE /api/manage/classes/{id}` | | `{}` |
| `POST /api/manage/classes/{id}/exams` | `{ examIds: string[] }` | `{}`, bỏ qua bài đã giao |
| `DELETE /api/manage/classes/{id}/exams/{exam}` | | `{}` |
| `DELETE /api/manage/classes/{id}/members/{member}` | | `{}` |

Các kiểu dữ liệu nằm ở [src/lib/classes.ts](../src/lib/classes.ts).
