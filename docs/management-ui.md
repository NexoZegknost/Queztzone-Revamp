# Thiết kế trang quản lý của Lecturer

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/BoAnwa2WwUDpsqYf5YpmcJ>

Phạm vi: ngân hàng câu hỏi, gói câu hỏi, bài kiểm tra. Quy tắc dữ liệu theo `docs/data-model.md` (PR 1), màu, chữ và khung trang theo `docs/ui-design.md` (PR 3), soạn từng câu theo `docs/question-editor-design.md` (PR 6), thư mời theo `docs/email-design.md` (PR 7). Tất cả đều đang chờ duyệt.

## Khung trang

- Dùng khung trang chung. Menu trái có thêm nhóm **Giảng dạy**, chỉ Lecturer thấy: Ngân hàng câu hỏi, Gói câu hỏi, Bài kiểm tra.
- Ô tìm kiếm trên thanh trên không hiện ở các trang này, vì ngân hàng có ô tìm riêng.
- Lưu bằng nút, không tự lưu. Thao tác hoàn tác được thì làm ngay và có nút "Hoàn tác". Chỉ xóa bài kiểm tra và gửi thư mời mới hỏi lại.

## Ngân hàng câu hỏi

- Chọn ngân hàng ở đầu trang. Tạo ngân hàng, đổi tên và sửa danh sách chương trong một hộp thoại.
- Tìm theo ID (`#123`) hoặc nội dung. Lọc theo chương, mức độ, trạng thái, kể cả "chưa xếp chương" và "chưa có mức độ". Câu đã lưu trữ chỉ hiện khi lọc.
- Bấm vào câu hỏi để mở trang soạn. Chọn nhiều câu để chuyển chương, đặt mức độ hoặc lưu trữ một lượt.
- **Nhóm câu hỏi** hiện phần chung một lần, các câu nằm ngay bên dưới. Chương thuộc về cả nhóm: chuyển chương một câu là chuyển cả nhóm. Mức độ của nhóm đặt ở trang soạn.
- Điện thoại: chương, mức độ và trạng thái nằm dưới nội dung câu.

## Gói câu hỏi

- Mỗi gói gồm một hoặc nhiều phần. Mỗi phần chọn: câu đơn hoặc nhóm (theo số câu của nhóm), chương, mức độ, cách bốc, số lượng, điểm mỗi câu.

| Cách bốc | Ý nghĩa trên trang |
|---|---|
| Toàn bộ | Lấy mọi câu và nhóm phù hợp |
| Ngẫu nhiên | Lần làm sau có thể trùng câu |
| Chia ra | Lần làm sau không trùng câu |

- Trang báo ngay số câu phù hợp, số lần làm không trùng, và lỗi: không đủ câu, hai phần trùng nguồn.
- **Bốc thử 2 lần** hiện ID các câu của hai lần làm liên tiếp và tô vàng câu trùng. Không lưu gì.
- Gói đang dùng trong bài kiểm tra thì không xóa được. Không đổi được ngân hàng của gói đã lưu.

## Bài kiểm tra

Danh sách lọc theo trạng thái Đang mở, Sắp mở, Đã đóng, Nháp, và hiện số lượt làm, số góp ý mới. Trong mỗi bài có năm mục.

### Thiết lập

| Phần | Tùy chọn |
|---|---|
| Nội dung | tên, gói, trộn câu hỏi, trộn đáp án (hai công tắc riêng) |
| Cách hiển thị | một trang dài, theo số câu, theo nhóm câu, bài giấy |
| Tính điểm | công bằng hoặc tự do, thang điểm, trừ điểm khi sai |
| Thời gian và số lần làm | giờ mở, giờ đóng, số phút, số lần. Mục nào cũng có lựa chọn không giới hạn |
| Ai được làm | khách, mã chung (safekey), mã riêng cho mỗi lần (joinkey) |
| Sau khi nộp | đáp án ngay, đáp án sau khi bài đóng, chỉ điểm |

- **Bài giấy:** phiếu trả lời có số ô bằng số câu làm tròn lên bội số của 10. Trang hiện con số này, Lecturer không phải đặt.
- **Công bằng** lấy điểm ở từng phần của gói. **Tự do** hiện mọi câu trong gói kèm ô điểm, điền sẵn điểm của gói.
- **Thang điểm** mặc định là 10. Chọn "Cộng điểm các câu" thì trang hiện điểm thấp nhất và cao nhất mà một đề có thể có.
- **Trừ điểm khi sai** bật được với cả hai cách tính. Mặc định trừ điểm của câu chia cho số đáp án, hoặc tự đặt theo phần trăm điểm của câu. Bỏ trống không bị trừ. Tổng điểm có thể âm.
- **Đồng hồ:** bài có số phút hoặc có giờ đóng thì đếm ngược tới mốc sớm hơn, rồi tự nộp. Bài không có cả hai thì tính giờ đã làm.
- Lựa chọn không dùng được sẽ khóa và ghi lý do: khách không làm được bài chia ra, hoặc bài giới hạn số lần mà không có joinkey; "đáp án sau khi bài đóng" cần có giờ đóng.
- Bài đã có lượt làm thì trang nói rõ thay đổi nào có tác dụng ngay và thay đổi nào chỉ áp dụng cho lượt mới.

### Lượt làm

Người làm, điểm, thời gian đã làm, trạng thái. Với người đang làm:

- **Thêm giờ:** thêm số phút cho riêng người đó khi gặp sự cố, kể cả khi vượt giờ đóng bài (`extra_minutes`).
- **Mã làm tiếp** của khách, để đọc lại cho người bị mất mã khi đổi trình duyệt.

Lượt nào từng bị mở trên thiết bị thứ hai trong lúc thiết bị kia đang làm thì hiện số lần (`device_conflicts`). Từ 2 lần, bài đã bị nộp và chấm với phần đã lưu, nên dòng này ghi rõ "Bị nộp bài vì mở trên thiết bị thứ hai".

**Xóa** một lượt đã nộp để người đó làm lại. Bài làm và điểm mất hẳn, nên giao diện hỏi lại trước khi xóa. Bài cần joinkey thì Lecturer phát mã mới.

### Mã làm bài

Tạo nhiều joinkey một lượt, sao chép các mã chưa phát, xem mã nào đã dùng, ai dùng, mã nào đã gửi qua email.

### Người được mời

Dán danh sách email, xác nhận số người rồi gửi. Mỗi người có trạng thái chờ gửi, đã mời, đã nhắc hạn, đã nộp bài hoặc không nhận thư, và có thể gửi lại hoặc xóa.

### Góp ý

Góp ý về cả bài hoặc về một câu, có liên kết mở câu đó để sửa. Đánh dấu đã đọc hoặc chưa đọc.

## Khi dựng bằng shadcn/ui

`Sidebar`, `Table`, `Select`, `Switch`, `ToggleGroup`, `Input`, `Textarea`, `Dialog`, `Sonner` cho thông báo. Bốn cách hiển thị, ba cách bốc và hai cách tính điểm dùng chung một component thẻ chọn (`RadioGroup`).

Server kiểm tra lại mọi quy tắc. Các con số trên trang (câu phù hợp, số lần không trùng) do server tính, bằng cùng điều kiện với lúc bốc thật.

## Giả định cần xác nhận

- Công bằng "theo loại" nghĩa là theo từng phần của gói, tức theo chương, mức độ hoặc nhóm.
- Mức trừ tự đặt là phần trăm điểm của câu, áp dụng chung cho mọi câu trong bài.
- Tên bốn mức độ: nhận biết, thông hiểu, vận dụng, vận dụng cao.

## Chưa làm

Xem bài làm chi tiết của một người, thống kê từng câu, ô mô tả bài kiểm tra, nhân đôi bài kiểm tra, xuất mã ra file. Thêm khi cần.

## Đã kiểm tra

Bản mẫu chạy trong Chromium ở khung rộng 1280 px và 390 px: tìm, lọc, gán chương và hoàn tác, tạo ngân hàng, tạo gói, bốc thử, tạo và công bố bài, tạo mã, mời, thêm giờ, xóa lượt làm, xóa bài. Đã xem cả nền sáng và nền tối. Chưa thử Safari, Firefox. Dữ liệu trong bản mẫu là dữ liệu giả, không có gì được lưu hay gửi đi.
