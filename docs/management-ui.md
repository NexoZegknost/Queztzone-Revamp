# Thiết kế trang quản lý của Lecturer

Trạng thái: chờ duyệt. Bản mẫu bấm thử: <https://claude.ai/artifact/BoAnwa2WwUDpsqYf5YpmcJ>

Phạm vi: ngân hàng câu hỏi, gói câu hỏi, bài kiểm tra. Quy tắc dữ liệu theo `docs/data-model.md`, màu, chữ và khung trang theo `docs/ui-design.md` (PR 3), soạn từng câu theo `docs/question-editor-design.md` (PR 6), thư mời theo `docs/email-design.md`.

## Khung trang

- Dùng khung trang chung. Menu trái có thêm nhóm **Giảng dạy**, chỉ Lecturer thấy: Ngân hàng câu hỏi, Gói câu hỏi, Bài kiểm tra.
- Ô tìm kiếm trên thanh trên không hiện ở các trang này, vì ngân hàng có ô tìm riêng.
- Lưu bằng nút, không tự lưu. Thao tác hoàn tác được thì làm ngay và có nút "Hoàn tác". Chỉ xóa bài kiểm tra, xóa lượt làm và gửi thư mời mới hỏi lại.

## Ngân hàng câu hỏi

- Chọn ngân hàng ở đầu trang. Tạo ngân hàng, đổi tên và sửa danh sách chương trong một hộp thoại.
- Tìm theo ID (`#123`) hoặc nội dung. Lọc theo chương, mức độ (1 đến 5), dạng câu (trắc nghiệm, đúng sai, trả lời ngắn) và trạng thái, kể cả "chưa xếp chương" và "chưa có mức độ". Câu đã lưu trữ chỉ hiện khi lọc.
- Đầu trang có ba nút: Thêm nhóm câu, Nhập nhiều câu, Thêm câu hỏi. **Nhập nhiều câu** mở trang nhập hàng loạt (`docs/question-import.md`), nhập vào ngân hàng đang mở.
- Bấm vào câu hỏi để mở trang soạn. Chọn nhiều câu để chuyển chương, đặt mức độ hoặc lưu trữ một lượt.
- **Nhóm câu hỏi** hiện phần chung một lần, các câu nằm ngay bên dưới. Chương thuộc về cả nhóm: chuyển chương một câu là chuyển cả nhóm. Mức độ của nhóm đặt ở trang soạn.
- Điện thoại: dạng câu, chương, mức độ và trạng thái nằm dưới nội dung câu.

## Gói câu hỏi

- Mỗi gói gồm một hoặc nhiều phần. Mỗi phần chọn: câu đơn hoặc nhóm (theo số câu của nhóm), dạng câu (chỉ với câu đơn), chương, mức độ, cách bốc, số lượng, điểm mỗi câu.

| Cách bốc | Ý nghĩa trên trang |
|---|---|
| Toàn bộ | Lấy mọi câu và nhóm phù hợp |
| Ngẫu nhiên | Lần làm sau có thể trùng câu |
| Chia ra | Lần làm sau không trùng câu |

- Trang báo ngay số câu phù hợp, số lần làm không trùng, và lỗi: không đủ câu, hai phần trùng nguồn.
- **Bốc thử 2 lần** hiện ID các câu của hai lần làm liên tiếp và tô vàng câu trùng. Không lưu gì.
- Gói đang dùng trong bài kiểm tra thì không xóa được. Không đổi được ngân hàng của gói đã lưu.

## Bài kiểm tra

Danh sách lọc theo trạng thái Đang mở, Sắp mở, Đã đóng, Riêng tư. Mỗi bài hiện chế độ, thiết lập chính, số lượt làm, số góp ý mới. Trong mỗi bài có năm mục. Đầu trang có nút sao chép liên kết và mã QR.

### Thiết lập

Chỉ Chế độ và Nội dung luôn mở. Các phần còn lại thu gọn thành một dòng tóm tắt giá trị đang dùng, nên tạo bài với thiết lập mặc định chỉ cần nhập tên và chọn gói. Phần có lỗi tự mở ra khi lưu.

| Phần | Tùy chọn |
|---|---|
| Chế độ | bài kiểm tra (`EX-`), luyện tập (`PR-`), đấu trường (`CT-`) |
| Nội dung | tên, gói, trộn câu hỏi, trộn đáp án (hai công tắc riêng) |
| Trước khi làm bài | thông tin hiện ra, lời giới thiệu, quy tắc thêm, xem trước |
| Cách hiển thị đề | một trang dài, theo số câu, theo nhóm câu, bài giấy |
| Tính điểm | công bằng hoặc tự do, nhân theo mức độ, câu đúng sai, thang điểm, trừ điểm khi sai |
| Thời gian và số lần làm | giờ mở, giờ đóng, số phút, số lần, mục nào cũng có lựa chọn không giới hạn. Đấu trường: số giây mỗi câu |
| Quyền truy cập | công khai, hạn chế, riêng tư; mã bài và mã QR |
| Ai được làm | khách, mã chung (safekey), mã riêng cho mỗi lần (joinkey) |
| Sau khi nộp | công bố điểm, công khai đáp án và lời giải, email báo điểm |

**Chế độ** (`mode`)

- Đổi được cho tới khi có lượt làm đầu tiên. Đổi chế độ thì mã bài đổi theo.
- Luyện tập và đấu trường không có phần Cách hiển thị đề, trừ điểm, công bố điểm và công khai đáp án, vì luôn hiện từng câu và biết kết quả ngay. Khi chọn hai chế độ này, email báo điểm tự tắt, Lecturer bật lại được.
- Đấu trường: mỗi người một lần, không có giới hạn phút cho cả bài. Điền sẵn 30 giây mỗi câu (`question_seconds`) và thang 1.000 điểm.

**Trước khi làm bài**

- **Thông tin** (`info_fields`): bật tắt người tạo, giờ mở, giờ đóng, số lần làm, thời gian làm bài, quy tắc. Thứ tự hiện cố định như trên.
- **Lời giới thiệu** (`description`) và **quy tắc thêm** (`rules`) là Markdown có công thức. Khi dựng thì dùng lại ô soạn của trang soạn câu hỏi, có cả bảng và ảnh.
- **Quy tắc tự sinh** lấy từ thiết lập nên không bao giờ sai với bài: thời gian, số lần, thang điểm, trừ điểm, thang THPT 2025, luật hai thiết bị, lúc công bố điểm và đáp án.
- **Xem trước** hiện đúng hai bước người làm đi qua: thông tin bài, rồi khung quy tắc nổi bật khi đồng hồ chưa chạy. Khung này hiện lại ở đầu bài.

**Tính điểm**

- **Công bằng** lấy điểm ở từng phần của gói. **Tự do** hiện mọi câu trong gói kèm ô điểm, điền sẵn điểm của gói.
- **Nhân điểm với mức độ** (`multiply_by_level`) mặc định tắt, chỉ có ở công bằng. Câu chưa có mức độ tính là mức 1.
- **Câu đúng sai** (`true_false_scale`) chỉ hiện khi gói có dạng câu này: chia đều cho các ý, hoặc theo đề THPT 2025. Câu không đủ đúng bốn ý vẫn chia đều, trang nói rõ điều đó.
- **Thang điểm** mặc định là 10. Chọn "Cộng điểm các câu" thì trang hiện điểm thấp nhất và cao nhất mà một đề có thể có.
- **Trừ điểm khi sai** chỉ áp dụng cho câu trắc nghiệm. Mặc định trừ điểm của câu chia cho số đáp án, hoặc tự đặt theo phần trăm điểm của câu. Bỏ trống không bị trừ. Tổng điểm có thể âm.

**Quyền truy cập** (`access`)

- Bài mới chọn sẵn Hạn chế nhưng chỉ mở khi bấm "Công bố". Bấm "Lưu riêng tư" để soạn tiếp sau, nên không có trạng thái nháp riêng.
- Chuyển về riêng tư chỉ chặn lượt mới, người đang làm vẫn làm tiếp.
- Mã bài dạng `EX-7KMWX4PAR3TD`. Mã QR chứa liên kết vào bài, luôn là nét đen trên nền trắng kể cả ở giao diện tối, và phóng to được để chiếu trong lớp.
- Đổi mã có tác dụng khi lưu. Trang báo trước là mã, liên kết và mã QR cũ hết dùng được, kể cả trong thư mời đã gửi.

**Sau khi nộp**

- **Công bố điểm** (`show_score`): ngay khi nộp, hoặc ẩn tới khi bài đóng.
- **Công khai đáp án và lời giải** (`show_answers`): ngay khi nộp, sau khi bài đóng, hoặc không công khai. Đang ẩn điểm thì không chọn được "ngay khi nộp", vì đáp án làm lộ điểm.
- "Sau khi bài đóng" cần có giờ đóng. Bỏ giờ đóng thì đáp án chuyển về không công khai và điểm về ngay khi nộp, để không lộ đáp án ngoài ý muốn.
- **Email báo điểm** (`email_scores`) gửi khi điểm được công bố, chỉ cho người làm có đăng nhập.

**Các quy tắc khác**

- **Bài giấy:** số ô trắc nghiệm bằng số câu trắc nghiệm làm tròn lên bội số của 10. Trang hiện con số này khi gói cho biết chắc số câu.
- **Đồng hồ:** bài có số phút hoặc có giờ đóng thì đếm ngược tới mốc sớm hơn, rồi tự nộp. Bài không có cả hai thì tính giờ đã làm.
- Lựa chọn không dùng được sẽ khóa và ghi lý do. Khách không làm được bài chia ra, hoặc bài giới hạn số lần (gồm đấu trường) mà không có joinkey.
- Bài đã có lượt làm thì trang nói rõ thay đổi nào có tác dụng ngay và thay đổi nào chỉ áp dụng cho lượt mới.

### Lượt làm

Người làm, điểm, thời gian đã làm, trạng thái. Với người đang làm:

- **Thêm giờ:** thêm số phút cho riêng người đó khi gặp sự cố, kể cả khi vượt giờ đóng bài (`extra_minutes`).
- **Mã làm tiếp** của khách, để đọc lại cho người bị mất mã khi đổi trình duyệt.

Lượt nào từng bị mở trên thiết bị thứ hai trong lúc thiết bị kia đang làm thì hiện số lần (`device_conflicts`). Từ 2 lần, bài đã bị nộp và chấm với phần đã lưu, nên dòng này ghi rõ "Bị nộp bài vì mở trên thiết bị thứ hai".

**Xóa** một lượt đã nộp để người đó làm lại. Bài làm và điểm mất hẳn, nên giao diện hỏi lại trước khi xóa. Bài cần joinkey thì Lecturer phát mã mới.

- **Đấu trường:** danh sách là bảng xếp hạng, xếp theo điểm rồi tới thời gian làm.
- **Luyện tập:** lượt làm lại câu sai có ghi chú riêng.
- Bài đang ẩn điểm thì trang nhắc Lecturer rằng người làm chưa thấy điểm và lúc nào sẽ thấy.

### Chấm tự luận

Các bài chờ chấm, xếp theo câu để chấm cho đều tay, có lời giải mẫu mở ra xem được. Mỗi bài có ô điểm và ô nhận xét không bắt buộc. Nút **Đã chấm** hiện các bài đã chấm để sửa điểm. Danh sách bài kiểm tra ghi số lượt đang chờ chấm.

### Mã làm bài

Tạo nhiều joinkey một lượt, sao chép các mã chưa phát, xem mã nào đã dùng, ai dùng, mã nào đã gửi qua email.

### Người được mời

Dán danh sách email, xác nhận số người rồi gửi. Trang báo trước giới hạn 100 thư mời trong 24 giờ và số thư phải chờ hôm sau. Mỗi người có trạng thái chờ gửi, đã mời, đã nhắc hạn, đã nộp bài hoặc không nhận thư, và có thể gửi lại hoặc xóa.

### Góp ý

Góp ý về cả bài hoặc về một câu, có liên kết mở câu đó để sửa. Đánh dấu đã đọc hoặc chưa đọc.

## Khi dựng bằng shadcn/ui

`Sidebar`, `Table`, `Select`, `Switch`, `ToggleGroup`, `Input`, `Textarea`, `Dialog`, `Sonner` cho thông báo. Bốn cách hiển thị, ba cách bốc và hai cách tính điểm dùng chung một component thẻ chọn (`RadioGroup`).

Server kiểm tra lại mọi quy tắc. Các con số trên trang (câu phù hợp, số lần không trùng) do server tính, bằng cùng điều kiện với lúc bốc thật.

## Giả định cần xác nhận

- Công bằng "theo loại" nghĩa là theo từng phần của gói, tức theo chương, mức độ hoặc nhóm.
- Mức trừ tự đặt là phần trăm điểm của câu, áp dụng chung cho mọi câu trong bài.
- Bài kiểm tra, luyện tập và đấu trường dùng chung một trang thiết lập, không tách thành ba trang riêng.

## Chưa làm

Xem bài làm chi tiết của một người, thống kê từng câu, tải ảnh mã QR, nhân đôi bài kiểm tra, xuất mã ra file. Thêm khi cần.

## Đã kiểm tra

Bản mẫu chạy trong Chromium ở khung rộng 1280 px và 390 px: tìm, lọc, gán chương và hoàn tác, tạo ngân hàng, tạo gói, bốc thử, tạo và công bố bài, đổi chế độ, quyền truy cập, công bố điểm và đáp án, xem trước, tạo mã, mời, thêm giờ, xóa lượt làm, xóa bài. Mã QR do bản mẫu vẽ đã được đọc lại đúng bằng một thư viện giải mã (60 mã khác nhau), chưa thử bằng điện thoại thật; liên kết trong mã là địa chỉ giữ chỗ. Đã xem cả nền sáng và nền tối. Chưa thử Safari, Firefox. Dữ liệu trong bản mẫu là dữ liệu giả, không có gì được lưu hay gửi đi.
