import katex from "katex";
import "katex/contrib/mhchem";

import { formulasIn } from "./question-text";

/** Cho biết công thức sai ở đâu, hoặc "" nếu đúng. */
export function mathError(tex: string, displayMode = false) {
  try {
    katex.renderToString(tex, { strict: "ignore", displayMode });
    return "";
  } catch (error) {
    const position = (error as { position?: number }).position ?? -1;
    return position >= 0 && position < tex.length
      ? `Công thức chưa đúng, kiểm tra gần “${tex.slice(position, position + 12)}”.`
      : "Công thức chưa đúng. Có thể còn thiếu dấu } hoặc một phần ở cuối.";
  }
}

export function textMathError(text: string) {
  for (const formula of formulasIn(text)) {
    const error = mathError(formula.tex, "block" in formula && formula.block);
    if (error) return error;
  }
  return "";
}
