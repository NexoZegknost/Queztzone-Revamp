type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
};

/** Giữ dấu câu cùng dòng với công thức đứng ngay trước nó. */
export function keepPunctuation() {
  return function visit(node: Node) {
    node.children?.forEach((child, i, siblings) => {
      const next = siblings[i + 1];
      const isFormula =
        Array.isArray(child.properties?.className) &&
        child.properties.className.includes("katex");
      if (!isFormula) return visit(child);
      const mark = next?.type === "text" && next.value?.match(/^[,.;:!?)]+/)?.[0];
      if (!mark) return;
      next.value = next.value!.slice(mark.length);
      siblings[i] = {
        type: "element",
        tagName: "span",
        properties: { className: ["whitespace-nowrap"] },
        children: [child, { type: "text", value: mark }],
      };
    });
  };
}
