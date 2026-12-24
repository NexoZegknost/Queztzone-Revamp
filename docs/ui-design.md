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

Thêm năm biến chưa có trong shadcn:

| Biến | Light | Dark | Dùng cho |
|---|---|---|---|
| `--success` | `#0b6b4e` | `#6fe0b0` | Chữ và biểu tượng câu đúng |
| `--success-muted` | `#dcf5ea` | `#12382f` | Nền đáp án đúng |
| `--destructive-muted` | `#fde8ea` | `#47202f` | Nền đáp án sai, báo mất mạng |
| `--highlight` | `#ffe27a` | `#6b5710` | Nền chữ được tô sáng |
| `--highlight-foreground` | `#17183b` | `#fff7d6` | Chữ được tô sáng |

Màu minh họa, giống nhau ở cả hai theme: tím nhạt `#c5c2ff`, tím `#8f8bff`, vàng `#ffd27a`, xanh lá nhạt `#bdf0da`.

Đúng và sai luôn có biểu tượng và chữ đi kèm, không chỉ phân biệt bằng màu.

## Light và Dark

- Lần đầu vào trang, theme theo cài đặt của máy. Người dùng đổi bằng nút mặt trăng hoặc mặt trời trên thanh trên, lựa chọn được nhớ lại.
- Hình trong câu hỏi luôn nằm trên nền trắng, vì phần lớn hình trong đề vẽ nét đen.
- Công thức lấy màu chữ xung quanh nên tự đổi theo theme.
- Đề giấy và phiếu trả lời luôn là giấy trắng chữ đen ở cả hai theme, chỉ phần nền quanh tờ giấy đổi màu.

## Chữ và hình khối

- Phông: Be Vietnam Pro (400, 500, 600, 700, 800), thay cho Geist đang có sẵn. Riêng tờ đề giấy dùng Tinos (400, 700 và nghiêng), cùng kiểu với Times New Roman.
- Tiêu đề trang 28px, câu hỏi 22px, tiêu đề thẻ 17 đến 20px, nội dung 16px, chữ nhỏ nhất 14px.
- `--radius`: 10px, dùng cho ô nhập và mục menu. Đáp án và khung bảng 14px, thẻ 18px, nút bo tròn hai đầu.
- Vùng bấm cao tối thiểu 44px.

## Khung trang

- Thanh trên cao 64px: nút menu, logo, ô tìm kiếm ở giữa, nút đổi theme, nút "Đăng nhập" hoặc ảnh đại diện.
- Bấm ảnh đại diện mở menu: tên, email, "Bài đã làm", "Đăng xuất". Mục dành cho Lecturer nằm trong tài liệu đăng nhập.
- Menu trái rộng 232px: "Trang chủ", "Bài đã làm", và "Làm tiếp bằng mã" cho khách. Từ 900px trở lên menu luôn hiện và thu gọn được, hẹp hơn thì mở từ nút menu.
- Trên điện thoại, ô tìm kiếm xuống dòng riêng dưới logo.
- Nội dung rộng tối đa 1000px, màn hình làm bài 1240px, form 680px.
- Khi làm bài, khung trang rút gọn còn nút đóng, tên đề, đồng hồ, nút "Nộp bài", thanh tiến độ và dòng trạng thái lưu.

## Màn hình làm bài

| Màn hình | Nội dung | Đi tiếp |
|---|---|---|
| Trang chủ | Bài đang làm dở, ô nhập mã, danh sách và ô tìm các đề công khai | Trước khi làm |
| Trước khi làm | Số câu, thời gian, thời hạn, số lần làm, quy định, bước ghi danh, mã vào đề | Làm bài |
| Làm bài | Câu hỏi theo cách hiển thị của đề, đồng hồ, đánh dấu, tô sáng, ô số để nhảy đến câu bất kỳ | Kiểm tra trước khi nộp |
| Kiểm tra trước khi nộp | Câu chưa trả lời hoặc đã đánh dấu, bấm để quay lại câu đó | Kết quả |
| Kết quả | Điểm, thời gian làm, góp ý cho giáo viên. Phần xem lại từng câu tùy cài đặt của đề | Làm lại hoặc chọn đề khác |
| Bài đã làm | Điểm các bài đã nộp, cần đăng nhập | |

Một đáp án là một thẻ cao tối thiểu 60px, bên trái là ô chữ cái cỡ 36px. Một câu có từ 2 đến 10 đáp án, chữ cái từ A đến J. Đáp án đang chọn có nền `--accent`, viền 2px `--ring` và ô chữ cái chuyển sang `--primary`.

### Trang chủ và quyền vào bài

Lecturer chọn một trong ba mức cho mỗi bài kiểm tra:

| Mức | Hiện ở trang chủ và tìm kiếm | Ai vào được |
|---|---|---|
| Công khai | Có | Mọi người |
| Hạn chế | Không | Người có link hoặc mã bài kiểm tra |
| Riêng tư | Không | Chỉ Lecturer của bài |

- Bài đang soạn là riêng tư. Khi mở bài, "Hạn chế" được chọn sẵn.
- Mức này chỉ quyết định ai thấy bài. Mã khóa, mã làm bài, thời hạn, số lần làm và yêu cầu đăng nhập vẫn áp dụng sau đó.
- Trang chủ xếp theo thứ tự: bài đang làm dở (nếu có), ô "Nhập mã bài kiểm tra", danh sách "Đề công khai". Ô tìm trên thanh trên chỉ tìm đề công khai.
- Không có bộ lọc theo môn, vì bài kiểm tra chưa có thông tin môn học.
- Mã bài kiểm tra có 6 ký tự. Ô nhập mã nhận cả mã làm bài và mã làm tiếp, đều 8 ký tự, để học sinh không phải phân biệt. Nhập mã làm bài thì trang mở đúng bài và điền sẵn mã đó.
- Ô nhập không phân biệt chữ hoa, chữ thường, dấu gạch và khoảng trắng.
- Sai mã thì báo ngay dưới ô: "Không tìm thấy bài với mã này. Kiểm tra lại mã giáo viên đã gửi."
- Link sai, link cũ và bài riêng tư đều dẫn tới cùng một trang "Không mở được bài này", nên người ngoài không biết bài có tồn tại hay không.
- Bài đang làm dở và kết quả đã nộp không phụ thuộc vào mức này. Học sinh mở lại từ trang chủ hoặc "Bài đã làm".

### Chọn, bỏ chọn và câu nhiều đáp án đúng

- **Một đáp án đúng:** bấm đáp án khác thì đổi lựa chọn. Ô chữ cái bo góc như mô tả ở trên.
- **Bỏ chọn:** câu đã trả lời có nút "Bỏ chọn" cạnh nút "Đánh dấu", ở mọi cách hiển thị trừ đề giấy. Trên đề giấy và phiếu trả lời, bấm lại đáp án đang chọn để bỏ. Sau khi bỏ, câu được tính là bỏ trống và không bị trừ điểm.
- **Nhiều đáp án đúng:** ngay dưới câu hỏi có dòng "Chọn tất cả đáp án đúng", trên đề giấy cũng vậy. Mỗi đáp án có thêm ô vuông có dấu tích ở bên phải và được bật, tắt riêng. Bấm "Bỏ chọn" để xóa hết.
- Trên phiếu trả lời, câu nhiều đáp án đúng tô được nhiều ô trong một hàng và có dấu "+" cạnh số câu.
- Câu nhiều đáp án đúng chỉ có điểm khi chọn đúng và đủ. Màn hình trước khi làm nói rõ điều này nếu đề có loại câu đó, thay cho dòng "Mỗi câu có một đáp án đúng."
- Bản mẫu chưa có câu nhiều đáp án đúng.

### Cách hiển thị đề

Lecturer chọn một cách cho mỗi bài kiểm tra.

| Cách | Trên máy tính | Trên điện thoại |
|---|---|---|
| Cả bài một trang | Các câu nối nhau từ trên xuống, ô số đứng yên bên phải, bấm số thì cuộn đến câu | Nút "Câu 6/10" trên thanh trên mở danh sách câu |
| Theo số lượng | Mỗi trang có số câu đã chọn. Chọn 1 thì làm từng câu | Như trên. Khi làm từng câu, ô số nằm dưới câu hỏi |
| Theo nhóm câu hỏi | Phần dùng chung bên trái, các câu của nhóm bên phải. Câu không thuộc nhóm nào đứng riêng một trang | Phần dùng chung nằm trên, câu hỏi nằm dưới |
| Đề giấy | Tờ đề trắng bên trái, phiếu trả lời bên phải | Tờ đề chiếm cả màn hình, nút "Phiếu 6/10" mở phiếu trả lời |

**Nhóm câu hỏi.** Phần dùng chung (chữ, hình, công thức, bảng) có tiêu đề "Dùng cho câu 8 và câu 9" và hiện một lần, ngay trên câu đầu tiên của nhóm. Nếu cách hiển thị theo số lượng cắt nhóm sang trang sau, phần này được lặp lại ở đầu trang. Màn hình kết quả cũng hiện phần dùng chung.

**Đề giấy và phiếu trả lời**

- Đầu tờ đề có tên trang, số câu, tên đề, thời gian và họ tên người làm. Câu viết "Câu 1." như đề in. Đáp án xếp 4, 2 hoặc 1 cột tùy độ dài.
- Số hàng của phiếu là số câu làm tròn lên bội số của 10: 16 câu có 20 hàng, 32 câu có 40 hàng. Hàng thừa bị mờ và không bấm được.
- Phiếu đến 20 hàng xếp một cột, nhiều hơn thì xếp hai cột. Trên điện thoại luôn một cột.
- Mỗi hàng có số ô bằng số đáp án của câu đó. Bấm ô trên phiếu hay bấm đáp án trên đề đều được, hai bên luôn khớp nhau. Bấm lại ô đã tô để bỏ chọn. Bấm số câu thì tờ đề cuộn đến câu đó.
- Ô trên phiếu rộng 24px trên máy tính và 40px trên điện thoại.

### Đánh dấu và tô sáng

- Nút "Đánh dấu" đặt lá cờ lên câu. Lá cờ hiện trên ô số, trên phiếu trả lời và ở màn hình kiểm tra trước khi nộp.
- Bôi đen chữ trong câu hỏi hoặc phần dùng chung thì nút "Tô sáng" hiện ở cuối màn hình. Bấm vào chỗ đã tô để bỏ, hoặc bấm "Xóa hết tô sáng". Không tô được đáp án.
- Hai vùng tô chồng nhau thì gộp thành một. Công thức được tô nguyên khối.
- Mỗi vùng tô lưu bằng vị trí chữ đầu và cuối trong nội dung đã hiển thị. Cờ và vùng tô được lưu cùng bài làm, Lecturer không thấy.
- Khi đồng hồ chạy, trang không được vẽ lại phần câu hỏi, nếu không vùng chữ đang bôi đen sẽ mất.

### Đồng hồ

- Thanh trên hiện "Đã làm" và "Còn lại". Bài không giới hạn thời gian chỉ hiện "Đã làm".
- "Còn lại" chuyển đỏ trong 60 giây cuối. Về 0 thì bài tự nộp với các câu đã chọn.
- Số giây lấy từ server, không theo giờ của máy. Đồng hồ vẫn chạy khi học sinh rời trang. Lecturer có thể cộng thêm giờ, nên "Còn lại" có thể tăng.

### Tự động sao lưu

Quy tắc gửi và lưu nằm trong `docs/data-model.md`. Học sinh thấy một dòng trạng thái ngay dưới thanh trên:

| Trạng thái | Nội dung |
|---|---|
| Server đã nhận | Đã lưu |
| Mới lưu trên trình duyệt | Đã lưu trên máy này, đang gửi lên Queztzone |
| Mất mạng | Mất mạng. Bài vẫn được lưu trên máy này và tự gửi khi có mạng. |

- Mất mạng thì vẫn làm bài được, nhưng nút "Nộp bài" ở màn hình kiểm tra bị khóa và có câu giải thích.
- Câu chọn lúc mất mạng mà chưa gửi trước khi hết giờ thì không được tính. Màn hình kết quả ghi rõ có bao nhiêu câu như vậy.
- Bài làm dở hiện đầu trang chủ với tên người làm, số câu đã trả lời, thời gian còn lại và nút "Làm tiếp".
- Khách nhận mã làm tiếp gồm 8 ký tự ngay khi bắt đầu, có nút "Chép mã", và xem lại được bằng nút "Mã làm tiếp" trong lúc làm bài. Trên máy khác, khách nhập mã ở mục "Làm tiếp bằng mã". Mã không phân biệt chữ hoa, chữ thường, dấu gạch và khoảng trắng.
- Người đã đăng nhập chỉ cần đăng nhập trên máy mới, không có mã làm tiếp.

### Một bài trên hai thiết bị

Quy định này được ghi trước khi bắt đầu làm bài. Khi nào tính là mở cùng lúc thì theo `docs/data-model.md`.

| Tình huống | Màn hình |
|---|---|
| Lần đầu, thiết bị vừa mở | Báo bài đang mở ở nơi khác, đây là lần nhắc duy nhất và lần sau bài được nộp ngay. Nút "Tôi hiểu, làm tiếp" |
| Lần đầu, thiết bị cũ | Báo đã ngừng nhận câu trả lời. Nút "Làm tiếp ở đây" kèm cảnh báo rằng bài được nộp ngay nếu thiết bị kia vẫn đang mở |
| Lần thứ hai, cả hai thiết bị | Báo bài đã được nộp với các câu đã lưu và lý do. Nút "Xem kết quả" |

Thiết bị cũ không tự mở lại bài khi tải lại trang. Chỉ khi học sinh bấm "Làm tiếp ở đây" mới tính.

### Điểm và điểm trừ

- Mỗi câu ghi số điểm của câu đó cạnh số thứ tự.
- Nếu đề trừ điểm câu sai, màn hình trước khi làm ghi rõ mỗi câu sai bị trừ bao nhiêu, câu bỏ trống không bị trừ và tổng điểm có thể âm. Màn hình kiểm tra trước khi nộp nhắc lại.
- Khi được xem lại từng câu, kết quả ghi điểm từng câu, ví dụ "+1 điểm", "−0,25 điểm", "0 điểm", và tổng số điểm bị trừ. Điểm âm hiện nguyên, không đổi thành 0.

### Xem lại sau khi nộp

Màn hình kết quả và bài mở từ "Bài đã làm" theo cài đặt `show_answers` của đề:

| Cài đặt | Học sinh thấy |
|---|---|
| Ngay sau khi nộp | Điểm, số câu đúng, sai, bỏ trống, thời gian làm. Từng câu có điểm, đáp án đã chọn, đáp án đúng và giải thích |
| Sau khi đề đóng | Trước giờ đóng: điểm, thời gian làm, số câu bỏ trống và dòng "Xem đáp án từ" kèm giờ đóng. Sau giờ đóng: như dòng trên |
| Không cho xem | Điểm, thời gian làm, số câu bỏ trống và dòng "Giáo viên không mở phần xem đáp án cho đề này." |

Khi chưa được xem đáp án, trang không cho biết câu nào đúng, câu nào sai. Khung góp ý vẫn có trong cả ba trường hợp. Bản mẫu chỉ có trường hợp đầu.

Khách đã đóng trang kết quả thì mã làm tiếp không mở lại được bài đã nộp. Vì vậy khi đề đặt "Sau khi đề đóng", trang nhắc khách rằng chỉ xem lại được trên trình duyệt này.

### Góp ý cho giáo viên

- Nằm ở màn hình kết quả. Học sinh chọn góp ý về cả bài hoặc một câu, viết tối đa 2.000 ký tự và gửi được nhiều lần.
- Trang nói trước rằng giáo viên thấy họ tên người gửi. Gửi xong thì báo "Đã gửi góp ý cho giáo viên."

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
- Không phân biệt chữ hoa, chữ thường, dấu gạch và khoảng trắng.
- Mã làm bài chỉ tính là đã dùng khi lượt làm được tạo. Thiếu tên hoặc đề đã đóng thì mã vẫn còn dùng được.
- Backend kiểm tra mã. Trình duyệt chỉ biết đề cần loại mã nào, không nhận được mã đúng.

### Thời hạn và số lần làm

- Hai thông tin này luôn hiện dưới tên đề, kể cả khi không giới hạn: "Không thời hạn. Không giới hạn số lần làm."
- Trên thẻ đề ở trang chủ chỉ ghi điều kiện đáng chú ý: cần mã, tối đa mấy lần, giờ mở hoặc giờ đóng.
- Người đã đăng nhập thấy số lần còn lại, ví dụ "Còn 2 trên 3 lần làm".
- Khách phải đăng nhập trong ba trường hợp: đề giới hạn số lần làm mà không dùng mã làm bài, đề chia câu hỏi không trùng giữa các lần làm, hoặc giáo viên tắt chế độ khách. Form ghi danh được thay bằng nút đăng nhập Google và một câu nói rõ lý do.
- Bài đang làm lúc đề đóng thì tự nộp vào giờ đóng. Nếu thời gian còn lại đến giờ đóng ngắn hơn thời gian làm bài, trang báo trước khi bắt đầu, ví dụ "Đề đóng sau 12 phút nữa, nên bạn có 12 phút để làm thay vì 30 phút." Đồng hồ đếm theo số phút thực có.
- Người đã đăng nhập chỉ có một bài đang làm dở cho mỗi đề, bấm bắt đầu sẽ mở lại bài đó. Khách đổi máy thì làm tiếp bằng mã làm tiếp.

Khi không vào được đề, trang nói rõ lý do:

| Trường hợp | Nội dung |
|---|---|
| Chưa nhập mã | Nhập mã để bắt đầu làm bài. |
| Sai mã | Mã chưa đúng. Kiểm tra lại mã giáo viên đã gửi. |
| Mã làm bài đã có người nhập trước | Mã này đã có người nhập trước. Xin giáo viên mã khác để làm bài. |
| Chưa đến giờ mở | Đề chưa mở, kèm giờ mở |
| Quá hạn | Đề đã đóng, kèm giờ đóng |
| Hết lượt | Bạn đã hết lượt làm bài, kèm nút "Xem bài đã làm" |
| Hết câu hỏi chưa làm | Bạn đã làm hết câu hỏi của bài này |

Lỗi về mã hiện ngay dưới ô nhập. Các trường hợp còn lại thay cho form ghi danh.

### Trộn câu hỏi và đáp án

- Thứ tự được chốt khi bắt đầu làm bài, giữ nguyên khi làm tiếp và khi xem lại kết quả.
- Các câu trong một nhóm luôn đi cùng nhau.
- Số câu và chữ cái đáp án theo thứ tự đang hiển thị, không theo thứ tự giáo viên đã soạn.
- Lời giải không nên nhắc đáp án bằng chữ cái, vì chữ cái thay đổi khi trộn.

### Quy tắc

- Học sinh đổi được đáp án cho đến khi nộp.
- Điểm mặc định tính theo thang 10.
- Backend chấm điểm. Đáp án đúng và giải thích chỉ được gửi về trình duyệt sau khi nộp, và chỉ khi đề cho xem.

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

- Hàng tiêu đề nền `--secondary` và cột đầu là tên hàng. Ô có thể chứa công thức.
- Bảng Markdown không có tên bảng riêng. Nếu cần, người soạn viết tên thành một dòng chữ ngay trên bảng.
- Bảng rộng hơn màn hình thì cuộn ngang trong khung, cột đầu đứng yên.

## Giả định cần xác nhận

- Mặc định học sinh xem được đáp án ngay sau khi nộp. Lecturer đổi được cho từng đề.
- Bài riêng tư chỉ Lecturer của bài xem được, học sinh không vào được.
- Đề giới hạn số lần làm cần đăng nhập, trừ khi dùng mã làm bài. Đề chia câu hỏi không trùng luôn cần đăng nhập.
- Trên điện thoại, đề giấy chiếm cả màn hình và phiếu trả lời mở bằng nút riêng, vì không đủ chỗ đặt cạnh nhau.

## Khi dựng bằng shadcn/ui

- Khung trang: `Sidebar`, `DropdownMenu`, `Avatar`, `Sheet` cho menu trên điện thoại.
- Câu một đáp án đúng: `RadioGroup`, để dùng được phím mũi tên và trình đọc màn hình. `RadioGroup` không tự bỏ chọn được, nên "Bỏ chọn" là một nút riêng đặt giá trị về rỗng.
- Câu nhiều đáp án đúng: nhóm `Checkbox`, có nhãn nhóm là nội dung câu hỏi.
- Nội dung có công thức, hình và bảng đi qua một component hiển thị dùng chung cho câu hỏi, đáp án, giải thích và phần xem trước của giáo viên.
- Hình phóng to, danh sách câu và phiếu trả lời trên điện thoại: `Dialog`.
- Góp ý: `Select`, `Textarea`.
- Trạng thái lưu: vùng `role="status"` để trình đọc màn hình đọc khi trạng thái đổi.
- Mỗi dạng câu hỏi có một component nhập đáp án riêng. Khung câu hỏi, điều hướng và đồng hồ dùng chung.
