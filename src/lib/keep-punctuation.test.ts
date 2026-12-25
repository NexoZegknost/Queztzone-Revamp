import { expect, test } from "vitest";

import { keepPunctuation } from "./keep-punctuation";

type TestNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: TestNode[];
};

function formula(): TestNode {
  return { type: "element", tagName: "span", properties: { className: ["katex"] } };
}

function text(value: string): TestNode {
  return { type: "text", value };
}

function root(children: TestNode[]): TestNode {
  return { type: "root", children };
}

test("keeps a trailing comma with the formula before it", () => {
  const tree = root([formula(), text(", tiếp theo")]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([
    {
      type: "element",
      tagName: "span",
      properties: { className: ["whitespace-nowrap"] },
      children: [formula(), text(",")],
    },
    text(" tiếp theo"),
  ]);
});

test("keeps a run of punctuation together", () => {
  const tree = root([formula(), text("?!.")]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([
    {
      type: "element",
      tagName: "span",
      properties: { className: ["whitespace-nowrap"] },
      children: [formula(), text("?!.")],
    },
    text(""),
  ]);
});

test("leaves a formula followed by a word alone", () => {
  const tree = root([formula(), text("abc")]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([formula(), text("abc")]);
});

test("ignores punctuation not directly after a formula", () => {
  const tree = root([text("a"), formula(), text(" b.")]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([text("a"), formula(), text(" b.")]);
});

test("handles punctuation at the end of the list", () => {
  const tree = root([formula(), text(")")]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([
    {
      type: "element",
      tagName: "span",
      properties: { className: ["whitespace-nowrap"] },
      children: [formula(), text(")")],
    },
    text(""),
  ]);
});

test("visits nested children but not non-formula punctuation", () => {
  const inner = root([formula(), text(";")]);
  const tree = root([{ type: "element", tagName: "p", children: inner.children }]);
  keepPunctuation()(tree);
  expect(tree.children![0].children).toEqual([
    {
      type: "element",
      tagName: "span",
      properties: { className: ["whitespace-nowrap"] },
      children: [formula(), text(";")],
    },
    text(""),
  ]);
});

test("does nothing for an empty tree", () => {
  const tree = root([]);
  keepPunctuation()(tree);
  expect(tree.children).toEqual([]);
});
