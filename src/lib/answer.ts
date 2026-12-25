import type { Answer, Question, QuestionType } from "./api";

export const TYPE: Record<QuestionType, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng sai",
  numeric: "Trả lời ngắn",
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

/** Số viết theo kiểu Việt Nam, làm tròn nếu có places. */
export function showNumber(text: string, places?: number | null) {
  if (places === null || places === undefined || !isNumber(text)) return text.replace(".", ",").replace("-", "−");
  const value = scaled(text, places);
  const digits = String(value < 0 ? -value : value).padStart(places + 1, "0");
  const split = digits.length - places;
  return `${value < 0 ? "−" : ""}${digits.slice(0, split)}${places ? `,${digits.slice(split)}` : ""}`;
}

export function flipSign(text: string) {
  const digits = text.trim().replace(/^[+\-−]/, "");
  return /^[-−]/.test(text.trim()) ? digits : `-${digits}`;
}

/** Số chữ số sau dấu phẩy. */
export const decimalsOf = (text: string) => text.trim().split(/[.,]/)[1]?.length ?? 0;

/** Giá trị nhân 10^places, làm tròn chữ số 5 ra xa số 0. Dùng số nguyên lớn để không sai như số thực. */
function scaled(text: string, places: number) {
  const [whole, fraction = ""] = text.trim().replace(/^[+\-−]/, "").split(/[.,]/);
  const size = BigInt(whole + fraction.slice(0, places).padEnd(places, "0")) + BigInt(fraction[places] >= "5" ? 1 : 0);
  return /^[-−]/.test(text.trim()) ? -size : size;
}

/** Cho ô gõ thử khi soạn câu hỏi. Bài làm thật do backend/scoring.go chấm, theo cùng quy tắc. */
export function isRightNumber(
  { exact, decimals }: { exact: boolean; decimals: number | null },
  key: string,
  text: string,
) {
  if (!isNumber(key) || !isNumber(text) || (exact && decimalsOf(text) !== decimals)) return false;
  const places = decimals ?? 10; // isNumber nhận tối đa 10 chữ số
  return scaled(key, places) === scaled(text, places);
}
