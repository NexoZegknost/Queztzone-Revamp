type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
};

/** Đổi [[1]] đến [[10]] thành thẻ blank-slot, trừ trong công thức. */
export function blankSlots() {
  return function visit(node: Node) {
    const { className } = node.properties ?? {};
    if (!node.children || (Array.isArray(className) && className.includes("katex"))) return;
    node.children = node.children.flatMap((child): Node[] => {
      visit(child);
      if (child.type !== "text") return [child];
      // Nhóm trong ngoặc của split nằm ở các vị trí lẻ.
      return child.value!.split(/\[\[([1-9]|10)\]\]/).flatMap((text, i): Node[] =>
        i % 2 ? [{ type: "element", tagName: "blank-slot", properties: { id: text }, children: [] }]
        : text ? [{ type: "text", value: text }] : [],
      );
    });
  };
}
