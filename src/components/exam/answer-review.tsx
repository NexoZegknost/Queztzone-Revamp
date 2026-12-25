import { CheckIcon, MinusIcon, XIcon } from "lucide-react";
import { Content } from "@/components/content";
import type { ResultQuestion } from "@/lib/api";
import { letter, statementLetter } from "@/lib/layout";
import { cn } from "@/lib/utils";

const mine = "mb-2 rounded-lg bg-destructive-muted px-3.5 py-2.5";
const right = "rounded-lg bg-success-muted px-3.5 py-2.5";
const word = (value: boolean) => (value ? "Đúng" : "Sai");

/** Câu trả lời của học sinh cạnh đáp án đúng. */
export function AnswerReview({ question }: { question: ResultQuestion }) {
  const { answer } = question;

  if (question.type === "true_false")
    return (
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {question.content.statements.map(({ id, text }, i) => {
          const key = question.key.statements[id];
          const chosen = answer?.statements?.[id];
          const blank = chosen === undefined;
          const Icon = blank ? MinusIcon : chosen === key ? CheckIcon : XIcon;
          return (
            <li
              key={id}
              className={cn(
                "flex gap-x-4 gap-y-1.5 rounded-lg px-3.5 py-2.5 max-sm:flex-col sm:items-center",
                blank ? "bg-secondary" : chosen === key ? "bg-success-muted" : "bg-destructive-muted",
              )}
            >
              <div className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="font-bold">{statementLetter(i)})</span>
                <Content text={text} className="min-w-0 flex-1" />
              </div>
              <p className="flex flex-none items-center gap-2 text-[15px]">
                <Icon aria-hidden className="size-4.5" strokeWidth={3} />
                <span>
                  {blank ? "Chưa chọn" : `Bạn chọn ${word(chosen)}`}, đáp án <b>{word(key)}</b>
                </span>
              </p>
            </li>
          );
        })}
      </ul>
    );

  if (question.type === "numeric") {
    const text = answer?.text?.trim();
    const { exact, decimals = 0 } = question.content;
    const wrong = question.score <= 0 && text;
    // Chỉ để giải thích, server đã chấm bằng số thập phân chính xác.
    const sameValue = wrong && Number(text.replace(",", ".").replace("−", "-")) === Number(question.key.value);
    return (
      <>
        {wrong && (
          <div className={mine}>
            Bạn ghi <b>{text}</b>
            {exact && sameValue && (
              <p>
                Giá trị đúng, nhưng đề yêu cầu ghi{" "}
                {decimals ? `đúng ${decimals} chữ số sau dấu phẩy` : "số nguyên, không có phần thập phân"}.
              </p>
            )}
          </div>
        )}
        <div className={right}>
          Đáp án đúng <b>{question.key.value.replace(".", ",").replace("-", "−")}</b>
        </div>
      </>
    );
  }

  const list = (ids: string[]) =>
    question.content.options.map(
      (option, n) =>
        ids.includes(option.id) && (
          <div key={option.id} className="flex gap-2 font-semibold">
            <span>{letter(n)}.</span>
            <Content inline text={option.text} />
          </div>
        ),
    );
  return (
    <>
      {answer?.selected && question.score < question.points && (
        <div className={mine}>Bạn chọn {list(answer.selected)}</div>
      )}
      <div className={right}>Đáp án đúng {list(question.key.correct)}</div>
    </>
  );
}
