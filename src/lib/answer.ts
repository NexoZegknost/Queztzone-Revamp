import type { Answer, Question, QuestionType } from "./api";

export const typeNames: Record<QuestionType, string> = {
  multiple_choice: "trắc nghiệm",
  true_false: "đúng sai",
  numeric: "trả lời ngắn",
};

/** Cùng quy tắc với parseNumber trong backend/scoring.go. */
export const isNumber = (text: string) => /^[+\-−]?\d{1,20}([.,]\d{1,10})?$/.test(text.trim());

/** Câu còn thiếu gì, hoặc chuỗi rỗng nếu đã làm xong. */
export function missing({ type, content }: Pick<Question, "type" | "content">, answer: Answer | null) {
  if (type === "true_false" && "statements" in content) {
    const total = content.statements.length;
    const chosen = Object.keys(answer?.statements ?? {}).length;
    if (chosen) return chosen < total ? `Mới chọn ${chosen} trên ${total} ý` : "";
  } else if (answer?.text) return isNumber(answer.text) ? "" : "Câu trả lời chưa phải là số";
  else if (answer?.selected?.length) return "";
  return "Chưa trả lời";
}

export function flipSign(text: string) {
  const digits = text.trim().replace(/^[+\-−]/, "");
  return /^[-−]/.test(text.trim()) ? digits : `-${digits}`;
}
