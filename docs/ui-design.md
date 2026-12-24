# Thiết kế giao diện làm bài

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/H5oS6sAfSZoFeJsuTGZ9Df>

Phạm vi: học sinh chọn đề, làm câu trắc nghiệm một đáp án, nộp bài và xem kết quả. Trang giáo viên và đăng nhập không nằm trong tài liệu này.

## Ý tưởng

Giao diện lấy hình ảnh từ phiếu trả lời trắc nghiệm: nền hồng, ô tròn A B C D và ô được tô đen. Phiếu trả lời cũng là bảng điều hướng câu hỏi.

## Luồng màn hình

| Màn hình | Nội dung | Đi tiếp |
|---|---|---|
| Chọn đề | Tìm theo tên hoặc môn, lọc theo môn. Đề đang làm dở có nút "Làm tiếp" | Trước khi làm |
| Trước khi làm | Số câu, thời gian, điểm tối đa, quy định, ô nhập tên | Làm bài |
| Làm bài | Mỗi lần một câu, đồng hồ, đánh dấu xem lại, phiếu trả lời | Kiểm tra trước khi nộp |
| Kiểm tra trước khi nộp | Danh sách câu chưa trả lời hoặc đã đánh dấu, bấm để quay lại câu đó | Kết quả |
| Kết quả | Điểm, số câu đúng, sai, bỏ trống, thời gian làm, đáp án và giải thích từng câu | Làm lại hoặc chọn đề khác |

## Quy tắc

- Học sinh đổi được đáp án cho đến khi nộp.
- Hết giờ thì bài tự nộp với các câu đã chọn. Đồng hồ chuyển đỏ trong 60 giây cuối.
- Đồng hồ vẫn chạy khi học sinh rời màn hình làm bài.
- Câu sai không bị trừ điểm. Điểm tính theo thang 10.
- Backend chấm điểm. Đáp án đúng và giải thích chỉ được gửi về trình duyệt sau khi nộp.

## Hình ảnh, công thức và bảng

Câu hỏi và giải thích có thể chứa chữ, công thức, hình và bảng. Đáp án có thể là chữ, công thức hoặc hình.

**Hình ảnh**

- Hình của câu hỏi nằm giữa nội dung câu hỏi và các đáp án, rộng bằng cột nội dung, cao tối đa 340px, không cắt hình.
- Nút "Phóng to hình" mở hình trên toàn màn hình. Trên điện thoại, hình phóng to rộng ít nhất 640px và cuộn được.
- Đáp án bằng hình xếp lưới 2 cột trên cả máy tính và điện thoại.
- Mỗi hình cần mô tả bằng chữ. Mô tả này hiện ra khi hình không tải được và được trình đọc màn hình đọc lên.
- Giữ sẵn chỗ theo tỉ lệ hình để trang không bị nhảy khi hình tải xong.

**Công thức**

- Dùng KaTeX, kèm phần mở rộng mhchem cho kí hiệu và phương trình hóa học (`\ce{...}`).
- `$...$` là công thức trong dòng, `$$...$$` là công thức đứng riêng một dòng.
- Công thức dài hơn màn hình thì cuộn ngang trong khung của nó, cả trang không cuộn ngang.
- Dấu câu ngay sau công thức không bị rớt xuống dòng.
- Công thức sai cú pháp hiện nguyên văn mã LaTeX màu đỏ, phần còn lại của câu hỏi vẫn hiển thị.

**Bảng**

- Có tên bảng, hàng tiêu đề nền hồng và cột đầu là tên hàng. Ô có thể chứa công thức.
- Bảng rộng hơn màn hình thì cuộn ngang trong khung, cột đầu đứng yên.

## Giả định cần xác nhận

- Học sinh làm bài không cần tài khoản, tên không bắt buộc.
- Học sinh xem được đáp án ngay sau khi nộp.
- Học sinh được làm lại đề nhiều lần.

## Màu và chữ

Phông: Be Vietnam Pro (400, 500, 600, 700, 800).

| Vai trò | Mã màu |
|---|---|
| Nền trang | `#ffffff` |
| Nền phiếu, đầu trang, đáp án đang chọn | `#fbe3e8` |
| Nền nhạt của phiếu | `#fff6f8` |
| Dòng của câu hiện tại trên phiếu | `#f6ccd6` |
| Chữ, nút chính, ô đã tô | `#211a1d` |
| Chữ phụ | `#6a5c61` |
| Mực in phiếu, câu sai, cảnh báo | `#b3123f` |
| Viền ô nhập | `#a3445f` |
| Đường kẻ | `#ead9dd` |
| Câu đúng | `#1746a2`, nền `#e3ebfb` |

Đúng và sai luôn có biểu tượng và chữ đi kèm, không chỉ phân biệt bằng màu.

## Bố cục

- Nội dung rộng tối đa 1120px, lề hai bên 16px.
- Máy tính: câu hỏi bên trái, phiếu trả lời bên phải. Điện thoại: phiếu trả lời nằm dưới câu hỏi, chia hai cột.
- Vùng bấm cao tối thiểu 44px, chữ trong ô nhập tối thiểu 16px.

## Khi dựng bằng shadcn/ui

- Đáp án: `RadioGroup`, để dùng được phím mũi tên và trình đọc màn hình.
- Nội dung có công thức, hình và bảng đi qua một component hiển thị dùng chung cho câu hỏi, đáp án, giải thích và phần xem trước của giáo viên.
- Hình phóng to: `Dialog`.
- Mỗi dạng câu hỏi có một component nhập đáp án riêng. Khung câu hỏi, điều hướng, đồng hồ và phiếu trả lời dùng chung.
- Phiếu trả lời của câu không phải trắc nghiệm chỉ hiện "đã làm" hoặc "chưa làm".
