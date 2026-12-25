# API gói câu hỏi và bài kiểm tra

Dùng cho các trang quản lý của Lecturer. Quy ước chung và dạng lỗi như [api.md](api.md), quy tắc như [data-model.md](data-model.md). Mọi đường dẫn đều cần phiên của một Lecturer (`401 not_signed_in`, `403 lecturer_only`), và dữ liệu của người khác thì trả `404` như không tồn tại.

| HTTP | `error` | Khi nào |
|---|---|---|
| 400 | `invalid_title` | tên trống hoặc dài quá 200 ký tự |
| 400 | `parts_overlap` | hai phần của gói lấy trùng câu hỏi, `message` nói rõ phần nào |
| 404 | `bank_not_found`, `package_not_found`, `exam_not_found`, `attempt_not_found` | không có, hoặc của Lecturer khác |
| 409 | `package_used` | xóa gói đang dùng trong bài kiểm tra |
| 409 | `exam_hidden` | mở một bài đang bị quản trị viên ẩn, `hiddenReason` của bài là lý do |
| 409 | `not_drawable` | mở một bài mà gói chưa đủ câu |
| 404 | `print_not_found` | bộ đề in không có, hoặc của Lecturer khác |
| 409 | `too_many_prints` | quá 20 bộ đề in cho một bài |
| 409 | `submitted`, `attempt_running` | thêm giờ cho lượt đã nộp, xóa lượt đang làm |
| 409 | `too_many_joinkeys` | quá 2.000 mã làm bài cho một bài |
| 400 | `invalid_email` | địa chỉ mời sai, `message` nói rõ địa chỉ nào |
| 404 | `invitation_not_found` | lời mời không có, hoặc của Lecturer khác |
| 409 | `too_many_invitations` | quá 200 người được mời vào một bài |
| 409 | `declined` | gửi lại hoặc xóa lời mời của người đã từ chối nhận thư |

## Gói câu hỏi

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/packages` | | `{ packages: Package[] }`, mới nhất trước |
| `GET /api/packages/{id}` | | `Package` |
| `GET /api/packages/{id}/questions` | | `{ questions: { number, prompt, points }[] }`, mọi câu gói có thể bốc, để đặt điểm từng câu |
| `POST /api/banks/{bank}/packages` | `{ title, parts }` | `{ id }` |
| `PUT /api/packages/{id}` | `{ title, parts }` | `{}` |
| `DELETE /api/packages/{id}` | | `{}` |
| `POST /api/banks/{bank}/packages/try` | `{ parts }` | `Tried`, không lưu gì |

```ts
type Part = {
  chapterId: string | null; // null: mọi chương
  level: number | null; // null: mọi mức độ
  type: "multiple_choice" | "true_false" | "numeric" | "fill_blank" | "matching" | "ordering" | "essay" | null; // null: mọi dạng, luôn null khi bốc nhóm
  draw: "all" | "random" | "split";
  groupSize: number | null; // null: câu đơn
  drawCount: number | null; // số câu hoặc số nhóm, null khi draw là "all"
  points: number; // điểm mỗi câu
};
// Tính theo ngân hàng lúc này, cùng điều kiện với lúc bốc thật.
type Drawable = {
  partUnits: number[]; // số câu hoặc nhóm phù hợp với từng phần
  questionCount: number; // số câu của một đề
  splitAttempts: number | null; // số lần làm không trùng câu, null khi không có phần "split"
  types: string[]; // các dạng câu gói có thể bốc
  hasMultipleAnswers: boolean; // có câu nhiều đáp án đúng
  problem: string; // lý do không bốc được đề, trống nếu bốc được
};
type Package = Drawable & { id: string; bankId: string; title: string; examCount: number; parts: Part[] };
type Tried = Drawable & {
  bankTypes: string[]; // các dạng câu có trong ngân hàng
  papers: [number[], number[]] | null; // mã câu của hai lần làm liên tiếp, null khi có problem
};
```

Gói thiếu câu vẫn lưu được, vì Lecturer có thể soạn gói trước rồi thêm câu sau. Bài dùng gói đó thì chưa mở được. Bài đã mở mà ngân hàng bớt câu thì vẫn sửa được các thiết lập khác.

## Bài kiểm tra

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams` | | `{ exams: ListedExam[] }`, mới nhất trước |
| `POST /api/manage/exams` | `ExamInput` | `{ id }` |
| `GET /api/manage/exams/{id}` | | `Settings & { points, code, attemptCount }` |
| `PUT /api/manage/exams/{id}` | `ExamInput` | `{}` |
| `DELETE /api/manage/exams/{id}` | | `{}`, xóa luôn mọi lượt làm |

```ts
type Settings = {
  mode: "exam" | "practice" | "arena"; // đổi thì cấp mã mới; đã có lượt làm thì lỗi 409 mode_fixed
  questionSeconds: number | null; // bắt buộc với "arena", chế độ khác phải là null
  live: boolean; // cả lớp thi cùng lúc, chỉ với "arena", xem live-api.md; đổi được khi nào thì như mode
  title: string;
  packageId: string;
  description: string; // Markdown
  rules: string; // Markdown
  infoFields: ("owner" | "opens_at" | "closes_at" | "max_attempts" | "time_limit" | "rules")[]; // đúng thứ tự này
  access: "private" | "restricted" | "public";
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  opensAt: string | null;
  closesAt: string | null;
  timeLimitMinutes: number | null;
  maxAttempts: number | null; // có thì phải tắt allowGuests hoặc bật requireJoinkey
  allowGuests: boolean;
  safekey: string | null;
  requireJoinkey: boolean;
  showScore: "after_submit" | "after_close"; // "after_close" cần có closesAt
  showAnswers: "after_submit" | "after_close" | "never"; // không sớm hơn showScore
  display: "full" | "paged" | "grouped" | "paper";
  questionsPerPage: number | null; // chỉ có khi display là "paged"
  scoring: "fair" | "free";
  multiplyByLevel: boolean; // chỉ với "fair"
  trueFalseScale: "even" | "thpt_2025";
  totalPoints: number | null; // null: cộng điểm các câu
  penalizeWrong: boolean;
  penaltyRate: number | null; // phần điểm của câu, null: 1 / số phương án
  emailScores: boolean; // gửi email khi điểm được công bố; bỏ trống hoặc null thì giữ nguyên, bài mới là true
};
type ExamInput = Settings & {
  points: { number: number; points: number }[]; // với "free": những câu có điểm khác điểm của gói
  newCode: boolean; // cấp mã bài mới, mã và link cũ hết tác dụng
};
type ListedExam = ExamSummary & { // như api.md
  id: string;
  access: Settings["access"];
  state: "not_open" | "open" | "closed";
  maxAttempts: number | null;
  attemptCount: number;
  newFeedback: number; // số góp ý chưa đọc
  ungraded: number; // số lượt làm còn câu tự luận chờ chấm
};
```

`PUT` thay toàn bộ thiết lập. Sai quy tắc nào ghi ở trên thì trả `400 invalid_request`.

Luyện tập và đấu trường phải có `display: "paged"`, `questionsPerPage: 1`, `showScore` và `showAnswers` là `"after_submit"`, `penalizeWrong: false`. Đấu trường còn phải có `maxAttempts: 1` và gói không có câu tự luận, nếu có thì trả `409 essay_in_arena`.

Nhân đôi một bài: gửi lại kết quả của `GET /api/manage/exams/{id}` tới `POST /api/manage/exams` với tên mới và `access: "private"`. Bản sao có mã riêng, dùng chung gói câu hỏi, và không có lượt làm, mã làm bài hay lời mời nào.

## Đề in

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/prints` | | `{ prints: { id, createdAt, questionCount, codes }[] }`, mới nhất trước |
| `POST /api/manage/exams/{id}/prints` | `{ versions, shuffleQuestions, shuffleOptions }`, 1 đến 24 mã đề | `{ id }`, `409 not_drawable` nếu gói thiếu câu |
| `GET /api/manage/prints/{id}` | | `PrintedPaper` trong `src/lib/print.ts`, có đáp án |
| `DELETE /api/manage/prints/{id}` | | `{}` |

Mỗi bộ bốc câu một lần theo gói, rồi trộn thành các mã đề có cùng câu hỏi. Câu chỉ đổi chỗ trong phần của nó trong gói, và nhóm câu luôn đi liền theo thứ tự. Mã đề là số thứ tự của bộ và hai chữ số: 101, 102, rồi 201. Xóa một bộ rồi thì số thứ tự của nó không dùng lại. Điểm mỗi câu đã quy về thang điểm của bài.

Bộ đề chép nguyên câu hỏi và đáp án lúc tạo, nên sửa câu trong ngân hàng không làm đáp án lệch với tờ đề đã phát. Tạo đề in không tính là một lượt làm, và phần bốc "chia ra" không trừ các câu đã in.

## Lượt làm

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/attempts?q=&offset=` | | `{ attempts: ListedAttempt[], total }`, mới bắt đầu trước, mỗi lần tối đa 100 lượt |
| `POST /api/manage/attempts/{id}/extra-time` | `{ minutes }`, 1 đến 1.440 | `{}`, cộng thêm vào số phút đã cho |
| `DELETE /api/manage/attempts/{id}` | | `{}` |

`q` tìm theo tên hoặc email. Mở danh sách thì các lượt đã hết giờ mà chưa nộp được nộp và chấm luôn.

```ts
type ListedAttempt = {
  id: string;
  learnerName: string;
  email: string | null; // null: khách
  retry: boolean; // luyện lại các câu sai của một lượt trước
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null; // Lecturer luôn thấy điểm, kể cả khi bài đang ẩn điểm; null khi đã nộp: chờ chấm tự luận
  maxScore: number;
  answered: number;
  questionCount: number;
  secondsLeft: number | null; // null: không giới hạn, hoặc đã nộp
  extraMinutes: number;
  deviceConflicts: number; // từ 2 trở lên: bị nộp vì mở trên thiết bị thứ hai
  resumeCode: string | null; // mã làm tiếp của khách, null khi đã nộp
};
```

`GET /api/manage/attempts/{id}/result` trả về bài làm của một lượt đã nộp, dạng `Result` như ở [api.md](api.md). Lecturer luôn thấy điểm và đáp án, kể cả khi người làm chưa thấy. Lượt chưa nộp thì trả `409 not_submitted`.

## Chấm tự luận

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/essays?graded=&offset=` | | `{ essays: ListedEssay[], total }`, mỗi lần tối đa 100 bài |
| `PUT /api/manage/attempts/{id}/essays/{position}` | `{ score, comment }` | `{ ungraded }`, số câu tự luận còn chờ chấm của lượt đó |

`graded=true` là các bài đã chấm, không có thì là các bài chờ chấm. Bài của cùng một câu đứng liền nhau, bài nộp trước đứng trước. Chỉ có bài đã nộp và có viết: câu bỏ trống tự được 0 điểm.

```ts
type ListedEssay = {
  id: string; // chỉ để phân biệt các dòng
  attemptId: string;
  position: number;
  learnerName: string;
  email: string | null; // null: khách
  submittedAt: string;
  number: number; // mã câu hỏi
  groupPrompt: string;
  prompt: string;
  explanation: string; // lời giải mẫu
  essay: string;
  points: number; // điểm tối đa
  score: number | null; // null: chờ chấm
  comment: string;
};
```

- `score` từ 0 đến `points`, sai thì trả `400 invalid_grade`. `comment` tối đa 2.000 ký tự.
- Chấm xong câu cuối cùng thì cả lượt có điểm. Sửa điểm sau đó thì điểm của lượt được tính lại ngay.
- Câu không phải tự luận hoặc bỏ trống thì trả `404 essay_not_found`.

## Thống kê

`GET /api/manage/exams/{id}/statistics` trả về `ExamStats`, tính trên các lượt đã nộp, không kể lượt luyện lại câu sai. Mọi tỉ lệ đi từ 0 đến 1, riêng điểm có thể âm nếu bài có trừ điểm.

```ts
type ExamStats = {
  attempts: number;
  ungraded: number; // số lượt còn chờ chấm, không tính vào các số về điểm
  average: number | null; // phần của điểm tối đa, null: chưa có lượt nào có điểm; ba số sau cũng vậy
  median: number | null;
  lowest: number | null;
  highest: number | null;
  averageSeconds: number | null;
  maxScore: number | null; // null: các lượt không cùng thang điểm
  histogram: number[]; // 10 số lượt: dưới 10%, từ 10% đến dưới 20%, ..., từ 90%
  questions: QuestionStat[]; // theo mã câu
};
type QuestionStat = {
  number: number;
  old: boolean; // đã có phiên bản mới hơn cùng mã, mỗi phiên bản được tính riêng
  type: string;
  prompt: string;
  chapter: string | null;
  level: number | null;
  count: number; // số lượt gặp câu này, kể cả bỏ trống
  right: number;
  partial: number;
  wrong: number;
  blank: number;
  credit: number; // phần làm đúng trung bình, không kể điểm trừ và tốc độ ở đấu trường
  correlation: number | null; // tương quan giữa câu này và điểm cả bài
  tally: { text: string; correct: boolean; count: number }[];
};
```

`tally` tùy dạng câu, dạng không đếm được thì là `[]`:

- Trắc nghiệm: số lượt chọn từng phương án, theo thứ tự trong ngân hàng.
- Đúng sai: số lượt trả lời đúng từng ý, `correct` là đáp án của ý đó.
- Trả lời ngắn: đáp án đứng đầu, rồi các đáp số khác hay được ghi, tối đa 6 dòng.

Dạng câu mới thì thêm vào `talliedTypes` và hàm `tally` trong `backend/statistics.go`, rồi vào `TALLY` trong `statistics.tsx`. File Excel do trình duyệt tạo từ danh sách lượt làm và thống kê này.

## Mã làm bài

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/joinkeys` | | `{ joinkeys: { code, usedAt, usedBy, sentTo }[] }`, mã chưa dùng trước |
| `POST /api/manage/exams/{id}/joinkeys` | `{ count }`, 1 đến 500 | `{}` |

`sentTo` là email người được mời đã giữ mã đó, `null` nếu mã do Lecturer tạo. `usedBy` là tên người làm, `null` khi mã chưa dùng hoặc lượt làm đã bị xóa.

## Người được mời

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/invitations` | | `{ invitations: Invitation[], leftToday }`, `leftToday` là số thư mời Lecturer còn gửi được trong 24 giờ |
| `POST /api/manage/exams/{id}/invitations` | `{ emails: string[] }` | `{ added }`, bỏ qua địa chỉ đã có |
| `POST /api/manage/invitations/{id}/resend` | | `{}`, thư đi lại trong lượt gửi tới, giữ mã làm bài cũ |
| `DELETE /api/manage/invitations/{id}` | | `{}`, xóa cả mã làm bài chưa dùng |

```ts
type Invitation = {
  id: string;
  email: string;
  status: "waiting" | "invited" | "reminded" | "submitted" | "declined";
  invitedAt: string | null;
  remindedAt: string | null;
};
```

Khi nào thư được gửi và các hạn mức nằm ở [email-design.md](email-design.md).

## Góp ý

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/manage/exams/{id}/feedback?offset=` | | `{ feedback: ListedFeedback[], total }`, chưa đọc trước rồi mới gửi trước, mỗi lần tối đa 100 góp ý |
| `PUT /api/manage/feedback/{id}` | `{ read }` | `{}`, sai `id` thì trả `404 feedback_not_found` |

```ts
type ListedFeedback = {
  id: string;
  learnerName: string;
  email: string | null; // null: khách
  startedAt: string; // giờ bắt đầu của lượt làm
  position: number | null; // số thứ tự câu trong đề của người làm, null: về cả bài
  number: number | null; // mã câu hỏi, hiện là #123
  message: string; // chữ thường, không phải Markdown
  createdAt: string;
  read: boolean;
};
```
