# Backend

Máy chủ Go dùng thư viện chuẩn `net/http` và [pgx](https://github.com/jackc/pgx). Cần Go 1.27 và Docker.

## Chạy ở máy

```bash
docker compose up -d
export DATABASE_URL='postgres://postgres:postgres@localhost:5432/queztzone'
go run .
```

Trên PowerShell, thay dòng `export` bằng `$env:DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/queztzone'`.

Mở http://localhost:8080/healthz: `ok` nghĩa là đã nối được cơ sở dữ liệu.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Postgres, bắt buộc |
| `PORT` | Cổng, mặc định `8080` |

Khi chạy thật với Supabase, chỉ đổi `DATABASE_URL`: vào **Connect** trong Supabase, chọn **Session pooler** (cổng 5432, dùng được trên mạng IPv4) và thêm `?sslmode=require`. Không dùng cổng 6543, vì chế độ đó không hỗ trợ prepared statement mà pgx dùng mặc định. Không commit chuỗi này lên GitHub.

## Kiểm tra

```bash
go vet ./...
go test ./...
```
