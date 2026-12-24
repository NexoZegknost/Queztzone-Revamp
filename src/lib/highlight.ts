export type Highlight = { target: string; start: number; end: number };

/** Thêm một vùng tô, gộp với các vùng chồng hoặc sát nó. */
export function addHighlight(list: Highlight[], added: Highlight): Highlight[] {
  const rest: Highlight[] = [];
  let { start, end } = added;
  for (const item of list) {
    if (item.target !== added.target || item.end < start || item.start > end) rest.push(item);
    else {
      start = Math.min(start, item.start);
      end = Math.max(end, item.end);
    }
  }
  return [...rest, { target: added.target, start, end }];
}

const elementOf = (node: Node) => (node instanceof Element ? node : node.parentElement);

function offsetOf(root: Element, node: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** Vùng chữ đang bôi đen trong đề, hoặc null. Công thức được lấy nguyên khối. */
export function readSelection(): Highlight | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const root = elementOf(range.startContainer)?.closest<HTMLElement>("[data-mark]");
  if (!root) return null;
  if (!root.contains(range.endContainer)) range.setEnd(root, root.childNodes.length);
  const first = elementOf(range.startContainer)?.closest(".katex");
  const last = elementOf(range.endContainer)?.closest(".katex");
  if (first) range.setStartBefore(first);
  if (last) range.setEndAfter(last);
  const start = offsetOf(root, range.startContainer, range.startOffset);
  const end = offsetOf(root, range.endContainer, range.endOffset);
  return start < end ? { target: root.dataset.mark!, start, end } : null;
}

function toRange(root: Element, { start, end }: Highlight) {
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let at = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.nodeValue!.length;
    if (!started && start < at + length) {
      range.setStart(node, start - at);
      started = true;
    }
    if (started && end <= at + length) {
      range.setEnd(node, end - at);
      return range;
    }
    at += length;
  }
  return null;
}

export const canHighlight = () => typeof CSS !== "undefined" && "highlights" in CSS;

/** Tô bằng CSS Custom Highlight, không sửa DOM nên không đụng tới React và vùng đang bôi đen. */
export function paintHighlights(list: Highlight[]) {
  if (!canHighlight()) return;
  const ranges = list.flatMap((item) =>
    [...document.querySelectorAll(`[data-mark="${CSS.escape(item.target)}"]`)].flatMap(
      (root) => toRange(root, item) ?? [],
    ),
  );
  CSS.highlights.set("marked", new window.Highlight(...ranges));
}

/** Vùng tô nằm dưới con trỏ. */
export function highlightAt(list: Highlight[], x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y);
  const range = position ? null : document.caretRangeFromPoint?.(x, y);
  const node = position?.offsetNode ?? range?.startContainer;
  if (!node) return;
  const root = elementOf(node)?.closest<HTMLElement>("[data-mark]");
  if (!root) return;
  const at = offsetOf(root, node, position?.offset ?? range!.startOffset);
  return list.find((h) => h.target === root.dataset.mark && h.start <= at && at <= h.end);
}
