import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { expect, test } from "vitest";
import { isBad, requestBlock, sheetBlocks, textBlocks, type Block, type Pictures } from "./blocks";
import { openFile, openZip } from "./file";
import { parseSheet, type Cell } from "./sheet";
import { withoutImported } from "./text";

const template = (name: string) => new File([readFileSync(`public/templates/${name}`)], name);
const send = (block: Block) => requestBlock(block, block.cards, (i) => String(i));
const problems = (blocks: Block[]) =>
  blocks.flatMap((b) => [...b.errors, ...b.cards.flatMap((c) => c.errors)]).map((e) => `${e.where ?? e.line}: ${e.text}`);
const picture = (...names: string[]): Pictures => new Map(names.map((n) => [n, { before: 1, jpeg: new Blob() }]));

test.each([
  ["mau-cau-hoi.xlsx", 7],
  ["mau-cau-hoi.csv", 7],
  ["mau-cau-hoi-co-anh.zip", 9],
])("reads the template %s without errors", async (name, count) => {
  const { rows, images, notes } = await openFile(template(name));
  const pictures = picture(...images.keys());
  const blocks = sheetBlocks(parseSheet(rows), pictures);
  expect(problems(blocks)).toEqual([]);
  expect(notes).toEqual([]);
  expect(blocks.flatMap((b) => b.cards)).toHaveLength(count);
  if (images.size) expect(problems(sheetBlocks(parseSheet(rows), new Map()))[0]).toMatch(/cột Hình ảnh: Không tìm thấy ảnh assets\//);
});

test("reads every tag", () => {
  const { blocks, errors } = textBlocks(
    String.raw`@chuong Hàm số
@muc 2
@tn Đề $x$
tiếp
\@ không phải thẻ
@a 1
@B* 2
@gt vì
@bang
x|$|a|$
1|2

xong
@ĐS
Đề
@a* một
@b hai
@kt
@nhom Chung
@muc 4
@tln Tính
@hinh h(1).png | mô tả
@da −2,4565
@cx 3
@het
@chuong
@tn Hai đáp án
@a* 1
@b* 2`,
    picture("assets/h%281%29.png"),
  );
  expect(errors).toEqual([]);
  expect(problems(blocks)).toEqual([]);
  expect(blocks.map(send)).toEqual([
    {
      chapter: "Hàm số",
      level: null,
      group: null,
      questions: [
        {
          type: "multiple_choice",
          prompt: "Đề $x$\ntiếp\n@ không phải thẻ",
          content: { options: [{ id: "0", text: "1" }, { id: "1", text: "2" }], multiple: false, fixedOrder: false },
          answer: { correct: ["1"] },
          explanation: "vì\n\n| x | $\\vert a\\vert $ |\n|---|---|\n| 1 | 2 |\n\nxong",
          level: 2,
        },
      ],
    },
    {
      chapter: "Hàm số",
      level: null,
      group: null,
      questions: [
        {
          type: "true_false",
          prompt: "Đề",
          content: { statements: [{ id: "0", text: "một" }, { id: "1", text: "hai" }], fixedOrder: true },
          answer: { statements: { 0: true, 1: false } },
          explanation: "",
          level: 2,
        },
      ],
    },
    {
      chapter: "Hàm số",
      level: 2,
      group: "Chung",
      questions: [
        {
          type: "numeric",
          prompt: "Tính\n\n![mô tả](h%281%29.png)",
          content: { exact: true, decimals: 3 },
          answer: { value: "-2.4565" },
          explanation: "",
          level: 4,
        },
      ],
    },
    expect.objectContaining({ chapter: "", questions: [expect.objectContaining({ level: 4, content: expect.objectContaining({ multiple: true }) })] }),
  ]);
});

test("points at the line of each mistake", () => {
  const { blocks, errors } = textBlocks(
    "lạc\n@tn\n@a 1\n@c 2\n@tln x\n@da 1/2\n@cx\n@b y\n@foo\n@muc 9\n@het\n@tn $\\frac{1$ ![](https://a.b/c.png)\n@a* 1\n@b ![](thieu.png)\n@nhom",
    new Map(),
  );
  expect(errors.map((e) => e.line)).toEqual([1, 10, 11]);
  expect(problems(blocks).map((p) => p.split(":")[0])).toEqual(["4", "2", "2", "7", "8", "9", "5", "12", "12", "14", "15", "15"]);
  expect(textBlocks(`@tn x\n${[..."abcdefghija"].map((c) => `@${c}* 1`).join("\n")}`, new Map()).blocks[0].cards[0].errors).toHaveLength(1);
});

test("takes imported questions out of the text", () => {
  const source = "@chuong A\n@tn 1\n@a* x\n@b y\n\n@nhom G\n@muc 3\n@tln 2\n@da 1\n@het\n\n@tn hỏng\n";
  const { blocks } = textBlocks(source, new Map());
  const imported = new Set(blocks.filter((b) => !isBad(b)).flatMap((b) => [b.group, ...b.cards.map((c) => c.question)]));
  // parseText chạy lại nên phải so theo dòng, không so theo đối tượng.
  const lines = new Set([...imported].flatMap((o) => (o ? [o.line] : [])));
  expect(withoutImported(source, lines)).toBe("@chuong A\n@muc 3\n\n@tn hỏng\n");
});

test("explains what Excel did to a cell", () => {
  const head = ["Loại", "Mức độ", "Đề bài", "A", "B", "C", "Đáp án", "Cách chấm", "Số chữ số", "Nhóm", "Ghi chú"];
  const sheet = (...rows: Cell[][]) => parseSheet([head, ...rows]);
  const good = sheet(
    ["đúng sai", "", "x", "1", "2", "", "Đúng, Sai"],
    ["TN", 1, "@home", "assets/a.png", "b", "", "a"],
    ["TLN", "", "x", "", "", "", 0.1 + 0.2, "chính xác", 1],
  );
  expect(good.notes).toEqual(['Bỏ qua cột K "Ghi chú" vì không có trong mẫu.']);
  const blocks = sheetBlocks(good, picture("assets/a.png"));
  expect(problems(blocks)).toEqual([]);
  expect(send(blocks[1]).questions[0]).toMatchObject({ prompt: "@home", content: { options: [{ text: "![](assets/a.png)" }, {}] } });
  expect(send(blocks[2]).questions[0]).toMatchObject({ answer: { value: "0.3" } });

  const bad = sheet(
    ["TN", 7, "x", "1", "2", "", "C"],
    ["ĐS", "", "x", "1", "2", "", "Đ"],
    ["TLN", "", "x", "", "", "", new Date()],
    ["abc"],
    ["TN", "", "x", "#NAME?", "2", "", "A"],
    ["TN", "", "x", "1", "", "3", "A"],
    ["TN", "", "x", "1", "2", "", "A", "", "", "Z"],
    ["Nhóm", "", "đoạn", "", "", "", "", "", "", "Y"],
  );
  expect(problems(sheetBlocks(bad, new Map())).map((p) => p.split(":")[0])).toEqual([
    "Ô G2, cột Đáp án",
    "Ô B2, cột Mức độ",
    "Ô G3, cột Đáp án",
    "Ô G4, cột Đáp án",
    "Ô A5, cột Loại",
    expect.any(String),
    expect.any(String),
    "Ô D6, cột A",
    "Ô E7, cột B",
    "Ô J8, cột Nhóm",
    "Ô J9, cột Nhóm",
  ]);
  expect(() => parseSheet([["a", "b"]])).toThrow('thiếu cột "Loại", "Đề bài", "Đáp án"');
  expect(() => parseSheet([head])).toThrow("chưa có câu hỏi");
});

test("refuses unusable or hostile files", async () => {
  const text = strToU8("x");
  const zip = (files: Record<string, Uint8Array>) => () => openZip(zipSync(files));
  const wrapped = zip({ "de/ch.csv": text, "de/assets/Ảnh.PNG": text, "__MACOSX/x": text })();
  expect([...wrapped.images.keys()]).toEqual(["assets/ảnh.png"]);
  const outside = zip({ "ch.csv": text, "../../assets/x.png": text, "/etc/a.png": text })();
  expect(outside.images.size).toBe(0);
  expect(outside.ignored).toEqual(["/etc/a.png"]);
  expect(zip({ "a.txt": text })).toThrow("không có bảng tính");
  expect(zip({ "a.csv": text, "b.xlsx": text })).toThrow("2 bảng tính");
  expect(() => openZip(text)).toThrow("bị hỏng");
  expect(zip({ "a.csv": text, "assets/a.png": new Uint8Array(10e6 + 1) })).toThrow("10 MB");
  await expect(openFile(new File([new Uint8Array([0x4c, 0xe1, 0xba])], "a.csv"))).rejects.toThrow("UTF-8");
  await expect(openFile(new File(["x"], "a.xls"))).rejects.toThrow(".xlsx");
  const semicolons = await openFile(new File(["Loại;Đề bài;Đáp án\nTLN;\"| a | b |\n|---|---|\";1,5"], "a.csv"));
  expect(semicolons.rows[1]).toEqual(["TLN", "| a | b |\n|---|---|", "1,5"]);
});
