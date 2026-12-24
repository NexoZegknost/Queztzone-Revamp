# Thiết kế dữ liệu

Trạng thái: **chờ duyệt**. SQL đầy đủ ở [data-model.sql](data-model.sql). Khi backend Go bắt đầu nối database, file đó sẽ thành migration đầu tiên.

## Phạm vi

- Đăng nhập bằng Google, có hai quyền:
  - **Lecturer** tạo đề và xem kết quả.
  - **Learner** làm bài và xem lại các bài mình đã làm.
- Khách làm bài không cần đăng nhập, nhưng phải ghi danh ở mỗi lượt làm bài.
- Bắt đầu với trắc nghiệm, một hoặc nhiều đáp án đúng. Thêm dạng câu hỏi mới mà không phải thêm bảng.
- Đề bài, phương án và lời giải đều chèn được ảnh, bảng và công thức LaTeX.
- Đáp án đúng không được gửi tới trình duyệt của học sinh trước khi nộp bài.

Trong tài liệu này, "giáo viên" là Lecturer, còn "học sinh" là Learner hoặc khách.

## Backend và database

```mermaid
flowchart LR
  B[Trình duyệt] --> G[Server Go]
  G -->|lúc phát triển| P[(Postgres)]
  G -->|khi chạy thật| S[(Supabase Postgres)]
```

Hai nơi dùng chung một schema và chỉ khác biến môi trường `DATABASE_URL`. Supabase chỉ là nơi đặt Postgres và [kho ảnh](#ảnh): không dùng Supabase Auth hay Data API, vì Postgres thường không có hai thứ đó. Dữ liệu không đồng bộ giữa hai bên.

Để nối tới Supabase miễn phí từ máy chủ chỉ có IPv4, dùng chuỗi kết nối **Session pooler** (cổng 5432). Kết nối trực tiếp của gói miễn phí chỉ có IPv6, còn Transaction pooler (cổng 6543) không hỗ trợ prepared statement ([tài liệu](https://supabase.com/docs/guides/database/connecting-to-postgres)). Thêm `sslmode=require` vào chuỗi kết nối.

## Các bảng

```mermaid
erDiagram
  users ||--o{ sessions : "đăng nhập"
  users ||--o{ quizzes : "tạo"
  users |o--o{ attempts : "làm bài"
  users ||--o{ images : "tải lên"
  quizzes ||--o{ questions : "gồm"
  questions ||--o| question_keys : "có đáp án"
  quizzes ||--o{ attempts : "có bài làm"
```

| Bảng | Mỗi dòng là | Cột chính |
|---|---|---|
| `users` | một tài khoản Google | mã tài khoản Google, email, tên, quyền |
| `sessions` | một phiên đăng nhập | mã băm của token, giờ hết hạn |
| `quizzes` | một đề | tiêu đề, đã mở hay chưa, giới hạn phút, hạn nộp, khi nào cho xem đáp án |
| `questions` | một câu hỏi | thứ tự, `type`, đề bài, `content` (JSON), điểm |
| `question_keys` | đáp án của một câu | `answer` (JSON), lời giải |
| `attempts` | một lượt làm bài | tài khoản (trống nếu là khách), tên người làm, `answers` (JSON), giờ bắt đầu, giờ nộp, điểm |
| `images` | một ảnh đã tải lên | chủ ảnh, định dạng, dung lượng |

## Hình ảnh, bảng và công thức

Đề bài, phương án và lời giải đều là Markdown. Ảnh, bảng và công thức nằm ngay trong văn bản, nên dạng câu hỏi nào cũng dùng được:

```markdown
Cho tam giác như hình, biết $AB = 3$ và $AC = 4$. Tính $BC$.

![Tam giác ABC vuông tại A](/images/0b6f3c1e-8a52-4f7e-9d43-5c1a7e2f9b10)
```

### Công thức

- `$...$` là công thức trong dòng, `$$...$$` trên các dòng riêng là công thức đứng riêng. Muốn viết ký hiệu đô la thì gõ `\$`.
- Database giữ nguyên mã LaTeX. Trình duyệt hiển thị bằng [KaTeX](https://katex.org), qua `react-markdown`, `remark-gfm`, `remark-math` và `rehype-katex`. Server Go không xử lý công thức.
- Công thức hóa học viết bằng `\ce{2H2 + O2 -> 2H2O}`, cần nạp thêm `katex/contrib/mhchem`. Phải cài `katex` bản 0.16, trùng với bản mà `rehype-katex` 7 dùng. Với bản 0.19, `\ce` báo lỗi vì có hai bản KaTeX song song.
- Không bật HTML trong Markdown và không bật `trust` của KaTeX, để nội dung đề không chèn được mã độc.
- KaTeX hỗ trợ phần lớn, không phải toàn bộ LaTeX. Hình vẽ TikZ phải chèn dưới dạng ảnh. Màn hình soạn đề cần xem trước để thấy lỗi công thức.

### Bảng

```markdown
| $x$ | $-1$ | $0$ | $1$ |
|:---:|:---:|:---:|:---:|
| $y$ | $1$ | $0$ | $1$ |
```

- Dùng bảng của Markdown (GFM), qua `remark-gfm` với `singleTilde: false` để dấu `~` trong bài không biến thành gạch ngang chữ. Trong ô chèn được công thức, công thức hóa học và ảnh. Mỗi cột căn trái, giữa hoặc phải.
- Trong công thức nằm ở ô bảng, không gõ ký hiệu `|` vì nó bị hiểu là hết ô, còn `\|` thì hiển thị thành hai gạch ‖. Giá trị tuyệt đối viết là `\lvert x \rvert`. Trình soạn đề nên tự đổi.
- Không gộp được ô và không xuống dòng được trong ô. Bảng cần những thứ đó, như bảng biến thiên, thì viết bằng môi trường `array` của LaTeX hoặc chèn ảnh.

### Ảnh

1. Trình duyệt thu nhỏ ảnh còn tối đa 1600 px mỗi chiều rồi gửi tới server Go.
2. Server kiểm tra người gửi là Lecturer, dung lượng tối đa 2 MB, và nội dung file đúng là PNG, JPEG hoặc WebP. Không nhận SVG vì có thể chứa mã chạy được.
3. Server lưu file vào kho, tạo dòng trong `images` và trả về đường dẫn `/images/<id>` để chèn vào bài.
4. Khi có người mở `/images/<id>`, server trả file hoặc chuyển hướng tới kho.

| | Lúc phát triển | Khi chạy thật |
|---|---|---|
| Kho ảnh | thư mục trên máy | bucket công khai trên Supabase Storage |
| `/images/<id>` | server Go trả file | server Go chuyển hướng tới Storage |

Đề chỉ chứa đường dẫn `/images/<id>`, nên đổi kho ảnh không phải sửa đề. Để ghi vào Storage, server Go cần thêm secret key của Supabase. Khóa này cũng chỉ đặt trong biến môi trường của server.

- **Ảnh không bao giờ bị ghi đè.** Thay ảnh là tạo `id` mới, nên bài đã làm vẫn khớp với ảnh cũ và trình duyệt có thể lưu ảnh lâu dài.
- **Ai có đường dẫn đều xem được ảnh.** `id` là ngẫu nhiên nên không đoán được. Ảnh trong lời giải chỉ lộ đường dẫn khi lời giải được gửi đi.
- **Dọn ảnh thừa.** Ảnh quá một ngày mà không câu hỏi hay lời giải nào nhắc tới thì xóa được. Làm thành một lệnh chạy tay khi cần.
- **Giới hạn miễn phí** của Supabase Storage là [1 GB lưu trữ](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size), khoảng 5.000 ảnh 200 KB. [Băng thông](https://supabase.com/docs/guides/platform/manage-your-usage/egress) là 5 GB mỗi tháng cộng 5 GB từ bộ nhớ đệm CDN, dùng chung cho cả dự án Supabase.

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

1. **Bắt đầu.** Server kiểm tra đề đã mở và còn hạn rồi tạo `attempts`.
   - Learner: ghi `learner_id`, tên lấy từ tài khoản. Bài làm chỉ mở được bằng phiên đăng nhập của đúng tài khoản đó, cookie của lượt làm không đủ.
   - Khách: phải nhập tên trước mỗi lượt. Server lưu `id` của lượt làm vào cookie `httpOnly`. `id` là UUID ngẫu nhiên và là thứ duy nhất chứng minh bài làm thuộc về khách đó, nên không đưa vào URL.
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
| Khách | đọc đề đã mở | theo `show_answers`, sau khi nộp | chỉ lượt đang giữ trong cookie |
| Learner | đọc đề đã mở | theo `show_answers`, sau khi nộp | mọi bài của mình |
| Lecturer | toàn quyền với đề của mình | toàn quyền với đề của mình | xem, xóa bài thuộc đề của mình |

- **Server Go kiểm tra quyền.** Mọi truy vấn của giáo viên phải lọc theo `owner_id` lấy từ phiên đăng nhập, không lấy từ dữ liệu trình duyệt gửi lên. Mỗi đường dẫn cần một test thử truy cập đề của người khác.
- **Đăng nhập** bằng Google OAuth ngay trên server Go. Tài khoản được nhận ra bằng `google_sub`, không bằng email. Không lưu mật khẩu hay token của Google. Phiên là chuỗi ngẫu nhiên trong cookie `httpOnly`, `Secure`, `SameSite=Lax`, còn database chỉ giữ mã băm. Email và tên được cập nhật mỗi lần đăng nhập, Google không gửi tên thì dùng email. Ai có email trong biến môi trường `LECTURER_EMAILS` là Lecturer, còn lại là Learner. Chi tiết nằm ở `docs/auth-design.md`.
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
| Lưu ảnh | file ở kho riêng | trong Postgres: chỉ có một nơi để quản lý, nhưng ảnh chiếm chung 500 MB miễn phí với dữ liệu |
| Vị trí ảnh | trong văn bản Markdown | cột ảnh riêng cho câu hỏi: không đặt được ảnh vào phương án hay giữa đề bài |
| Định dạng nội dung | Markdown | HTML: gộp được ô bảng, nhưng phải lọc mã độc và khó gõ tay; JSON của trình soạn thảo: bị buộc vào một thư viện |
| Đăng nhập | Google OAuth trên server Go | Supabase Auth: có sẵn đăng nhập Google, nhưng lúc phát triển với Postgres thường sẽ không có |
| Kiểm tra quyền | trong Go | policy RLS theo từng giáo viên: thêm một lớp chặn, đổi lại mỗi request phải đặt danh tính người dùng trong transaction |

## Giới hạn

- Khách có thể làm lại bằng tên khác hoặc mạo tên. Bài cần biết chắc người làm thì nên yêu cầu đăng nhập, hiện chưa có tùy chọn này. Với `after_submit`, học sinh nộp trước có thể chuyển đáp án cho bạn. Bài kiểm tra lấy điểm nên dùng `after_close`.
- Khách ghi danh bằng một ô tên. Chưa có ô riêng cho lớp hay mã số học sinh.
- Bài làm lúc là khách không tự chuyển vào tài khoản khi đăng nhập sau đó.
- Chưa có: lớp học, ngân hàng câu hỏi, xáo trộn câu hỏi, mã vào đề. Sẽ thêm khi cần.

## Đã kiểm tra

Chạy `data-model.sql` trên Postgres 16 tạm thời, một lần với Postgres thường và một lần với các vai trò `anon`, `authenticated` có quyền mặc định như Supabase. Kết quả ở cả hai: bảng tạo được, câu hỏi bị khóa khi đã có bài làm, nộp lần hai không ghi đè, không tạo được lượt làm bài thiếu tên, xóa tài khoản giáo viên thì đề và bài làm bị xóa theo, xóa tài khoản học sinh thì bài làm vẫn còn tên. Ở lần thứ hai, `anon` và `authenticated` không đọc hay ghi được bảng nào. Hiển thị công thức trong dòng, đứng riêng, hóa học, tiếng Việt và bảng có công thức, ảnh trong ô đã chạy thử với KaTeX 0.16.47. HTML và liên kết `javascript:` trong đề bị vô hiệu hóa. Hàm chấm điểm đã chạy với các trường hợp đúng, thiếu, thừa, sai, trùng và bỏ trống.

Chưa chạy trên một dự án Supabase thật, và chưa thử tải ảnh lên Storage.
