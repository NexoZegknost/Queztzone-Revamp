# API làm bài

Giao tiếp giữa giao diện Next.js và server Go: đăng nhập, mở bài kiểm tra, làm, lưu, nộp và xem kết quả. Lý do của các quy tắc nằm trong [data-model.md](data-model.md) và [auth-design.md](auth-design.md).

## Quy ước chung

- Trình duyệt gọi cùng tên miền với trang. Next.js chuyển tiếp `/api/*`, `/auth/*`, `/images/*` và `/audio/*` tới server Go (mặc định `http://localhost:8080`) bằng `rewrites`.
- Dữ liệu gửi và nhận đều là JSON. Thời điểm là chuỗi ISO 8601, khoảng thời gian là số giây.
- Lượt làm của khách nằm trong cookie `httpOnly`, chỉ được gửi kèm các đường dẫn `/api/exams/{code}/…` của đúng bài đó. Vì vậy phải gọi các API này từ trình duyệt, không gọi từ Server Component, và luôn dùng `code` đúng như server trả về (chữ hoa, có gạch).
- Người đã đăng nhập được nhận ra bằng cookie phiên, nên mở được lượt làm của mình trên mọi thiết bị. Các đường dẫn `…/attempt` chọn lượt chưa nộp trước, rồi tới lượt mới nhất. Khách đăng nhập giữa chừng vẫn làm tiếp lượt của khách.
- `prompt`, `text`, `description`, `rules`, `explanation` là Markdown có công thức, bảng và ảnh.

Lỗi luôn có dạng sau. Giao diện dựa vào `error`, còn `message` hiện được cho học sinh.

```json
{ "error": "wrong_safekey", "message": "Mã khóa của đề không đúng." }
```

| HTTP | `error` | Khi nào |
|---|---|---|
| 400 | `invalid_request` | dữ liệu gửi lên sai dạng |
| 400 | `invalid_name` | tên trống hoặc dài quá 100 ký tự |
| 400 | `invalid_username`, `weak_password`, `invalid_email` | sai quy tắc ở phần [Đăng nhập](#đăng-nhập) |
| 401 | `wrong_password` | sai tên đăng nhập hoặc mật khẩu, không nói rõ sai cái nào |
| 401 | `not_signed_in` | chưa đăng nhập hoặc phiên đã hết hạn |
| 401 | `no_attempt` | trình duyệt này, hoặc tài khoản này, không có lượt làm nào của bài |
| 403 | `sign_in_required` | khách bắt đầu bài bắt buộc đăng nhập |
| 403 | `wrong_current_password` | mật khẩu hiện tại sai khi đổi mật khẩu hoặc đổi email |
| 403 | `lecturer_only` | Learner gọi API dành cho Lecturer |
| 403 | `admin_only` | gọi API quản trị ([admin.md](admin.md)) khi không phải quản trị viên |
| 403 | `wrong_safekey`, `wrong_joinkey` | mã sai hoặc chưa nhập |
| 404 | `not_found` | mã sai, link cũ hoặc bài riêng tư |
| 409 | `not_open`, `closed` | ngoài thời gian mở bài |
| 409 | `joinkey_used` | mã làm bài đã được dùng |
| 409 | `not_ready` | bài không đủ câu hỏi để bốc |
| 409 | `attempts_used` | tài khoản đã dùng hết số lần làm |
| 409 | `no_new_questions` | bài bốc kiểu chia ra không còn đủ câu mà tài khoản chưa gặp |
| 409 | `other_device` | nơi khác đang giữ quyền ghi |
| 409 | `submitted` | bài đã nộp, kể cả do hết giờ hoặc do vi phạm hai thiết bị |
| 409 | `not_submitted` | xem kết quả khi chưa nộp |
| 409 | `not_due` | câu chưa tới ngày ôn, vừa được ôn xong, hoặc không nằm trong lịch ôn |
| 409 | `username_taken` | tên đăng nhập đã có người dùng |
| 410 | `link_expired` | liên kết trong email đã dùng, hết hạn hoặc không còn đúng địa chỉ |
| 429 | `slow_down` | thử đăng nhập, đăng ký hoặc xin gửi thư quá nhiều lần |
| 429 | `too_many_tries` | nhập sai mã quá nhiều lần, chờ 10 phút |
| 429 | `too_many_starts` | một địa chỉ mạng đã bắt đầu 2.000 lượt trong 24 giờ |
| 500 | `internal` | lỗi server |

## Đăng nhập

Hai đường dẫn đầu là trang để trình duyệt chuyển tới, không gọi bằng `fetch`.

| Đường dẫn | Việc |
|---|---|
| `GET /auth/google?next=/…` | sang Google, xong thì về `next`, lần đầu tiên thì về `/welcome?next=…` |
| `GET /auth/google/callback` | Google trả người dùng về đây |
| `POST /api/register` | gửi `{ username, password }` để tạo tài khoản và đăng nhập luôn, trả `{}`. Sau đó mở `/welcome?next=…` |
| `POST /api/login` | gửi `{ username, password }`, trả `{}` |
| `POST /auth/logout` | xóa phiên, trả `{}` |
| `GET /api/me` | trả `Me`, hoặc lỗi `not_signed_in` nếu là khách |
| `PUT /api/me` | gửi `{ name, role, email, password }`, trả `Me` kèm `mailSent`. `role` là `lecturer` khi đang là Learner thì chỉ gửi yêu cầu (`lecturerRequest: "pending"`), gửi lại `learner` để rút yêu cầu. Lecturer không đổi ngược lại được. `email` mới nằm ở `pendingEmail` cho tới khi được xác nhận. `password` là mật khẩu hiện tại, chỉ cần khi tài khoản có mật khẩu đổi email sau lần khai đầu tiên |
| `POST /api/me/email` | gửi lại thư xác nhận tới `pendingEmail`, trả `{ mailSent }` |
| `PUT /api/me/password` | gửi `{ current, password }`, đăng xuất mọi thiết bị khác, trả `{}` |
| `POST /api/password/forgot` | gửi `{ email }`. Luôn trả `{}` sau ít nhất 4 giây, dù có tài khoản hay không |
| `POST /api/password/reset` | gửi `{ token, password }` với mã sau dấu `#` của liên kết, đăng nhập luôn, trả `{ username }` |
| `POST /api/email/confirm` | gửi `{ token }`, không cần đăng nhập, trả `{}` |
| `PUT /api/me/notifications` | gửi `{ enabled }` để bật hoặc tắt mọi email thông báo, trả `Me` |
| `POST /api/invitations/{id}/decline` | người được mời không nhận thư của Lecturer đó nữa, không cần đăng nhập. Sai id thì `404 invitation_not_found` |

```ts
type Me = {
  name: string;
  username: string | null; // null: đăng nhập bằng Google, không có mật khẩu
  email: string | null; // luôn là địa chỉ đã xác nhận
  pendingEmail: string | null; // đã khai, chưa xác nhận
  role: "learner" | "lecturer";
  emailNotifications: boolean;
  onboarded: boolean; // false: chưa khai thông tin sau khi đăng ký, giao diện chuyển tới /welcome
  lecturerRequest: "pending" | "rejected" | null; // null: chưa xin, hoặc đã được duyệt
  admin: boolean;
};
```

Đăng nhập không thành thì về `/login?error=…&next=…`, với `error` là `cancelled` (người dùng bấm hủy), `not_configured` (server chưa có `GOOGLE_CLIENT_ID`) hoặc `failed`. Server đã lọc `next` khi chuyển trang, nhưng ai cũng tự gõ được địa chỉ `/login` hay `/welcome`, nên giao diện phải tự kiểm tra `next` trước khi dùng.

Handler khác trong server Go gọi `s.currentUser(r)` để lấy người đang đăng nhập, `s.lecturer(r)` để chỉ cho Lecturer đi tiếp, `s.admin(r)` để chỉ cho quản trị viên đi tiếp.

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
  code: string; // "EX-MAUTHU234567"; luyện tập là PR-…, đấu trường là CT-…
  title: string;
  mode: "exam" | "practice" | "arena";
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
  questionSeconds: number | null; // chỉ có ở đấu trường
  live: boolean; // đấu trường cả lớp thi cùng lúc, xem live-api.md
  roomOpen: boolean; // phòng thi trực tiếp đang mở
  totalPoints: number | null; // null: cộng điểm thô
  penalizeWrong: boolean;
  penaltyRate: number | null; // phần điểm của câu bị trừ; null: 1 / số phương án
  hasMultipleAnswers: boolean; // nguồn câu hỏi có câu nhiều đáp án đúng
  questionTypes: ("multiple_choice" | "true_false" | "numeric" | "fill_blank" | "matching" | "ordering" | "essay")[]; // các dạng câu có thể gặp
  trueFalseScale: "even" | "thpt_2025";
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  attemptsUsed: number | null; // số lượt tài khoản đã bắt đầu; null với khách
  attempt: null | {
    submitted: boolean;
    guest: boolean; // lượt của khách, kể cả khi sau đó đã đăng nhập
    learnerName: string;
    answered: number; // câu đúng sai chỉ được đếm khi đã chọn đủ các ý
    questionCount: number;
    secondsLeft: number | null; // null: không giới hạn
    inUseElsewhere: boolean; // thiết bị khác vẫn đang mở bài này
  };
};
```

Khi `inUseElsewhere` là `true`, gọi `open` sẽ bị tính là vi phạm hai thiết bị. Thiết bị từng bị khóa không tự gọi, mà hiện nút "Làm tiếp ở đây" kèm cảnh báo.

### `POST /api/codes`

Cho ô nhập mã ở trang chủ. Nhận mã bài kiểm tra, mã lớp, mã làm tiếp hoặc mã làm bài, viết kiểu nào cũng được.

```ts
type Request = { code: string };
type Response =
  | { kind: "exam" | "resume" | "joinkey"; examCode: string }
  | { kind: "class"; classCode: string }; // mở trang /lop/{classCode}
```

- `resume`: cookie của lượt làm đã được đặt, mở thẳng trang làm bài.
- `joinkey`: mở trang của bài và điền sẵn mã vừa nhập.

## Làm bài

### `POST /api/exams/{code}/attempts`

Tạo lượt mới và đặt cookie. Đồng hồ chạy từ lúc này. Trả về `201`.

```ts
type Request = { name?: string; safekey?: string; joinkey?: string }; // khách phải gửi name
type Response = { resumeCode: string | null }; // 8 ký tự; null với người đã đăng nhập
```

Người đã đăng nhập dùng tên trong tài khoản, `name` bị bỏ qua. Nếu họ đang có lượt làm dở của bài này thì server mở lại lượt đó, không hỏi mã và không tạo lượt mới.

Nếu trình duyệt của khách đang có lượt làm dở của bài này thì cookie chuyển sang lượt mới. Lượt cũ chỉ mở lại được bằng mã làm tiếp của nó.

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
  resumeCode: string | null; // null với người đã đăng nhập
  secondsElapsed: number;
  secondsLeft: number | null;
  revision: number; // lần lưu kế tiếp gửi revision + 1
  previousClientId: string | null; // chỉ gửi phần chưa lưu trong localStorage nếu trùng clientId của lần mở trước
  highlights: unknown[]; // do giao diện tự quy định, server giữ nguyên
  groups: { id: string; prompt: string }[];
  // Đã theo đúng thứ tự hiển thị. Câu đã chốt (luyện tập, đấu trường) có thêm các trường của ResultQuestion.
  // Đấu trường chỉ gồm các câu đã mở.
  questions: (Question | ResultQuestion)[];
};

type Question = {
  position: number; // từ 1
  groupId: string | null; // các câu cùng nhóm luôn đứng liền nhau
  prompt: string;
  points: number;
  penalty: number; // điểm bị trừ nếu sai, 0 nếu không trừ
  answer: Answer | null; // null: bỏ trống
  marked: boolean;
  secondsLeft?: number; // chỉ có ở câu đang mở của đấu trường
} & (
  // phương án và ý đã trộn; trường không có nghĩa là false, hoặc không đặt
  | { type: "multiple_choice"; content: { options: Option[]; multiple?: boolean } }
  | { type: "true_false"; content: { statements: Option[] } }
  | { type: "numeric"; content: { exact?: boolean; decimals?: number } }
  // Chỗ trống nằm trong prompt, viết là [[1]] đến [[10]]
  | { type: "fill_blank"; content: { blanks: string[]; caseSensitive?: boolean } }
  | { type: "matching"; content: { left: Option[]; right: Option[] } } // right có thể nhiều hơn left
  | { type: "ordering"; content: { items: Option[] } }
  | { type: "essay"; content: {} } // giáo viên chấm tay, không có ở đấu trường
);
type Option = { id: string; text: string };
type Answer = {
  selected?: string[]; // trắc nghiệm: id của phương án
  statements?: Record<string, boolean>; // đúng sai: id của ý → lựa chọn, ý bỏ trống thì không có
  text?: string; // trả lời ngắn: đúng những gì học sinh gõ
  blanks?: Record<string, string>; // điền chỗ trống: số của chỗ trống → chữ đã gõ, tối đa 100 ký tự
  pairs?: Record<string, string>; // nối cặp: id vế trái → id vế phải
  order?: string[]; // sắp xếp: id các mục theo thứ tự đã xếp, có thể chưa đủ
  essay?: string; // tự luận: chữ thuần, tối đa 10.000 ký tự
};
```

Câu trả lời ngắn chưa phải là một số thì server lưu là bỏ trống.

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
- Câu đã chốt giữ nguyên câu trả lời, `changes` chỉ còn đổi được `marked`.
- Cả request tối đa 1 MB, riêng `highlights` tối đa 32 KB.

### `POST /api/exams/{code}/attempt/submit`

Nhận cùng dữ liệu với `PUT`, nên các thay đổi cuối đi chung với việc nộp. Gửi lại nhiều lần không sao.

```ts
type Response = { changesSaved: boolean };
```

`changesSaved` là `false` khi thay đổi tới quá muộn (sau giờ hết bài 10 giây): bài vẫn được nộp với phần đã lưu trước đó.

### `GET /api/exams/{code}/attempt/result`

```ts
type Result = {
  code: string;
  title: string;
  mode: "exam" | "practice" | "arena";
  retry: boolean; // luyện lại các câu sai của một lượt trước
  guest: boolean; // lượt của khách, chỉ xem lại được trên trình duyệt này
  learnerName: string;
  startedAt: string;
  submittedAt: string;
  durationSeconds: number;
  submittedBecause: "time" | "devices" | null; // hết giờ, vi phạm hai thiết bị, tự nộp
  questionCount: number;
  unanswered: number;
  ungraded: number; // số câu tự luận chờ giáo viên chấm; lớn hơn 0 thì cả bài chưa có điểm
  score: number | null; // null: điểm chưa được công bố, hoặc còn câu chờ chấm
  maxScore: number;
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  closesAt: string | null;
  groups: { id: string; prompt: string }[];
  questions: ResultQuestion[] | null; // null: chưa hoặc không được xem đáp án
};

type ResultQuestion = Question & {
  number: number; // mã câu hỏi, hiện là #123
  score: number | null; // âm nếu bị trừ điểm; đấu trường đã tính tốc độ và quy về thang của bài; null: chờ giáo viên chấm
  comment: string; // nhận xét của giáo viên cho câu tự luận, có thể rỗng
  outcome: "right" | "partial" | "wrong" | "blank" | "ungraded"; // không phụ thuộc tốc độ
  key: {
    correct?: string[];
    statements?: Record<string, boolean>; // đủ mọi ý
    value?: string; // dấu chấm thập phân, đã làm tròn nếu câu có decimals
  };
  explanation: string; // có thể rỗng
};
```

Với `after_close`, đáp án và điểm mở khi bài đã đóng **và** không còn ai đang làm, nên có thể muộn hơn `closesAt` một chút.

### `POST /api/exams/{code}/attempt/feedback`

Gửi `{ message, position }` tới Lecturer sau khi nộp bài, trả về `{}`. `message` tối đa 2.000 ký tự, `position` là số thứ tự câu trong đề, `null` là góp ý về cả bài. Mỗi lượt gửi tối đa 20 góp ý, quá thì trả `409 too_much_feedback`. Bài chưa nộp thì trả `409 not_submitted`.

## Bài đã làm

Cần đăng nhập, khách nhận `401 not_signed_in`. Tài khoản khác hoặc `id` sai thì trả `404 attempt_not_found`.

| Đường dẫn | Trả về |
|---|---|
| `GET /api/attempts?offset=` | `{ attempts: PastAttempt[], total }`, các lượt đã nộp, mới nộp trước, mỗi lần tối đa 100 lượt |
| `GET /api/attempts/{id}/result` | `Result` của đúng lượt đó |
| `POST /api/attempts/{id}/feedback` | như góp ý ở trên |

```ts
type PastAttempt = {
  id: string;
  title: string;
  mode: "exam" | "practice" | "arena";
  retry: boolean; // luyện lại các câu sai của một lượt trước
  submittedAt: string;
  durationSeconds: number;
  ungraded: number; // như ở Result
  score: number | null; // null: điểm chưa được công bố, hoặc còn câu chờ chấm
  maxScore: number;
  closesAt: string | null;
};
```

Mở danh sách thì các lượt đã hết giờ mà chưa nộp được nộp và chấm luôn.

## Tiến bộ

`GET /api/me/progress` cần đăng nhập, trả về `Progress` của tài khoản. Điểm chưa công bố không có trong `attempts`. `skills` chỉ tính từ các bài đã công bố đáp án, vì chương chỉ có một câu sẽ làm lộ câu đó đúng hay sai.

```ts
type Progress = {
  submitted: number; // số lượt đã nộp, kể cả lượt chưa công bố điểm, không kể lượt luyện lại câu sai
  seconds: number; // tổng thời gian làm, kể cả luyện lại
  attempts: { id: string; title: string; mode: string; submittedAt: string; score: number; maxScore: number }[]; // 100 lượt gần nhất, cũ trước
  skills: { // lần trả lời gần nhất của mỗi câu, gộp theo chương, mức độ và dạng câu
    bank: string;
    chapter: string | null;
    level: number | null;
    type: string;
    count: number;
    credit: number; // phần làm đúng trung bình, từ 0 đến 1
  }[];
};
```

## Ôn tập

Cần đăng nhập. Một câu vào lịch ôn khi lần trả lời gần nhất đã công bố đáp án chưa đúng hoàn toàn, không kể lượt luyện lại câu sai, vì lượt đó làm ngay sau khi xem đáp án. Câu tự luận không vào lịch. Câu của bài chưa công bố, không bao giờ công bố, bị ẩn lại đáp án hay bị quản trị viên ẩn không nằm trong lịch và không được đếm.

Câu sai quay lại sau 1 ngày. Mỗi lần ôn đúng thì sau 3, 7, 14 rồi 30 ngày, đúng năm lần liên tiếp là thuộc. Ôn sai, đúng một phần hoặc bỏ trống thì ngày mai ôn lại từ đầu. Câu hiện theo phiên bản học sinh đã làm.

| Đường dẫn | Việc |
|---|---|
| `GET /api/me/study` | trả `Study` |
| `GET /api/me/review` | trả `{ groups, questions }`, tối đa 20 câu tới hạn, cũ trước. Mỗi câu như khi làm bài, thêm `number` và `step` (số lần liên tiếp đã ôn đúng), `points` là 0, không có đáp án |
| `POST /api/me/review/{number}` | gửi `{ answer }`, `null` là chưa nhớ. Trả `{ question, nextOn }`, câu có kèm đáp án như câu đã chốt, `nextOn` là `null` khi đã thuộc |

```ts
type Study = { // ngày có dạng 2026-12-31, giờ Việt Nam
  due: number; // số câu cần ôn hôm nay
  scheduled: number; // số câu chờ tới ngày khác
  nextOn: string | null; // ngày gần nhất trong số đó
  streak: number; // số ngày học liên tiếp tới hôm nay, hoặc tới hôm qua nếu hôm nay chưa học
  bestStreak: number;
  today: string;
  days: string[]; // các ngày có học trong 7 ngày gần nhất
  attempts: number; // ba tổng dùng cho huy hiệu, không giảm khi bài bị xóa
  reviews: number;
  mastered: number;
};
```

Ngày có học là ngày nộp một bài có trả lời ít nhất một câu, hoặc ôn ít nhất một câu. Bài làm lúc là khách không tính.

## Luyện tập và đấu trường

Mở, lưu, nộp và xem kết quả như trên, thêm các đường dẫn dưới đây. Ba đường dẫn `POST` trả `invalid_request` khi gọi sai chế độ, `next` và `lock` trả `other_device` hoặc `submitted` như khi lưu.

### `POST /api/exams/{code}/attempt/next`

Chỉ cho đấu trường. Mở câu đầu tiên chưa chốt và bắt đầu tính giờ câu đó. Gọi lại thì trả đúng câu đang mở, giờ vẫn chạy tiếp.

```ts
type Request = { clientId: string };
type Response = { groups: { id: string; prompt: string }[]; question: Question };
```

### `POST /api/exams/{code}/attempt/lock`

Chốt một câu, chấm ngay và trả đáp án cùng lời giải. Chốt câu cuối cùng thì bài tự nộp. Gọi lại thì trả đúng kết quả cũ.

```ts
type Request = { clientId: string; position: number; answer: Answer | null }; // null: bỏ qua câu
type Response = { question: ResultQuestion; submitted: boolean };
```

Ở đấu trường, câu trả lời tới trễ hơn `questionSeconds` quá 2 giây bị chốt là bỏ trống.

### `POST /api/exams/{code}/attempt/retry`

Chỉ cho luyện tập đã nộp. Tạo lượt mới gồm các câu chưa được trọn điểm và trộn lại phương án, trả về như `POST …/attempts`. Lỗi `closed` nếu bài không còn mở. Bấm hai lần vẫn chỉ có một lượt.

### `GET /api/exams/{code}/leaderboard`

Chỉ cho đấu trường, dành cho người đã nộp và Lecturer của bài. Người chưa nộp nhận `not_submitted`, người chưa làm nhận `no_attempt`.

```ts
type Response = {
  // 100 hạng đầu, cộng thêm lượt của người đang xem
  attempts: { place: number; learnerName: string; score: number; durationSeconds: number; mine: boolean }[];
  total: number; // số người đã nộp
};
```

`durationSeconds` ở đấu trường là tổng thời gian trả lời, không tính lúc đọc lời giải.

## Ảnh và file nghe

`GET /images/{id}` trả về JPEG. `GET /audio/{id}.mp3` và `GET /audio/{id}.m4a` trả về file nghe.

File nghe viết trong Markdown như ảnh: `![Bài nghe 1](/audio/<id>.mp3)`. Giao diện thấy đường dẫn bắt đầu bằng `/audio/` thì hiện trình phát, tên trong ngoặc vuông hiện phía trên.

## Dữ liệu mẫu

`go run . seed` tạo năm bài từ cùng một ngân hàng:

| Mã | Đặc điểm |
|---|---|
| `EX-MAUTHU234567` | công khai, cả bài một trang, 45 phút, xem đáp án ngay |
| `EX-MAUGAY234567` | hạn chế, đề giấy, 30 phút, mã khóa `1234`, trừ điểm câu sai, không công khai đáp án |
| `EX-MAUBAD234567` | công khai, đủ ba dạng câu, 30 phút, câu đúng sai tính theo đề THPT 2025 |
| `PR-MAULUYEN2345` | công khai, luyện tập |
| `CT-MAUDAU234567` | công khai, đấu trường, phải đăng nhập, mỗi câu 60 giây, thang 1.000 |
