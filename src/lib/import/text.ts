// Đọc văn bản có thẻ theo docs/question-import.md. Bảng tính cũng được viết lại thành dạng này rồi mới đọc.
import { choiceMention, tableToMarkdown } from "../question-text";

export const LETTERS = [..."abcdefghij"];
export const KINDS = { tn: "Trắc nghiệm", ds: "Đúng sai", tln: "Trả lời ngắn" };
export type Kind = keyof typeof KINDS;

/** Lỗi hoặc điều nên xem lại. field là thẻ hoặc phần của câu, dùng để tìm ra ô trong bảng tính. */
export type Problem = { line: number; field: string; message: string };
export type Choice = { text: string; field: string; correct: boolean; line: number };
export type ParsedGroup = {
  text: string;
  chapter: string;
  level: number | null;
  line: number;
  errors: Problem[];
  questions: ParsedQuestion[];
};
export type ParsedQuestion = {
  kind: Kind;
  prompt: string;
  choices: Choice[];
  explanation: string;
  answer: string;
  /** Đáp án của câu trả lời ngắn, dấu chấm thập phân. */
  value: string | null;
  exact: boolean;
  decimals: number | null;
  fixed: boolean;
  chapter: string;
  level: number | null;
  group: ParsedGroup | null;
  line: number;
  errors: Problem[];
  warnings: Problem[];
};

/** Bỏ dấu, khoảng trắng và hoa thường để so tên thẻ, tên cột. */
export const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");

export const isImageFile = (name: string) => /\.(png|jpe?g|webp)$/i.test(name);

/** Khóa để tra ảnh, không bao giờ là đường dẫn trên đĩa. */
export function assetKey(path: string) {
  const key = path.trim().normalize("NFC").replace(/\\/g, "/").replace(/^(\.\/)+/, "").toLowerCase();
  return key.startsWith("assets/") ? key : `assets/${key}`;
}

const TAGS = ["chuong", "muc", "nhom", "het", "tn", "ds", "tln", "da", "td", "cx", "kt", "gt", "hinh", "bang", "ct", ...LETTERS];

function parseNumber(text: string) {
  const plain = text.trim().replace(/^[−–]/, "-");
  return /^[+-]?\d{1,20}([.,]\d{1,10})?$/.test(plain) ? plain.replace(",", ".").replace(/^\+/, "") : null;
}

/** Ô ngăn bằng tab hoặc |, trừ dấu | nằm trong công thức. */
function tableRows(lines: string[]) {
  const rows = lines.map((line) => {
    if (line.includes("\t")) return line.split("\t");
    const formulas: string[] = [];
    const cells = line.trim().replace(/\$[^$]*\$/g, (tex) => `\u0001${formulas.push(tex) - 1}\u0001`);
    return cells
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((cell) => cell.replace(/\u0001(\d+)\u0001/g, (_, n) => formulas[Number(n)]));
  });
  const width = Math.max(...rows.map((row) => row.length));
  return rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
}

/** owners cho biết mỗi dòng thuộc câu hay nhóm nào, để gỡ những câu đã nhập khỏi văn bản. */
export function parseText(source: string) {
  const questions: ParsedQuestion[] = [];
  const groups: ParsedGroup[] = [];
  const errors: Problem[] = [];
  const owners: (ParsedQuestion | ParsedGroup | null)[] = [];
  let chapter = "";
  let level: number | null = null;
  let group: ParsedGroup | null = null;
  let question: ParsedQuestion | null = null;
  // Nơi nhận các dòng nội dung tiếp theo.
  let target: { field: string; add: (text: string) => void } | null = null;
  let block: { tag: "bang" | "ct"; line: number; lines: string[] } | null = null;

  const join = (old: string, text: string) => (old ? `${old}\n${text}` : text);
  const fail = (line: number, field: string, message: string) => {
    (question ?? group ?? { errors }).errors.push({ line, field, message });
  };
  const endBlock = () => {
    if (!block) return;
    const { tag, line, lines } = block;
    block = null;
    if (!lines.length)
      return fail(line, target!.field, tag === "bang" ? "Thẻ @bang chưa có hàng nào ở ngay dòng dưới." : "Thẻ @ct chưa có công thức.");
    target!.add(tag === "bang" ? `\n${tableToMarkdown(tableRows(lines))}\n` : `\n$$\n${lines.join("\n")}\n$$\n`);
  };

  function readTag(raw: string, line: number) {
    const match = raw.trim().match(/^@([\p{L}\p{M}\d]*)(\*?)(?:\s+(.*))?$/u);
    const tag = match ? fold(match[1]) : "";
    const rest = match?.[3]?.trim().replace(/^\\@/, "@") ?? "";
    if (!TAGS.includes(tag))
      return fail(line, "type", `Không có thẻ ${raw.trim().split(/\s/)[0]}. Nếu đây là nội dung, gõ \\@ thay cho @.`);

    if (tag === "chuong") {
      if (group) return fail(line, "chapter", "Đặt @chuong trước @nhom, vì chương thuộc về cả nhóm.");
      question = target = null;
      if ([...rest].length > 200) return fail(line, "chapter", "Tên chương dài quá 200 ký tự.");
      chapter = rest;
      return;
    }
    if (tag === "muc") {
      question = target = null;
      const valid = /^[1-5]?$/.test(rest);
      level = valid && rest ? Number(rest) : null;
      if (!valid) fail(line, "level", "Mức độ là một số từ 1 đến 5.");
      return;
    }
    if (tag === "nhom") {
      const created: ParsedGroup = { text: rest, chapter, level, line, errors: [], questions: [] };
      groups.push(created);
      question = null;
      group = created;
      target = { field: "prompt", add: (text) => (created.text = join(created.text, text)) };
      return;
    }
    if (tag === "het") {
      if (!group) errors.push({ line, field: "group", message: "@het đứng một mình, phía trên không có @nhom." });
      owners[line - 1] = group;
      question = target = group = null;
      return;
    }
    if (tag === "tn" || tag === "ds" || tag === "tln") {
      const created: ParsedQuestion = {
        kind: tag,
        prompt: rest,
        choices: [],
        explanation: "",
        answer: "",
        value: null,
        exact: false,
        decimals: null,
        fixed: false,
        chapter: group ? group.chapter : chapter,
        level,
        group,
        line,
        errors: [],
        warnings: [],
      };
      questions.push(created);
      group?.questions.push(created);
      question = created;
      target = { field: "prompt", add: (text) => (created.prompt = join(created.prompt, text)) };
      return;
    }
    if (!target) return void errors.push({ line, field: "type", message: `Thẻ @${tag} phải nằm trong một câu hỏi.` });
    if (tag === "bang" || tag === "ct") {
      block = { tag, line, lines: rest ? [rest] : [] };
      return;
    }
    if (tag === "hinh") {
      const [path, alt = ""] = rest.split("|").map((part) => part.trim());
      if (!path) return fail(line, "image", "Thẻ @hinh cần tên file ảnh.");
      return target.add(`\n![${alt.replace(/[[\]]/g, "")}](${path.replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))})\n`);
    }

    const q = question;
    if (!q) return fail(line, "type", `Thẻ @${tag} phải nằm trong một câu hỏi.`);
    if (tag === "gt") {
      target = { field: "explanation", add: (text) => (q.explanation = join(q.explanation, text)) };
      if (rest) target.add(rest);
      return;
    }
    if (tag === "kt") {
      q.fixed = true;
      return;
    }
    if (LETTERS.includes(tag)) {
      if (q.kind === "tln") return fail(line, "answer", "Câu trả lời ngắn không có phương án. Dùng @da để ghi đáp án.");
      const expected = LETTERS[q.choices.length];
      if (tag !== expected)
        fail(line, tag, expected ? `Đang chờ @${expected} nhưng gặp @${tag}.` : "Mỗi câu có tối đa 10 phương án hoặc ý.");
      const choice: Choice = { text: rest, field: tag, correct: !!match![2], line };
      q.choices.push(choice);
      target = { field: tag, add: (text) => (choice.text = join(choice.text, text)) };
      return;
    }
    if (q.kind !== "tln")
      return fail(line, "answer", `Thẻ @${tag} chỉ dùng cho câu trả lời ngắn (@tln). Đánh dấu * sau chữ cái, ví dụ @b*.`);
    if (tag === "da") {
      q.answer = rest;
      return;
    }
    q.exact = tag === "cx";
    if (rest ? !/^[0-6]$/.test(rest) : q.exact) return fail(line, "decimals", "Số chữ số sau dấu phẩy là một số từ 0 đến 6.");
    q.decimals = rest ? Number(rest) : null;
  }

  source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((raw, i) => {
      const line = i + 1;
      if (/^\s*@/.test(raw)) {
        endBlock();
        readTag(raw, line);
      } else if (block) {
        if (raw.trim()) block.lines.push(raw);
        else endBlock();
      } else if (target) target.add(raw.replace(/^(\s*)\\@/, "$1@"));
      else if (raw.trim())
        errors.push({ line, field: "type", message: "Dòng này chưa thuộc câu nào. Thêm @tn, @ds hoặc @tln ở phía trên." });
      // Dòng ngay sau @chuong, @muc không có target nên không thuộc câu nào.
      owners[i] ??= target ? (question ?? group) : null;
    });
  endBlock();
  questions.forEach(check);
  for (const g of groups) {
    if (!g.text.trim()) g.errors.push({ line: g.line, field: "prompt", message: "Nhóm chưa có phần dùng chung." });
    if (!g.questions.length) g.errors.push({ line: g.line, field: "group", message: "Nhóm chưa có câu nào." });
  }
  return { questions, groups, errors, owners };
}

function check(q: ParsedQuestion) {
  const fail = (field: string, message: string, line = q.line) => q.errors.push({ line, field, message });
  const warn = (field: string, message: string) => q.warnings.push({ line: q.line, field, message });
  if (!q.prompt.trim()) fail("prompt", "Chưa có đề bài.");
  if (q.kind === "tln") {
    q.value = parseNumber(q.answer);
    if (!q.answer) fail("answer", "Chưa có đáp án.");
    else if (q.value === null)
      fail("answer", `"${q.answer}" không phải một số. Không dùng phân số, đơn vị hay dấu ngăn hàng nghìn.`);
    return;
  }
  const { choices } = q;
  const right = choices.filter((c) => c.correct).length;
  const name = q.kind === "tn" ? "Phương án" : "Ý";
  for (const c of choices) if (!c.text.trim()) fail(c.field, `${name} ${c.field.toUpperCase()} còn trống.`, c.line);
  if (q.kind === "tn") {
    if (choices.length < 2) fail("a", "Cần ít nhất 2 phương án.");
    if (choices.length && !right) fail("answer", "Chưa có đáp án đúng.");
    const mention = !q.fixed && [...choices.map((c) => c.text), q.explanation].map(choiceMention).find(Boolean);
    if (mention) warn("fixed", `Nhắc đến "${mention}" sẽ sai khi bài kiểm tra trộn đáp án. Nên chọn không trộn cho câu này.`);
  } else if (!choices.length) fail("a", "Cần ít nhất 1 ý.");
  else {
    if (!right) warn("answer", "Mọi ý đều là Sai. Kiểm tra lại nếu bạn quên đánh dấu ý đúng.");
    if (choices.length !== 4) warn("a", `Câu có ${choices.length} ý. Thang điểm THPT 2025 cần đúng 4 ý.`);
  }
}

/** Gỡ các câu và nhóm bắt đầu ở những dòng đã cho, giữ các dòng @chuong và @muc vì chúng áp dụng cho câu phía dưới. */
export function withoutImported(source: string, imported: ReadonlySet<number>) {
  const { owners } = parseText(source);
  return source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((_, i) => !owners[i] || !imported.has(owners[i].line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
