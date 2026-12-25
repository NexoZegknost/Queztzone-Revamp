# API ngân hàng câu hỏi

Dùng cho trang ngân hàng và trang soạn câu hỏi. Quy ước chung và dạng lỗi như [api.md](api.md). Mọi đường dẫn đều cần phiên của một Lecturer (`401 not_signed_in`, `403 lecturer_only`), và ngân hàng hay câu hỏi của người khác thì trả `404` như không tồn tại.

| HTTP | `error` | Khi nào |
|---|---|---|
| 400 | `invalid_title` | tên trống hoặc dài quá 200 ký tự |
| 400 | `incomplete_question` | đưa vào sử dụng một câu chưa đủ đề bài, phương án hoặc đáp án, hoặc nhóm chưa có phần dùng chung |
| 400 | `invalid_image` | ảnh không phải JPEG, quá 2 MB hoặc quá 1600 px mỗi chiều |
| 409 | `too_many_images` | tổng ảnh của Lecturer vượt 200 MB |
| 400 | `invalid_audio` | file nghe không phải MP3 hay M4A, hoặc quá 4 MB |
| 409 | `too_much_audio` | tổng file nghe của Lecturer vượt 100 MB |
| 400 | `too_many_questions` | nhập quá 500 câu hoặc quá 4 MB một lượt |
| 404 | `person_not_found` | chia sẻ với một tên đăng nhập hoặc email không phải của Lecturer nào |
| 400 | `own_bank` | chia sẻ với chính mình |
| 429 | `slow_down` | tìm quá 50 người để chia sẻ trong 24 giờ |
| 404 | `bank_not_found`, `question_not_found` | không có, hoặc của Lecturer khác |
| 409 | `chapter_used` | xóa chương đang được dùng trong gói câu hỏi |

## Ngân hàng và chương

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/banks` | | `{ banks: Bank[], shared: (Bank & { owner: string })[] }`, `shared` là của người khác |
| `POST /api/banks` | `{ title }` | `{ id }` |
| `PUT /api/banks/{bank}` | `{ title, chapters: { id?, title }[], removed: string[] }` | `{}` |
| `POST /api/banks/{bank}/chapters` | `{ title }` | `Chapter`, là chương cũ nếu trùng tên |

```ts
type Chapter = { id: string; title: string };
type Bank = { id: string; title: string; questionCount: number; chapters: Chapter[] }; // không đếm câu đã lưu trữ
```

`PUT` xếp chương theo thứ tự gửi lên, chương không có `id` là chương mới. Chỉ những chương có trong `removed` mới bị xóa, và các câu của chương đó thành chưa xếp chương.

## Chia sẻ ngân hàng

Chủ ngân hàng cho từng Lecturer khác xem ngân hàng. Người được chia sẻ chỉ dùng được `GET /api/banks/{bank}/questions`, `GET /api/questions/{number}` (kể cả đáp án và lời giải, với `shared: true`) và chép câu. Mọi đường dẫn khác, kể cả tạo gói câu hỏi, vẫn trả `404`. Câu đã lưu trữ không hiện với họ.

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/banks/{bank}/shares` | | `{ people: { id, name, account }[] }`, `account` là tên đăng nhập, hoặc email nếu không có |
| `POST /api/banks/{bank}/shares` | `{ account }`, tên đăng nhập hoặc email đã xác nhận | `{}` |
| `DELETE /api/banks/{bank}/shares/{id}` | | `{}`, người được chia sẻ tự bỏ bằng `id` là `me` |
| `POST /api/banks/{bank}/copy` | `{ from, numbers }`, `{bank}` là ngân hàng của mình | `{ copied, skipped }` |

Chép một câu trong nhóm là chép cả nhóm. Chương được tìm theo tên, chưa có thì tạo. Câu có cùng đề và phương án với câu đã có thì bỏ qua (nhóm chỉ bị bỏ qua khi mọi câu đều đã có). Mỗi lần chép tối đa 500 câu. Bản sao có mã mới và không phụ thuộc bản gốc: sửa bản gốc hay ngừng chia sẻ không ảnh hưởng tới nó. Nhờ vậy bài kiểm tra chỉ dùng câu của chính Lecturer đó.

## Danh sách câu hỏi

### `GET /api/banks/{bank}/questions`

| Tham số | Giá trị |
|---|---|
| `q` | mã (`123`, `#123`) hoặc một đoạn trong đề bài, phần dùng chung |
| `chapter` | `id` của chương, `none` là chưa xếp chương |
| `level` | `1` đến `5`, `none` là chưa có mức độ |
| `type` | `multiple_choice`, `true_false`, `numeric`, `fill_blank`, `matching`, `ordering`, `essay` |
| `status` | `draft`, `active`, `archived`; bỏ trống là mọi câu chưa lưu trữ |
| `offset` | bỏ qua bao nhiêu câu, mỗi lần trả tối đa 100 câu |

```ts
type Status = "draft" | "active" | "archived";
type Response = {
  questions: {
    number: number;
    type: "multiple_choice" | "true_false" | "numeric" | "fill_blank" | "matching" | "ordering" | "essay";
    prompt: string;
    status: Status;
    level: number | null;
    chapterId: string | null; // câu trong nhóm: chương của nhóm
    groupId: string | null; // các câu cùng nhóm đứng liền nhau
  }[];
  groups: { id: string; prompt: string }[];
  total: number; // số câu khớp bộ lọc
};
```

### `PATCH /api/banks/{bank}/questions`

Chuyển chương, đặt mức độ, lưu trữ hoặc khôi phục nhiều câu một lượt, tối đa 1.000 câu. Trả `{}`. Mỗi câu gửi đủ cả ba giá trị, nên hoàn tác là gửi lại giá trị cũ. Có một câu lỗi thì không câu nào đổi.

```ts
type Request = {
  questions: { number: number; chapterId: string | null; level: number | null; status: Status }[];
};
```

`chapterId` của câu trong nhóm là chương của cả nhóm.

## Một câu hỏi

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `POST /api/banks/{bank}/questions` | `Question` | `Saved` |
| `GET /api/questions/{number}` | | `SavedQuestion` |
| `PUT /api/questions/{number}` | `Question` | `Saved` |
| `DELETE /api/questions/{number}` | | `{ archived: boolean }` |

```ts
type Question = {
  prompt: string;
  explanation: string;
  status: "draft" | "active"; // draft: được thiếu nội dung và đáp án
  level: number | null;
  chapterId: string | null; // bỏ qua nếu câu thuộc nhóm
  group: null | { id: string | null; prompt: string; chapterId: string | null; level: number | null };
} & (
  | {
      type: "multiple_choice";
      content: { options: Option[]; multiple: boolean; fixedOrder: boolean }; // 2 đến 10 phương án
      answer: { correct: string[] }; // id của phương án
    }
  | {
      type: "true_false";
      content: { statements: Option[]; fixedOrder: boolean }; // 1 đến 10 ý
      answer: { statements: Record<string, boolean> }; // id của ý → đúng hay sai; active thì phải đủ mọi ý
    }
  | {
      type: "numeric";
      content: { exact: boolean; decimals: number | null }; // 0 đến 6, bắt buộc khi exact
      answer: { value: string }; // nhận dấu phẩy, trả về dấu chấm; "" khi chưa có đáp án
    }
  | {
      type: "fill_blank"; // prompt chứa [[1]] đến [[10]]
      content: { blanks: string[]; caseSensitive: boolean }; // blanks do server lấy từ prompt
      answer: { blanks: Record<string, string[]> }; // mỗi chỗ tối đa 20 cách viết, mỗi cách 100 ký tự
    }
  | {
      type: "matching"; // mỗi bên 2 đến 10 vế, right có thể nhiều hơn left
      content: { left: Option[]; right: Option[] };
      answer: { pairs: Record<string, string> }; // id vế trái → id vế phải
    }
  | {
      type: "ordering"; // 2 đến 10 mục
      content: { items: Option[] };
      answer: { order: string[] }; // id các mục theo thứ tự đúng
    }
  | { type: "essay"; content: {}; answer: {} } // lời giải mẫu nằm ở explanation
);
type Option = { id: string; text: string }; // server xếp lại right và items theo id, để thứ tự không lộ đáp án
type SavedQuestion = Question & {
  number: number;
  bankId: string;
  used: boolean; // đã có người làm
  siblings: { number: number; status: Status }[]; // các câu trong nhóm
  previous: number | null; // theo thứ tự của danh sách, không tính câu đã lưu trữ
  next: number | null;
  position: number | null; // null nếu câu đã lưu trữ
  total: number;
  shared: boolean; // của Lecturer khác, chỉ xem
};
type Saved = {
  number: number;
  groupId: string | null; // đổi khi phần dùng chung có bản mới
  newVersion: boolean; // câu đã có người làm nên đề mới là một phiên bản mới
  regraded: number; // số bài đã nộp vừa được chấm lại
};
```

- **Nhóm:** khi tạo, `group.id` là `null` thì tạo nhóm mới, có `id` thì thêm câu vào nhóm đó. Lưu câu là lưu luôn phần dùng chung, chương và mức độ của nhóm. Chưa chuyển được câu có sẵn vào hay ra khỏi nhóm.
- **Câu đã có người làm:** đổi loại câu, đề bài hay `content` thì tạo phiên bản mới cùng mã. Chỉ đổi đáp án thì chấm lại các bài đã nộp có phiên bản đang dùng. Đổi cả hai cùng lúc thì chỉ tạo phiên bản mới, bài cũ giữ nguyên điểm.
- **Xóa:** câu chưa ai làm thì xóa hẳn, nhóm hết câu thì mất theo. Câu đã có người làm thì chuyển sang lưu trữ.
- `id` của phương án và của ý do giao diện tạo, phải ngẫu nhiên và không trùng nhau trong câu.

Thêm loại câu mới trên server: thêm trường vào `questionContent`, `answerKey`, `answer` và một nhánh vào hàm chấm trong `backend/scoring.go`, rồi một nhánh vào `check` và `complete` trong `backend/questions.go`.

## Nhập nhiều câu

`POST /api/banks/{bank}/import`, tối đa 500 câu và 4 MB. File được đọc trong trình duyệt, server chỉ nhận câu hỏi. Thiết kế: [question-import.md](question-import.md).

```ts
type Request = {
  dryRun: boolean;
  status: "draft" | "active";
  blocks: {
    chapter: string; // tên chương, "" là chưa xếp chương. Chưa có thì được tạo
    level: number | null; // mức độ của nhóm, bỏ qua nếu là câu đơn
    group: string | null; // phần dùng chung, null là câu đơn và khi đó questions có đúng một câu
    questions: (Pick<Question, "type" | "prompt" | "content" | "answer" | "explanation" | "level"> & {
      allowDuplicate: boolean;
    })[];
  }[];
};
type Response = {
  questions: { error: string | null; duplicate: number | null }[]; // theo thứ tự gửi lên
  newChapters: string[];
  imported: boolean;
};
```

- `duplicate` là mã câu trong ngân hàng có cùng phần dùng chung, đề bài và phương án (không so ảnh và đáp án), hoặc `0` nếu trùng một câu phía trên trong cùng lần gửi.
- Ghi hết trong một transaction hoặc không ghi gì. `imported` là `false` khi `dryRun`, khi có câu lỗi, hoặc khi có câu trùng mà không có `allowDuplicate`. Nhờ vậy gửi lại vì mất mạng không tạo câu hai lần.
- Khi ghi thật, ảnh trong nội dung phải là `/images/<id>` do chính người gửi tải lên. `dryRun` bỏ qua phần này vì ảnh chưa tải.

## Ảnh

`POST /api/images`: nội dung request là chính file JPEG, trả `{ path: "/images/<id>" }` để chèn vào Markdown. Trình duyệt thu nhỏ và đổi sang JPEG trước khi gửi.

## File nghe

`POST /api/audio`: nội dung request là chính file MP3 hoặc M4A, trả `{ path: "/audio/<id>.mp3" }` để chèn vào Markdown như ảnh. Server nhận dạng file bằng các byte đầu, không tin tên file.

## Gợi ý bằng AI

Lecturer xem và sửa gợi ý trong trang soạn câu hỏi. Server không lưu gợi ý nào.

| Đường dẫn | Gửi | Trả về |
|---|---|---|
| `GET /api/ai` | | `{ enabled: boolean }`, `false` thì ẩn các nút AI |
| `POST /api/ai/explanation` | `Question` | `{ explanation: string }` |
| `POST /api/ai/similar` | `Question` | `{ questions: Suggestion[] }`, 1 đến 3 câu |

```ts
type Suggestion = Pick<Question, "prompt" | "content" | "answer" | "explanation">;
```

`id` của phương án trong gợi ý chỉ khác nhau trong một câu, nên giao diện phải thay bằng `id` ngẫu nhiên trước khi lưu.

| HTTP | `error` | Khi nào |
|---|---|---|
| 400 | `incomplete_question` | câu chưa đủ đề bài, phương án hoặc đáp án |
| 400 | `ai_too_long` | câu dài quá 20.000 ký tự |
| 429 | `ai_limit` | quá 50 lần trong 24 giờ với một Lecturer, hoặc 500 lần với cả trang |
| 502 | `ai_failed` | máy chủ AI lỗi, quá 60 giây hoặc trả lời không dùng được |
| 503 | `ai_off` | chưa đặt đủ `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` |

- Chỉ nội dung câu hỏi được gửi cho AI: phần dùng chung, đề bài, phương án và đáp án. Không gửi tên, email hay bài làm.
- AI không xem được ảnh trong câu hỏi.
- Loại câu mới cần thêm vào `describe` và `parseSuggestions` trong `backend/ai.go`.
