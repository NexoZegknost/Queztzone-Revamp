# Thiết kế nhập nhiều câu hỏi

Trạng thái: đã dựng ở trang `/ngan-hang/nhap`, bộ đọc nằm trong `src/lib/import`, phần server ở `backend/import.go`. Bản mẫu ban đầu: <https://claude.ai/artifact/MD7khqrZjYq5MstGshZavx>

Lecturer tạo nhiều câu một lượt trong một ngân hàng, từ bảng tính hoặc từ văn bản có thẻ. Loại câu và dữ liệu lưu theo `docs/data-model.md`, giao diện theo `docs/ui-design.md`, quy tắc câu hỏi theo `docs/question-editor-design.md`.

Trang mở từ nút **Nhập nhiều câu** ở ngân hàng câu hỏi, cạnh nút thêm câu.

## Cách hoạt động

```mermaid
flowchart LR
  Z[zip, xlsx, csv] --> P[Trình duyệt đọc file]
  T[Văn bản có thẻ] --> P
  P --> R[Xem trước và sửa lỗi]
  R -->|từng ảnh JPEG| G[Server Go]
  R -->|câu hỏi dạng JSON| G
```

**File được mở ngay trong trình duyệt, server không bao giờ nhận file zip hay bảng tính.**

- File độc hại chỉ ảnh hưởng tới tab của chính người chọn nó. Server không phải giải nén thứ gì từ bên ngoài.
- Ảnh phải nén trong trình duyệt trước khi tải lên, nên zip đằng nào cũng phải mở ở đó.
- Vercel giới hạn mỗi request 4,5 MB. [Mức 20 MB](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib) chỉ có ở gói trả phí và không có cho Go, nên một file zip có ảnh thường không gửi qua được.

Mỗi dòng bảng tính được viết lại thành văn bản có thẻ rồi mới đọc. Hai cách nhập vì vậy có chung một bộ đọc và một bộ quy tắc, và câu lỗi trong bảng tính sửa được ngay trên trang.

## Bảng tính

File mẫu nằm ở `public/templates/`. Trang tải thẳng các file này:

| File | Dùng khi |
|---|---|
| `mau-cau-hoi.xlsx` | không có ảnh. Có danh sách chọn cho Loại, Mức độ, Cách chấm và sheet "Hướng dẫn" |
| `mau-cau-hoi-co-anh.zip` | có ảnh |
| `mau-cau-hoi.csv` | không dùng Excel |

Mỗi dòng là một câu. Trang đọc sheet "Câu hỏi", không có thì đọc sheet đầu tiên. Cột được nhận theo tên, không phân biệt hoa thường và dấu, nên đổi thứ tự hoặc bỏ cột không dùng đều được. Cột lạ bị bỏ qua và có báo.

| Cột | Nội dung |
|---|---|
| **Loại** (bắt buộc) | TN, ĐS, TLN hoặc Nhóm. Viết đủ "Trắc nghiệm" cũng được |
| Chương | tên chương. Chương chưa có thì được tạo, sau khi Lecturer thấy tên trong phần xem trước |
| Mức độ | 1 đến 5 |
| Nhóm | tên nhóm, chỉ dùng để nối các dòng, không được lưu. Dòng loại Nhóm giữ phần dùng chung ở cột Đề bài, các câu ghi lại đúng tên đó |
| **Đề bài** (bắt buộc) | Markdown, `$...$` cho công thức |
| Hình ảnh | `assets/tam-giac.png`, đặt dưới đề bài. Nhiều ảnh ngăn bằng `;` hoặc xuống dòng |
| A đến J | phương án (TN) hoặc ý (ĐS), ghi liền nhau từ A |
| **Đáp án** (bắt buộc) | TN: `B` hoặc `A, C`. ĐS: `ĐSSĐ`, mỗi ý một chữ. TLN: một số, dấu phẩy hay chấm đều được |
| Cách chấm | Tự do (mặc định) hoặc Chính xác, cho câu TLN |
| Số chữ số | 0 đến 6, cho câu TLN. Bắt buộc khi chấm chính xác |
| Giải thích | Markdown, không bắt buộc |
| Không trộn | `x` để giữ thứ tự phương án |

- **Ảnh ở chỗ khác:** ô chỉ có đường dẫn ảnh thì thành ảnh, dùng cho phương án là hình. Giữa đoạn chữ thì viết `![mô tả](assets/ten.png)`.
- **Xuống dòng:** Alt + Enter. Theo Markdown, muốn sang đoạn mới thì để một dòng trống. Văn bản có thẻ cũng vậy.
- **Bảng trong ô:** viết bảng Markdown, xuống dòng bằng Alt + Enter. File mẫu có một ví dụ.

### File zip

```txt
de-cua-toi.zip
├── cau-hoi.xlsx      (hoặc .csv, tên tùy ý, chỉ một file)
└── assets/
    ├── tam-giac.png
    └── do-thi.jpg
```

Nén cả thư mục bên ngoài cũng được, vì trang bỏ qua một lớp thư mục bọc ngoài. Tên ảnh không phân biệt hoa thường. File thừa bị bỏ qua và có báo.

### Những lỗi Excel hay gây ra

| Excel làm gì | Trang xử lý |
|---|---|
| đổi `1/2` thành ngày tháng | báo lỗi đúng ô đó |
| hiểu `-2x` là công thức, ô thành `#NAME?` | báo lỗi đúng ô đó |
| lưu CSV không phải UTF-8 | từ chối và chỉ cách lưu "CSV UTF-8" |
| CSV dùng `;` thay cho `,` | nhận cả `,`, `;` và tab |

File mẫu .xlsx để sẵn 500 dòng định dạng Text để tránh hai lỗi đầu. Excel lưu CSV kiểu cũ có thể đổi chữ có dấu thành `?` trước khi trang đọc được, nên khuyên dùng .xlsx.

## Văn bản có thẻ

Thẻ đứng đầu dòng. Dấu `*` sau chữ cái là đáp án đúng, hoặc ý đúng.

```txt
@chuong Hàm số
@muc 2

@tn Hàm số $y = x^2$ đồng biến trên khoảng nào?
@a $(-\infty; 0)$
@b* $(0; +\infty)$
@gt Ta có $y' = 2x$, dương khi $x > 0$.

@tln Tính $\sqrt{2}$.
@da 1,41421356
@cx 3
```

| Thẻ | Ý nghĩa |
|---|---|
| `@tn`, `@ds`, `@tln` | bắt đầu một câu trắc nghiệm, đúng sai, trả lời ngắn |
| `@a` đến `@j` | phương án hoặc ý, theo thứ tự |
| `@da` | đáp án của câu trả lời ngắn |
| `@cx 3` | chấm chính xác, đủ 3 chữ số sau dấu phẩy |
| `@td 2` | chấm tự do, làm tròn tới 2 chữ số rồi so. Không ghi thì so đúng giá trị |
| `@gt` | giải thích |
| `@kt` | không trộn phương án |
| `@hinh ten.png \| mô tả` | hình ảnh, chọn file bằng nút "Thêm file ảnh" |
| `@bang` | bảng: mỗi dòng một hàng, ô ngăn bằng `\|` hoặc dán từ Excel, dòng trống để kết thúc |
| `@ct` | công thức đứng riêng, tới dòng trống. Công thức trong dòng vẫn là `$...$` |
| `@nhom` … `@het` | phần dùng chung, rồi các câu của nhóm |
| `@chuong`, `@muc` | áp dụng cho mọi câu từ đó trở xuống. Để trống thì bỏ áp dụng |

- Nội dung nằm sau thẻ và ở các dòng tiếp theo, tới thẻ kế tiếp.
- `@muc` ghi trước `@nhom` là mức độ của nhóm, ghi trong nhóm là mức độ của từng câu.
- Thẻ dùng chữ tắt không dấu để gõ được khi đang bật Telex: `@dapan` sẽ bị đổi thành `@dâpn`. Thẻ có dấu như `@đs` vẫn nhận. Các nút phía trên ô soạn chèn sẵn thẻ, không cần nhớ.
- Thẻ sai thì báo lỗi, không coi là nội dung. Muốn dòng bắt đầu bằng `@` thì gõ `\@`.
- Dấu `|` trong công thức ở ô bảng được đổi thành `\vert`, như trình soạn câu hỏi.
- Chữ đang gõ được giữ trong trình duyệt, lỡ đóng tab không mất. Ảnh thì phải chọn lại.

## Xem trước và báo lỗi

- Câu hiện như trong trang soạn, có đáp án và giải thích. Lọc được "Có lỗi" và "Nên xem lại".
- Lỗi chỉ đúng chỗ: `Ô K4, cột Đáp án: Đáp án "E" không khớp với các phương án đã ghi.` Với văn bản là `Dòng 26`, bấm vào thì con trỏ nhảy tới dòng đó.
- **Sửa** mở câu đó dưới dạng văn bản có thẻ, ngay trên thẻ câu hỏi. File trên máy không đổi. Riêng lỗi sai tên nhóm phải sửa trong file.

| Mức | Ví dụ | Kết quả |
|---|---|---|
| Lỗi cả file | thiếu cột bắt buộc, zip có hai bảng tính, file hỏng hoặc có mật khẩu | không đọc tiếp, giữ màn hình chọn file |
| Lỗi một câu | thiếu đáp án, thiếu ảnh, công thức sai, mức độ 6 | câu đó không được nhập, các câu khác vẫn nhập được |
| Nên xem lại | câu đúng sai không đủ 4 ý, mọi ý đều Sai, phương án nhắc tới chữ cái | vẫn nhập |
| Trùng | cùng đề bài và phương án với câu trong ngân hàng hoặc trong file | bỏ qua, trừ khi chọn "Vẫn nhập" |

- Nhóm được nhập nguyên. Một câu trong nhóm còn lỗi thì cả nhóm chưa nhập.
- Nút ghi rõ số câu sẽ nhập, ví dụ "Nhập 18 câu". Nhập xong, câu lỗi ở lại trang để sửa tiếp.
- Sau khi nhập, câu **dùng ngay** (`active`) hoặc **để nháp** (`draft`). Chọn sẵn là dùng ngay, vì phần xem trước đã là bước kiểm tra. Câu dùng ngay có thể được bốc vào bài đang mở, nên giao diện ghi điều này cạnh lựa chọn.

## Gửi lên server

1. Lecturer bấm nhập. Trình duyệt tải từng ảnh lên bằng đường dẫn tải ảnh đã có, mỗi lượt 3 ảnh, chỉ những ảnh được dùng. Ảnh nào lỗi thì thử lại ảnh đó.
2. Đường dẫn `assets/...` trong nội dung được thay bằng `/images/<id>`.
3. Gửi mọi câu trong một request `POST /banks/{id}/import`. Server ghi trong một transaction: hoặc được hết, hoặc không câu nào.

Cũng đường dẫn đó với `dryRun: true` được gọi ngay sau khi đọc file và khi nội dung đổi: server kiểm tra như thật, trả về lỗi, câu trùng và chương mới, rồi không ghi gì. Khi ghi thật mà gặp câu trùng Lecturer chưa chọn "Vẫn nhập" thì server cũng không ghi gì, nên mất mạng rồi bấm lại không tạo câu hai lần. Khi `dryRun`, ảnh còn là `assets/...` nên server bỏ qua phần kiểm tra ảnh. So trùng thì bỏ đường dẫn ảnh ra khỏi hai bên, nên hai câu chỉ khác ảnh bị coi là trùng và Lecturer chọn "Vẫn nhập".

Ảnh đã tải mà nhập không thành thì thành ảnh thừa, lệnh dọn ảnh trong thiết kế dữ liệu sẽ xóa. Không cần bảng mới.

## Ảnh

Theo quy tắc ảnh chung: thu nhỏ còn tối đa 1600 px mỗi chiều, đổi sang JPEG (chất lượng 85%), nền trong suốt thành trắng, xoay theo hướng chụp. Ảnh nhỏ hơn không bị phóng to. Trang hiện dung lượng trước và sau. Nhận PNG, JPEG, WebP. SVG, GIF, HEIC và ảnh dán thẳng vào ô Excel không được nhận.

## Giới hạn và file độc hại

| Giới hạn | Mức |
|---|---|
| file chọn | 50 MB |
| câu mỗi lần | 500 |
| ảnh trong zip | 300 ảnh, mỗi ảnh 10 MB |
| zip sau khi giải nén | 200 MB |
| bảng tính .xlsx sau khi giải nén | 30 MB |
| request nhập câu | 4 MB |

Trong trình duyệt:

- **Zip bom:** đọc danh sách file trước, chỉ giải nén bảng tính và ảnh khi tổng dung lượng khai báo còn trong giới hạn. fflate cấp bộ nhớ theo dung lượng khai báo, nên file khai gian bị cắt cụt chứ không phình ra. File .xlsx cũng là zip và qua cùng bước kiểm tra. Không mở zip lồng trong zip.
- **Đường dẫn:** tên file trong zip chỉ là khóa để tra ảnh, không bao giờ ghi ra đĩa. Tên ngoài `assets/` như `../../x.png` không khớp gì cả.
- **Ảnh từ trang khác** (`https://...`) bị từ chối, vì sẽ làm lộ địa chỉ IP của học sinh cho trang đó.
- **HTML và liên kết `javascript:`** bị vô hiệu hóa bởi component hiển thị nội dung chung.
- Công thức Excel không được chạy, trang chỉ đọc kết quả đã lưu trong ô.

Server coi JSON gửi lên là không đáng tin, vì ai cũng gọi được đường dẫn đó:

- người gửi phải là Lecturer và là chủ ngân hàng;
- mỗi câu qua đúng hàm kiểm tra của trang soạn từng câu, không viết hàm thứ hai;
- ảnh trong nội dung chỉ được là `/images/<id>` và thuộc về người gửi;
- giới hạn 500 câu và 4 MB, `id` của phương án do trình duyệt tạo ngẫu nhiên như trang soạn, vì chúng chỉ có nghĩa trong một câu.

## Khi dựng

| Việc | Dùng |
|---|---|
| mở zip | `fflate` |
| đọc .xlsx | `read-excel-file` |
| đọc .csv | `papaparse` |
| thu nhỏ ảnh | `createImageBitmap` và `canvas` có sẵn |

Chỉ tải ba thư viện này khi mở trang nhập. Không dùng `xlsx` (SheetJS): bản trên npm dừng ở 0.18.5, các bản sau chỉ phát hành ngoài npm.

Ba chỗ dễ sai, đã gặp khi làm bản mẫu:

- `read-excel-file` trả ô lỗi như `#NAME?` thành ô trống. Một phương án D bị lỗi sẽ biến mất mà không ai biết. Bản mẫu sửa `t="e"` thành `t="str"` trong XML trước khi đọc.
- `papaparse` tự đoán dấu phân cách nhầm sang `|` khi ô có bảng Markdown. Phải đoán theo dòng tên cột.
- Giữ đáp án là chuỗi, không đổi sang số.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Nơi mở file | trình duyệt | server Go: vượt giới hạn request của Vercel, phải tự chống file độc hại, và vẫn phải nén ảnh |
| Câu trong nhóm | cột Nhóm và một dòng Nhóm | sheet riêng cho nhóm: CSV chỉ có một sheet |
| Dạng thẻ | `@tn` | `[TN]`: dễ lẫn với `[0; 1]` và `\[`. Tên đầy đủ: bị Telex đổi chữ |
| Câu lỗi | nhập câu đúng, giữ câu lỗi lại | chặn cả file: một lỗi nhỏ làm kẹt 100 câu. Lưu câu lỗi thành nháp: lỗi trôi vào ngân hàng mà dễ bị quên |

## Chưa làm

Sửa câu đã có bằng cách nhập lại file, xuất ngân hàng ra bảng tính, đọc file Word hoặc .xls cũ, dán ảnh thẳng vào ô soạn văn bản. Thêm khi cần.

## Giả định cần xác nhận

Các mức giới hạn ở trên; chọn sẵn "Dùng ngay"; câu trùng bị bỏ qua; hai chữ tắt `@cx` và `@td`.

## Đã kiểm tra

- Ba file mẫu đọc được, không lỗi, đủ 7, 7 và 9 câu. File .xlsx lưu lại bằng LibreOffice và file CSV dùng dấu `;` cho cùng kết quả.
- Các lỗi: ô ngày tháng, ô `#NAME?`, đáp án ngoài phương án, thiếu ý, thiếu cột, CSV không phải UTF-8, zip hỏng, zip có mật khẩu, zip có hai bảng tính, zip khai quá 200 MB, zip khai gian dung lượng, tên file `../`.
- Trang thật trong Chromium với server Go và Postgres, khung rộng 1280 px và 360 px, nền sáng và tối: nhập file mẫu, sửa câu lỗi, câu trùng, mất mạng ngay sau khi server đã ghi, soạn văn bản có ảnh, HTML trong nội dung, và 500 câu một lượt.
- Chưa thử với file lưu từ Excel thật, điện thoại thật, Safari hay Firefox.
