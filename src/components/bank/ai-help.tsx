"use client";

import { SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";
import { copyQuestion, missingParts, optionsOf, type BankQuestion, type Saved, type Suggestion } from "@/lib/bank";
import { letter } from "@/lib/layout";

/** Nút gọi AI, kèm lý do chưa bấm được và lỗi. */
function Ask<T>({
  path,
  value,
  onResult,
  children,
}: {
  path: string;
  value: BankQuestion;
  onResult: (result: T) => void;
  children: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Lời giải không được gửi đi, nên lỗi trong lời giải không chặn nút.
  const question: BankQuestion = { ...value, explanation: "", status: "draft" };
  const missing = missingParts(question);
  const hasImage = [value.group?.prompt, value.prompt, ...optionsOf(value).map((o) => o.text)].some((t) =>
    t?.includes("!["),
  );

  async function ask() {
    setBusy(true);
    setError("");
    try {
      onResult(await api<T>(path, { method: "POST", body: question }));
    } catch (error) {
      setError(errorText(error));
    }
    setBusy(false);
  }

  return (
    <div>
      <Button variant="outline" disabled={busy || missing.length > 0} onClick={ask}>
        <SparklesIcon aria-hidden />
        {busy ? "AI đang viết…" : children}
      </Button>
      {missing.length > 0 && <p className="mt-1.5 text-muted-foreground">Chưa dùng được AI: {missing.join(", ")}.</p>}
      {hasImage && <p className="mt-1.5 text-muted-foreground">AI không xem được ảnh trong câu này.</p>}
      {error && (
        <p role="alert" className="mt-1.5 font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const CHECK = "AI có thể sai. Hãy kiểm tra trước khi dùng.";

export function SuggestExplanation({ value, onUse }: { value: BankQuestion; onUse: (explanation: string) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div className="space-y-3">
      <Ask<{ explanation: string }> path="/ai/explanation" value={value} onResult={(r) => setDraft(r.explanation)}>
        Viết lời giải bằng AI
      </Ask>
      {draft && (
        <section aria-label="Lời giải AI gợi ý" className="space-y-3 rounded-[14px] border-[1.5px] border-ring p-4">
          <p className="text-muted-foreground">{CHECK}</p>
          <Content text={draft} />
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button variant="outline" onClick={() => setDraft("")}>
              Bỏ
            </Button>
            <Button
              onClick={() => {
                onUse(draft);
                setDraft("");
              }}
            >
              {value.explanation.trim() ? "Thay lời giải hiện tại" : "Dùng lời giải này"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

export function SimilarQuestions({
  bankId,
  value,
  like,
  className,
}: {
  bankId: string;
  value: BankQuestion;
  /** Câu mới lấy chương, mức độ và nhóm của câu này. */
  like: BankQuestion;
  className: string;
}) {
  // Mỗi lần gợi ý là một danh sách mới, nên key có thêm số lần.
  const [result, setResult] = useState<{ round: number; questions: Suggestion[] }>({ round: 0, questions: [] });
  return (
    <section aria-label="Câu hỏi tương tự" className={className}>
      <h2 className="text-[22px] font-extrabold">Câu hỏi tương tự</h2>
      <p className="mb-3 text-muted-foreground">AI viết thêm vài câu cùng kiến thức. Câu bạn chọn được lưu thành nháp.</p>
      <Ask<{ questions: Suggestion[] }>
        path="/ai/similar"
        value={value}
        onResult={({ questions }) => setResult({ round: result.round + 1, questions })}
      >
        Gợi ý câu tương tự
      </Ask>
      {result.questions.length > 0 && <p className="mt-3 text-muted-foreground">{CHECK}</p>}
      <ul className="mt-3 space-y-3 empty:hidden">
        {result.questions.map((q, i) => (
          <SimilarQuestion key={`${result.round} ${i}`} bankId={bankId} question={q} like={like} />
        ))}
      </ul>
    </section>
  );
}

function SimilarQuestion({ bankId, question, like }: { bankId: string; question: Suggestion; like: BankQuestion }) {
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<number>();
  const [error, setError] = useState("");

  async function add() {
    setBusy(true);
    setError("");
    try {
      const body = copyQuestion({ ...like, ...question, type: "multiple_choice" });
      setAdded((await api<Saved>(`/banks/${bankId}/questions`, { method: "POST", body })).number);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 rounded-[14px] border p-4">
      <Content text={question.prompt} className="font-semibold" />
      <ol className="space-y-1.5">
        {question.content.options.map((o, i) => {
          const right = question.answer.correct.includes(o.id);
          return (
            <li key={o.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-bold">{letter(i)}.</span>
              <Content text={o.text} inline />
              {right && <span className="rounded-md bg-success-muted px-2 text-sm font-semibold text-success">Đáp án đúng</span>}
            </li>
          );
        })}
      </ol>
      {question.explanation && (
        <div className="rounded-[14px] bg-accent p-3.5">
          <Content text={question.explanation} />
        </div>
      )}
      {added ? (
        <p role="status" className="font-medium">
          Đã lưu nháp.{" "}
          <Link href={`/ngan-hang/cau/${added}`} target="_blank" className="underline underline-offset-4">
            Mở câu #{added}
          </Link>
        </p>
      ) : (
        <Button variant="outline" disabled={busy} onClick={add}>
          Thêm vào ngân hàng
        </Button>
      )}
      {error && (
        <p role="alert" className="font-medium text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
