# Thiết kế dữ liệu

Trạng thái: **chờ duyệt**. SQL đầy đủ ở [data-model.sql](data-model.sql). Khi backend Go bắt đầu nối database, file đó sẽ thành migration đầu tiên.

## Phạm vi

- Giáo viên đăng nhập, tạo đề và xem kết quả. Học sinh mở link, nhập tên và làm bài, không cần tài khoản.
- Bắt đầu với trắc nghiệm, một hoặc nhiều đáp án đúng. Thêm dạng câu hỏi mới mà không phải thêm bảng.
- Đáp án đúng không được gửi tới trình duyệt của học sinh trước khi nộp bài.

Hai điểm đầu là giả định, bạn chưa xác nhận.

## Backend và database

```mermaid
flowchart LR
  B[Trình duyệt] --> G[Server Go]
  G -->|lúc phát triển| P[(Postgres)]
  G -->|khi chạy thật| S[(Supabase Postgres)]
```

Hai nơi dùng chung một schema và chỉ khác biến môi trường `DATABASE_URL`. Supabase ở đây chỉ là nơi đặt Postgres: không dùng Supabase Auth hay Data API, vì Postgres thường không có hai thứ đó. Dữ liệu không đồng bộ giữa hai bên.

Để nối tới Supabase miễn phí từ máy chủ chỉ có IPv4, dùng chuỗi kết nối **Session pooler** (cổng 5432). Kết nối trực tiếp của gói miễn phí chỉ có IPv6, còn Transaction pooler (cổng 6543) không hỗ trợ prepared statement ([tài liệu](https://supabase.com/docs/guides/database/connecting-to-postgres)). Thêm `sslmode=require` vào chuỗi kết nối.

## Các bảng

```mermaid
erDiagram
  teachers ||--o{ sessions : "đăng nhập"
  teachers ||--o{ quizzes : "tạo"
  quizzes ||--o{ questions : "gồm"
  questions ||--o| question_keys : "có đáp án"
  quizzes ||--o{ attempts : "có bài làm"
```

| Bảng | Mỗi dòng là | Cột chính |
|---|---|---|
| `teachers` | một giáo viên | email, mật khẩu đã băm |
| `sessions` | một phiên đăng nhập | mã băm của token, giờ hết hạn |
| `quizzes` | một đề | tiêu đề, đã mở hay chưa, giới hạn phút, hạn nộp, khi nào cho xem đáp án |
| `questions` | một câu hỏi | thứ tự, `type`, đề bài, `content` (JSON), điểm |
| `question_keys` | đáp án của một câu | `answer` (JSON), lời giải |
| `attempts` | một lượt làm bài | tên học sinh, `answers` (JSON), giờ bắt đầu, giờ nộp, điểm |

`prompt`, nội dung phương án và lời giải là Markdown, để sau này chèn được công thức và ảnh.

## Dạng câu hỏi

Phần khác nhau giữa các dạng nằm trong ba khối JSON. Với trắc nghiệm:

```go
// questions.content: gửi cho học sinh
type MultipleChoiceContent struct {
	Options  []Option `json:"options"`
	Multiple bool     `json:"multiple"` // true: chọn được nhiều phương án
}

type Option struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

// question_keys.answer: chỉ server và chủ đề đọc được
type MultipleChoiceKey struct {
	Correct []string `json:"correct"`
}

// attempts.answers[questionID]: học sinh gửi lên
type MultipleChoiceResponse struct {
	Selected []string `json:"selected"`
}
```

Thêm một dạng mới gồm bốn việc: mở rộng `check` của cột `type`, khai báo ba kiểu trên, viết hàm chấm và viết giao diện. Dự kiến:

| Dạng | `content` | `answer` |
|---|---|---|
| Đúng/sai | dùng luôn trắc nghiệm với hai phương án | |
| Điền khuyết | số chỗ trống | các đáp án chấp nhận cho từng chỗ |
| Ghép cặp | hai cột | các cặp đúng |
| Sắp xếp | các mục đã xáo trộn | thứ tự đúng |
| Tự luận | (trống) | gợi ý chấm |

Tự luận cần giáo viên chấm tay. Khi làm dạng này sẽ phải thêm cột điểm từng câu vào `attempts` và cho phép bài đã nộp nhưng chưa có điểm.

## Chấm điểm

Chấm trên server Go, bằng một hàm cho mỗi dạng câu hỏi.

```go
func scoreMultipleChoice(key MultipleChoiceKey, response MultipleChoiceResponse, points float64) float64 {
	selected := slices.Compact(slices.Sorted(slices.Values(response.Selected)))
	correct := slices.Sorted(slices.Values(key.Correct))
	if len(correct) > 0 && slices.Equal(selected, correct) {
		return points
	}
	return 0
}
```

- Câu nhiều đáp án: chọn đúng tất cả mới có điểm. Bỏ trống được 0 điểm, sai không bị trừ.
- Điểm mỗi câu có tối đa hai chữ số thập phân, ví dụ 0,25.
- Tổng điểm tối đa là tổng `points` các câu, không lưu riêng.

## Luồng làm bài

Trình duyệt của học sinh chỉ nói chuyện với server Go, không bao giờ gọi thẳng database hay Supabase.

1. **Bắt đầu.** Server kiểm tra đề đã mở và còn hạn, tạo `attempts`, rồi lưu `id` của lượt làm vào cookie `httpOnly`. `id` này là UUID ngẫu nhiên và là thứ duy nhất chứng minh bài làm thuộc về học sinh đó, nên không đưa vào URL.
2. **Lấy đề.** Server chỉ đọc `questions`, không đọc `question_keys`.
3. **Lưu tạm.** Server ghi `answers` nếu bài chưa nộp.
4. **Nộp.** Server chấm rồi ghi câu trả lời, điểm và giờ nộp trong một lệnh `update ... where submitted_at is null`, nên bấm nộp hai lần không ghi đè.
5. **Xem lại.** Server trả đáp án và lời giải tùy theo `show_answers`.

Hết giờ được tính từ `started_at` trên server, không theo đồng hồ của trình duyệt. Quá giờ thì server không nhận câu trả lời mới và chấm phần đã lưu. Nếu học sinh đóng trang, bài được chốt vào lần kế tiếp học sinh hoặc giáo viên mở nó, không cần tác vụ chạy nền.

## Tùy chọn của từng đề

| Tùy chọn | Mặc định | Giá trị khác |
|---|---|---|
| `time_limit_minutes` | không giới hạn | số phút |
| `closes_at` | không có hạn | thời điểm đóng đề |
| `show_answers` | `after_submit`: ngay sau khi nộp | `after_close`: sau hạn nộp; `never`: chỉ xem điểm |

## Phân quyền

| | Đề và câu hỏi | Đáp án | Bài làm |
|---|---|---|---|
| Học sinh | đọc đề đã mở | theo `show_answers`, sau khi nộp | chỉ bài của mình |
| Giáo viên | toàn quyền với đề của mình | toàn quyền với đề của mình | xem, xóa bài thuộc đề của mình |

- **Server Go kiểm tra quyền.** Mọi truy vấn của giáo viên phải lọc theo `owner_id` lấy từ phiên đăng nhập, không lấy từ dữ liệu trình duyệt gửi lên. Mỗi đường dẫn cần một test thử truy cập đề của người khác.
- **Đăng nhập** bằng email và mật khẩu. Mật khẩu băm bằng bcrypt. Token phiên là chuỗi ngẫu nhiên trong cookie `httpOnly`, `Secure`, `SameSite=Lax`. Database chỉ giữ mã băm của token.
- **Chặn Data API của Supabase.** Mọi bảng bật RLS và không có policy nào, nên khóa công khai của Supabase không đọc hay ghi được gì. Server Go phải kết nối bằng tài khoản đã tạo bảng (`postgres`). Tài khoản khác sẽ thấy các bảng trống.
- `DATABASE_URL` có toàn quyền với dữ liệu, chỉ đặt trong biến môi trường của server Go.

## Sửa đề sau khi đã có bài làm

Database chặn thêm, sửa và xóa câu hỏi khi đề đã có lượt làm, để bài cũ luôn khớp với đề. Muốn đổi thì nhân bản thành đề mới. Riêng đáp án và lời giải vẫn sửa được, và server chấm lại các bài đã nộp.

Xóa đề sẽ xóa luôn mọi bài làm của đề đó, nên giao diện cần hỏi xác nhận.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Nhiều dạng câu hỏi | một bảng với cột JSON | mỗi dạng một bảng: thêm dạng nào cũng phải thêm bảng và phép nối |
| Giấu đáp án | bảng riêng | cùng bảng với câu hỏi: chỉ một câu `select *` sơ ý là lộ đáp án |
| Câu trả lời | một cột JSON trong `attempts` | mỗi câu một dòng: nộp bài cần transaction. Thống kê từng câu vẫn làm được với `jsonb_each` |
| Chấm điểm | Go | hàm SQL: khó viết test hơn |
| Đăng nhập | bảng `teachers`, `sessions` | Supabase Auth: có sẵn quên mật khẩu và đăng nhập Google, nhưng lúc phát triển với Postgres thường sẽ không có |
| Kiểm tra quyền | trong Go | policy RLS theo từng giáo viên: thêm một lớp chặn, đổi lại mỗi request phải đặt danh tính người dùng trong transaction |

## Giới hạn

- Không có tài khoản thì không chặn được học sinh làm lại bằng tên khác hoặc mạo tên. Với `after_submit`, học sinh nộp trước có thể chuyển đáp án cho bạn. Bài kiểm tra lấy điểm nên dùng `after_close`.
- Chưa có chức năng quên mật khẩu, vì cần dịch vụ gửi email. Trước mắt phải đặt lại thủ công.
- Chưa có: tài khoản học sinh, lớp học, ngân hàng câu hỏi, xáo trộn câu hỏi, mã vào đề. Sẽ thêm khi cần.

## Đã kiểm tra

Chạy `data-model.sql` trên Postgres 16 tạm thời, một lần với Postgres thường và một lần với các vai trò `anon`, `authenticated` có quyền mặc định như Supabase. Kết quả ở cả hai: bảng tạo được, câu hỏi bị khóa khi đã có bài làm, nộp lần hai không ghi đè, xóa tài khoản giáo viên thì đề và bài làm bị xóa theo. Ở lần thứ hai, `anon` và `authenticated` không đọc hay ghi được bảng nào. Hàm chấm điểm đã chạy với các trường hợp đúng, thiếu, thừa, sai, trùng và bỏ trống.

Chưa chạy trên một dự án Supabase thật.
