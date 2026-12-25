// Mở zip, xlsx, csv ngay trong trình duyệt. File là của người dùng nên coi như không đáng tin.
import { strFromU8, strToU8, unzipSync, zipSync, type UnzipFileInfo } from "fflate";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/universal-single-thread";
import type { Cell } from "./sheet";
import { assetKey, fold, isImageFile } from "./text";

const MAX_FILE = 50e6;
const MAX_UNZIPPED = 200e6;
const MAX_SHEET = 30e6;
const MAX_IMAGES = 300;
const MAX_IMAGE = 10e6;

export type Opened = { rows: Cell[][]; images: Map<string, Blob>; notes: string[] };

/** Ném Error có sẵn lời giải thích cho người dùng. */
export async function openFile(file: File): Promise<Opened> {
  if (/\.xls$/i.test(file.name)) throw new Error("Mở file .xls bằng Excel rồi lưu thành .xlsx.");
  if (!/\.(zip|xlsx|csv)$/i.test(file.name)) throw new Error("Chỉ nhận file .zip, .xlsx hoặc .csv.");
  if (file.size > MAX_FILE) throw new Error("File lớn hơn 50 MB. Hãy tách thành nhiều file.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!/\.zip$/i.test(file.name)) return { rows: await readRows(file.name, bytes), images: new Map(), notes: [] };
  const { sheet, images, ignored } = openZip(bytes);
  const more = ignored.length > 5 ? "…" : "";
  return {
    rows: await readRows(sheet.name, sheet.bytes),
    images,
    notes: ignored.length ? [`Bỏ qua ${ignored.length} file không dùng: ${ignored.slice(0, 5).join(", ")}${more}`] : [],
  };
}

/** Chỉ đọc danh sách, chưa giải nén gì. */
function listZip(bytes: Uint8Array, message: string) {
  const list: UnzipFileInfo[] = [];
  try {
    unzipSync(bytes, { filter: (file) => (list.push(file), false) });
  } catch {
    throw new Error(message);
  }
  return list;
}

export function openZip(bytes: Uint8Array) {
  const broken = "Không mở được file zip. File có thể bị hỏng hoặc đặt mật khẩu.";
  const files = listZip(bytes, broken)
    .map((file) => ({
      raw: file.name,
      name: file.name.normalize("NFC").replace(/\\/g, "/").replace(/^(\.\/)+/, ""),
      size: file.originalSize,
    }))
    .filter(({ name }) => !name.endsWith("/") && !/(^|\/)(__MACOSX\/|\.|~\$)/.test(name));
  const root = files[0]?.name.match(/^[^/]+\//)?.[0];
  if (root && root.toLowerCase() !== "assets/" && files.every(({ name }) => name.startsWith(root)))
    for (const file of files) file.name = file.name.slice(root.length);

  const sheets = files.filter(({ name }) => /^[^/]+\.(xlsx|csv)$/i.test(name));
  if (!sheets.length) throw new Error("File zip không có bảng tính .xlsx hoặc .csv ở thư mục ngoài cùng.");
  if (sheets.length > 1)
    throw new Error(`File zip có ${sheets.length} bảng tính (${sheets.map((f) => f.name).join(", ")}). Chỉ để lại một.`);
  const images = files.filter(({ name }) => /^assets\//i.test(name) && isImageFile(name));
  if (images.length > MAX_IMAGES) throw new Error(`File zip có ${images.length} ảnh, tối đa ${MAX_IMAGES}.`);
  const big = images.find(({ size }) => size > MAX_IMAGE);
  if (big) throw new Error(`Ảnh ${big.name} lớn hơn 10 MB.`);
  const wanted = [sheets[0], ...images];
  if (wanted.reduce((sum, { size }) => sum + size, 0) > MAX_UNZIPPED) throw new Error("File zip giải nén ra quá 200 MB.");

  // fflate cấp bộ nhớ theo dung lượng khai báo, nên file khai gian bị cắt cụt chứ không phình thêm.
  const names = new Set(wanted.map(({ raw }) => raw));
  let data: Record<string, Uint8Array<ArrayBuffer>>;
  try {
    data = unzipSync(bytes, { filter: ({ name }) => names.has(name) }) as typeof data;
  } catch {
    throw new Error(broken);
  }
  return {
    sheet: { name: sheets[0].name, bytes: data[sheets[0].raw] },
    images: new Map(images.map(({ raw, name }) => [assetKey(name), new Blob([data[raw]])])),
    ignored: files.filter((file) => !wanted.includes(file)).map(({ name }) => name),
  };
}

export async function readRows(name: string, bytes: Uint8Array): Promise<Cell[][]> {
  return /\.csv$/i.test(name) ? readCsv(bytes) : readXlsx(bytes);
}

function readCsv(bytes: Uint8Array) {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      'File CSV không ở dạng UTF-8 nên tiếng Việt sẽ bị lỗi. Trong Excel, chọn Lưu thành, "CSV UTF-8", hoặc dùng .xlsx.',
    );
  }
  // Tự đoán thì Papa nhầm sang | khi ô có bảng Markdown, nên chọn theo dòng tên cột.
  const head = text.split(/\r?\n/).find((line) => line.trim()) ?? "";
  const delimiter = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  return Papa.parse<string[]>(text, { delimiter }).data;
}

async function readXlsx(bytes: Uint8Array) {
  const files = listZip(bytes, "Không mở được file .xlsx. File có thể bị hỏng hoặc đặt mật khẩu.");
  if (files.reduce((sum, { originalSize }) => sum + originalSize, 0) > MAX_SHEET)
    throw new Error("Bảng tính quá lớn. Bỏ ảnh dán trong bảng tính và các sheet không dùng.");
  try {
    // read-excel-file bỏ trống ô lỗi như #NAME? mà không báo, nên đổi các ô đó thành chữ để còn báo lỗi.
    const parts = unzipSync(bytes);
    for (const name in parts)
      if (/^xl\/worksheets\/[^/]+\.xml$/.test(name))
        parts[name] = strToU8(strFromU8(parts[name]).replace(/(<c\b[^>]*\st=)"e"/g, '$1"str"'));
    const sheets = await readXlsxFile(zipSync(parts, { level: 0 }).buffer as ArrayBuffer);
    return (sheets.find(({ sheet }) => fold(sheet) === "cauhoi") ?? sheets[0]).data as Cell[][];
  } catch {
    throw new Error("Không đọc được file .xlsx. Mở bằng Excel rồi lưu lại, hoặc dùng file mẫu.");
  }
}
