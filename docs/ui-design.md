# Giao diện Queztzone

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/H5oS6sAfSZoFeJsuTGZ9Df>

Tài liệu này gồm phần giao diện dùng chung cho cả trang (màu, chữ, khung trang) và các màn hình làm bài của học sinh. Trang soạn câu hỏi và luồng đăng nhập có tài liệu riêng, dùng chung phần giao diện ở đây.

## Hướng thiết kế

Đơn giản, dựng bằng shadcn/ui, bố cục gần với Quizlet: thanh trên có ô tìm kiếm, menu bên trái, nội dung xếp thành thẻ bo góc. Tên, logo và hình minh họa là của Queztzone.

## Màu

Giá trị cho `src/app/globals.css`. Dark dùng lớp `.dark` như cấu hình hiện có. Thẻ, popover và menu dùng cùng một màu nền.

| Biến shadcn | Light | Dark | Dùng cho |
|---|---|---|---|
| `--background`, `--sidebar` | `#f5f6fc` | `#0b0a26` | Nền trang, menu trái |
| `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--accent-foreground`, `--sidebar-foreground` | `#17183b` | `#f3f4ff` | Chữ |
| `--card`, `--popover` | `#ffffff` | `#1d1e3e` | Thẻ, menu |
| `--primary`, `--sidebar-primary` | `#4648e0` | `#5257f5` | Nút chính |
| `--primary-foreground`, `--sidebar-primary-foreground` | `#ffffff` | `#ffffff` | Chữ trên nút chính |
| `--secondary`, `--muted`, `--sidebar-accent` | `#e6e8f7` | `#34365b` | Nút phụ, đầu bảng, mục menu đang mở |
| `--muted-foreground` | `#5a5f7d` | `#b2b6d6` | Chữ phụ, chỉ đặt trên nền trang hoặc thẻ |
| `--accent` | `#e7e8ff` | `#2d2f68` | Đáp án đang chọn, câu đã làm, khi rê chuột |
| `--border`, `--sidebar-border` | `#d9dcee` | `#444772` | Viền thẻ, đường kẻ |
| `--input` | `#8287a8` | `#7d82a8` | Viền ô nhập |
| `--ring`, `--sidebar-ring`, `--sidebar-accent-foreground` | `#4144d6` | `#b0b5ff` | Viền khi focus, chữ nhấn, viền đáp án đang chọn |
| `--destructive` | `#b3243a` | `#ffa3ad` | Chữ báo lỗi, câu sai |

Thêm ba biến chưa có trong shadcn:

| Biến | Light | Dark | Dùng cho |
|---|---|---|---|
| `--success` | `#0b6b4e` | `#6fe0b0` | Chữ và biểu tượng câu đúng |
| `--success-muted` | `#dcf5ea` | `#12382f` | Nền đáp án đúng |
| `--destructive-muted` | `#fde8ea` | `#47202f` | Nền đáp án sai |

Màu minh họa, giống nhau ở cả hai theme: tím nhạt `#c5c2ff`, tím `#8f8bff`, vàng `#ffd27a`, xanh lá nhạt `#bdf0da`.

Đúng và sai luôn có biểu tượng và chữ đi kèm, không chỉ phân biệt bằng màu.

## Light và Dark

- Lần đầu vào trang, theme theo cài đặt của máy. Người dùng đổi bằng nút mặt trăng hoặc mặt trời trên thanh trên, lựa chọn được nhớ lại.
- Hình trong câu hỏi luôn nằm trên nền trắng, vì phần lớn hình trong đề vẽ nét đen.
- Công thức lấy màu chữ xung quanh nên tự đổi theo theme.

## Chữ và hình khối

- Phông: Be Vietnam Pro (400, 500, 600, 700, 800), thay cho Geist đang có sẵn.
- Tiêu đề trang 28px, câu hỏi 22px, tiêu đề thẻ 17 đến 20px, nội dung 16px, chữ nhỏ nhất 14px.
- `--radius`: 10px, dùng cho ô nhập và mục menu. Đáp án và khung bảng 14px, thẻ 18px, nút bo tròn hai đầu.
- Vùng bấm cao tối thiểu 44px.

## Khung trang

- Thanh trên cao 64px: nút menu, logo, ô tìm kiếm ở giữa, nút đổi theme, nút "Đăng nhập" hoặc ảnh đại diện.
- Bấm ảnh đại diện mở menu: tên, email, "Bài đã làm", "Đăng xuất". Mục dành cho Lecturer nằm trong tài liệu đăng nhập.
- Menu trái rộng 232px: "Trang chủ", "Bài đã làm". Từ 900px trở lên menu luôn hiện và thu gọn được, hẹp hơn thì mở từ nút menu.
- Trên điện thoại, ô tìm kiếm xuống dòng riêng dưới logo.
- Nội dung rộng tối đa 1000px, màn hình làm bài 1160px, form 680px.
- Khi làm bài, khung trang rút gọn còn nút đóng, tên đề, đồng hồ, nút "Nộp bài" và thanh tiến độ.

## Màn hình làm bài

| Màn hình | Nội dung | Đi tiếp |
|---|---|---|
| Trang chủ | Đề gợi ý hoặc bài đang làm dở, tìm đề, lọc theo môn | Trước khi làm |
| Trước khi làm | Số câu, thời gian, thời hạn, số lần làm, quy định, bước ghi danh, mã vào đề | Làm bài |
| Làm bài | Mỗi lần một câu, đồng hồ, đánh dấu xem lại, ô số để nhảy đến câu bất kỳ | Kiểm tra trước khi nộp |
| Kiểm tra trước khi nộp | Câu chưa trả lời hoặc đã đánh dấu, bấm để quay lại câu đó | Kết quả |
| Kết quả | Điểm, số câu đúng, sai, bỏ trống, thời gian làm, đáp án và giải thích từng câu | Làm lại hoặc chọn đề khác |
| Bài đã làm | Điểm các bài đã nộp, cần đăng nhập | |

Một đáp án là một thẻ cao tối thiểu 60px, bên trái là ô chữ cái A, B, C, D cỡ 36px. Đáp án đang chọn có nền `--accent`, viền 2px `--ring` và ô chữ cái chuyển sang `--primary`.

### Ghi danh

- Khách chỉ nhập họ và tên, ở mỗi lần làm bài, kể cả khi làm lại. Ô tên luôn bắt đầu trống vì nhiều học sinh có thể dùng chung máy.
- Người đã đăng nhập bằng Google bắt đầu ngay với tên trong tài khoản.
- Làm tiếp bài đang dở thì không phải ghi danh lại.

### Mã vào đề

| Loại | Tên trên trang | Cách dùng |
|---|---|---|
| safekey | Mã khóa của đề | Một mã chung cho mọi người làm đề đó |
| joinkey | Mã làm bài | Mỗi mã dùng cho một lần làm bài |

- Ô nhập mã nằm dưới ô họ tên và chỉ hiện khi đề có mã. Đề cần cả hai mã thì hiện hai ô, mỗi ô báo lỗi riêng. Người đã đăng nhập cũng phải nhập.
- Mỗi lần làm bài mới phải nhập mã, làm tiếp bài đang dở thì không.
- Không phân biệt chữ hoa, chữ thường và bỏ khoảng trắng ở hai đầu.
- Mã làm bài chỉ tính là đã dùng khi lượt làm được tạo. Thiếu tên hoặc đề đã đóng thì mã vẫn còn dùng được.
- Backend kiểm tra mã. Trình duyệt chỉ biết đề cần loại mã nào, không nhận được mã đúng.

### Thời hạn và số lần làm

- Hai thông tin này luôn hiện dưới tên đề, kể cả khi không giới hạn: "Không thời hạn. Không giới hạn số lần làm."
- Trên thẻ đề ở trang chủ chỉ ghi điều kiện đáng chú ý: cần mã, tối đa mấy lần, giờ mở hoặc giờ đóng.
- Người đã đăng nhập thấy số lần còn lại, ví dụ "Còn 2 trên 3 lần làm".
- Khách phải đăng nhập trong ba trường hợp: đề giới hạn số lần làm mà không dùng mã làm bài, đề chia câu hỏi không trùng giữa các lần làm, hoặc giáo viên tắt chế độ khách. Form ghi danh được thay bằng nút đăng nhập Google và một câu nói rõ lý do.
- Bài đang làm lúc đề đóng thì tự nộp vào giờ đóng. Nếu thời gian còn lại đến giờ đóng ngắn hơn thời gian làm bài, trang báo trước khi bắt đầu, ví dụ "Đề đóng sau 12 phút nữa, nên bạn có 12 phút để làm thay vì 30 phút." Đồng hồ đếm theo số phút thực có.
- Người đã đăng nhập chỉ có một bài đang làm dở cho mỗi đề, bấm bắt đầu sẽ mở lại bài đó. Khách đổi máy thì không mở lại được bài đang làm dở.

Khi không vào được đề, trang nói rõ lý do:

| Trường hợp | Nội dung |
|---|---|
| Chưa nhập mã | Nhập mã để bắt đầu làm bài. |
| Sai mã | Mã chưa đúng. Kiểm tra lại mã giáo viên đã gửi. |
| Mã làm bài đã dùng | Mã này đã được dùng. Xin giáo viên mã khác để làm bài. |
| Chưa đến giờ mở | Đề chưa mở, kèm giờ mở |
| Quá hạn | Đề đã đóng, kèm giờ đóng |
| Hết lượt | Bạn đã hết lượt làm bài, kèm nút "Xem bài đã làm" |
| Hết câu hỏi chưa làm | Bạn đã làm hết câu hỏi của bài này |

Lỗi về mã hiện ngay dưới ô nhập. Các trường hợp còn lại thay cho form ghi danh.

### Trộn câu hỏi và đáp án

- Thứ tự được chốt khi bắt đầu làm bài, giữ nguyên khi làm tiếp và khi xem lại kết quả.
- Số câu và chữ cái A, B, C, D theo thứ tự đang hiển thị, không theo thứ tự giáo viên đã soạn.
- Lời giải không nên nhắc đáp án bằng chữ cái, vì chữ cái thay đổi khi trộn.

### Quy tắc

- Học sinh đổi được đáp án cho đến khi nộp.
- Hết giờ thì bài tự nộp với các câu đã chọn. Đồng hồ chuyển đỏ trong 60 giây cuối.
- Đồng hồ vẫn chạy khi học sinh rời màn hình làm bài.
- Câu sai không bị trừ điểm. Điểm tính theo thang 10.
- Backend chấm điểm. Đáp án đúng và giải thích chỉ được gửi về trình duyệt sau khi nộp.

## Hình ảnh, công thức và bảng

Câu hỏi và giải thích có thể chứa chữ, công thức, hình và bảng. Đáp án có thể là chữ, công thức hoặc hình.

**Hình ảnh**

- Hình của câu hỏi nằm giữa nội dung câu hỏi và các đáp án, rộng bằng cột nội dung, cao tối đa 320px, không cắt hình.
- Nút "Phóng to hình" mở hình trên toàn màn hình. Trên điện thoại, hình phóng to rộng ít nhất 640px, mở ra ở giữa hình và cuộn được.
- Đáp án bằng hình xếp lưới 2 cột trên cả máy tính và điện thoại.
- Mỗi hình cần mô tả bằng chữ. Mô tả này hiện ra khi hình không tải được và được trình đọc màn hình đọc lên.
- Giữ sẵn chỗ theo tỉ lệ hình để trang không bị nhảy khi hình tải xong.

**Công thức**

- Dùng KaTeX, kèm phần mở rộng mhchem cho kí hiệu và phương trình hóa học (`\ce{...}`).
- `$...$` là công thức trong dòng, `$$...$$` là công thức đứng riêng một dòng.
- Công thức dài hơn màn hình thì cuộn ngang trong khung của nó, cả trang không cuộn ngang.
- Dấu câu ngay sau công thức không bị rớt xuống dòng.
- Công thức sai cú pháp hiện nguyên văn mã LaTeX bằng màu báo lỗi, phần còn lại của câu hỏi vẫn hiển thị.

**Bảng**

- Có tên bảng, hàng tiêu đề nền `--secondary` và cột đầu là tên hàng. Ô có thể chứa công thức.
- Bảng rộng hơn màn hình thì cuộn ngang trong khung, cột đầu đứng yên.

## Giả định cần xác nhận

- Học sinh xem được đáp án ngay sau khi nộp.
- Đề giới hạn số lần làm cần đăng nhập, trừ khi dùng mã làm bài. Đề chia câu hỏi không trùng luôn cần đăng nhập.

## Khi dựng bằng shadcn/ui

- Khung trang: `Sidebar`, `DropdownMenu`, `Avatar`, `Sheet` cho menu trên điện thoại.
- Đáp án: `RadioGroup`, để dùng được phím mũi tên và trình đọc màn hình.
- Nội dung có công thức, hình và bảng đi qua một component hiển thị dùng chung cho câu hỏi, đáp án, giải thích và phần xem trước của giáo viên.
- Hình phóng to: `Dialog`.
- Mỗi dạng câu hỏi có một component nhập đáp án riêng. Khung câu hỏi, điều hướng và đồng hồ dùng chung.
