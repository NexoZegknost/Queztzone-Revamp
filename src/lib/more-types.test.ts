import { expect, test } from "vitest";
import { blanksIn, cleanBlank, missing, sameText } from "./answer";
import { blankBody, blankQuestion, copyQuestion, missingParts, type BankQuestion, type FillBlank, type Matching, type Ordering } from "./bank";
import { blankSlots } from "./blank-slots";

test("fill in the blank says what is missing", () => {
  const q = blankQuestion(undefined, blankBody("fill_blank")) as BankQuestion & FillBlank;
  q.prompt = "Thủ đô là gì?";
  expect(missingParts(q)).toEqual(["đề bài chưa có chỗ trống"]);
  q.prompt = "[[2]] ở [[1]], rồi lại [[2]] và [[11]]";
  expect(blanksIn(q.prompt)).toEqual(["2", "1"]);
  q.answer.blanks = { "1": ["Hà Nội"], "2": [" "] };
  expect(missingParts(q)).toEqual(["chưa có đáp án cho chỗ trống 2"]);
  q.answer.blanks["2"] = ["Hồ Gươm"];
  expect(missingParts(q)).toEqual([]);
  for (const math of ["$x=[[1]]$", "$$\nx=[[1]]\n$$"]) {
    q.prompt = `${math}\nvà [[2]]`;
    expect(missingParts(q)).toEqual(["chỗ trống không đặt được trong công thức"]);
  }
  q.prompt = "Giá \\$5, còn [[1]] là \\$6 và [[2]]";
  expect(missingParts(q)).toEqual([]);
});

test("copies keep pairs and order under new ids", () => {
  const m = blankQuestion(undefined, blankBody("matching")) as BankQuestion & Matching;
  const copy = copyQuestion(m) as typeof m;
  const { left, right } = copy.content;
  expect(left[0].id).not.toBe(m.content.left[0].id);
  expect(copy.answer.pairs).toEqual(Object.fromEntries(left.map((l, i) => [l.id, right[i].id])));

  const o = blankQuestion(undefined, blankBody("ordering")) as BankQuestion & Ordering;
  o.answer.order.reverse();
  const other = copyQuestion(o) as typeof o;
  expect(other.answer.order).toEqual(other.content.items.map((item) => item.id).reverse());
  expect(missingParts(o)).toContain(`còn ${o.content.items.length} mục chưa có nội dung`);
});

test("counts the finished parts of an answer", () => {
  const blank = { type: "fill_blank" as const, content: { blanks: ["1", "2"] } };
  expect(missing(blank, { blanks: { "1": " " } })).toBe("Chưa trả lời");
  expect(missing(blank, { blanks: { "1": "a" } })).toBe("Mới làm 1 trên 2 chỗ trống");
  expect(missing(blank, { blanks: { "1": "a", "2": "b" } })).toBe("");
});

test("compares blanks and items like the server", () => {
  expect(cleanBlank("  HOÀ   bình ".normalize("NFD"))).toBe("hòa bình");
  expect(cleanBlank("Hoà", true)).toBe("Hòa");
  expect(cleanBlank("hoa")).not.toBe(cleanBlank("hoà"));
  const items = [{ id: "a", text: "x" }, { id: "b", text: " x" }, { id: "c", text: "" }, { id: "d", text: "" }];
  expect([sameText(items, "a", "b"), sameText(items, undefined, "a"), sameText(items, "c", "d")]).toEqual([true, false, false]);
});

test("turns marks into slots outside formulas", () => {
  const math = { type: "element", properties: { className: ["katex"] }, children: [{ type: "text", value: "[[1]]" }] };
  const tree = { type: "root", children: [{ type: "text", value: "a [[1]][[10]] [[11]]" }, math] };
  blankSlots()(tree);
  expect(tree.children.map((n) => ("value" in n ? n.value : n.properties))).toEqual([
    "a ", { id: "1" }, { id: "10" }, " [[11]]", { className: ["katex"] },
  ]);
  expect(math.children[0].value).toBe("[[1]]");
});

test("an essay counts as answered once it has text", () => {
  const essay = { type: "essay" as const, content: {} };
  expect(missing(essay, { essay: " \n" })).toBe("Chưa trả lời");
  expect(missing(essay, { essay: "Mưa rơi" })).toBe("");
});
