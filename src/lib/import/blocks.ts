// Gom câu đọc được thành các khối để xem trước và gửi đi: mỗi khối là một câu đơn hoặc một nhóm.
import { textMathError } from "../math";
import { cellName, type Sheet, type SheetItem } from "./sheet";
import { assetKey, parseText, type ParsedGroup, type ParsedQuestion, type Problem } from "./text";

/** Ảnh đã thu nhỏ. Không có jpeg là không đọc được. */
export type Picture = { before: number; jpeg?: Blob; url?: string };
export type Pictures = ReadonlyMap<string, Picture>;

/** where là ô trong bảng tính, line là dòng trong văn bản. */
export type Message = { text: string; where?: string; line?: number };
export type Card = {
  question: ParsedQuestion | null;
  item?: SheetItem;
  errors: Message[];
  warnings: Message[];
};
export type Block = { group: ParsedGroup | null; item?: SheetItem; errors: Message[]; cards: Card[] };

const IMAGE = /!\[([^\]]*)\]\(([^)]*)\)/g;
export const replaceImages = (text: string, replace: (key: string, alt: string) => string) =>
  text.replace(IMAGE, (_, alt: string, path: string) => replace(assetKey(path), alt));

function contentErrors(text: string, pictures: Pictures) {
  const errors = [textMathError(text)].filter(Boolean);
  for (const [, , path] of text.matchAll(IMAGE)) {
    const key = assetKey(path);
    if (/^([a-z][a-z\d+.-]*:|\/)/i.test(path))
      errors.push("Không dùng được ảnh từ trang khác. Tải ảnh về rồi đặt vào assets.");
    else if (!pictures.has(key)) errors.push(`Không tìm thấy ảnh ${key}.`);
    else if (!pictures.get(key)!.jpeg) errors.push(`Không mở được ảnh ${key}. Lưu lại thành PNG hoặc JPEG.`);
  }
  return errors;
}

function questionErrors(q: ParsedQuestion, pictures: Pictures): Problem[] {
  const parts = [
    { field: "prompt", text: q.prompt, line: q.line },
    ...q.choices,
    { field: "explanation", text: q.explanation, line: q.line },
  ];
  return [
    ...q.errors,
    ...parts.flatMap(({ field, text, line }) =>
      contentErrors(text, pictures).map((message) => ({ line, field, message })),
    ),
  ];
}
const groupErrors = (g: ParsedGroup, pictures: Pictures): Problem[] => [
  ...g.errors,
  ...contentErrors(g.text, pictures).map((message) => ({ line: g.line, field: "prompt", message })),
];

export function textBlocks(source: string, pictures: Pictures): { blocks: Block[]; errors: Message[] } {
  const { questions, groups, errors } = parseText(source);
  const show = (list: Problem[]): Message[] => list.map(({ message, line }) => ({ text: message, line }));
  const card = (question: ParsedQuestion): Card => ({
    question,
    errors: show(questionErrors(question, pictures)),
    warnings: show(question.warnings),
  });
  const blocks = [
    ...questions.filter((q) => !q.group).map((q): Block => ({ group: null, errors: [], cards: [card(q)] })),
    ...groups.map((g): Block => ({ group: g, errors: show(groupErrors(g, pictures)), cards: g.questions.map(card) })),
  ];
  const line = (b: Block) => (b.group ?? b.cards[0].question!).line;
  return { blocks: blocks.sort((a, b) => line(a) - line(b)), errors: show(errors) };
}

export function sheetBlocks(sheet: Sheet, pictures: Pictures): Block[] {
  // Lỗi riêng của bảng tính nói rõ hơn, nên thay cho lỗi của bộ đọc văn bản ở cùng ô.
  const show = (item: SheetItem, problems: Problem[]): Message[] => {
    const at = (column: string) => cellName(sheet, item.row, column);
    const own = item.errors.map(({ column, message }) => ({ where: at(column), text: message }));
    const others = problems.map(({ field, message }) => {
      const inPictures = field === "prompt" && item.pictures.some((key) => message.includes(key));
      return { where: at(inPictures ? "image" : field), text: message };
    });
    return [...own, ...others.filter(({ where }) => !own.some((o) => o.where === where))];
  };
  const wrong = (message: string): Problem => ({ line: 1, field: "type", message });

  const groups = new Map<number, Block>();
  for (const item of sheet.items.filter((it) => it.isGroup)) {
    const { groups: found, questions, errors } = parseText(item.text);
    const problems = found[0] ? groupErrors(found[0], pictures).filter((e) => e.field !== "group") : [];
    if (found.length !== 1 || questions.length) problems.push(wrong("Ô này phải chứa đúng một @nhom và không chứa câu hỏi."));
    groups.set(item.row, { group: found[0] ?? null, item, errors: show(item, [...errors, ...problems]), cards: [] });
  }

  const blocks = [...groups.values()];
  for (const item of sheet.items.filter((it) => !it.isGroup)) {
    const { groups: found, questions, errors } = parseText(item.text);
    const question = questions[0] ?? null;
    const problems = question ? questionErrors(question, pictures) : [];
    if (questions.length !== 1 || found.length) problems.push(wrong("Ô này phải chứa đúng một câu hỏi."));
    const warnings = [
      ...item.warnings.map(({ column, message }) => ({ field: column, message })),
      ...(question?.warnings ?? []),
    ].map(({ field, message }) => ({ where: cellName(sheet, item.row, field), text: message }));
    const card: Card = { question, item, errors: show(item, [...errors, ...problems]), warnings };
    const group = item.groupRow && groups.get(item.groupRow);
    if (group) group.cards.push(card);
    else blocks.push({ group: null, errors: [], cards: [card] });
  }
  for (const block of groups.values())
    if (!block.cards.length)
      block.errors.push({ where: cellName(sheet, block.item!.row, "group"), text: "Nhóm chưa có câu nào." });
  const row = (b: Block) => (b.item ?? b.cards[0].item!).row;
  return blocks.sort((a, b) => row(a) - row(b));
}

export const isBad = (block: Block) => block.errors.length > 0 || block.cards.some((card) => card.errors.length > 0);

/** newChoiceId chỉ cần ngẫu nhiên khi ghi thật, để thứ tự gốc của phương án không lộ ra. */
export function requestQuestion(q: ParsedQuestion, newChoiceId: (index: number) => string) {
  const choices = q.choices.map((c, i) => ({ id: newChoiceId(i), text: c.text.trim(), correct: c.correct }));
  const list = choices.map(({ id, text }) => ({ id, text }));
  const right = choices.filter((c) => c.correct).map((c) => c.id);
  const body = {
    tn: {
      type: "multiple_choice",
      content: { options: list, multiple: right.length > 1, fixedOrder: q.fixed },
      answer: { correct: right },
    },
    ds: {
      type: "true_false",
      content: { statements: list, fixedOrder: q.fixed },
      answer: { statements: Object.fromEntries(choices.map((c) => [c.id, c.correct])) },
    },
    tln: { type: "numeric", content: { exact: q.exact, decimals: q.decimals }, answer: { value: q.value } },
  }[q.kind];
  return { ...body, prompt: q.prompt.trim(), explanation: q.explanation.trim(), level: q.level };
}

/** Khối chỉ gồm những câu trong cards. */
export function requestBlock({ group }: Block, cards: Card[], newChoiceId: (index: number) => string) {
  return {
    chapter: (group ?? cards[0].question!).chapter,
    level: group?.level ?? null,
    group: group && group.text.trim(),
    questions: cards.map((card) => requestQuestion(card.question!, newChoiceId)),
  };
}
