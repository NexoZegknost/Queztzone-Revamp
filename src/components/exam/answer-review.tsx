import { CheckIcon, ContrastIcon, MinusIcon, XIcon } from "lucide-react";
import { Content } from "@/components/content";
import type { ResultQuestion } from "@/lib/api";
import { points } from "@/lib/format";
import { letter, statementLetter } from "@/lib/layout";
import { cn } from "@/lib/utils";

const mine = "mb-2 rounded-lg bg-destructive-muted px-3.5 py-2.5";
const right = "rounded-lg bg-success-muted px-3.5 py-2.5";
const word = (value: boolean) => (value ? "Đúng" : "Sai");

/** Câu trả lời của học sinh cạnh đáp án đúng. who là người làm bài, theo cách gọi với người đang xem; rỗng thì chỉ hiện đáp án. */
export function AnswerReview({ question, who = "Bạn" }: { question: ResultQuestion; who?: string }) {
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
                {who && <Icon aria-hidden className="size-4.5" strokeWidth={3} />}
                <span>
                  {who && (blank ? "Chưa chọn, " : `${who} chọn ${word(chosen)}, `)}
                  {who ? "đáp án" : "Đáp án"} <b>{word(key)}</b>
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
    const wrong = question.outcome === "wrong" && text;
    // Chỉ để giải thích, server đã chấm bằng số thập phân chính xác.
    const sameValue = wrong && Number(text.replace(",", ".").replace("−", "-")) === Number(question.key.value);
    return (
      <>
        {wrong && (
          <div className={mine}>
            {who} ghi <b>{text}</b>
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
      {answer?.selected && question.outcome !== "right" && (
        <div className={mine}>{who} chọn {list(answer.selected)}</div>
      )}
      <div className={right}>Đáp án đúng {list(question.key.correct)}</div>
    </>
  );
}

export const outcomes = {
  right: { icon: CheckIcon, text: "Đúng", color: "text-success", fill: "bg-success-muted" },
  partial: { icon: ContrastIcon, text: "Đúng một phần", color: "text-partial", fill: "bg-notice" },
  wrong: { icon: XIcon, text: "Sai", color: "text-destructive", fill: "bg-destructive-muted" },
  blank: { icon: MinusIcon, text: "Bỏ trống", color: "text-muted-foreground", fill: "bg-secondary" },
};

/** Dòng đầu của một câu đã chấm: đúng hay sai và được mấy điểm. */
export function OutcomeLine({ question }: { question: ResultQuestion }) {
  const { icon: Icon, text, color } = outcomes[question.outcome];
  return (
    <div className={cn("flex items-center gap-2 font-bold", color)}>
      <Icon aria-hidden className="size-5" strokeWidth={3} />
      <h3>
        Câu {question.position}: {text}
      </h3>
      <span className="font-normal text-muted-foreground">#{question.number}</span>
      <span className="ml-auto">
        {question.score > 0 && "+"}
        {points(question.score)} điểm
      </span>
    </div>
  );
}

export function Explanation({ question }: { question: ResultQuestion }) {
  if (!question.explanation) return null;
  return (
    <div className="mt-4">
      <h4 className="mb-1 font-semibold">Giải thích</h4>
      <Content text={question.explanation} />
    </div>
  );
}
