import { strToU8, zipSync } from "fflate";
import { TYPE } from "./answer";
import type { ListedAttempt } from "./manage";
import { summary } from "./question-text";
import { commonMistake, remarks, type ExamStats } from "./stats";

type Cell = string | number | null | { date: string } | { share: number };
type Sheet = { name: string; widths: number[]; rows: Cell[][] };

// Ký tự điều khiển không được phép có trong XML.
const escape = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const column = (index: number) => String.fromCharCode(65 + index); // các bảng ở đây có dưới 26 cột

function cellXml(cell: Cell, ref: string, bold: boolean) {
  if (cell === null) return "";
  // Chữ luôn là inlineStr nên tên bắt đầu bằng "=" không thành công thức.
  if (typeof cell === "string")
    return `<c r="${ref}" t="inlineStr"${bold ? ' s="1"' : ""}><is><t xml:space="preserve">${escape(cell)}</t></is></c>`;
  if (typeof cell === "number") return `<c r="${ref}"><v>${cell}</v></c>`;
  if ("share" in cell) return `<c r="${ref}" s="3"><v>${cell.share}</v></c>`;
  // Excel đếm ngày từ cuối năm 1899 và không có múi giờ, nên ghi theo giờ Việt Nam như trên trang.
  return `<c r="${ref}" s="2"><v>${(Date.parse(cell.date) + 7 * 3600_000) / 86_400_000 + 25_569}</v></c>`;
}

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPES = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const xml = (text: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${text}`);

/** Dòng đầu của mỗi bảng là tên cột: in đậm, luôn thấy khi cuộn, có nút lọc. */
function workbook(sheets: Sheet[]) {
  const each = (make: (sheet: Sheet, number: number) => string) => sheets.map((s, i) => make(s, i + 1)).join("");
  return zipSync({
    "[Content_Types].xml": xml(
      `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPES}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPES}.styles+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPES}.worksheet+xml"/>`)}</Types>`,
    ),
    "_rels/.rels": xml(
      `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": xml(
      `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((s, n) => `<sheet name="${escape(s.name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": xml(
      `<Relationships xmlns="${PACKAGE}/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": xml(
      `<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    ...Object.fromEntries(
      sheets.map(({ widths, rows }, i) => [
        `xl/worksheets/sheet${i + 1}.xml`,
        xml(
          `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows
            .map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => cellXml(cell, `${column(c)}${r + 1}`, !r)).join("")}</row>`)
            .join("")}</sheetData><autoFilter ref="A1:${column(widths.length - 1)}${rows.length}"/></worksheet>`,
        ),
      ]),
    ),
  });
}

/** Bảng điểm và thống kê từng câu. Lượt bắt đầu trước đứng trước. */
export function scoresWorkbook(attempts: ListedAttempt[], stats: ExamStats) {
  const scores: Cell[][] = attempts
    .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((a, i) => [
      i + 1,
      a.learnerName,
      a.email ?? "Khách",
      !a.submittedAt ? "Đang làm" : a.score === null ? "Chờ chấm" : "Đã nộp",
      a.score,
      a.maxScore,
      a.score === null ? null : { share: a.score / a.maxScore },
      { date: a.startedAt },
      a.submittedAt && { date: a.submittedAt },
      a.durationSeconds === null ? null : Math.round(a.durationSeconds / 6) / 10,
      a.answered,
      a.questionCount,
      a.retry ? "Luyện lại câu sai" : null,
    ] as Cell[]);
  const questions: Cell[][] = stats.questions.map((q) => {
    const mistake = commonMistake(q);
    return [
      `#${q.number}${q.old ? " (bản cũ)" : ""}`,
      TYPE[q.type] ?? q.type,
      q.chapter,
      q.level,
      summary(q.prompt),
      q.count,
      q.right,
      q.partial,
      q.wrong,
      q.blank,
      { share: q.credit },
      mistake ? `${mistake.name} (${mistake.count} lượt)` : null,
      remarks(q).join(", ") || null,
    ];
  });
  return workbook([
    {
      name: "Bảng điểm",
      widths: [6, 28, 30, 12, 9, 12, 9, 18, 18, 22, 14, 10, 18],
      rows: [
        ["STT", "Họ tên", "Email hoặc tên đăng nhập", "Trạng thái", "Điểm", "Thang điểm", "Tỉ lệ", "Bắt đầu", "Nộp bài", "Thời gian làm (phút)", "Số câu đã làm", "Số câu", "Ghi chú"],
        ...scores,
      ],
    },
    {
      name: "Thống kê câu hỏi",
      widths: [14, 14, 24, 9, 60, 9, 8, 14, 8, 10, 11, 18, 34],
      rows: [
        ["Mã câu", "Dạng câu", "Chương", "Mức độ", "Đề bài", "Số lượt", "Đúng", "Đúng một phần", "Sai", "Bỏ trống", "Tỉ lệ đúng", "Hay trả lời sai", "Nhận xét"],
        ...questions,
      ],
    },
  ]);
}
