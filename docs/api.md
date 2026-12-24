# API làm bài

Giao tiếp giữa giao diện Next.js và server Go cho bản v0.1.0: khách mở bài kiểm tra trắc nghiệm, làm, lưu, nộp và xem kết quả. Lý do của các quy tắc nằm trong [data-model.md](data-model.md).

## Quy ước chung

- Trình duyệt gọi cùng tên miền với trang. Next.js chuyển tiếp `/api/*` và `/images/*` tới server Go (mặc định `http://localhost:8080`) bằng `rewrites`.
- Dữ liệu gửi và nhận đều là JSON. Thời điểm là chuỗi ISO 8601, khoảng thời gian là số giây.
- Lượt làm của khách nằm trong cookie `httpOnly`, chỉ được gửi kèm các đường dẫn `/api/exams/{code}/…` của đúng bài đó. Vì vậy phải gọi các API này từ trình duyệt, không gọi từ Server Component, và luôn dùng `code` đúng như server trả về (chữ hoa, có gạch).
- `prompt`, `text`, `description`, `rules`, `explanation` là Markdown có công thức, bảng và ảnh.

Lỗi luôn có dạng sau. Giao diện dựa vào `error`, còn `message` hiện được cho học sinh.

```json
{ "error": "wrong_safekey", "message": "Mã khóa của đề không đúng." }
```

| HTTP | `error` | Khi nào |
|---|---|---|
| 400 | `invalid_request` | dữ liệu gửi lên sai dạng |
| 400 | `invalid_name` | tên trống hoặc dài quá 100 ký tự |
| 401 | `no_attempt` | trình duyệt này không giữ lượt làm nào của bài |
| 403 | `sign_in_required` | bài bắt buộc đăng nhập (chưa có trong v0.1.0) |
| 403 | `wrong_safekey`, `wrong_joinkey` | mã sai hoặc chưa nhập |
| 404 | `not_found` | mã sai, link cũ hoặc bài riêng tư |
| 409 | `not_open`, `closed` | ngoài thời gian mở bài |
| 409 | `joinkey_used` | mã làm bài đã được dùng |
| 409 | `not_ready` | bài không đủ câu hỏi để bốc |
| 409 | `other_device` | nơi khác đang giữ quyền ghi |
| 409 | `submitted` | bài đã nộp, kể cả do hết giờ hoặc do vi phạm hai thiết bị |
| 409 | `not_submitted` | xem kết quả khi chưa nộp |
| 429 | `too_many_tries` | nhập sai mã quá nhiều lần, chờ 10 phút |
| 500 | `internal` | lỗi server |

## Trình tự

1. `GET /api/exams/{code}` để hiện thông tin và quy tắc. `attempt` khác `null` nghĩa là trình duyệt này đã có lượt làm.
2. `POST …/attempts` khi bấm bắt đầu ở màn hình quy tắc.
3. `POST …/attempt/open` mỗi lần mở trang làm bài, để lấy đề và giữ quyền ghi.
4. `PUT …/attempt` để tự động lưu.
5. `POST …/attempt/submit` khi nộp hoặc hết giờ.
6. `GET …/attempt/result` để xem kết quả.

## Tìm bài

### `GET /api/exams?q=`

Tối đa 50 bài công khai chưa đóng, mới nhất trước. `q` tìm trong tên bài, bỏ trống để lấy tất cả.

```ts
type ExamSummary = {
  code: string; // "EX-MAUTHU234567"
  title: string;
  mode: "exam";
  owner: string; // tên Lecturer
  questionCount: number;
  timeLimitMinutes: number | null;
  opensAt: string | null;
  closesAt: string | null;
  needsSignIn: boolean;
  needsSafekey: boolean;
  needsJoinkey: boolean;
};
type Response = { exams: ExamSummary[] };
```

### `GET /api/exams/{code}?deviceId=`

Chấp nhận mã viết thường, thiếu gạch hoặc thừa khoảng trắng. `deviceId` không bắt buộc, chỉ để tính `inUseElsewhere`.

```ts
type Exam = ExamSummary & {
  state: "not_open" | "open" | "closed";
  description: string;
  rules: string;
  infoFields: ("owner" | "opens_at" | "closes_at" | "max_attempts" | "time_limit" | "rules")[];
  maxAttempts: number | null;
  display: "full" | "paged" | "grouped" | "paper";
  questionsPerPage: number | null; // chỉ có khi display là "paged"
  totalPoints: number | null; // null: cộng điểm thô
  penalizeWrong: boolean;
  penaltyRate: number | null; // phần điểm của câu bị trừ; null: 1 / số phương án
  hasMultipleAnswers: boolean; // nguồn câu hỏi có câu nhiều đáp án đúng
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  attempt: null | {
    submitted: boolean;
    learnerName: string;
    answered: number;
    questionCount: number;
    secondsLeft: number | null; // null: không giới hạn
    inUseElsewhere: boolean; // thiết bị khác vẫn đang mở bài này
  };
};
```

Khi `inUseElsewhere` là `true`, gọi `open` sẽ bị tính là vi phạm hai thiết bị. Thiết bị từng bị khóa không tự gọi, mà hiện nút "Làm tiếp ở đây" kèm cảnh báo.

### `POST /api/codes`

Cho ô nhập mã ở trang chủ. Nhận mã bài kiểm tra, mã làm tiếp hoặc mã làm bài, viết kiểu nào cũng được.

```ts
type Request = { code: string };
type Response = { kind: "exam" | "resume" | "joinkey"; examCode: string };
```

- `resume`: cookie của lượt làm đã được đặt, mở thẳng trang làm bài.
- `joinkey`: mở trang của bài và điền sẵn mã vừa nhập.

## Làm bài

### `POST /api/exams/{code}/attempts`

Tạo lượt mới và đặt cookie. Đồng hồ chạy từ lúc này. Trả về `201`.

```ts
type Request = { name: string; safekey?: string; joinkey?: string };
type Response = { resumeCode: string }; // 8 ký tự
```

Nếu trình duyệt đang có lượt làm dở của bài này thì cookie chuyển sang lượt mới. Lượt cũ chỉ mở lại được bằng mã làm tiếp của nó.

### `POST /api/exams/{code}/attempt/open`

- `clientId`: UUID mới cho mỗi lần mở trang.
- `deviceId`: UUID lưu trong `localStorage`, giữ nguyên trên trình duyệt đó.

```ts
type Request = { clientId: string; deviceId: string };
type Response =
  | { status: "submitted"; attempt: null } // đã nộp, xem submittedBecause trong kết quả
  | { status: "opened" | "warned"; attempt: Attempt }; // warned: phải hiện lời nhắc hai thiết bị

type Attempt = {
  learnerName: string;
  resumeCode: string;
  secondsElapsed: number;
  secondsLeft: number | null;
  revision: number; // lần lưu kế tiếp gửi revision + 1
  previousClientId: string | null; // chỉ gửi phần chưa lưu trong localStorage nếu trùng clientId của lần mở trước
  highlights: unknown[]; // do giao diện tự quy định, server giữ nguyên
  groups: { id: string; prompt: string }[];
  questions: Question[]; // đã theo đúng thứ tự hiển thị
};

type Question = {
  position: number; // từ 1
  groupId: string | null; // các câu cùng nhóm luôn đứng liền nhau
  type: "multiple_choice";
  prompt: string;
  content: { options: { id: string; text: string }[]; multiple: boolean }; // đã trộn
  points: number;
  penalty: number; // điểm bị trừ nếu sai, 0 nếu không trừ
  answer: Answer | null; // null: bỏ trống
  marked: boolean;
};
type Answer = { selected: string[] }; // id của phương án
```

### `PUT /api/exams/{code}/attempt`

```ts
type Save = {
  clientId: string;
  revision: number; // tăng dần sau mỗi lần lưu
  changes: { position: number; answer: Answer | null; marked: boolean }[];
  highlights?: unknown[]; // bỏ qua nếu không đổi
  closing?: boolean; // true khi rời trang, để thiết bị khác mở được ngay
};
type Response = { revision: number; secondsLeft: number | null };
```

- `changes` gồm mọi câu chưa được server xác nhận, mỗi câu gửi cả `answer` lẫn `marked`. Danh sách rỗng là tín hiệu trang vẫn đang mở.
- Mỗi lúc chỉ gửi một lần lưu. Mất phản hồi thì gộp thay đổi mới rồi gửi lại với `revision` lớn hơn.
- `secondsLeft` có thể tăng khi Lecturer cộng giờ.
- Khi rời trang, dùng `fetch` với `keepalive: true`.
- Cả request tối đa 256 KB, riêng `highlights` tối đa 32 KB.

### `POST /api/exams/{code}/attempt/submit`

Nhận cùng dữ liệu với `PUT`, nên các thay đổi cuối đi chung với việc nộp. Gửi lại nhiều lần không sao.

```ts
type Response = { changesSaved: boolean };
```

`changesSaved` là `false` khi thay đổi tới quá muộn (sau giờ hết bài 10 giây): bài vẫn được nộp với phần đã lưu trước đó.

### `GET /api/exams/{code}/attempt/result`

```ts
type Result = {
  learnerName: string;
  startedAt: string;
  submittedAt: string;
  durationSeconds: number;
  submittedBecause: "time" | "devices" | null; // hết giờ, vi phạm hai thiết bị, tự nộp
  questionCount: number;
  unanswered: number;
  score: number | null; // null: điểm chưa được công bố
  maxScore: number;
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  closesAt: string | null;
  groups: { id: string; prompt: string }[];
  questions: ResultQuestion[] | null; // null: chưa hoặc không được xem đáp án
};

type ResultQuestion = Question & {
  number: number; // mã câu hỏi, hiện là #123
  score: number; // âm nếu bị trừ điểm
  key: { correct: string[] };
  explanation: string; // có thể rỗng
};
```

Với `after_close`, đáp án và điểm mở khi bài đã đóng **và** không còn ai đang làm, nên có thể muộn hơn `closesAt` một chút.

## Ảnh

`GET /images/{id}` trả về JPEG.

## Dữ liệu mẫu

`go run . seed` tạo hai bài từ cùng một ngân hàng:

| Mã | Đặc điểm |
|---|---|
| `EX-MAUTHU234567` | công khai, cả bài một trang, 45 phút, xem đáp án ngay |
| `EX-MAUGAY234567` | hạn chế, đề giấy, 30 phút, mã khóa `1234`, trừ điểm câu sai, không công khai đáp án |

## Chưa có trong v0.1.0

Đăng nhập, danh sách bài đã làm, góp ý, câu đúng sai và trả lời ngắn, chế độ luyện tập và đấu trường. Bài thuộc hai chế độ đó trả về `not_found`.
