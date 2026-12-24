# Thiết kế dữ liệu

Trạng thái: **chờ duyệt**. SQL đầy đủ ở [data-model.sql](data-model.sql). Khi backend Go bắt đầu nối database, file đó sẽ thành migration đầu tiên.

## Phạm vi

- Đăng nhập bằng Google, có hai quyền:
  - **Lecturer** soạn ngân hàng câu hỏi, tạo gói, tạo bài kiểm tra và xem kết quả.
  - **Learner** làm bài và xem lại các bài mình đã làm.
- Khách làm bài không cần đăng nhập, nhưng phải ghi danh ở mỗi lượt làm bài.
- Ngân hàng câu hỏi → gói câu hỏi → bài kiểm tra. Mỗi lượt làm bốc một đề riêng.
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
  users ||--o{ banks : "sở hữu"
  banks ||--o{ chapters : "chia chương"
  banks ||--o{ questions : "chứa"
  chapters |o--o{ questions : "xếp vào"
  questions ||--o| question_keys : "có đáp án"
  banks ||--o{ packages : "bốc ra"
  packages ||--o{ package_parts : "gồm các phần"
  packages ||--o{ exams : "tạo nên"
  exams ||--o{ joinkeys : "phát mã"
  exams ||--o{ invitations : "mời"
  joinkeys |o--o| invitations : "cấp cho"
  exams ||--o{ attempts : "có lượt làm"
  users |o--o{ attempts : "làm bài"
  attempts ||--o{ attempt_questions : "đề riêng"
  questions ||--o{ attempt_questions : "được bốc"
```

| Bảng | Mỗi dòng là | Cột chính |
|---|---|---|
| `users`, `sessions` | tài khoản Google, phiên đăng nhập | mã tài khoản, email, tên, quyền, có nhận email hay không |
| `images` | ảnh đã tải lên | chủ ảnh, định dạng, dung lượng |
| `banks` | ngân hàng câu hỏi, ví dụ "Toán 9" | chủ, tên |
| `chapters` | chương của một ngân hàng | thứ tự, tên |
| `questions` | câu hỏi | mã số, chương, mức độ, trạng thái, `type`, đề bài, `content` (JSON) |
| `question_keys` | đáp án của câu hỏi | `answer` (JSON), lời giải |
| `packages`, `package_parts` | gói câu hỏi và các phần của gói | cách bốc, chương, mức độ, số câu, điểm mỗi câu |
| `exams` | bài kiểm tra | gói, trộn câu, trộn đáp án, thời hạn, số lần làm, safekey |
| `joinkeys` | mã dùng một lần | mã, bài kiểm tra, đã dùng cho lượt nào |
| `invitations` | một người được mời vào một bài qua email | email, joinkey đã cấp, giờ mời, giờ nhắc, giờ từ chối |
| `attempts` | lượt làm bài | tài khoản (trống nếu là khách), tên, giờ bắt đầu, giờ nộp, điểm |
| `attempt_questions` | một câu trong đề của một lượt làm | thứ tự, câu hỏi, thứ tự phương án, câu trả lời, điểm |

## Ngân hàng câu hỏi

Một Lecturer có thể có nhiều ngân hàng, ví dụ mỗi môn một ngân hàng. Mỗi câu hỏi thuộc đúng một ngân hàng.

- **Mã câu hỏi:** mỗi câu có một mã số ngắn, hiển thị là `#123`, được cấp tự động ở lần lưu đầu tiên. Mã không đổi khi sửa nội dung, chuyển chương hay dùng trong nhiều gói, và tìm kiếm được. Hai câu khác nhau không bao giờ trùng mã, kể cả của hai Lecturer.
- **Chương:** thuộc về ngân hàng, không bắt buộc.
- **Mức độ:** 1 nhận biết, 2 thông hiểu, 3 vận dụng, 4 vận dụng cao, không bắt buộc. Bạn chưa xác nhận bốn mức này.
- **Trạng thái:** `draft` là câu soạn dở, `active` được đưa vào bốc, `archived` là câu đã cất đi. Server chỉ cho chuyển sang `active` khi câu đủ nội dung và đáp án.

### Sửa và xóa câu đã có người làm

Một câu nằm trong nhiều bài kiểm tra, nên không thể khóa cả ngân hàng khi có người làm bài.

- **Sửa đề bài hoặc phương án:** nếu câu đã có người làm, server cất bản cũ và tạo bản mới cùng mã `#123`. Bài cũ vẫn hiển thị bản cũ, lượt mới bốc bản mới. Database chặn việc sửa thẳng vào bản đã dùng.
- **Sửa đáp án đúng hoặc lời giải:** sửa thẳng, và server chấm lại các bài đã nộp có câu đó.
- **Đổi chương, mức độ:** sửa thẳng.
- **Xóa:** câu chưa ai làm thì xóa hẳn, câu đã có người làm thì chuyển sang `archived`.

## Gói câu hỏi

Gói là **công thức bốc câu**, không phải danh sách câu cố định. Câu mới thêm vào ngân hàng tự động nằm trong nguồn bốc của gói. Mỗi gói gồm một hoặc nhiều phần:

| Phần | Chương | Mức độ | Cách bốc | Số câu | Điểm mỗi câu |
|---|---|---|---|---|---|
| 1 | Chương 1 | nhận biết | ngẫu nhiên | 10 | 0,25 |
| 2 | Chương 1 | vận dụng | chia ra | 5 | 0,5 |
| 3 | Chương 2 | mọi mức | toàn bộ | | 1 |

- **Toàn bộ (`all`):** lấy mọi câu khớp điều kiện.
- **Ngẫu nhiên (`random`):** mỗi lượt bốc lại từ đầu, lượt sau có thể trùng câu.
- **Chia ra (`split`):** bỏ qua những câu người đó đã gặp trong các lượt trước của cùng bài kiểm tra. So theo mã câu, nên bản sửa của một câu cũ cũng tính là đã gặp.

Điểm nằm ở gói chứ không ở câu hỏi, để mọi đề bốc ra có cùng tổng điểm. Các phần trong một gói không được chồng nhau: hai phần bất kỳ phải khác chương hoặc khác mức độ. Server kiểm tra điều này khi lưu gói.

**Khi chế độ chia ra hết câu:** không cho bắt đầu lượt mới và báo "Bạn đã làm hết câu hỏi của bài này". Số lượt tối đa là số câu trong nguồn chia cho số câu mỗi lượt, làm tròn xuống, lấy phần ít nhất. Màn hình tạo bài hiện con số này, ví dụ "Đủ cho 4 lượt không trùng". Không tự động quay vòng, vì như vậy là phá lời hứa không trùng. Ai muốn làm mãi thì chọn ngẫu nhiên.

## Bài kiểm tra

| Tùy chọn | Mặc định | Ghi chú |
|---|---|---|
| `shuffle_questions` | tắt | trộn thứ tự câu |
| `shuffle_options` | tắt | trộn thứ tự phương án, độc lập với trộn câu |
| `opens_at`, `closes_at` | mở ngay, vô thời hạn | thời gian mở bài |
| `time_limit_minutes` | không giới hạn | số phút cho mỗi lượt |
| `max_attempts` | không giới hạn | số lần làm của mỗi người |
| `allow_guests` | cho phép | tắt để bắt buộc đăng nhập |
| `safekey` | không khóa | một mã chung cho cả lớp |
| `require_joinkey` | tắt | mỗi lượt làm tốn một mã riêng |
| `show_answers` | `after_submit` | `after_close`: sau khi đóng bài; `never`: chỉ xem điểm |

### Trộn đáp án

- Thứ tự câu và thứ tự phương án được chốt lúc bắt đầu và lưu lại, nên mở lại bài hay xem lại đều thấy như cũ.
- Chữ A, B, C, D gắn theo thứ tự hiển thị, không lưu trong câu hỏi. Lời giải không nên viết "đáp án A".
- `id` của phương án là chuỗi ngẫu nhiên. Nếu dùng `a`, `b`, `c` thì học sinh xem mã trang sẽ đoán được thứ tự gốc.
- Câu có phương án kiểu "Cả A và B đều đúng" thì bật `fixedOrder` để không bị trộn.

### Safekey và joinkey

- **Safekey** là một mã chung, Lecturer xem lại và đổi được bất cứ lúc nào.
- **Joinkey** là mã ngẫu nhiên 8 ký tự, bỏ các ký tự dễ nhầm như O và 0. Lecturer tạo hàng loạt rồi phát. Mã bị dùng khi lượt làm được tạo thành công, và không dùng lại được kể cả khi lượt đó bị xóa. Mỗi mã chỉ thuộc một bài, nên có thể vào bài chỉ bằng mã. Người được mời qua email được cấp mã tự động, xem `docs/email-design.md`.
- Cả hai chỉ hỏi khi bắt đầu lượt mới, không hỏi khi làm tiếp. Bật cả hai thì cần cả hai mã.
- Server giới hạn số lần nhập sai theo địa chỉ IP.

### Khách

Khách chỉ có tên tự nhập, nên không đếm được số lần làm và không biết khách đã gặp câu nào.

| Bài kiểm tra có | Khách |
|---|---|
| không giới hạn số lần, bốc ngẫu nhiên hoặc toàn bộ | làm được |
| giới hạn số lần, không có joinkey | phải đăng nhập, database cũng chặn cấu hình này |
| giới hạn số lần, có joinkey | làm được, số joinkey được phát chính là giới hạn |
| bốc kiểu chia ra | luôn phải đăng nhập |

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
	// true: không trộn phương án của câu này
	FixedOrder bool `json:"fixedOrder"`
}

type Option struct {
	ID   string `json:"id"` // chuỗi ngẫu nhiên, không phải A, B, C
	Text string `json:"text"`
}

// question_keys.answer: chỉ server và chủ đề đọc được
type MultipleChoiceKey struct {
	Correct []string `json:"correct"`
}

// attempt_questions.answer: học sinh gửi lên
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

Tự luận cần giáo viên chấm tay. Khi làm dạng này sẽ phải cho phép bài đã nộp nhưng chưa có tổng điểm. Điểm từng câu đã có chỗ lưu.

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
- Điểm mỗi câu được chép vào đề của từng lượt lúc bốc, nên sửa gói sau đó không làm đổi điểm bài cũ.
- Tổng điểm tối đa là tổng `points` các câu của lượt làm, không lưu riêng.

## Luồng làm bài

Trình duyệt của học sinh chỉ nói chuyện với server Go, không bao giờ gọi thẳng database hay Supabase.

1. **Bắt đầu.** Trong một transaction, server lần lượt:
   1. kiểm tra bài đã công bố và đang trong thời gian mở;
   2. yêu cầu đăng nhập nếu cần, hoặc yêu cầu khách ghi danh;
   3. mở lại lượt đang làm dở nếu Learner có;
   4. kiểm tra safekey, số lần làm còn lại và joinkey;
   5. bốc câu, trộn, rồi ghi `attempts` và `attempt_questions`.

   Bước nào lỗi thì cả transaction bị hủy, nên joinkey không bị mất oan.
2. **Nhận ra người làm.** Learner chỉ mở được bài bằng phiên đăng nhập của đúng tài khoản. Khách được nhận ra bằng `id` của lượt làm trong cookie `httpOnly`, nên `id` này không đưa vào URL.
3. **Lấy đề.** Server đọc `attempt_questions` và `questions`, không đọc `question_keys`.
4. **Lưu tạm.** Server ghi `answer` của từng câu nếu bài chưa nộp.
5. **Nộp.** Server chấm rồi ghi điểm và giờ nộp trong một transaction, với điều kiện `submitted_at is null`, nên bấm nộp hai lần không ghi đè.
6. **Xem lại.** Server trả đáp án và lời giải tùy theo `show_answers`.

Giờ hết bài là thời điểm sớm hơn giữa `started_at` cộng số phút và `closes_at`. Bài đang làm khi đến giờ đóng thì được nộp lúc đó, nên màn hình bắt đầu cần báo nếu thời gian còn lại ngắn hơn số phút làm bài.

Giờ được tính trên server, không theo đồng hồ của trình duyệt. Quá giờ thì server không nhận câu trả lời mới và chấm phần đã lưu. Nếu học sinh đóng trang, bài được chốt vào lần kế tiếp học sinh hoặc giáo viên mở nó. Tác vụ gửi email định kỳ cũng chốt các bài này. `submitted_at` là lúc bài được chốt.

## Phân quyền

| | Ngân hàng, gói, bài kiểm tra | Đáp án | Bài làm |
|---|---|---|---|
| Khách | chỉ thấy đề của lượt đang làm | theo `show_answers`, sau khi nộp | chỉ lượt đang giữ trong cookie |
| Learner | chỉ thấy đề của các lượt mình làm | theo `show_answers`, sau khi nộp | mọi bài của mình |
| Lecturer | toàn quyền với những gì mình tạo | toàn quyền với câu hỏi của mình | xem, xóa bài thuộc bài kiểm tra của mình |

- **Server Go kiểm tra quyền.** Mọi truy vấn của giáo viên phải lọc theo `owner_id` của ngân hàng hoặc bài kiểm tra, lấy từ phiên đăng nhập, không lấy từ dữ liệu trình duyệt gửi lên. Mỗi đường dẫn cần một test thử truy cập đề của người khác.
- **Đăng nhập** bằng Google OAuth ngay trên server Go. Tài khoản được nhận ra bằng `google_sub`, không bằng email. Không lưu mật khẩu hay token của Google. Phiên là chuỗi ngẫu nhiên trong cookie `httpOnly`, `Secure`, `SameSite=Lax`, còn database chỉ giữ mã băm. Email và tên được cập nhật mỗi lần đăng nhập, Google không gửi tên thì dùng email. Ai có email trong biến môi trường `LECTURER_EMAILS` là Lecturer, còn lại là Learner. Chi tiết nằm ở `docs/auth-design.md`.
- **Chặn Data API của Supabase.** Mọi bảng bật RLS và không có policy nào, nên khóa công khai của Supabase không đọc hay ghi được gì. Server Go phải kết nối bằng tài khoản đã tạo bảng (`postgres`). Tài khoản khác sẽ thấy các bảng trống.
- `DATABASE_URL` có toàn quyền với dữ liệu, chỉ đặt trong biến môi trường của server Go.

## Sửa và xóa khi đã có bài làm

- Sửa gói hoặc bài kiểm tra chỉ ảnh hưởng tới lượt làm mới. Riêng `closes_at`, `time_limit_minutes` và `show_answers` có tác dụng ngay với mọi lượt.
- Xóa bài kiểm tra sẽ xóa luôn mọi lượt làm, nên giao diện cần hỏi xác nhận.
- Không xóa được gói đang dùng trong bài kiểm tra, chương đang dùng trong gói, và ngân hàng có câu đã được làm.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Nhiều dạng câu hỏi | một bảng với cột JSON | mỗi dạng một bảng: thêm dạng nào cũng phải thêm bảng và phép nối |
| Giấu đáp án | bảng riêng | cùng bảng với câu hỏi: chỉ một câu `select *` sơ ý là lộ đáp án |
| Đề của từng lượt | mỗi câu một dòng | một cột JSON trong `attempts`: gọn hơn, nhưng tìm câu đã gặp và thống kê từng câu đều khó |
| Bốc câu | mỗi lượt làm bốc một lần | bốc một lần khi tạo gói: mọi người chung một đề, và không làm được "lần sau không trùng" |
| Sửa câu đã dùng | bản mới cùng mã | chép nội dung câu vào từng lượt làm: tốn nhiều dung lượng hơn |
| Chấm điểm | Go | hàm SQL: khó viết test hơn |
| Lưu ảnh | file ở kho riêng | trong Postgres: chỉ có một nơi để quản lý, nhưng ảnh chiếm chung 500 MB miễn phí với dữ liệu |
| Vị trí ảnh | trong văn bản Markdown | cột ảnh riêng cho câu hỏi: không đặt được ảnh vào phương án hay giữa đề bài |
| Định dạng nội dung | Markdown | HTML: gộp được ô bảng, nhưng phải lọc mã độc và khó gõ tay; JSON của trình soạn thảo: bị buộc vào một thư viện |
| Đăng nhập | Google OAuth trên server Go | Supabase Auth: có sẵn đăng nhập Google, nhưng lúc phát triển với Postgres thường sẽ không có |
| Kiểm tra quyền | trong Go | policy RLS theo từng giáo viên: thêm một lớp chặn, đổi lại mỗi request phải đặt danh tính người dùng trong transaction |

## Mở rộng về sau

| Khi cần | Thay đổi |
|---|---|
| Dạng câu hỏi mới | như phần [Dạng câu hỏi](#dạng-câu-hỏi), không thêm bảng |
| Chọn tay từng câu vào gói | thêm bảng nối gói với câu hỏi và cách bốc `picked` |
| Nhiều câu chung một đoạn văn | thêm bảng nhóm câu hỏi, bốc theo nhóm |
| Gắn nhãn tự do cho câu hỏi | thêm bảng nhãn |
| Chia sẻ ngân hàng giữa các Lecturer | thêm bảng thành viên ngân hàng |
| Lớp học, giao bài theo lớp | thêm bảng lớp, thành viên và bài được giao |

Các thay đổi này chỉ thêm bảng hoặc cột, không phải chuyển đổi dữ liệu cũ.

## Giới hạn

- Khách có thể làm lại bằng tên khác hoặc mạo tên. Bài lấy điểm nên tắt `allow_guests` hoặc dùng joinkey.
- Khách mất cookie, ví dụ khi đổi máy, thì không mở lại được bài đang làm dở và cần joinkey mới.
- Với `after_submit`, học sinh nộp trước có thể chuyển đáp án cho bạn. Bài lấy điểm nên dùng `after_close`.
- Khách ghi danh bằng một ô tên. Chưa có ô riêng cho lớp hay mã số học sinh.
- Bài làm lúc là khách không tự chuyển vào tài khoản khi đăng nhập sau đó.
- Một lượt làm 40 câu chiếm khoảng 12 KB, đo trên dữ liệu thử. 500 MB miễn phí của Supabase chứa được khoảng 30.000 đến 40.000 lượt như vậy.

## Đã kiểm tra

Chạy `data-model.sql` trên Postgres 16 tạm thời, một lần với Postgres thường và một lần với các vai trò `anon`, `authenticated` có quyền mặc định như Supabase.

- **Bốc câu:** chế độ chia ra không trùng giữa hai lượt, kể cả khi câu cũ đã được sửa thành bản mới. Chế độ ngẫu nhiên vẫn bốc được câu đã gặp. Câu `draft` và `archived` không được bốc.
- **Cùng lúc:** 20 người dùng chung một joinkey thì chỉ một người được, một người bấm bắt đầu 20 lần chỉ có một lượt, và không sửa được câu hỏi khi có người đang bốc nó.
- **Ràng buộc:** không gắn được chương của ngân hàng khác, không sửa hay xóa được câu đã dùng, không tạo được lượt thiếu tên. Xóa tài khoản học sinh thì bài làm vẫn còn tên.
- **Data API:** `anon` và `authenticated` không đọc được bảng nào.
- **Hiển thị:** công thức trong dòng, đứng riêng, hóa học, tiếng Việt và bảng có công thức, ảnh trong ô hiển thị đúng với KaTeX 0.16.47. HTML và liên kết `javascript:` trong đề bị vô hiệu hóa.
- **Chấm điểm:** hàm chấm đúng với các trường hợp đúng, thiếu, thừa, sai, trùng và bỏ trống.

Chưa chạy trên một dự án Supabase thật, và chưa thử tải ảnh lên Storage.
