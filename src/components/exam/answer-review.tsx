import { CheckIcon, ClockIcon, ContrastIcon, MinusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Content } from "@/components/content";
import { cleanBlank, sameText } from "@/lib/answer";
import type { ResultQuestion } from "@/lib/api";
import { points } from "@/lib/format";
import { letter, statementLetter } from "@/lib/layout";
import { cn } from "@/lib/utils";

const mine = "mb-2 rounded-lg bg-destructive-muted px-3.5 py-2.5";
const right = "rounded-lg bg-success-muted px-3.5 py-2.5";
const word = (value: boolean) => (value ? "Đúng" : "Sai");

/** Một chỗ trống, một cặp hoặc một mục. result: undefined là bỏ trống. */
function Part({ result, label, children }: { result?: boolean; label: string; children: ReactNode }) {
  const Icon = result === undefined ? MinusIcon : result ? CheckIcon : XIcon;
  return (
    <li
      className={cn(
        "flex gap-3 rounded-lg px-3.5 py-2.5",
        result === undefined ? "bg-secondary" : result ? "bg-success-muted" : "bg-destructive-muted",
      )}
    >
      <b>{label}</b>
      <div className="min-w-0 flex-1">{children}</div>
      <Icon role="img" aria-label={result === undefined ? "Bỏ trống" : word(result)} className="mt-1 size-4.5 flex-none" strokeWidth={3} />
    </li>
  );
}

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

  if (question.type === "essay")
    return (
      <>
        <p className="rounded-lg bg-secondary px-3.5 py-2.5 whitespace-pre-wrap wrap-anywhere">
          {answer?.essay ?? "Không có bài làm."}
        </p>
        {question.comment && (
          <div className="mt-2 rounded-lg bg-accent px-3.5 py-2.5">
            <h4 className="font-semibold">Nhận xét của giáo viên</h4>
            <p className="whitespace-pre-wrap wrap-anywhere">{question.comment}</p>
          </div>
        )}
      </>
    );

  if (question.type === "fill_blank")
    return (
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {question.content.blanks.map((id) => {
          const text = answer?.blanks?.[id]?.trim();
          const accepted = question.key.blanks[id] ?? [];
          const { caseSensitive } = question.content;
          const isRight = !!text && accepted.some((one) => cleanBlank(one, caseSensitive) === cleanBlank(text, caseSensitive));
          if (!who)
            return (
              <Part key={id} result label={`(${id})`}>
                <b className="wrap-anywhere">{accepted.join(" hoặc ")}</b>
              </Part>
            );
          return (
            <Part key={id} result={text ? isRight : undefined} label={`(${id})`}>
              {text ? <b className="wrap-anywhere">{text}</b> : "Bỏ trống"}
              {!isRight && (
                <p className="wrap-anywhere">
                  Đáp án <b>{accepted.join(" hoặc ")}</b>
                </p>
              )}
            </Part>
          );
        })}
      </ul>
    );

  if (question.type === "matching") {
    const { left, right } = question.content;
    const show = (id: string) => <Content inline text={right.find((o) => o.id === id)?.text ?? ""} className="font-semibold" />;
    return (
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {left.map(({ id, text }, i) => {
          const chosen = answer?.pairs?.[id];
          const want = question.key.pairs[id];
          const isRight = sameText(right, chosen, want);
          return (
            <Part key={id} result={!who || (chosen ? isRight : undefined)} label={`${i + 1}.`}>
              <Content text={text} />
              {who && <p>Đã nối với: {chosen ? show(chosen) : "bỏ trống"}</p>}
              {!isRight && <p>Đáp án: {show(want)}</p>}
            </Part>
          );
        })}
      </ul>
    );
  }

  if (question.type === "ordering") {
    const { items } = question.content;
    const order = answer?.order ?? [];
    return (
      <>
        <p className="mb-2 font-semibold">Thứ tự đúng</p>
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {question.key.order.map((id, i) => {
            const at = order.indexOf(id);
            const isRight = !who || sameText(items, order[i], id);
            return (
              <Part key={id} result={isRight || at >= 0 ? isRight : undefined} label={`${i + 1}.`}>
                <Content text={items.find((item) => item.id === id)?.text ?? ""} />
                {!isRight && <p>{at < 0 ? "Chưa xếp" : `Đã xếp ở vị trí ${at + 1}`}</p>}
              </Part>
            );
          })}
        </ol>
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
  ungraded: { icon: ClockIcon, text: "Chờ giáo viên chấm", color: "text-partial", fill: "bg-notice" },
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
      {question.points > 0 && ( // ôn tập thì không có điểm
        <span className="ml-auto">
          {question.score === null
            ? `Tối đa ${points(question.points)} điểm`
            : `${question.score > 0 ? "+" : ""}${points(question.score)} điểm`}
        </span>
      )}
    </div>
  );
}

export function Explanation({ question }: { question: ResultQuestion }) {
  if (!question.explanation) return null;
  return (
    <div className="mt-4">
      <h4 className="mb-1 font-semibold">{question.type === "essay" ? "Lời giải mẫu" : "Giải thích"}</h4>
      <Content text={question.explanation} />
    </div>
  );
}
