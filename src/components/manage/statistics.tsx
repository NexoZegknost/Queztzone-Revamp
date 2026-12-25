"use client";

import { ChevronDownIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Histogram, OutcomeBar, OutcomeLegend, Panel, ShareBars, Tiles } from "@/components/charts";
import { Content, readBlank } from "@/components/content";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { TYPE } from "@/lib/answer";
import { duration, points } from "@/lib/format";
import { letter, statementLetter } from "@/lib/layout";
import { summary } from "@/lib/question-text";
import { byLevel, commonMistake, groupShares, levelLabel, NO_CHAPTER, numberText, percent, remarks, REVERSED, type ExamStats, type QuestionStat } from "@/lib/stats";
import { ExportScores } from "./export-scores";
import { card } from "./fields";

export function Statistics({ id, title }: { id: string; title: string }) {
  const { data: stats, error, reload } = useApi<ExamStats>(`/manage/exams/${id}/statistics`);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!stats) return <p className="loading text-muted-foreground">Đang tính thống kê…</p>;
  if (!stats.attempts)
    return <p className="text-muted-foreground">Chưa có ai nộp bài. Thống kê hiện ở đây khi có lượt nộp đầu tiên.</p>;

  const { maxScore, questions } = stats;
  const score = (share: number | null) =>
    share === null ? "Chưa có" : maxScore === null ? percent(share) : points(share * maxScore);
  const chapters = groupShares(questions, (q) => ({ label: q.chapter ?? NO_CHAPTER })).sort((a, b) => a.credit - b.credit);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">
          Tính trên {stats.attempts} lượt đã nộp, không kể các lượt luyện lại câu sai.
          {stats.ungraded > 0 && ` ${stats.ungraded} lượt còn chờ chấm nên chưa vào phần điểm.`}
        </p>
        <ExportScores id={id} title={title} />
      </div>
      <Tiles
        tiles={[
          { label: "Điểm trung bình", value: score(stats.average), note: maxScore === null ? "của điểm tối đa" : `trên ${points(maxScore)}` },
          { label: "Trung vị", value: score(stats.median), note: "một nửa số lượt đạt từ mức này" },
          { label: "Thấp nhất và cao nhất", value: `${score(stats.lowest)} – ${score(stats.highest)}` },
          { label: "Thời gian làm trung bình", value: duration(Math.round(stats.averageSeconds ?? 0)) },
        ]}
      />
      <Panel title="Phân bố điểm" note="Số lượt làm ở mỗi khoảng điểm">
        <Histogram counts={stats.histogram} maxScore={maxScore} />
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        {questions.some((q) => q.chapter) && (
          <Panel title="Theo chương" note="Tỉ lệ đúng, chương yếu nhất ở trên">
            <ShareBars shares={chapters} unit="lượt trả lời" />
          </Panel>
        )}
        <Panel title="Theo mức độ" note="Tỉ lệ đúng, từ dễ đến khó">
          <ShareBars shares={groupShares(byLevel(questions), levelLabel)} unit="lượt trả lời" />
        </Panel>
      </div>
      <Questions questions={questions} />
    </div>
  );
}

const ORDERS = {
  hard: ["Khó nhất trước", (a: QuestionStat, b: QuestionStat) => a.credit - b.credit],
  easy: ["Dễ nhất trước", (a: QuestionStat, b: QuestionStat) => b.credit - a.credit],
  number: ["Theo mã câu", (a: QuestionStat, b: QuestionStat) => a.number - b.number],
} as const;

function Questions({ questions }: { questions: QuestionStat[] }) {
  const [order, setOrder] = useState<keyof typeof ORDERS>("hard");
  return (
    <section>
      <div className="mt-2 mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="mb-1 text-[22px] font-bold">Từng câu hỏi</h2>
          <OutcomeLegend />
        </div>
        <NativeSelect
          aria-label="Thứ tự câu hỏi"
          value={order}
          onChange={(e) => setOrder(e.target.value as keyof typeof ORDERS)}
          className="w-auto"
        >
          {Object.entries(ORDERS).map(([value, [label]]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {questions.toSorted(ORDERS[order][1]).map((q) => (
          <li key={`${q.number} ${q.old} ${q.prompt}`}>
            <Question q={q} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Question({ q }: { q: QuestionStat }) {
  const [open, setOpen] = useState(false);
  const mistake = commonMistake(q);
  return (
    <details className={`${card} group`} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="-m-1 flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-2.5 rounded-lg p-1 outline-ring focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-[3_1_240px]">
          <p className="text-sm text-muted-foreground">
            #{q.number}, {TYPE[q.type] ?? "Dạng khác"}
            {q.level !== null && `, mức ${q.level}`}
            {q.old && ", bản trước khi sửa"}
          </p>
          <Content inline text={summary(q.prompt)} className="line-clamp-2 font-semibold" />
          {remarks(q).map((text) => (
            <span key={text} className="mt-1.5 mr-2 inline-flex items-center gap-1.5 rounded-full bg-notice px-2.5 py-0.5 text-sm font-medium">
              <TriangleAlertIcon aria-hidden className="size-4" />
              {text}
            </span>
          ))}
        </div>
        <div className="flex-[2_1_180px]">
          <p className="mb-1 flex justify-between gap-2 text-sm">
            <span>
              Đúng <b>{percent(q.credit)}</b>
            </span>
            <span className="text-muted-foreground">{q.count} lượt</span>
          </p>
          <OutcomeBar right={q.right} partial={q.partial} wrong={q.wrong} blank={q.blank} />
          {mistake && (
            <p className="mt-1 text-sm text-muted-foreground">
              Hay nhầm nhất: <b className="text-foreground">{mistake.name}</b> ({mistake.count} lượt)
            </p>
          )}
        </div>
        <ChevronDownIcon aria-hidden className="size-5 flex-none group-open:rotate-180" />
      </summary>
      {open && (
        <div className="mt-4 border-t pt-4">
          <Content
            text={q.prompt}
            blank={q.type === "fill_blank" ? readBlank : undefined}
            className="mb-3 text-lg font-semibold"
          />
          <TallyList q={q} />
          {q.count >= 20 && q.correlation !== null && (
            <p className="mt-3 text-sm text-muted-foreground">
              Tương quan với điểm cả bài: {points(q.correlation)}.{" "}
              {q.correlation < REVERSED
                ? "Người điểm cao lại hay sai câu này, nên đề hoặc đáp án có thể có lỗi."
                : q.correlation < 0.2
                  ? "Câu này ít phân biệt được người học tốt và chưa tốt."
                  : "Người điểm cao làm đúng câu này nhiều hơn, như mong đợi."}
            </p>
          )}
        </div>
      )}
    </details>
  );
}

const TALLY: Partial<Record<QuestionStat["type"], string>> = {
  multiple_choice: "Số lượt chọn từng phương án, theo thứ tự trong ngân hàng",
  true_false: "Số lượt trả lời đúng từng ý",
  numeric: "Đáp án và các đáp số hay ghi",
};

function TallyList({ q }: { q: QuestionStat }) {
  if (!q.tally.length) return null;
  return (
    <>
      <h3 className="mb-2 font-semibold">{TALLY[q.type]}</h3>
      <ul className="grid gap-2.5">
        {q.tally.map((row, i) => (
          <li key={i}>
            <div className="flex items-baseline gap-2">
              {q.type !== "numeric" && <b>{q.type === "true_false" ? `${statementLetter(i)})` : `${letter(i)}.`}</b>}
              {q.type === "numeric" ? (
                <span className="flex-1">{numberText(row.text)}</span>
              ) : (
                <Content inline text={row.text} className="min-w-0 flex-1" />
              )}
              <span className="flex-none text-sm">
                {q.type === "true_false" ? `Đáp án ${row.correct ? "Đúng" : "Sai"}` : row.correct && "Đáp án đúng"}
              </span>
              <span className="flex-none text-right tabular-nums">
                <b>{row.count}</b> ({percent(row.count / q.count)})
              </span>
            </div>
            <div aria-hidden className="mt-1 h-2.5 rounded-r-sm bg-muted">
              <div
                className={`h-full rounded-r-sm ${q.type === "true_false" || row.correct ? "bg-fill-right" : "bg-fill-wrong"}`}
                style={{ width: `${(row.count / q.count) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
