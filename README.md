# Queztzone

Trang web làm bài tập trực tuyến với nhiều dạng câu hỏi, bắt đầu từ trắc nghiệm.

Công nghệ: Next.js, TypeScript, Tailwind CSS, shadcn/ui, Go, Postgres.

## Chạy ở máy

Chạy backend trước theo [backend/README.md](backend/README.md), rồi chạy giao diện. Cần Node.js 22.

```bash
npm ci
npm run dev
```

Mở http://localhost:3000. Năm bài mẫu có mã `EX-MAUTHU234567`, `EX-MAUBAD234567` (đủ ba dạng câu), `EX-MAUGAY234567` (mã khóa `1234`), `PR-MAULUYEN2345` (luyện tập) và `CT-MAUDAU234567` (đấu trường, phải đăng nhập).

Backend không nằm ở `http://localhost:8080` thì đặt biến môi trường `BACKEND_URL` khi build và khi chạy.

## Đưa lên mạng

Trang chạy trên Vercel và Supabase theo [vercel.json](vercel.json), xem [backend/README.md](backend/README.md#chạy-thật-trên-vercel-và-supabase).

## Kiểm tra

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Quy ước nhánh, commit và phiên bản nằm trong [AGENTS.md](AGENTS.md).
