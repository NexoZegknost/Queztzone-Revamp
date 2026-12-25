import { assetKey, fold, isImageFile, LETTERS, type Kind } from "./text";

const COLUMNS: Record<string, string> = {
  loai: "Loại",
  chuong: "Chương",
  mucdo: "Mức độ",
  nhom: "Nhóm",
  debai: "Đề bài",
  hinhanh: "Hình ảnh",
  ...Object.fromEntries(LETTERS.map((c) => [c, c.toUpperCase()])),
  dapan: "Đáp án",
  cachcham: "Cách chấm",
  sochuso: "Số chữ số",
  giaithich: "Giải thích",
  khongtron: "Không trộn",
};
/** Cột ứng với field trong lỗi của bộ đọc văn bản. */
const FIELD_COLUMN: Record<string, string> = {
  type: "loai",
  chapter: "chuong",
  level: "mucdo",
  group: "nhom",
  prompt: "debai",
  image: "hinhanh",
  answer: "dapan",
  decimals: "sochuso",
  explanation: "giaithich",
  fixed: "khongtron",
};
const KIND_NAMES: Record<string, Kind | "nhom"> = {
  tn: "tn",
  tracnghiem: "tn",
  ds: "ds",
  dungsai: "ds",
  tln: "tln",
  traloingan: "tln",
  nhom: "nhom",
};

export type Cell = string | number | boolean | Date | null | undefined;
type CellProblem = { column: string; message: string };
export type SheetItem = {
  row: number;
  isGroup: boolean;
  /** Tên nhóm, chỉ để nối các dòng. */
  label: string;
  chapter: string;
  text: string;
  /** Khóa các ảnh ghi ở cột Hình ảnh. */
  pictures: string[];
  errors: CellProblem[];
  warnings: CellProblem[];
  /** Dòng nhóm chứa câu này. */
  groupRow?: number;
  /** Đã sửa trên trang, khác với file. */
  edited?: boolean;
};
export type Sheet = { items: SheetItem[]; notes: string[]; columns: Record<string, number> };

const columnName = (i: number): string => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Ví dụ "Ô K4, cột Đáp án". */
export function cellName({ columns }: Sheet, row: number, field: string) {
  const column = FIELD_COLUMN[field] ?? field;
  return column in columns ? `Ô ${columnName(columns[column])}${row}, cột ${COLUMNS[column]}` : `Dòng ${row}`;
}

function cellText(value: Cell) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(Number(value.toPrecision(15)));
  if (typeof value === "boolean") return value ? "Đúng" : "Sai";
  return String(value).replace(/\r\n?/g, "\n").trim();
}

const escapeTags = (text: string) => text.replace(/^(\s*)@/gm, "$1\\@");
/** Ô chỉ có đường dẫn ảnh thì thành ảnh. */
const content = (text: string) =>
  isImageFile(text) && /^(\.[\\/])?assets[\\/][^\n]+$/i.test(text) ? `![](${text})` : escapeTags(text);
const oneLine = (text: string) => text.replace(/\n/g, " ");

/** Viết lại mỗi dòng của bảng tính thành văn bản có thẻ. Ném lỗi khi cả bảng không dùng được. */
export function parseSheet(rows: Cell[][]): Sheet {
  const head = rows.findIndex((row) => row.some((cell) => cellText(cell)));
  if (head < 0) throw new Error("Bảng tính không có dữ liệu.");
  const columns: Record<string, number> = {};
  const notes: string[] = [];
  rows[head].forEach((cell, i) => {
    const name = cellText(cell);
    const key = fold(name);
    if (!name) return;
    if (!Object.hasOwn(COLUMNS, key)) notes.push(`Bỏ qua cột ${columnName(i)} "${name}" vì không có trong mẫu.`);
    else if (key in columns)
      throw new Error(`Có hai cột "${COLUMNS[key]}": ${columnName(columns[key])} và ${columnName(i)}.`);
    else columns[key] = i;
  });
  const missing = ["loai", "debai", "dapan"].filter((key) => !(key in columns)).map((key) => `"${COLUMNS[key]}"`);
  if (missing.length)
    throw new Error(
      `Dòng ${head + 1} thiếu cột ${missing.join(", ")}. Dòng đầu tiên phải là tên các cột như trong file mẫu.`,
    );

  const items = rows.flatMap((row, i) =>
    i > head && row.some((cell) => cellText(cell)) ? [readRow(row, i + 1, columns)] : [],
  );
  if (!items.length) throw new Error("Bảng tính chỉ có dòng tên cột, chưa có câu hỏi nào.");

  const groups = new Map<string, SheetItem>();
  for (const item of items.filter((it) => it.isGroup)) {
    const same = groups.get(fold(item.label));
    if (!item.label)
      item.errors.push({ column: "nhom", message: "Dòng nhóm cần tên nhóm, để các câu bên dưới ghi lại đúng tên đó." });
    else if (same) item.errors.push({ column: "nhom", message: `Nhóm "${item.label}" đã có ở dòng ${same.row}.` });
    else groups.set(fold(item.label), item);
  }
  for (const item of items.filter((it) => !it.isGroup && it.label)) {
    const group = groups.get(fold(item.label));
    item.groupRow = group?.row;
    if (!group) item.errors.push({ column: "nhom", message: `Không có dòng nhóm nào tên "${item.label}".` });
    else if (item.chapter && fold(item.chapter) !== fold(group.chapter))
      item.warnings.push({
        column: "chuong",
        message: `Câu trong nhóm theo chương của nhóm, nên "${item.chapter}" không được dùng.`,
      });
  }
  return { items, notes, columns };
}

function readRow(row: Cell[], number: number, columns: Record<string, number>): SheetItem {
  const get = (column: string) => (column in columns ? cellText(row[columns[column]]) : "");
  const errors: CellProblem[] = [];
  const fail = (column: string, message: string) => errors.push({ column, message });
  for (const column in columns) {
    const cell = row[columns[column]];
    if (cell instanceof Date) fail(column, "Excel đã đổi ô này thành ngày tháng. Định dạng ô là Text rồi gõ lại.");
    else if (/^#(NAME\?|VALUE!|REF!|DIV\/0!|N\/A|NUM!|NULL!|SPILL!)$/.test(cellText(cell)))
      fail(column, `Ô này là công thức Excel bị lỗi (${cell}). Định dạng ô là Text rồi gõ lại.`);
  }
  const kindText = get("loai");
  const kind = Object.hasOwn(KIND_NAMES, fold(kindText)) ? KIND_NAMES[fold(kindText)] : undefined;
  if (!kind) fail("loai", kindText ? `Không có loại "${kindText}". Dùng TN, ĐS, TLN hoặc Nhóm.` : "Chưa ghi loại câu.");

  const pictures = get("hinhanh").split(/[;\n]/).map((path) => path.trim()).filter(Boolean);
  const prompt = content(get("debai")) + pictures.map((path) => `\n@hinh ${path}`).join("");
  const tag = (name: string, column: string) => (get(column) ? `@${name} ${oneLine(get(column))}\n` : "");
  const label = get("nhom");
  const item = { row: number, label, chapter: get("chuong"), pictures: pictures.map(assetKey), errors, warnings: [] };
  const above = tag("chuong", "chuong") + tag("muc", "mucdo");
  if (kind === "nhom") return { ...item, isGroup: true, text: `${above}@nhom ${prompt}` };

  const lines = [`${label ? tag("muc", "mucdo") : above}@${kind ?? "tn"} ${prompt}`];
  const answer = get("dapan");
  const count = LETTERS.findLastIndex((c) => get(c)) + 1;
  if (kind === "tln") {
    if (count) fail(LETTERS[count - 1], "Câu trả lời ngắn không dùng cột A đến J.");
    const mode = fold(get("cachcham"));
    const digits = oneLine(get("sochuso"));
    if (mode && mode !== "tudo" && mode !== "chinhxac")
      fail("cachcham", `Cách chấm "${get("cachcham")}" không có. Dùng "Tự do" hoặc "Chính xác".`);
    if (answer) lines.push(`@da ${oneLine(answer)}`);
    if (mode === "chinhxac" || digits) lines.push(`@${mode === "chinhxac" ? "cx" : "td"} ${digits}`);
  } else {
    const key = fold(answer);
    let right: boolean[];
    if (kind === "ds") {
      // "ĐSSĐ", "Đ, S, S, Đ" hay "Đúng, Sai, Sai, Đúng".
      const marks = key.replace(/dung/g, "d").replace(/sai/g, "s");
      right = [...marks].map((c) => c === "d");
      if (!answer) fail("dapan", "Chưa có đáp án.");
      else if (!/^[ds]+$/.test(marks) || marks.length !== count)
        fail("dapan", `Đáp án "${answer}" cần đúng ${count} chữ Đ hoặc S, mỗi ý một chữ.`);
    } else {
      right = LETTERS.map((c) => key.includes(c));
      if (answer && (!/^[a-j]+$/.test(key) || right.lastIndexOf(true) >= count))
        fail("dapan", `Đáp án "${answer}" không khớp với các phương án đã ghi.`);
    }
    LETTERS.slice(0, count).forEach((c, i) => lines.push(`@${c}${right[i] ? "*" : ""} ${content(get(c))}`));
    if (get("khongtron") && !["khong", "0", "sai"].includes(fold(get("khongtron")))) lines.push("@kt");
  }
  if (get("giaithich")) lines.push(`@gt ${content(get("giaithich"))}`);
  return { ...item, isGroup: false, text: lines.join("\n") };
}
