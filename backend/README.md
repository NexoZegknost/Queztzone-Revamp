# Backend

Máy chủ Go dùng thư viện chuẩn `net/http` và [pgx](https://github.com/jackc/pgx). Cần Go 1.27 và Docker.

## Chạy ở máy

```bash
docker compose up -d
export DATABASE_URL='postgres://postgres:postgres@localhost:5432/queztzone'
go run . migrate
go run . seed
go run .
```

Trên PowerShell, thay dòng `export` bằng `$env:DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/queztzone'`.

Mở http://localhost:8080/healthz: `ok` nghĩa là đã nối được cơ sở dữ liệu.

- `migrate` chạy các file mới trong `migrations/`. Chạy lại sau mỗi lần kéo bản mới về. Không sửa file đã gộp vào `main`, muốn đổi bảng thì thêm file có số kế tiếp.
- `seed` thêm năm bài mẫu, mã `EX-MAUTHU234567`, `EX-MAUBAD234567` (đủ ba dạng câu), `EX-MAUGAY234567` (mã khóa `1234`), `PR-MAULUYEN2345` (luyện tập) và `CT-MAUDAU234567` (đấu trường, phải đăng nhập).
- `admin` đặt quản trị viên, xem phần dưới.

Các API được mô tả ở [docs/api.md](../docs/api.md) (đăng nhập, làm bài), [docs/question-api.md](../docs/question-api.md) (ngân hàng câu hỏi), [docs/manage-api.md](../docs/manage-api.md) (gói câu hỏi, bài kiểm tra, lượt làm), [docs/class-api.md](../docs/class-api.md) (lớp học) và [docs/live-api.md](../docs/live-api.md) (đấu trường trực tiếp).

## Đặt quản trị viên

Tài khoản mới muốn soạn bài phải chờ quản trị viên duyệt ([docs/admin.md](../docs/admin.md)). Quản trị viên chỉ đặt được bằng lệnh, không đặt được trên trang web:

1. Đăng ký tài khoản trên trang như bình thường.
2. Trong thư mục `backend`, ở cửa sổ đã đặt `DATABASE_URL`, chạy `go run . admin <tên đăng nhập>`. Tài khoản Google thì dùng email.
3. Tải lại trang. Tài khoản này có mục **Quản trị** ở menu và soạn bài được ngay.

Khi chạy thật, làm y như vậy ở máy mình với `DATABASE_URL` là chuỗi kết nối Supabase. Bỏ quyền bằng `go run . remove-admin <tên đăng nhập>`, tài khoản vẫn là Lecturer.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Postgres, bắt buộc |
| `PORT` | Cổng, mặc định `8080` |
| `APP_URL` | Địa chỉ trang web, mặc định `http://localhost:3000`. Yêu cầu từ trang khác bị từ chối. Bắt đầu bằng `https://` thì cookie chỉ đi qua HTTPS |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Client OAuth, cách tạo ở [docs/auth-design.md](../docs/auth-design.md#việc-bạn-cần-làm-trên-google). Thiếu thì server vẫn chạy, chỉ không đăng nhập bằng Google được |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Máy chủ gửi email (cổng 465, TLS), ví dụ `smtp.gmail.com`, cách tạo tài khoản ở [docs/email-design.md](../docs/email-design.md#việc-bạn-cần-làm-trên-google). Thiếu `SMTP_HOST` thì server chỉ in email ra log, còn khi `APP_URL` là `https://` thì từ chối gửi email, kể cả thư đặt lại mật khẩu |
| `CRON_SECRET` | Chuỗi ngẫu nhiên từ 16 ký tự, để dịch vụ hẹn giờ gọi được việc gửi email. Thiếu thì không ai gọi được |
| `IMAGES_DIR` | Thư mục ảnh và file nghe, mặc định `images` |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Đặt cả hai thì ảnh và file nghe được lưu ở Supabase Storage thay cho thư mục, trong bucket công khai tên `images` phải tạo sẵn. Nếu bucket giới hạn loại file thì cho phép `image/jpeg`, `audio/mpeg` và `audio/mp4`, mỗi file tới 4 MB. Khóa này chỉ đặt ở server |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Máy chủ AI có API kiểu OpenAI, ví dụ `https://api.howtofix.si/v1` với model `deepseek-v4.1-flash`. Thiếu một trong ba thì các nút AI không hiện. Khóa này chỉ đặt ở server |

Server lấy địa chỉ IP của người dùng từ `X-Forwarded-For` để giới hạn số lần nhập sai mã và số lượt làm mới. Next.js chuyển nguyên header này từ người gọi, nên dù chạy ở đâu, lớp đứng trước Next.js và server Go phải ghi đè nó, nếu không ai cũng giả được địa chỉ. Vercel [làm sẵn việc này](https://vercel.com/docs/headers/request-headers#x-forwarded-for).

## Chạy thật trên Vercel và Supabase

[vercel.json](../vercel.json) chạy cả trang trong một dự án Vercel, bằng [Vercel Services](https://vercel.com/docs/services) (còn beta):

- `/api`, `/auth`, `/images` và `/audio` đi thẳng tới server Go, các đường dẫn khác tới Next.js. Ở đây không cần Next.js đứng giữa, vì Vercel [ghi đè `X-Forwarded-For`](https://vercel.com/docs/headers/request-headers#x-forwarded-for) bằng địa chỉ thật của người gọi.
- Next.js gọi server Go qua `BACKEND_URL` do Vercel tự đặt. Không tự thêm biến này trên Vercel.
- Mỗi lần gộp vào `main`, Vercel chạy `migrate` rồi mới build và thay bản đang chạy. Bản cũ còn chạy trong lúc đó, nên migration mới phải để bản cũ dùng được. `migrate` lỗi thì bản cũ được giữ nguyên.
- Các nhánh khác không được dựng bản xem trước, vì chúng sẽ dùng chung cơ sở dữ liệu thật và không đăng nhập Google được.
- Cả hai chạy ở Singapore (`sin1`), nên tạo dự án Supabase cũng ở Singapore.

Để lấy `DATABASE_URL`: vào **Connect** trong Supabase, chọn **Transaction pooler** (cổng 6543) và thêm vào cuối chuỗi:

```
?sslmode=require&default_query_exec_mode=exec&pool_max_conns=1
```

- `default_query_exec_mode=exec`: pooler này không hỗ trợ prepared statement mà pgx dùng mặc định. Ở chế độ này, truyền JSON dưới dạng `string` thay vì `[]byte`, và không dùng `SendBatch`.
- `pool_max_conns=1`: trên Vercel, nhiều bản chạy cùng lúc, nên mỗi bản chỉ giữ một kết nối.
- `migrate` chạy trọn trong một transaction nên dùng được cùng chuỗi này.

Không commit chuỗi kết nối lên GitHub. Chạy thử cấu hình Vercel ở máy, sau khi đặt `DATABASE_URL`: `npx vercel dev --local`.

## Gửi email

Việc gửi email chạy mỗi khi có yêu cầu này, khi chạy thật thì lịch trong `vercel.json` gọi 15 phút một lần. Gói Hobby có thể gọi trễ tới 15 phút, nên một email có thể mất khoảng 30 phút mới được gửi:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:8080/api/jobs/emails
```

Kết quả là `{"sent": 3}`. Quy tắc nằm ở [docs/email-design.md](../docs/email-design.md).

## Kiểm tra

```bash
go vet ./...
go test ./...
```

Có `DATABASE_URL` thì test tạo một cơ sở dữ liệu tạm, chạy xong tự xóa. Không có thì các test cần cơ sở dữ liệu bị bỏ qua.
