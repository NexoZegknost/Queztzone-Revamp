# Thiết kế dữ liệu

Trạng thái: **chờ duyệt**. SQL đầy đủ ở [data-model.sql](data-model.sql), câu lệnh bốc câu ở [draw-questions.sql](draw-questions.sql), câu lệnh lưu bài ở [save-attempt.sql](save-attempt.sql). Khi backend Go bắt đầu nối database, file đó sẽ thành migration đầu tiên.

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

Server nối tới Supabase bằng chuỗi **Transaction pooler** (cổng 6543), với ba tham số sau:

```txt
postgresql://postgres.<ref>:<mật khẩu>@<pooler>:6543/postgres?sslmode=require&default_query_exec_mode=exec&pool_max_conns=1
```

- **Vì sao không dùng Session pooler (cổng 5432):** ở chế độ đó mỗi kết nối của server chiếm riêng một kết nối database, và tổng số bị giới hạn theo [pool size](https://supabase.com/docs/guides/database/prisma/prisma-troubleshooting), ví dụ 15. Vercel mở nhiều bản chạy cùng lúc nên dễ hết. Supabase cũng [khuyên dùng Transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) cho serverless.
- **Vì sao cần `default_query_exec_mode=exec`:** mặc định pgx dùng prepared statement, mà cổng 6543 không hỗ trợ. Đã thử: để mặc định thì phần lớn truy vấn lỗi, bật `exec` thì không lỗi nào.
- Mỗi bản chạy giữ một kết nối (`pool_max_conns=1`), chỉ tăng khi đo thấy phải chờ. Không dùng `SendBatch` của pgx, `LISTEN` hay khóa theo phiên.
- Chạy migration bằng chuỗi Session pooler, không dùng cổng 6543.

## Các bảng

```mermaid
erDiagram
  users ||--o{ banks : "sở hữu"
  banks ||--o{ chapters : "chia chương"
  banks ||--o{ questions : "chứa"
  banks ||--o{ question_groups : "chứa"
  question_groups |o--o{ questions : "phần chung của"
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
  attempts ||--o{ feedback : "góp ý"
```

| Bảng | Mỗi dòng là | Cột chính |
|---|---|---|
| `users`, `sessions` | tài khoản Google, phiên đăng nhập | mã tài khoản, email, tên, quyền, có nhận email hay không |
| `images` | ảnh đã tải lên | chủ ảnh, định dạng, dung lượng |
| `banks` | ngân hàng câu hỏi, ví dụ "Toán 9" | chủ, tên |
| `chapters` | chương của một ngân hàng | thứ tự, tên |
| `questions` | câu hỏi | mã số, chương, mức độ, trạng thái, `type`, đề bài, `content` (JSON) |
| `question_groups` | nhóm câu hỏi | phần chung, chương, mức độ của nhóm |
| `question_keys` | đáp án của câu hỏi | `answer` (JSON), lời giải |
| `packages`, `package_parts` | gói câu hỏi và các phần của gói | cách bốc, chương, mức độ, số câu, điểm mỗi câu |
| `exams` | bài kiểm tra | gói, quyền vào, mã bài, trộn, kiểu hiển thị, cách tính điểm, thời hạn, số lần làm, safekey |
| `exam_points` | điểm đặt riêng cho một câu trong một bài | mã câu hỏi, điểm |
| `joinkeys` | mã dùng một lần | mã, bài kiểm tra, đã dùng cho lượt nào |
| `invitations` | một người được mời vào một bài qua email | email, joinkey đã cấp, giờ mời, giờ nhắc, giờ từ chối |
| `attempts` | lượt làm bài | tài khoản (trống nếu là khách), tên, giờ bắt đầu, giờ nộp, thời gian làm, điểm, highlight, mã làm tiếp, thiết bị đang làm, giờ cộng thêm |
| `attempt_questions` | một câu trong đề của một lượt làm | thứ tự, câu hỏi, thứ tự phương án, câu trả lời, điểm, đánh dấu |
| `feedback` | một góp ý gửi tới Lecturer | lượt làm, câu (không bắt buộc), nội dung, đã đọc hay chưa |

## Ngân hàng câu hỏi

Một Lecturer có thể có nhiều ngân hàng, ví dụ mỗi môn một ngân hàng. Mỗi câu hỏi thuộc đúng một ngân hàng.

- **Mã câu hỏi:** mỗi câu có một mã số ngắn, hiển thị là `#123`, được cấp tự động ở lần lưu đầu tiên. Mã không đổi khi sửa nội dung, chuyển chương hay dùng trong nhiều gói, và tìm kiếm được. Hai câu khác nhau không bao giờ trùng mã, kể cả của hai Lecturer.
- **Chương:** thuộc về ngân hàng, không bắt buộc.
- **Mức độ:** 1 nhận biết, 2 thông hiểu, 3 vận dụng, 4 vận dụng cao, không bắt buộc. Bạn chưa xác nhận bốn mức này.
- **Trạng thái:** `draft` là câu soạn dở, `active` được đưa vào bốc, `archived` là câu đã cất đi. Server chỉ cho chuyển sang `active` khi câu đủ nội dung và đáp án.

### Nhóm câu hỏi

Nhóm là nhiều câu dùng chung một phần đề, ví dụ một đoạn văn, một bảng số liệu hay một hình vẽ. Phần chung là Markdown như đề bài.

- Mỗi câu thuộc nhiều nhất một nhóm, và vẫn có mã, mức độ, đáp án riêng.
- Chương đặt ở nhóm, các câu trong nhóm theo chương đó. Nhóm có thêm mức độ chung để dùng khi bốc.
- Khi bốc, nhóm luôn đi nguyên và các câu đứng liền nhau. Trộn câu chỉ đổi vị trí của cả nhóm, thứ tự bên trong giữ nguyên, vì các câu điền từ thường đánh số theo đoạn văn.
- Nhóm còn câu soạn dở thì chưa được bốc.
- Nhóm không có mã hiển thị. Tìm nhóm bằng mã của câu bất kỳ trong nhóm.

### Sửa và xóa câu đã có người làm

Một câu nằm trong nhiều bài kiểm tra, nên không thể khóa cả ngân hàng khi có người làm bài.

- **Sửa đề bài hoặc phương án:** nếu câu đã có người làm, server cất bản cũ và tạo bản mới cùng mã `#123`. Bài cũ vẫn hiển thị bản cũ, lượt mới bốc bản mới. Database chặn việc sửa thẳng vào bản đã dùng.
- **Sửa đáp án đúng hoặc lời giải:** sửa thẳng, và server chấm lại các bài đã nộp có câu đó.
- **Sửa phần chung của nhóm:** nếu nhóm đã có người làm, server tạo nhóm mới và chuyển các câu sang. Bài cũ vẫn hiển thị phần chung cũ.
- **Đổi chương, mức độ:** sửa thẳng.
- **Xóa:** câu chưa ai làm thì xóa hẳn, câu đã có người làm thì chuyển sang `archived`.

## Gói câu hỏi

Gói là **công thức bốc câu**, không phải danh sách câu cố định. Câu mới thêm vào ngân hàng tự động nằm trong nguồn bốc của gói. Mỗi gói gồm một hoặc nhiều phần:

| Phần | Chương | Mức độ | Loại | Cách bốc | Số lượng | Điểm mỗi câu |
|---|---|---|---|---|---|---|
| 1 | Chương 1 | nhận biết | câu đơn | ngẫu nhiên | 10 câu | 1 |
| 2 | Chương 1 | vận dụng | câu đơn | chia ra | 5 câu | 2 |
| 3 | Chương 2 | mọi mức | nhóm 5 câu | ngẫu nhiên | 2 nhóm | 1 |

- **Toàn bộ (`all`):** lấy mọi câu đơn và mọi nhóm khớp điều kiện.
- **Ngẫu nhiên (`random`):** mỗi lượt bốc lại từ đầu, lượt sau có thể trùng câu.
- **Chia ra (`split`):** bỏ qua những câu người đó đã gặp trong các lượt trước của cùng bài kiểm tra. So theo mã câu, nên bản sửa của một câu cũ cũng tính là đã gặp.

Bốc nhóm thì phải chọn số câu của nhóm, ví dụ "2 nhóm 5 câu". Nhờ vậy mọi đề có cùng số câu. Mỗi phần cũng lọc được theo dạng câu hỏi khi có thêm dạng mới.

Các phần trong một gói không được chồng nhau: hai phần bất kỳ phải khác chương, mức độ, dạng câu hoặc cỡ nhóm. Phần `all` lấy mọi cỡ nhóm. Server kiểm tra điều này khi lưu gói.

**Khi chế độ chia ra hết câu:** không cho bắt đầu lượt mới và báo "Bạn đã làm hết câu hỏi của bài này". Số lượt tối đa là số câu (hoặc nhóm) trong nguồn chia cho số lượng mỗi lượt, làm tròn xuống, lấy phần ít nhất. Màn hình tạo bài hiện con số này, ví dụ "Đủ cho 4 lượt không trùng". Không tự động quay vòng, vì như vậy là phá lời hứa không trùng. Ai muốn làm mãi thì chọn ngẫu nhiên.

## Bài kiểm tra

| Tùy chọn | Mặc định | Ghi chú |
|---|---|---|
| `access` | riêng tư | ai vào được bài, xem [Quyền vào bài](#quyền-vào-bài) |
| `shuffle_questions` | tắt | trộn thứ tự câu |
| `shuffle_options` | tắt | trộn thứ tự phương án, độc lập với trộn câu |
| `opens_at`, `closes_at` | mở ngay, vô thời hạn | thời gian mở bài |
| `time_limit_minutes` | không giới hạn | số phút cho mỗi lượt |
| `max_attempts` | không giới hạn | số lần làm của mỗi người |
| `allow_guests` | cho phép | tắt để bắt buộc đăng nhập |
| `safekey` | không khóa | một mã chung cho cả lớp |
| `require_joinkey` | tắt | mỗi lượt làm tốn một mã riêng |
| `display`, `questions_per_page` | cả bài | xem [Kiểu hiển thị](#kiểu-hiển-thị) |
| `scoring`, `total_points` | công bằng, thang 10 | xem [Tính điểm](#tính-điểm) |
| `penalize_wrong`, `penalty_rate` | không trừ | trừ điểm câu sai |
| `show_answers` | `after_submit` | `after_close`: sau khi đóng bài; `never`: chỉ xem điểm |

### Quyền vào bài

| `access` | Có trên trang chủ | Vào bằng link hoặc mã | Dùng khi |
|---|---|---|---|
| `private`, riêng tư | không | không, chỉ Lecturer tạo bài mở được | đang soạn, hoặc muốn ngừng nhận lượt mới |
| `restricted`, hạn chế | không | được | kiểm tra trong lớp |
| `public`, công khai | có, tìm được | được | luyện tập cho mọi người |

- Bài mới luôn là riêng tư, nên không cần thêm trạng thái "nháp" hay "đã công bố". Khi Lecturer mở bài, giao diện chọn sẵn hạn chế.
- **Mã bài kiểm tra** (`code`) có 6 ký tự ngẫu nhiên, bỏ I, O, 0 và 1, không trùng giữa các bài. Server cấp mã khi tạo bài. Link chia sẻ chứa chính mã này, nên đổi mã thì cả mã cũ lẫn link cũ đều hết tác dụng, kể cả link trong thư mời đã gửi.
- Mã bài kiểm tra để tìm bài, còn safekey và joinkey để được làm bài. Ba thứ độc lập, dùng được với cả hạn chế lẫn công khai.
- Trang chủ chỉ cần một ô nhập mã. Mã 6 ký tự là mã bài kiểm tra. Mã 8 ký tự là mã làm tiếp của khách hoặc joinkey, server tìm lần lượt theo thứ tự đó.
- Mã sai, link cũ và bài riêng tư đều nhận cùng một thông báo, để không lộ là bài có tồn tại.
- Trang chủ chỉ hiện tên bài, mô tả, tên Lecturer, thời gian và số câu. Không hiện safekey, và chỉ hiện mã của bài công khai.
- Chuyển về riêng tư thì không ai bắt đầu được lượt mới. Người đang làm vẫn làm tiếp và nộp được, người đã nộp vẫn xem lại được theo `show_answers`. Họ mở bài từ lượt làm của mình nên không cần mã.

### Kiểu hiển thị

| `display` | Học sinh thấy |
|---|---|
| `full` | một trang dài có mọi câu |
| `paged` | mỗi trang `questions_per_page` câu |
| `grouped` | mỗi trang một nhóm, câu đơn đứng riêng một trang |
| `paper` | đề giống trên giấy, phiếu trả lời ở bên phải |

Phiếu trả lời của kiểu `paper` có số ô bằng số câu làm tròn lên bội số của 10: đề 16 câu có 20 ô, đề 32 câu có 40 ô, đề 40 câu có đúng 40 ô. Giao diện tự tính, không cần lưu. Kiểu này chỉ dùng cho đề toàn trắc nghiệm, server kiểm tra khi Lecturer chuyển bài sang hạn chế hoặc công khai. Với kiểu `paged`, nhóm nằm ở hai trang thì phần chung hiện lại ở trang sau.

### Tính điểm

**1. Điểm từng câu**

- **Công bằng (`fair`):** lấy điểm đặt ở phần của gói. Mọi phần cùng điểm thì mọi câu bằng nhau. Mỗi loại câu một phần thì các câu cùng loại bằng điểm nhau.
- **Tự do (`free`):** Lecturer đặt điểm cho từng mã câu trong bài kiểm tra đó (`exam_points`). Câu không đặt thì lấy điểm của gói. Cùng một câu có thể có điểm khác nhau ở hai bài.

**2. Trừ điểm khi sai,** bật được với cả hai cách trên. Bỏ trống không bị trừ. Mặc định trừ `điểm của câu / số phương án`, ví dụ câu 1 điểm có 4 phương án thì trừ 0,25. Lecturer có thể đặt một tỉ lệ khác, áp dụng cho mọi câu.

**3. Quy về thang điểm:** `điểm = tổng điểm đạt được / tổng điểm các câu × total_points`, làm tròn hai chữ số. Nhờ vậy đề bốc ngẫu nhiên có tổng điểm từng câu khác nhau vẫn cùng thang 10. Để trống `total_points` thì cộng điểm thô.

Tổng điểm được phép âm khi điểm trừ nhiều hơn điểm đạt được.

Điểm, mức trừ và thang điểm được chốt lúc bắt đầu lượt làm, nên đổi cài đặt sau đó không làm đổi điểm bài cũ.

### Trộn đáp án

- Thứ tự câu và thứ tự phương án được chốt lúc bắt đầu và lưu lại, nên mở lại bài hay xem lại đều thấy như cũ.
- Chữ A, B, C, D gắn theo thứ tự hiển thị, không lưu trong câu hỏi. Lời giải không nên viết "đáp án A".
- Mỗi câu có từ 2 đến 10 phương án, tức A đến J. Database không giới hạn, con số này do server kiểm tra.
- `id` của phương án là chuỗi ngẫu nhiên. Nếu dùng `a`, `b`, `c` thì học sinh xem mã trang sẽ đoán được thứ tự gốc.
- Câu có phương án kiểu "Cả A và B đều đúng" thì bật `fixedOrder` để không bị trộn.

### Safekey và joinkey

- **Safekey** là một mã chung, Lecturer xem lại và đổi được bất cứ lúc nào.
- **Joinkey** là mã ngẫu nhiên 8 ký tự, bỏ các ký tự dễ nhầm như O và 0. Lecturer tạo hàng loạt rồi phát. Mỗi mã chỉ dùng cho đúng một lượt làm. Mã thuộc về người đầu tiên bắt đầu làm bài bằng mã đó, dù là tài khoản hay khách. Người khác nhập sau bị từ chối, kể cả khi hai người nhập cùng lúc. Chính người đó cũng không bắt đầu được lượt thứ hai bằng mã cũ, kể cả khi lượt trước đã bị xóa. Làm tiếp lượt đang dở thì không cần nhập lại mã: Learner dùng tài khoản, khách dùng cookie hoặc mã làm tiếp. Mỗi mã chỉ thuộc một bài, nên có thể vào bài chỉ bằng mã. Người được mời qua email được cấp mã tự động, xem `docs/email-design.md`.
- Cả hai chỉ hỏi khi bắt đầu lượt mới, không hỏi khi làm tiếp. Bật cả hai thì cần cả hai mã.
- Server giới hạn số lần nhập sai theo địa chỉ IP cho cả mã bài kiểm tra, safekey, joinkey và mã làm tiếp của khách, vì đoán trúng mã làm tiếp là mở được bài của người khác. Số lần sai phải đếm ở nơi mọi bản chạy của server cùng thấy, không đếm trong bộ nhớ của từng bản.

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
- **Dọn ảnh thừa.** Ảnh quá một ngày thì xóa được nếu không còn được nhắc tới ở đề bài, phương án, lời giải hay phần chung của nhóm, tính cả các bản cũ đã cất. Làm thành một lệnh chạy tay khi cần.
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
func scoreMultipleChoice(key MultipleChoiceKey, response MultipleChoiceResponse, points, penalty float64) float64 {
	if len(response.Selected) == 0 {
		return 0
	}
	selected := slices.Compact(slices.Sorted(slices.Values(response.Selected)))
	if slices.Equal(selected, slices.Sorted(slices.Values(key.Correct))) {
		return points
	}
	return -penalty
}

func totalScore(earned, possible, maxScore float64) float64 {
	return math.Round(earned/possible*maxScore*100) / 100
}
```

- Câu nhiều đáp án: chọn đúng tất cả mới có điểm. Chọn thiếu hay thừa tính là sai.
- Cách tính điểm từng câu, trừ điểm và thang điểm nằm ở phần [Tính điểm](#tính-điểm).

## Luồng làm bài

Trình duyệt của học sinh chỉ nói chuyện với server Go, không bao giờ gọi thẳng database hay Supabase.

1. **Bắt đầu.** Trong một transaction, server lần lượt:
   1. tìm bài bằng mã trong link, mã được nhập hoặc joinkey. Không tìm thấy, hoặc bài là riêng tư, thì trả ngay thông báo chung, trước khi hỏi tên hay đăng nhập. Chỉ người đang có lượt làm dở mới đi tiếp được với bài riêng tư;
   2. yêu cầu đăng nhập nếu cần, hoặc yêu cầu khách ghi danh;
   3. mở lại lượt đang làm dở nếu Learner có;
   4. từ chối nếu ngoài thời gian mở;
   5. kiểm tra safekey, số lần làm còn lại và joinkey;
   6. bốc câu, trộn, rồi ghi `attempts` và `attempt_questions`.

   Bước nào lỗi thì cả transaction bị hủy, nên joinkey không bị mất oan.
2. **Nhận ra người làm.** Learner chỉ mở được bài bằng phiên đăng nhập của đúng tài khoản. Khách được nhận ra bằng `id` của lượt làm trong cookie `httpOnly`, nên `id` này không đưa vào URL. Khách còn được cấp một mã làm tiếp (`resume_code`, 8 ký tự ngẫu nhiên) để mở bài trên trình duyệt khác.
3. **Lấy đề.** Server đọc `attempt_questions` và `questions`, không đọc `question_keys`.
4. **Lưu tự động.** Xem [Tự động sao lưu](#tự-động-sao-lưu).
5. **Nộp.** Server chấm rồi ghi điểm và giờ nộp trong một transaction, với điều kiện `submitted_at is null`, nên bấm nộp hai lần không ghi đè.
6. **Xem lại.** Server trả đáp án và lời giải tùy theo `show_answers`.
7. **Góp ý.** Sau khi nộp, người làm gửi được góp ý tối đa 2.000 ký tự, về cả bài hoặc về một câu. Lecturer thấy góp ý kèm tên người làm và lượt làm, và đánh dấu đã đọc. Server giới hạn 20 góp ý mỗi lượt làm.

Giờ hết bài là thời điểm sớm hơn giữa `started_at` cộng số phút và `closes_at`, rồi cộng `extra_minutes`. Lecturer dùng `extra_minutes` để thêm giờ cho một người gặp sự cố. Bài đang làm khi đến giờ đóng thì được nộp lúc đó, nên màn hình bắt đầu cần báo nếu thời gian còn lại ngắn hơn số phút làm bài.

**Đồng hồ.** Server gửi kèm số giây đã làm và số giây còn lại, để đồng hồ không phụ thuộc giờ của máy học sinh.

- Bài có giờ hết thì đếm ngược, về 0 thì tự nộp. Bài không có giờ hết thì đếm thời gian đã làm.
- Đồng hồ vẫn chạy khi học sinh thoát ra.
- Khi nộp, server ghi `duration_seconds`, tính từ lúc bắt đầu tới lúc nộp hoặc tới giờ hết bài, lấy mốc sớm hơn. Bài bỏ dở được chốt muộn nhờ vậy vẫn có thời gian đúng. Học sinh và Lecturer đều thấy số này.

Giờ được tính trên server, không theo đồng hồ của trình duyệt. Quá giờ 10 giây thì server không nhận câu trả lời mới và chấm phần đã lưu. Mười giây này dành cho đường truyền, đồng hồ của học sinh vẫn về 0 đúng giờ. Nếu học sinh đóng trang, bài được chốt vào lần kế tiếp học sinh hoặc giáo viên mở nó. Tác vụ gửi email định kỳ cũng chốt các bài này. `submitted_at` là lúc bài được chốt.

## Tự động sao lưu

Bài làm được lưu ở hai nơi:

| | Trình duyệt (`localStorage`) | Server |
|---|---|---|
| Khi nào | ngay mỗi lần chọn, đánh dấu hay highlight | nhiều nhất 10 giây một lần, và khi rời trang |
| Lưu gì | thay đổi chưa được server xác nhận | các câu vừa đổi, không gửi lại cả bài |
| Xóa khi | nộp bài hoặc hết giờ | không xóa, đây là bản chính |

Mất mạng thì học sinh vẫn làm tiếp, trang giữ thay đổi và gửi lại khi có mạng. Thay đổi gửi tới sau khi hết giờ thì không được nhận. Đáp án đúng không bao giờ nằm trong trình duyệt.

### Chịu tải

Không cần Redis hay hàng đợi. Cách giữ cho số request nhỏ và đều:

- **Gộp:** nhiều thay đổi trong 10 giây đi chung một request. Không đổi gì thì chỉ gửi tín hiệu "đang mở" mỗi 30 giây.
- **Một lần ghi là một câu lệnh.** Mỗi lần lưu có số thứ tự (`revision`), nên gửi lại hay đến muộn đều không ghi đè dữ liệu mới.
- **Rải đều:** mỗi máy lệch nhau vài giây. Gặp lỗi thì chờ 2, 4, 8 giây, tối đa 60 giây, rồi mới thử lại. Khi cả lớp hết giờ cùng lúc, việc tự nộp cũng được rải trong 3 giây.

| Tính cho 200 người làm cùng lúc | |
|---|---|
| Nhiều nhất | 20 lần lưu mỗi giây |
| Đo thử trên máy phát triển, 5 kết nối | 3.800 lần lưu mỗi giây, trung bình 1,3 ms mỗi lần |
| Mỗi lượt 45 phút | 90 đến 270 request |

Supabase miễn phí yếu hơn máy đo, và đường truyền thêm độ trễ, nên con số thật phải đo lại khi đưa lên. Phần dư còn rất lớn.

**Giới hạn chạm trước là của Vercel, không phải database.** Gói Hobby có [1 triệu lần gọi hàm và 1 triệu request CDN mỗi tháng](https://vercel.com/docs/plans/hobby). Tính mức nhiều nhất thì đủ cho khoảng 3.000 lượt làm 45 phút mỗi tháng. Vượt mức thì trang có thể bị dừng tới 30 ngày. Khi gần tới mức này, tăng khoảng cách lưu lên 20–30 giây hoặc chuyển server Go sang nơi khác.

### Một bài mở ở hai thiết bị

Chỉ một nơi được ghi. Server coi hai thiết bị là dùng cùng lúc khi thiết bị kia còn gửi tín hiệu trong 60 giây gần nhất.

| Tình huống | Server làm gì |
|---|---|
| Lần đầu mở ở thiết bị thứ hai khi thiết bị kia đang mở | nhắc nhở; thiết bị mới làm tiếp, thiết bị cũ bị khóa |
| Lần thứ hai | nộp ngay phần đã lưu và chấm điểm, cả hai thiết bị đều dừng |
| Thiết bị cũ đã đóng trang, hoặc im lặng quá 60 giây | mở bình thường, không tính là vi phạm |
| Hai tab trên cùng trình duyệt | tab mở sau được làm, không tính là vi phạm |

- Lời nhắc lần đầu phải nói rõ: mở ở hai thiết bị thêm một lần nữa là bài bị nộp.
- Thiết bị không giữ bài thì không tự mở lại khi tải trang. Nó hiện nút "Làm tiếp ở đây" kèm cảnh báo, và chỉ bấm nút mới tính. Nhờ vậy tải lại trang trên máy cũ đang bị khóa không làm bài bị nộp oan.
- Khi bị nộp, server dùng phần đã lưu. Thay đổi trong khoảng 10 giây cuối chưa kịp gửi thì không được tính.
- Việc nộp không hoàn tác được. Lecturer có thể xóa lượt đó để học sinh làm lại, với joinkey thì phát mã mới.
- Lecturer thấy số lần vi phạm của từng lượt (`device_conflicts`). Từ 2 trở lên nghĩa là bài bị nộp vì vi phạm.
- Khi mở lại, trình duyệt chỉ gửi phần chưa lưu của mình nếu chưa có nơi nào khác ghi sau nó (`previous_client_id` vẫn là lần mở của nó). Nếu có thì bỏ phần đó và lấy bản trên server.
- Thiết bị được nhận ra bằng một mã ngẫu nhiên lưu trong trình duyệt. Hai trình duyệt trên cùng máy, hoặc cửa sổ ẩn danh, được tính là hai thiết bị. Cách này nhắc nhở và ngăn dùng chung, không ngăn được người cố tình sửa mã trang.

## Phân quyền

| | Ngân hàng, gói, bài kiểm tra | Đáp án | Bài làm |
|---|---|---|---|
| Khách | thông tin bài công khai, bài hạn chế khi có link hoặc mã, và đề của lượt đang làm | theo `show_answers`, sau khi nộp | lượt đang giữ trong cookie, hoặc mở bằng mã làm tiếp khi bài chưa nộp; mã này không mở được kết quả hay đáp án |
| Learner | như khách, với đề của các lượt mình làm | theo `show_answers`, sau khi nộp | mọi bài của mình |
| Lecturer | toàn quyền với những gì mình tạo | toàn quyền với câu hỏi của mình | xem, xóa, cộng giờ cho bài thuộc bài kiểm tra của mình |

- **Server Go kiểm tra quyền.** Mọi truy vấn của giáo viên phải lọc theo `owner_id` của ngân hàng hoặc bài kiểm tra, lấy từ phiên đăng nhập, không lấy từ dữ liệu trình duyệt gửi lên. Mỗi đường dẫn cần một test thử truy cập đề của người khác.
- **Đăng nhập** bằng Google OAuth ngay trên server Go. Tài khoản được nhận ra bằng `google_sub`, không bằng email. Không lưu mật khẩu hay token của Google. Phiên là chuỗi ngẫu nhiên trong cookie `httpOnly`, `Secure`, `SameSite=Lax`, còn database chỉ giữ mã băm. Email và tên được cập nhật mỗi lần đăng nhập, Google không gửi tên thì dùng email. Ai có email trong biến môi trường `LECTURER_EMAILS` là Lecturer, còn lại là Learner. Chi tiết nằm ở `docs/auth-design.md`.
- **Chặn Data API của Supabase.** Mọi bảng bật RLS và không có policy nào, nên khóa công khai của Supabase không đọc hay ghi được gì. Server Go phải kết nối bằng tài khoản đã tạo bảng (`postgres`). Tài khoản khác sẽ thấy các bảng trống.
- `DATABASE_URL` có toàn quyền với dữ liệu, chỉ đặt trong biến môi trường của server Go.

## Sửa và xóa khi đã có bài làm

- Sửa gói hoặc bài kiểm tra chỉ ảnh hưởng tới lượt làm mới. Riêng `access` chỉ chặn lượt mới, còn `closes_at`, `time_limit_minutes` và `show_answers` có tác dụng ngay với mọi lượt.
- Xóa bài kiểm tra sẽ xóa luôn mọi lượt làm, nên giao diện cần hỏi xác nhận.
- Không xóa được gói đang dùng trong bài kiểm tra, chương đang dùng trong gói, và ngân hàng có câu đã được làm.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Nhiều dạng câu hỏi | một bảng với cột JSON | mỗi dạng một bảng: thêm dạng nào cũng phải thêm bảng và phép nối |
| Giấu đáp án | bảng riêng | cùng bảng với câu hỏi: chỉ một câu `select *` sơ ý là lộ đáp án |
| Đề của từng lượt | mỗi câu một dòng | một cột JSON trong `attempts`: gọn hơn, nhưng tìm câu đã gặp và thống kê từng câu đều khó |
| Tự động lưu | ghi thẳng vào Postgres, gộp 10 giây | Redis hoặc hàng đợi: thêm một dịch vụ phải trả tiền và giữ khớp, trong khi tải còn rất nhỏ |
| Bốc nhóm | chọn cỡ nhóm | bốc tới khi đủ số câu: nhóm to nhỏ khác nhau có thể không ghép vừa số câu, và không tính trước được số lượt không trùng |
| Điểm tự do | đặt theo từng bài kiểm tra | đặt trên câu hỏi: một câu không thể có điểm khác nhau ở hai bài |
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
| Gắn nhãn tự do cho câu hỏi | thêm bảng nhãn |
| Chia sẻ ngân hàng giữa các Lecturer | thêm bảng thành viên ngân hàng |
| Lớp học, giao bài theo lớp | thêm bảng lớp, thành viên và bài được giao |

Các thay đổi này chỉ thêm bảng hoặc cột, không phải chuyển đổi dữ liệu cũ.

## Giới hạn

- Ai có link hoặc mã của bài hạn chế đều chuyển được cho người khác. Muốn chỉ đúng người được làm thì dùng thêm joinkey.
- Khách có thể làm lại bằng tên khác hoặc mạo tên. Bài lấy điểm nên tắt `allow_guests` hoặc dùng joinkey.
- Khách mất cả cookie lẫn mã làm tiếp thì không mở lại được bài đang làm dở. Lecturer xem được mã này để đọc lại cho khách.
- Mức trừ mặc định 1/4 với câu 4 phương án vẫn để người đoán mò có lợi một chút. Muốn đoán mò không có lợi thì đặt tỉ lệ 1/3.
- Với `after_submit`, học sinh nộp trước có thể chuyển đáp án cho bạn. Bài lấy điểm nên dùng `after_close`.
- Khách ghi danh bằng một ô tên. Chưa có ô riêng cho lớp hay mã số học sinh.
- Bài làm lúc là khách không tự chuyển vào tài khoản khi đăng nhập sau đó.
- Một lượt làm 40 câu chiếm khoảng 12 KB, đo trên dữ liệu thử. 500 MB miễn phí của Supabase chứa được khoảng 30.000 đến 40.000 lượt như vậy.

## Đã kiểm tra

Chạy `data-model.sql` trên Postgres 16 tạm thời, một lần với Postgres thường và một lần với các vai trò `anon`, `authenticated` có quyền mặc định như Supabase.

- **Bốc câu:** chế độ chia ra không trùng giữa hai lượt, kể cả khi câu cũ đã được sửa thành bản mới. Chế độ ngẫu nhiên vẫn bốc được câu đã gặp. Câu `draft` và `archived` không được bốc.
- **Cùng lúc:** 20 người dùng chung một joinkey thì chỉ một người được, một người bấm bắt đầu 20 lần chỉ có một lượt, và không sửa được câu hỏi khi có người đang bốc nó.
- **Ràng buộc:** không gắn được chương của ngân hàng khác, không sửa hay xóa được câu đã dùng, không tạo được lượt thiếu tên. Xóa tài khoản học sinh thì bài làm vẫn còn tên.
- **Quyền vào:** bài mới là riêng tư, mã sai dạng hoặc trùng bị từ chối, bài riêng tư không tìm được bằng mã, trang chủ chỉ có bài công khai.
- **Tự động lưu:** lần lưu gửi lại hay đến muộn không ghi đè, quá giờ bị từ chối, cộng giờ có tác dụng. 1.000 lần lưu từ 200 người qua PgBouncer ở chế độ transaction với 5 kết nối database không lỗi lần nào.
- **Hai thiết bị:** lần đầu được nhắc, lần sau bị nộp và không lưu thêm được, đóng trang rồi thì mở được ở máy khác mà không tính vi phạm. 20 thiết bị cùng mở một bài thì chỉ một nơi được ghi.
- **Nhóm:** nhóm đi nguyên khi bốc, nhóm có câu soạn dở bị bỏ qua, sửa phần chung không làm đổi bài cũ.
- **Data API:** `anon` và `authenticated` không đọc được bảng nào.
- **Hiển thị:** công thức trong dòng, đứng riêng, hóa học, tiếng Việt và bảng có công thức, ảnh trong ô hiển thị đúng với KaTeX 0.16.47. HTML và liên kết `javascript:` trong đề bị vô hiệu hóa.
- **Chấm điểm:** hàm chấm đúng với các trường hợp đúng, thiếu, thừa, sai, trùng, bỏ trống, trừ điểm và tổng điểm âm.

Chưa chạy trên một dự án Supabase hay Vercel thật, và chưa thử tải ảnh lên Storage.
