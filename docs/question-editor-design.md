# Thiết kế trang soạn câu hỏi

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/6tsEe5VxogrpTo545y2SWF>

Phạm vi: giáo viên soạn từng câu hỏi (trắc nghiệm, đúng sai, trả lời ngắn) trong một ngân hàng câu hỏi. Danh sách ngân hàng, gói câu hỏi, bài kiểm tra và đăng nhập không nằm ở đây. Định dạng nội dung và cách lưu ảnh theo thiết kế dữ liệu, màu, chữ và kiểu đáp án theo `docs/ui-design.md` (PR 3).

## Màn hình

- **Khung trang** rút gọn như màn hình làm bài, không có menu trái: logo, tên ngân hàng, nút đổi nền, nút lưu.
- **Chuyển câu:** nút câu trước, câu sau và thêm câu. Muốn tìm hoặc lọc thì dùng danh sách ngân hàng.
- **ID** dạng `#123` hiện cạnh tiêu đề, kèm trạng thái. Câu mới có ID sau lần lưu đầu tiên, bản nhân đôi có ID riêng.
- **Chương** chọn từ danh sách của ngân hàng, thêm chương mới ngay tại chỗ; gõ trùng tên thì dùng lại chương cũ. **Mức độ** là hệ số từ 1 (dễ nhất) đến 5 (khó nhất). Cả hai không bắt buộc. Câu mới lấy chương, mức độ và loại câu theo câu đang mở.
- **Cột soạn:** đề bài, phần trả lời theo loại câu, giải thích. **Giải thích** không bắt buộc, chứa được công thức, bảng và hình ảnh.
- **Cột xem trước:** cập nhật ngay khi gõ, đúng như học sinh sẽ thấy. Trên điện thoại, cột này nằm dưới cột soạn.
- Mỗi ô (đề bài, từng phương án hoặc ý, giải thích) có ba nút: **Công thức**, **Bảng**, **Hình ảnh**. Khung soạn mở ngay dưới ô đó.

## Loại câu

Chọn ở đầu thẻ câu hỏi. Đổi loại giữ nguyên đề bài và giải thích.

| Loại | Giáo viên soạn | Học sinh trả lời |
|---|---|---|
| Trắc nghiệm | 2 đến 10 phương án (A đến J), bấm chữ cái để chọn đáp án đúng, có thể nhiều đáp án | chọn phương án |
| Đúng sai | 1 đến 10 ý (a, b, c…), chọn Đúng hoặc Sai cho từng ý | chọn Đúng hoặc Sai cho từng ý |
| Trả lời ngắn | một số và cách chấm | gõ một số |

- **Đúng sai:** cách tính điểm THPT 2025 cần đúng 4 ý. Khi số ý khác 4, trình soạn nhắc điều đó nhưng vẫn cho lưu. Cách tính điểm chọn ở bài kiểm tra.
- **Trả lời ngắn, chấm tự do:** chỉ so giá trị. Đáp án 4 thì `4`, `4,0`, `4.00` đều đúng. Có thể chọn làm tròn trước khi so (0 đến 6 chữ số): đáp án 2,4565 làm tròn đến 2 chữ số thì `2,46` và `2,457` cũng đúng. Mặc định không làm tròn.
- **Trả lời ngắn, chấm chính xác:** giáo viên chọn số chữ số sau dấu phẩy (0 đến 6), học sinh phải gõ đủ. Với 3 chữ số, đáp án 4 thì phải gõ `4,000`; 1,5 thì `1,500`; 2,4565 thì `2,457`. Chữ số bỏ đi từ 5 trở lên thì làm tròn lên. Học sinh thấy sẵn dòng "Làm tròn đến 3 chữ số sau dấu phẩy và ghi đủ, ví dụ 98,000. Dùng dấu phẩy hoặc dấu chấm đều được." Ví dụ luôn là số 98 kèm đủ số 0, giống nhau ở mọi câu có cùng số chữ số, và không bao giờ lấy từ đáp án.
- Cả hai cách nhận dấu phẩy và dấu chấm như nhau. Không nhận phân số hay dấu ngăn cách hàng nghìn.
- So trên chuỗi chữ số, không đổi sang số thực, để `2,4565` không bị làm tròn sai.
- Cạnh ô trả lời có nút "+/−", vì bàn phím số của iPhone không có dấu trừ.
- Phần xem trước có ô gõ thử, cho biết ngay câu trả lời đó được tính đúng hay sai.

### Vị trí các phương án

Các phương án nằm trên một hàng nếu đủ chỗ. Nếu không thì chia thành các hàng đều nhau, hàng cuối được thiếu nhiều nhất một ô và không có phương án nào nằm lẻ: 4 phương án là 4, 2 + 2 hoặc một cột; 5 phương án là 5, 3 + 2 hoặc một cột. Hàng cuối thiếu một ô thì các ô của nó rộng ra cho thẳng mép phải. Phương án có hình rộng ít nhất 150 px. Phương án dài thì xếp một cột. Quy tắc này dùng chung với màn hình làm bài.

## Nhóm câu hỏi

Dùng khi nhiều câu hỏi chung một đoạn văn, hình hoặc bảng số liệu.

- "Thêm nhóm câu" tạo nhóm với một câu trống. Thẻ **Nhóm câu hỏi** nằm trên thẻ câu hỏi, gồm phần dùng chung và các ô số để chuyển giữa các câu trong nhóm. Ô viền nét đứt là câu chưa soạn xong.
- Phần dùng chung có đủ công thức, bảng và hình ảnh. Sửa một lần, mọi câu trong nhóm đều đổi theo.
- Chương và mức độ dùng để bốc câu đặt ở nhóm. Mỗi câu vẫn ghi mức độ riêng để tham khảo, không có chương riêng.
- Bài kiểm tra luôn bốc cả nhóm. Còn câu nháp thì cả nhóm chưa được bốc, và thẻ nhóm báo câu nào đang là nháp.
- Mỗi câu trong nhóm có ID, trạng thái, loại câu, đáp án và giải thích riêng, và soạn như câu đơn. Phần dùng chung còn trống thì chưa câu nào trong nhóm dùng được.
- Xem trước hiện phần dùng chung ở trên câu đang soạn. Xóa câu cuối cùng thì nhóm cũng mất.
- Sửa phần dùng chung của nhóm đã có người làm: bài cũ giữ bản cũ, các câu giữ nguyên ID.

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

- Chọn file hoặc dán ảnh thẳng vào ô. Nhận PNG, JPEG, WebP; ảnh được thu nhỏ còn tối đa 1600 px và đổi sang JPEG trước khi tải lên, nền trong suốt thành màu trắng.
- Có ô mô tả hình, dùng cho trình đọc màn hình và khi ảnh không tải được.

## File nghe

- Có ở ô đề bài, phần dùng chung và giải thích. Phương án nằm trong nhãn bấm được nên không có nút này.
- Nhận MP3 và M4A tới 4 MB, nghe thử trước khi chèn. File không được nén lại trong trình duyệt.
- Học sinh nghe được nhiều lần, chưa giới hạn số lần nghe.

## Quy tắc

- Câu mới là **nháp**. "Lưu nháp" không cần đủ nội dung; "Lưu và sử dụng" thì cần có đề bài, không còn phương án hoặc ý trống, có đủ đáp án và không có công thức lỗi. Chỉ câu đang dùng mới được bốc vào bài kiểm tra, và câu đang dùng chỉ lưu được khi đủ các điều kiện trên.
- **Câu đã có người làm:** sửa loại câu, đề bài hoặc phương án thì tạo phiên bản mới, giữ nguyên ID. Sửa đáp án đúng hoặc giải thích thì sửa trực tiếp và chấm lại bài đã nộp. Trang báo trước điều này. Nút xóa đổi thành "Lưu trữ".
- Điểm không nằm ở câu hỏi mà ở gói câu hỏi.
- Bài kiểm tra có thể trộn đáp án, nên chữ cái A, B, C, D không cố định. Phương án hay giải thích nhắc tới chữ cái ("cả A và B", "đáp án C") hoặc vị trí ("các đáp án trên") thì có cảnh báo, nhưng vẫn lưu được. Bật "Không trộn phương án" (`fixedOrder`) để giữ thứ tự cho riêng câu đó.
- Xóa câu có nút hoàn tác, không hỏi lại.

## Khi dựng

- Ô soạn là `Textarea` thường, không dùng trình soạn thảo rich text: nội dung lưu ra đúng là những gì giáo viên thấy trong ô.
- Dùng một component hiển thị nội dung chung cho phần xem trước và trang làm bài.
- `id` của phương án là chuỗi ngẫu nhiên, không phải a, b, c: thêm bớt phương án không làm lệch đáp án, và học sinh không suy ra được thứ tự gốc khi đã trộn.

## Chưa làm

Bàn phím công thức kiểu gõ trực tiếp (WYSIWYG), gộp ô, căn lề từng cột, nhập đề từ Word, đưa một câu có sẵn vào nhóm hoặc tách câu khỏi nhóm. Thêm khi cần.

## Giả định cần xác nhận

Đúng sai có từ 1 đến 10 ý; mức độ 1 là dễ nhất; chấm chính xác tối đa 6 chữ số. ID, phiên bản, trạng thái và nhóm theo thiết kế dữ liệu ở PR 1, cũng đang chờ duyệt.

## Đã kiểm tra

- Bản mẫu trong Chromium: chèn và sửa công thức, sửa bảng, dán bảng dạng tab, thêm ảnh, tạo nhóm và thêm câu vào nhóm, 10 phương án, xóa phương án, xếp phương án theo hàng, câu đúng sai, hai cách chấm câu trả lời ngắn, hoàn tác xóa câu, đổi nền, khung rộng 360 px. Chưa thử dán từ Excel hay Word thật, và chưa thử Safari, Firefox.
- Mọi nút ký hiệu, câu mẫu và bảng do trình soạn ghi ra hiển thị đúng với `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` và KaTeX 0.16.
