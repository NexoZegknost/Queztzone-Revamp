import { expect, test } from "vitest";

import {
  choiceMention,
  formulaAt,
  formulasIn,
  gridFromTabs,
  splice,
  tableAt,
  tableToMarkdown,
  summary,
} from "./question-text";

const text = String.raw`Giá \$5, tính $x^2$ và
$y$.

$$
\frac{a}{b}
$$

| $a$ | b \| c |
|---|---|
| 1 |

Hết.`;

test("finds formulas with their positions", () => {
  const formulas = formulasIn(text);
  expect(formulas.map((f) => f.tex)).toEqual(["x^2", "y", String.raw`\frac{a}{b}`, "a"]);
  const at = text.indexOf("x^2");
  const inline = formulaAt(text, at, at)!;
  expect(text.slice(inline.start, inline.end)).toBe("$x^2$");
  const block = formulaAt(text, text.indexOf("frac"), text.indexOf("frac"))!;
  expect(block.block).toBe(true);
  expect(text.slice(block.start, block.end)).toBe("$$\n\\frac{a}{b}\n$$");
  expect(formulaAt(text, 0, 0)).toBeUndefined();
});

test("reads a table and writes the same cells back", () => {
  const table = tableAt(text, text.indexOf("| 1 |"))!;
  expect(table.grid).toEqual([
    ["$a$", String.raw`b \| c`],
    ["1", ""],
  ]);
  expect(tableAt(tableToMarkdown(table.grid), 0)!.grid).toEqual(table.grid);
  expect(tableAt(text, 0)).toBeUndefined();
});

test("keeps a bar from cutting a cell", () => {
  expect(tableToMarkdown([["$|x|$", String.raw`$\|v\|$`, "a|b"]])).toBe(
    String.raw`| $\vert x\vert $ | $\Vert v\Vert $ | a\|b |` + "\n|---|---|---|",
  );
});

test("reads cells pasted from a spreadsheet", () => {
  expect(gridFromTabs("a\tb\r\nc\r\n")).toEqual([
    ["a", "b"],
    ["c", ""],
  ]);
});

test("puts a block between empty lines", () => {
  expect(splice("Một hai", 3, 4, "BẢNG", true)).toEqual({ text: "Một\n\nBẢNG\n\nhai", caret: 9 });
  expect(splice("Một hai", 4, 7, "ba", false)).toEqual({ text: "Một ba", caret: 6 });
});

test("warns about choices named by letter or place", () => {
  expect(choiceMention("Cả A và B đều đúng")).toBe("Cả A và B");
  expect(choiceMention("Tất cả các đáp án trên")).toBe("đáp án trên");
  expect(choiceMention("Tam giác ABC, ý An là gì")).toBe("");
});

test("shortens a prompt for the list", () => {
  expect(summary("Xem\n\n![Đồ thị](/images/1)\n\n$$\nx^2\n$$\n\n| a |\n|---|\n| b |")).toBe(
    "Xem [Hình: Đồ thị] $x^2$ [Bảng]",
  );
  expect(summary("Thủ đô là [[1]], năm [[10]].")).toBe("Thủ đô là (1)…, năm (10)….");
  expect(summary("![Bài 1](/audio/1.mp3) ![](/audio/2.m4a)")).toBe("[File nghe: Bài 1] [File nghe]");
});
