# Thiết kế dữ liệu

Trạng thái: **chờ duyệt**. SQL đầy đủ ở [data-model.sql](data-model.sql). Khi bắt đầu làm phần Supabase (v0.2.0), file đó sẽ thành migration đầu tiên.

## Phạm vi

- Giáo viên đăng nhập, tạo đề và xem kết quả. Học sinh mở link, nhập tên và làm bài, không cần tài khoản.
- Bắt đầu với trắc nghiệm, một hoặc nhiều đáp án đúng. Thêm dạng câu hỏi mới mà không phải thêm bảng.
- Đáp án đúng không được gửi tới trình duyệt của học sinh trước khi nộp bài.

Hai điểm đầu là giả định, bạn chưa xác nhận.

## Các bảng

```mermaid
erDiagram
  auth_users ||--o{ quizzes : "tạo"
  quizzes ||--o{ questions : "gồm"
  questions ||--o| question_keys : "có đáp án"
  quizzes ||--o{ attempts : "có bài làm"
```

| Bảng | Mỗi dòng là | Cột chính |
|---|---|---|
| `quizzes` | một đề | tiêu đề, đã mở hay chưa, giới hạn phút, hạn nộp, khi nào cho xem đáp án |
| `questions` | một câu hỏi | thứ tự, `type`, đề bài, `content` (JSON), điểm |
| `question_keys` | đáp án của một câu | `answer` (JSON), lời giải |
| `attempts` | một lượt làm bài | tên học sinh, `answers` (JSON), giờ bắt đầu, giờ nộp, điểm |

`prompt`, nội dung phương án và lời giải là Markdown, để sau này chèn được công thức và ảnh.

## Dạng câu hỏi

Phần khác nhau giữa các dạng nằm trong ba khối JSON. Với trắc nghiệm:

```ts
// questions.content: gửi cho học sinh
type MultipleChoiceContent = {
  options: { id: string; text: string }[];
  multiple: boolean; // true: chọn được nhiều phương án
};
// question_keys.answer: chỉ server và chủ đề đọc được
type MultipleChoiceKey = { correct: string[] };
// attempts.answers[questionId]: học sinh gửi lên
type MultipleChoiceResponse = { selected: string[] };
```

Thêm một dạng mới gồm bốn việc: mở rộng `check` của cột `type`, khai báo ba kiểu trên, viết hàm chấm và viết giao diện. Dự kiến:

| Dạng | `content` | `answer` |
|---|---|---|
| Đúng/sai | dùng luôn trắc nghiệm với hai phương án | |
| Điền khuyết | số chỗ trống | các đáp án chấp nhận cho từng chỗ |
| Ghép cặp | hai cột | các cặp đúng |
| Sắp xếp | các mục đã xáo trộn | thứ tự đúng |
| Tự luận | (trống) | gợi ý chấm |

Tự luận cần giáo viên chấm tay. Khi làm dạng này sẽ phải thêm cột điểm từng câu vào `attempts` và cho phép bài đã nộp nhưng chưa có điểm.

## Chấm điểm

Chấm trên server Next.js, bằng một hàm TypeScript cho mỗi dạng. Bản v0.1.0 chạy với đề mẫu dùng chung hàm này.

```ts
function scoreMultipleChoice(key: MultipleChoiceKey, response: MultipleChoiceResponse | undefined, points: number) {
  const selected = new Set(response?.selected);
  const correct = selected.size === key.correct.length && key.correct.every((id) => selected.has(id));
  return correct ? points : 0;
}
```

- Câu nhiều đáp án: chọn đúng tất cả mới có điểm. Bỏ trống được 0 điểm, sai không bị trừ.
- Tổng điểm tối đa là tổng `points` các câu, không lưu riêng.

## Luồng làm bài

Trình duyệt của học sinh chỉ nói chuyện với server Next.js, không gọi thẳng Supabase.

1. **Bắt đầu.** Server kiểm tra đề đã mở và còn hạn, tạo `attempts`, rồi lưu `id` của lượt làm vào cookie `httpOnly`. `id` này là UUID ngẫu nhiên và là thứ duy nhất chứng minh bài làm thuộc về học sinh đó, nên không đưa vào URL.
2. **Lấy đề.** Server chỉ đọc `questions`, không đọc `question_keys`.
3. **Lưu tạm.** Server ghi `answers` nếu bài chưa nộp.
4. **Nộp.** Server chấm rồi ghi câu trả lời, điểm và giờ nộp trong một lệnh `update ... where submitted_at is null`, nên bấm nộp hai lần không ghi đè.
5. **Xem lại.** Server trả đáp án và lời giải tùy theo `show_answers`.

Hết giờ được tính từ `started_at` trên server, không theo đồng hồ của trình duyệt. Quá giờ thì server không nhận câu trả lời mới và chấm phần đã lưu. Nếu học sinh đóng trang, bài được chốt vào lần kế tiếp học sinh hoặc giáo viên mở nó, không cần tác vụ chạy nền.

## Tùy chọn của từng đề

| Tùy chọn | Mặc định | Giá trị khác |
|---|---|---|
| `time_limit_minutes` | không giới hạn | số phút |
| `closes_at` | không có hạn | thời điểm đóng đề |
| `show_answers` | `after_submit`: ngay sau khi nộp | `after_close`: sau hạn nộp; `never`: chỉ xem điểm |

## Phân quyền

| | Đề và câu hỏi | Đáp án | Bài làm |
|---|---|---|---|
| Khách (`anon`) | không | không | không |
| Giáo viên (`authenticated`) | toàn quyền với đề của mình | như bên trái | xem, xóa; không sửa được điểm |
| Server (`service_role`, secret key) | đọc | đọc | đọc, tạo, sửa |

Secret key bỏ qua mọi chính sách RLS, nên chỉ đặt trong biến môi trường của server và không bao giờ có tiền tố `NEXT_PUBLIC_`.

## Sửa đề sau khi đã có bài làm

Database chặn thêm, sửa và xóa câu hỏi khi đề đã có lượt làm, để bài cũ luôn khớp với đề. Muốn đổi thì nhân bản thành đề mới. Riêng đáp án và lời giải vẫn sửa được, và server chấm lại các bài đã nộp.

Xóa đề sẽ xóa luôn mọi bài làm của đề đó, nên giao diện cần hỏi xác nhận.

## Phương án đã cân nhắc

| Vấn đề | Đã chọn | Không chọn |
|---|---|---|
| Nhiều dạng câu hỏi | một bảng với cột JSON | mỗi dạng một bảng: thêm dạng nào cũng phải thêm bảng và phép nối |
| Giấu đáp án | bảng riêng | cùng bảng với câu hỏi: chỉ một câu `select *` sơ ý là lộ đáp án |
| Câu trả lời | một cột JSON trong `attempts` | mỗi câu một dòng: nộp bài cần transaction. Thống kê từng câu vẫn làm được với `jsonb_each` |
| Chấm điểm | TypeScript trên server | hàm SQL: khó viết test hơn và v0.1.0 không dùng lại được |

## Giới hạn

- Không có tài khoản thì không chặn được học sinh làm lại bằng tên khác hoặc mạo tên. Với `after_submit`, học sinh nộp trước có thể chuyển đáp án cho bạn. Bài kiểm tra lấy điểm nên dùng `after_close`.
- Chưa có: tài khoản học sinh, lớp học, ngân hàng câu hỏi, xáo trộn câu hỏi, mã vào đề. Sẽ thêm khi cần.

## Đã kiểm tra

Chạy `data-model.sql` trên Postgres 16 tạm thời, với các vai trò và hàm `auth.uid()` mô phỏng Supabase: khách không đọc được bảng nào, giáo viên không thấy đề của người khác và không sửa được điểm, câu hỏi bị khóa khi đã có bài làm, nộp lần hai không ghi đè. Chưa chạy trên một dự án Supabase thật.
