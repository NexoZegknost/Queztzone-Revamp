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

Khi chạy thật với Supabase, chỉ đổi `DATABASE_URL`: vào **Connect** trong Supabase, chọn **Transaction pooler** (cổng 6543) và thêm vào cuối chuỗi:

```
?sslmode=require&default_query_exec_mode=exec&pool_max_conns=1
```

- `default_query_exec_mode=exec`: pooler này không hỗ trợ prepared statement mà pgx dùng mặc định. Ở chế độ này, truyền JSON dưới dạng `string` thay vì `[]byte`, và không dùng `SendBatch`.
- `pool_max_conns=1`: trên Vercel, nhiều bản chạy cùng lúc, nên mỗi bản chỉ giữ một kết nối.

Khi chạy migration, dùng **Session pooler** (cổng 5432). Không commit các chuỗi kết nối này lên GitHub.

## Kiểm tra

```bash
go vet ./...
go test ./...
```
