# Thiết kế trang soạn câu hỏi

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/6tsEe5VxogrpTo545y2SWF>

Phạm vi: giáo viên soạn các câu trắc nghiệm của một đề. Danh sách đề, đăng nhập, cài đặt đề (thời gian, hạn nộp) và phát hành không nằm ở đây. Định dạng nội dung và cách lưu ảnh theo thiết kế dữ liệu, màu, chữ và kiểu đáp án theo `docs/ui-design.md` (PR 3).

## Màn hình

- **Khung trang** rút gọn như màn hình làm bài, không có menu trái: logo, tên đề, nút đổi nền, nút "Lưu đề".
- **Dải số câu** ở trên: chuyển câu, thêm câu. Viền nét đứt là câu chưa soạn xong.
- **Cột soạn:** đề bài, các phương án (2 đến 6), lời giải, điểm. Bấm vào chữ cái của phương án để chọn đáp án đúng.
- **Cột xem trước:** cập nhật ngay khi gõ, đúng như học sinh sẽ thấy. Trên điện thoại, cột này nằm dưới cột soạn.
- Mỗi ô (đề bài, từng phương án, lời giải) có ba nút: **Công thức**, **Bảng**, **Hình ảnh**. Khung soạn mở ngay dưới ô đó.

## Trình soạn LaTeX

- Gõ mã LaTeX bên trái, thấy công thức bên phải. Sáu nhóm nút: cơ bản, so sánh và tập hợp, giải tích (có mẫu bảng biến thiên), hình học, chữ Hi Lạp, hóa học.
- Nút chèn mẫu vào vị trí con trỏ. Phần đang chọn được đưa vào chỗ trống đầu tiên của mẫu.
- "Đặt trên dòng riêng" đổi `$...$` thành `$$...$$`.
- Bấm vào công thức trong phần xem trước, hoặc đặt con trỏ trong công thức rồi bấm **Công thức**, để sửa công thức có sẵn.
- Công thức sai thì báo chỗ sai và khóa nút chèn. Người quen LaTeX vẫn gõ thẳng `$...$` trong ô; lỗi hiện ngay dưới ô.
- `Ctrl + Enter` để chèn, `Esc` để hủy.

## Bảng

- Sửa trên lưới ô, thêm và xóa từng hàng, từng cột. Ô nhận chữ và công thức. Hàng đầu là tiêu đề.
- Dán vùng ô từ Excel, Google Sheets hoặc Word thì thành bảng.
- Lưu dạng bảng Markdown (GFM), nên không gộp ô và không xuống dòng trong ô được. Bảng như vậy dùng mẫu `array` của LaTeX hoặc chèn ảnh.
- Dấu `|` trong công thức sẽ cắt ô, và `\|` lại hiện thành hai vạch. Khi ghi bảng, trình soạn đổi `|` trong công thức thành `\vert` và `\|` thành `\Vert`.
- Bảng rộng hơn màn hình thì cuộn ngang trong khung của nó.

## Hình ảnh

- Chọn file hoặc dán ảnh thẳng vào ô. Nhận PNG, JPEG, WebP; ảnh được thu nhỏ còn tối đa 1600 px trước khi tải lên.
- Có ô mô tả hình, dùng cho trình đọc màn hình và khi ảnh không tải được.

## Quy tắc

- Đề còn thiếu vẫn lưu được dưới dạng nháp. Một câu soạn xong khi có đề bài, không còn phương án trống, đã chọn đáp án đúng, điểm lớn hơn 0 và không có công thức lỗi. Phát hành cần mọi câu đã soạn xong.
- Xóa câu có nút hoàn tác, không hỏi lại.
- Khi đề đã có bài làm, chỉ đáp án đúng và lời giải còn sửa được. Các ô khác bị khóa, kèm nút nhân bản đề.

## Khi dựng

- Ô soạn là `Textarea` thường, không dùng trình soạn thảo rich text: nội dung lưu ra đúng là những gì giáo viên thấy trong ô.
- Dùng một component hiển thị nội dung chung cho phần xem trước và trang làm bài.
- Khóa `id` của phương án theo từng phương án, không theo chữ cái, để thêm và xóa phương án không làm lệch đáp án.

## Chưa làm

Bàn phím công thức kiểu gõ trực tiếp (WYSIWYG), gộp ô, căn lề từng cột, kéo thả đổi thứ tự câu, nhập đề từ Word. Thêm khi cần.

## Đã kiểm tra

- Bản mẫu trong Chromium: chèn và sửa công thức, sửa bảng, dán bảng dạng tab, thêm ảnh, xóa phương án, hoàn tác xóa câu, đổi nền, khung rộng 360 px. Chưa thử dán từ Excel hay Word thật, và chưa thử Safari, Firefox.
- Mọi nút ký hiệu, câu mẫu và bảng do trình soạn ghi ra hiển thị đúng với `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` và KaTeX 0.16.
