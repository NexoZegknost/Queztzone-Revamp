# Thiết kế trang soạn câu hỏi

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/6tsEe5VxogrpTo545y2SWF>

Phạm vi: giáo viên soạn từng câu trắc nghiệm trong ngân hàng câu hỏi. Danh sách ngân hàng, gói câu hỏi, bài kiểm tra và đăng nhập không nằm ở đây. Định dạng nội dung và cách lưu ảnh theo thiết kế dữ liệu, màu, chữ và kiểu đáp án theo `docs/ui-design.md` (PR 3).

## Màn hình

- **Khung trang** rút gọn như màn hình làm bài, không có menu trái: logo, nút đổi nền, nút "Lưu câu hỏi".
- **Chuyển câu:** nút câu trước, câu sau và thêm câu. Muốn tìm hoặc lọc thì dùng danh sách ngân hàng.
- **ID** của câu hiện cạnh tiêu đề. Câu mới có ID sau lần lưu đầu tiên, bản nhân đôi có ID riêng.
- **Chương** chọn từ danh sách của giáo viên, thêm chương mới ngay tại chỗ; gõ trùng tên thì dùng lại chương cũ. **Mức độ** gồm Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao. Cả hai không bắt buộc, và câu mới lấy theo câu đang mở.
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

- Câu còn thiếu vẫn lưu được dưới dạng nháp nhưng không được bốc vào bài kiểm tra. Một câu soạn xong khi có đề bài, không còn phương án trống, đã chọn đáp án đúng, điểm lớn hơn 0 và không có công thức lỗi.
- Bài kiểm tra có thể trộn đáp án, nên chữ cái A, B, C, D không cố định. Phương án hay lời giải nhắc tới chữ cái ("cả A và B", "đáp án C") hoặc vị trí ("các đáp án trên") thì có cảnh báo, nhưng vẫn lưu được.
- Xóa câu có nút hoàn tác, không hỏi lại.

## Khi dựng

- Ô soạn là `Textarea` thường, không dùng trình soạn thảo rich text: nội dung lưu ra đúng là những gì giáo viên thấy trong ô.
- Dùng một component hiển thị nội dung chung cho phần xem trước và trang làm bài.
- Khóa `id` của phương án theo từng phương án, không theo chữ cái, để thêm và xóa phương án không làm lệch đáp án.

## Chưa làm

Bàn phím công thức kiểu gõ trực tiếp (WYSIWYG), gộp ô, căn lề từng cột, nhập đề từ Word. Thêm khi cần.

## Chờ thiết kế dữ liệu

Dạng của ID, điểm đặt ở câu hỏi hay ở bài kiểm tra, và cách sửa hoặc xóa câu đã có người làm. Bản mẫu đang để ID là số và điểm ở câu hỏi. Tên bốn mức độ là giả định, cần bạn xác nhận.

## Đã kiểm tra

- Bản mẫu trong Chromium: chèn và sửa công thức, sửa bảng, dán bảng dạng tab, thêm ảnh, xóa phương án, hoàn tác xóa câu, đổi nền, khung rộng 360 px. Chưa thử dán từ Excel hay Word thật, và chưa thử Safari, Firefox.
- Mọi nút ký hiệu, câu mẫu và bảng do trình soạn ghi ra hiển thị đúng với `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` và KaTeX 0.16.
