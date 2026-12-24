# Thiết kế đăng nhập và phân quyền

Trạng thái: đã có server (`backend/auth.go`) và màn hình đăng nhập, chưa thử với Google thật. Các bảng nằm ở `backend/migrations/0001_init.sql` (PR 1), màn hình làm bài ở `docs/ui-design.md` (PR 3).

## Yêu cầu

- Đăng nhập bằng Google, không có mật khẩu riêng.
- Hai quyền: Lecturer và Learner. Tạm thời ai cũng tự đăng ký làm Lecturer được khi tạo tài khoản.
- Learner có thể là khách, không cần đăng nhập, nhưng phải ghi danh bằng họ tên ở mỗi lần làm bài.

### Giả định cần xác nhận

- Learner đổi sang Lecturer được về sau, trong menu tài khoản, để người chọn nhầm lúc đầu tự sửa được.
- Learner đã đăng nhập không phải ghi danh lại, bài làm lấy tên từ tài khoản.

## Ai làm được gì

| | Khách | Learner | Lecturer |
|---|---|---|---|
| Làm bài kiểm tra đang mở | nếu bài cho phép [khách](#khách-ghi-danh), ghi danh mỗi lượt | có | có |
| Làm tiếp bài dang dở | trên cùng trình duyệt, hoặc nơi khác bằng [mã làm tiếp](#khách-ghi-danh) | trên mọi thiết bị | trên mọi thiết bị |
| Xem lại bài đã nộp | trên trình duyệt đã mở bài đó | trên mọi thiết bị | trên mọi thiết bị |
| Tạo và sửa ngân hàng câu hỏi, gói, bài kiểm tra; tải ảnh lên | không | không | của mình |
| Xem, xóa, cộng giờ cho bài làm của người khác | không | không | bài thuộc bài kiểm tra của mình |

Khách không phải là một quyền trong database. Khách là người không có phiên đăng nhập.

## Luồng đăng nhập

Trình duyệt chỉ thấy một địa chỉ. Next.js chuyển tiếp `/api/*`, `/auth/*` và `/images/*` tới server Go bằng `rewrites`, nên cookie luôn cùng một tên miền và không cần CORS.

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant S as Server Go (qua Next.js)
  participant G as Google
  B->>S: GET /auth/google?next=/…
  S-->>B: cookie tạm, chuyển tới Google
  B->>G: chọn tài khoản
  G-->>B: chuyển về /auth/google/callback kèm code
  B->>S: code và cookie tạm
  S->>G: đổi code lấy ID token
  S->>S: kiểm tra token, lưu người dùng, tạo phiên
  S-->>B: cookie phiên, chuyển về trang ban đầu (lần đầu: qua /welcome)
```

| Đường dẫn | Việc |
|---|---|
| `GET /auth/google?next=…` | bắt đầu đăng nhập |
| `GET /auth/google/callback` | Google trả người dùng về đây |
| `POST /auth/logout` | xóa phiên trong database và cookie |
| `POST /api/me/lecturer` | đổi tài khoản của chính mình từ Learner sang Lecturer |
| `GET /api/me` | tên, email, quyền của người đang đăng nhập; `401` nếu là khách |

Quy tắc:

1. Dùng authorization code kèm `state`, `nonce` và PKCE. Ba giá trị này và `next` nằm trong cookie tạm `httpOnly`, sống 10 phút, bị xóa khi callback chạy xong.
2. Chỉ xin `openid email profile`. Gửi `prompt=select_account` để người dùng chung máy chọn đúng tài khoản.
3. Dùng `golang.org/x/oauth2` và `github.com/coreos/go-oidc/v3`. Thư viện kiểm tra chữ ký, `iss`, `aud` và `exp` của ID token; code của mình so thêm `nonce`.
4. Nhận diện người dùng bằng `sub`, [không bằng email](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) vì email có thể đổi. Mỗi lần đăng nhập cập nhật lại email và tên. Từ chối tài khoản có email chưa được Google xác minh, vì trang gửi thư tới địa chỉ đó. Google không trả tên thì dùng email làm tên.
5. Không lưu access token hay refresh token của Google, vì không gọi API nào khác.
6. `next` chỉ nhận đường dẫn trong trang, bắt đầu bằng một dấu `/`. Giá trị khác thì về trang chủ.
7. Người dùng bấm hủy hoặc có lỗi thì về `/login` kèm thông báo và nút thử lại.

## Phiên đăng nhập

- Token ngẫu nhiên trong cookie `httpOnly`, `SameSite=Lax`, và `Secure` khi chạy HTTPS. Database chỉ giữ mã băm SHA-256.
- Phiên hết hạn sau 7 ngày, sau đó đăng nhập lại. Dòng hết hạn được xóa mỗi khi có người đăng nhập.
- Chống giả mạo yêu cầu từ trang khác (CSRF) bằng `http.CrossOriginProtection` có sẵn trong Go, khai báo `APP_URL` là nguồn tin cậy. Yêu cầu `GET` không được thay đổi dữ liệu, trừ callback đăng nhập đã có `state` bảo vệ.

## Chọn quyền khi tạo tài khoản

Đăng nhập Google lần đầu là tạo tài khoản, không có form đăng ký riêng.

1. Server tạo dòng `users` với quyền `learner` (mặc định của database) rồi chuyển tới `/welcome?next=…`.
2. Trang hỏi "Bạn dùng Queztzone để làm gì?" với hai lựa chọn: "Làm bài" (Learner) và "Soạn và giao bài" (Lecturer).
3. Chọn "Làm bài" thì đi tiếp tới `next`. Chọn "Soạn và giao bài" thì gọi `POST /api/me/lecturer` rồi đi tiếp.

Đóng trang mà chưa chọn thì vẫn là Learner. Từ lần đăng nhập sau không hỏi lại, và đăng nhập không làm đổi quyền. Learner muốn thành Lecturer thì bấm "Trở thành Lecturer" trong menu tài khoản. Không có chiều ngược lại, vì Lecturer cũng làm bài được như Learner.

Lecturer chỉ thấy dữ liệu của mình, nên tự đăng ký không mở ra đề, đáp án hay bài làm của người khác. Những việc người lạ làm được khi tự đăng ký nằm ở phần [Giới hạn](#giới-hạn).

Khi muốn siết lại, chỉ cần thêm điều kiện vào `POST /api/me/lecturer`, ví dụ mã mời hoặc danh sách email. Không phải đổi bảng, và các Lecturer cũ giữ nguyên quyền. Trước mắt, thu hồi quyền của một người bằng cách sửa `users.role` trong database, có tác dụng ngay ở yêu cầu kế tiếp. Người đó vẫn tự đăng ký lại được cho tới khi có điều kiện mới.

Server đọc quyền từ database ở mỗi yêu cầu. Giao diện ẩn nút theo quyền chỉ để dễ dùng, không thay cho việc kiểm tra ở server.

## Khách ghi danh

Khi bấm "Bắt đầu làm bài":

- **Khách:** phải nhập họ tên. Server bỏ khoảng trắng hai đầu và từ chối tên trống hoặc dài quá 100 ký tự. Có nút đăng nhập Google bên cạnh, đăng nhập xong quay lại đúng bài kiểm tra này.
- **Đã đăng nhập:** hiện "Làm bài với tên …", không phải nhập tên.

Bài kiểm tra có safekey hoặc joinkey thì cả khách lẫn người đã đăng nhập đều phải nhập mã trước khi bắt đầu lượt mới. Bài bật cả hai thì cần cả hai mã. Cách hoạt động của mã nằm trong `docs/data-model.md`.

Khách phải đăng nhập, không ghi danh được, khi bài kiểm tra:

- tắt `allow_guests`;
- bốc câu kiểu chia ra (`split`);
- giới hạn số lần làm mà không dùng joinkey.

Khi đó phần ghi danh được thay bằng nút đăng nhập Google và một câu nói rõ lý do. Server cũng kiểm tra các điều kiện này, không chỉ giao diện.

Mỗi lượt làm mới hỏi lại từ đầu và ô tên để trống, vì nhiều học sinh có thể dùng chung một máy. Tải lại trang hay làm tiếp bài dang dở thì không hỏi lại tên hay mã.

Quyền mở một bài làm:

- Bài của khách (`learner_id` trống): cần cookie của lượt làm đó. Trình duyệt chưa có cookie thì nhập mã làm tiếp để nhận cookie.
- Bài của người đã đăng nhập: cần đúng phiên của người đó. Chỉ có cookie lượt làm thì không đủ.

**Mã làm tiếp** (`resume_code`) là 8 ký tự ngẫu nhiên, cấp cho khách khi bắt đầu lượt làm và hiện trên màn hình làm bài để khách ghi lại. Mã chỉ dùng được khi bài chưa nộp. Sau khi nộp, mã không mở được kết quả hay đáp án. Server giới hạn số lần nhập sai theo địa chỉ IP, giống safekey và joinkey. Lecturer xem được mã để đọc lại cho khách. Người đã đăng nhập không có mã này vì chỉ cần đăng nhập ở máy khác.

Khách đăng nhập giữa chừng thì bài đang làm vẫn là bài của khách. Trong danh sách kết quả, Lecturer thấy nhãn "Khách" cạnh tên tự nhập và email cạnh tên của người có tài khoản.

## Màn hình

Theo phong cách chung (shadcn/ui, tương tự Quizlet, có Light và Dark), màu và khung trang lấy từ thiết kế giao diện.

- **`/login`:** tên trang, một nút "Đăng nhập với Google", một liên kết "Làm bài không cần tài khoản".
- **`/welcome`:** chỉ hiện ở lần đăng nhập đầu tiên, gồm hai thẻ lựa chọn như trên.
- **Góc phải đầu trang:** khách thấy nút "Đăng nhập". Người đã đăng nhập thấy ảnh chữ cái đầu của tên, bấm vào có tên, email, "Bài đã làm", công tắc "Nhận email thông báo" (PR 7) và "Đăng xuất". Learner có thêm "Trở thành Lecturer". Lecturer có thêm "Ngân hàng câu hỏi", "Gói câu hỏi" và "Bài kiểm tra".
- **Vào các trang dành cho Lecturer:** chưa đăng nhập thì chuyển tới `/login`. Learner thì thấy thông báo không có quyền kèm nút "Trở thành Lecturer".

## Biến môi trường

Repository công khai, nên các giá trị thật chỉ nằm trong `.env` ở máy (đã bị Git bỏ qua) và phần cài đặt của nơi chạy server.

| Biến | Ví dụ |
|---|---|
| `APP_URL` | `http://localhost:3000` |
| `GOOGLE_CLIENT_ID` | `….apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | bí mật |

Thiếu `GOOGLE_CLIENT_ID` thì server vẫn chạy và khách vẫn làm bài được, chỉ nút đăng nhập báo chưa cấu hình.

## Việc bạn cần làm trên Google

Làm một lần, khi bắt đầu viết code đăng nhập. Không tốn phí.

1. Mở [Google Auth Platform](https://console.cloud.google.com/auth/overview), tạo một project và điền tên ứng dụng, email liên hệ.
2. Ở **Audience**, chọn **External**. Không chọn Personal mode: chế độ đó chỉ cho chính tài khoản của bạn đăng nhập và [không đổi lại được](https://support.google.com/cloud/answer/15549945).
3. Ở **Clients**, tạo client loại **Web application** với Authorized redirect URI là `http://localhost:3000/auth/google/callback`.
4. Chép Client ID và Client secret vào `.env`. Secret [chỉ hiện đầy đủ một lần](https://support.google.com/cloud/answer/15549257). Không gửi secret vào khung chat hay đưa lên GitHub.
5. Khi có địa chỉ thật, thêm `https://<tên miền>/auth/google/callback` vào client rồi bấm **Publish app** ở Audience.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Đăng nhập Google | server Go tự làm | Supabase Auth: ít code hơn, nhưng không có khi phát triển với Postgres thường. Auth.js ở Next.js: Go vẫn phải kiểm tra lại phiên do bên khác tạo |
| Phiên | token trong database | JWT: không cần đọc database, nhưng không đăng xuất hay thu hồi quyền ngay được |
| Cấp Lecturer | tự chọn khi tạo tài khoản, theo yêu cầu của bạn | danh sách email: kiểm soát được ai tạo bài, nhưng bạn phải thêm từng người. Trang quản trị: cần thêm quyền thứ ba |

## Giới hạn

- Ai có tài khoản Google cũng thành Lecturer được. Người lạ có thể đăng bài kiểm tra công khai lên trang chủ, dùng hết dung lượng ảnh miễn phí, hoặc gửi thư mời qua địa chỉ email của trang. Nên siết lại trước khi giới thiệu trang rộng rãi, và việc gửi thư mời cần giới hạn số lượng cho mỗi Lecturer.
- Tên khách là tự khai, không chống được mạo tên. Chỉ joinkey giới hạn được số lần làm của khách. Bài lấy điểm nên tắt `allow_guests` hoặc dùng joinkey.
- Quản trị viên của trường quyết định tài khoản Google của trường [được dùng ứng dụng ngoài nào](https://support.google.com/edu/classroom/answer/11081157). Học sinh bị chặn vẫn làm bài được với tư cách khách.
- Google không cho dùng ký tự đại diện trong redirect URI, nên bản xem trước có địa chỉ thay đổi theo từng nhánh sẽ không đăng nhập được.
- Google có thể chưa hiện tên và logo của trang trên màn hình đăng nhập cho tới khi [thương hiệu được xác minh](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification).
- Client không dùng tới trong 6 tháng sẽ bị Google [tự xóa](https://support.google.com/cloud/answer/15549257), có email báo trước 30 ngày.

## Đã kiểm tra

Test tự động trong `backend/auth_test.go` chạy với một máy chủ giả lập Google và Postgres: đăng nhập, hủy, token sai, đăng xuất, chọn quyền, giới hạn số lần làm và bốc câu không trùng theo tài khoản.

Trước đó đã chạy thử bằng code nháp, với Next.js của PR 2 chuyển tiếp tới một server Go và một máy chủ giả lập Google:

- Đăng nhập trọn vòng có `state`, `nonce`, PKCE, quay về đúng trang ban đầu, cookie phiên đặt đúng qua lớp chuyển tiếp.
- Callback không có cookie tạm bị từ chối. `next` trỏ ra trang ngoài bị đổi về trang chủ.
- Đăng xuất từ trang khác bị chặn, từ chính trang thì được và phiên mất hiệu lực ngay.

Chưa thử với Google thật vì chưa có client.
