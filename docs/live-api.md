# API đấu trường trực tiếp

Quy ước chung và dạng lỗi như [api.md](api.md). Lecturer mở phòng, cả lớp vào chờ, mọi người thấy từng câu cùng lúc và xem bảng xếp hạng sau mỗi câu. Bảng `live_rooms` nằm ở `backend/migrations/0012_live_arena.sql`.

## Quy tắc

- Chỉ dành cho đấu trường, bật bằng `live` trong thiết lập của bài. Đã có lượt làm hoặc đang mở phòng thì không đổi được nữa. Bài riêng tư và bài có câu tự luận không mở phòng được.
- Học sinh vào bài như bình thường (đăng nhập, joinkey, safekey, lớp học), nhưng chỉ khi đang mở phòng. Vào sau khi thi đã bắt đầu vẫn được, các câu đã qua được 0 điểm.
- Lượt thi là một lượt làm bài bình thường, nên kết quả, thống kê, email và lớp học dùng được ngay. Mỗi người thi một bài một lần. Phòng thứ hai của cùng bài dành cho người chưa thi.
- **Cả phòng chung một đề:** người đầu tiên vào phòng bốc đề, người sau nhận đúng đề đó, cùng thứ tự câu và phương án.
- **Server giữ giờ.** Lecturer bấm mở câu thì câu mở sau 4 giây. Màn hình hỏi server 2 giây một lần nên biết trước giờ mở, rồi lấy câu đúng lúc đó. Trước giờ mở, server không gửi nội dung câu.
- Hết giờ, server còn nhận câu trả lời thêm 2 giây rồi mới gửi đáp án. Từ lúc gửi đáp án thì không nhận câu trả lời nữa. Ai chưa chốt được tính là bỏ trống.
- Trong lúc câu đang mở, không ai được biết đúng sai, kể cả màn hình của Lecturer vì màn hình đó thường được chiếu lên.
- Đóng câu sớm: còn người chưa chốt thì họ có 3 giây, mọi người đã chốt thì có đáp án ngay. Màn hình của Lecturer tự đóng câu khi mọi người đã chốt.
- Bài tới giờ đóng khi đang thi thì cả phòng làm nốt câu đang mở, không mở thêm câu mới được. Bài được nộp khi Lecturer kết thúc.
- Kết thúc thì mọi bài được nộp. Hủy phòng khi chưa mở câu nào thì xóa các lượt vừa vào và trả lại joinkey. Phòng bỏ không quá 6 giờ được kết thúc cùng lúc với việc gửi email định kỳ.
- Cách tính điểm như đấu trường thường, xem [data-model.md](data-model.md#chế-độ).

| HTTP | `error` | Khi nào |
|---|---|---|
| 409 | `no_room` | vào bài hoặc điều khiển khi chưa mở phòng |
| 409 | `no_players` | mở câu khi chưa có ai trong phòng |
| 409 | `live` | mở lượt thi trực tiếp bằng `POST /api/exams/{code}/attempt` |
| 409 | `essay_in_arena` | mở phòng khi gói vừa có thêm câu tự luận |
| 409 | `exam_private` | mở phòng cho bài riêng tư |

## Người học

`POST /api/exams/{code}/attempts` để vào phòng, sau đó:

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/exams/{code}/live?seen=` | `seen` là `version` nhận lần trước | `PlayerLive`; `version` không đổi thì bỏ bớt câu hỏi, bảng xếp hạng và tên |
| `POST /api/exams/{code}/live/answer` | `{ position, answer }` | `{ saved }`, `false` là đã hết giờ; gửi lại lần nữa vẫn giữ câu trả lời đầu |

Bảng xếp hạng gồm 5 người đầu và chính người đang xem.

## Lecturer

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/live` | | `Room`, `room` là phòng mới nhất hoặc `null`; bảng xếp hạng gồm 10 người đầu |
| `POST /api/manage/exams/{id}/live` | | `{}`, mở phòng; đang mở thì không đổi gì |
| `POST /api/manage/exams/{id}/live/next` | `{ position }`, câu đang thấy, 0 ở phòng chờ | `{}`, mở câu kế tiếp; bấm hai lần chỉ mở một câu |
| `POST /api/manage/exams/{id}/live/close` | `{ position }` | `{}`, đóng câu sớm |
| `POST /api/manage/exams/{id}/live/end` | | `{}`, kết thúc hoặc hủy phòng |

`phase` lần lượt là `lobby`, rồi `ready`, `question`, `answer` cho từng câu, cuối cùng là `ended`. Các kiểu dữ liệu nằm ở [src/lib/live.ts](../src/lib/live.ts).

## Chịu tải

Đo ngày 2026-12-25 bằng người chơi giả lập trên một máy, một server Go và **một** kết nối tới Postgres, mỗi câu truy vấn chậm thêm khoảng 2 ms. Chưa đo trên Vercel và Supabase thật.

| | 40 người | 200 người |
|---|---|---|
| Nhận câu sau giờ mở | 0,18 giây | khoảng 0,8 giây |
| Lệch nhau giữa các máy | dưới 5 ms | khoảng 5 ms |
| Chốt câu trả lời | 95% dưới 26 ms | chậm nhất khoảng 3 giây |
| Tất cả vào phòng cùng lúc | 2,1 giây | 10,9 giây |
| Kết thúc và nộp bài | 0,7 giây | 3,5 giây |

Mỗi người gửi khoảng 0,5 yêu cầu mỗi giây, nên 40 người thi 20 phút tốn khoảng 24.000 yêu cầu. Nhớ tính vào hạn mức của gói Vercel miễn phí. Mỗi server giữ câu hỏi và bảng xếp hạng của từng giai đoạn trong bộ nhớ, nên cả lớp hỏi cùng lúc chỉ tốn một lần đọc đề.
