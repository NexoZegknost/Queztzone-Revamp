"use client";

import Link from "next/link";
import { memo, use, useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { QuestionCard, SharedPrompt } from "@/components/exam/question";
import { scoringRules } from "@/components/exam/rules";
import { Fresh } from "@/components/fresh";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { groupLabel } from "@/lib/layout";
import { keyText, versionQuestions, type PrintedPaper } from "@/lib/print";
import { textLink } from "./fields";

const EMPTY = { answer: null, marked: false };
const ignore = () => {};
/** Số mã đề trên mỗi bảng đáp án, để cột đủ rộng cho câu đúng sai. */
const COLUMNS = 6;

export function PrintPage({ params }: Pick<PageProps<"/bai-kiem-tra/[id]/in/[print]">, "params">) {
  const { id, print } = use(params);
  return (
    <Fresh key={print}>
      <Load exam={id} id={print} />
    </Fresh>
  );
}

function Load({ exam, id }: { exam: string; id: string }) {
  const { data: paper, error, reload } = useApi<PrintedPaper>(`/manage/prints/${encodeURIComponent(id)}`);
  const [part, setPart] = useState("all");
  if (error)
    return (
      <main className="px-4 py-14">
        <LoadError error={error} reload={reload} />
      </main>
    );
  if (!paper) return <p className="loading p-5 text-muted-foreground">Đang tải đề in…</p>;
  const shown = paper.versions.filter(({ code }) => part === "all" || part === "papers" || part === code);
  const withKeys = part === "all" || part === "key";

  return (
    <>
      {/* Chrome đếm trang liền qua các mã đề và không đặt lại được, nên chỉ ghi số trang khi in một mã. */}
      <style>
        {shown
          .map(
            ({ code }) =>
              `@page de-${code} { @bottom-center { content: "Mã đề ${code}"${part === code ? ' " - Trang " counter(page)' : ""}; color: #141414; } }`,
          )
          .join("\n")}
      </style>
      <header className="sticky top-0 z-20 border-b bg-background px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center gap-2.5">
          <Link href={`/bai-kiem-tra/${exam}?muc=in-de`} className={`${textLink} mr-auto`}>
            Về bài kiểm tra
          </Link>
          <NativeSelect aria-label="Phần cần in" value={part} onChange={(e) => setPart(e.target.value)} className="w-60">
            <option value="all">Mọi mã đề và đáp án</option>
            <option value="papers">Mọi mã đề</option>
            <option value="key">Chỉ đáp án</option>
            {paper.versions.map(({ code }) => (
              <option key={code} value={code}>
                Mã đề {code}
              </option>
            ))}
          </NativeSelect>
          <Button onClick={() => print()}>In hoặc lưu PDF</Button>
        </div>
      </header>
      <main className="overflow-x-auto print:overflow-visible">
        {shown.map((version) => (
          <Sheets key={version.code} paper={paper} version={version} />
        ))}
        {withKeys && <Keys paper={paper} />}
      </main>
    </>
  );
}

const Sheets = memo(function Sheets({
  paper,
  version,
}: {
  paper: PrintedPaper;
  version: PrintedPaper["versions"][number];
}) {
  const questions = versionQuestions(paper, version);
  const rules = scoringRules({
    ...paper,
    questionTypes: [...new Set(questions.map((q) => q.type))],
    hasMultipleAnswers: questions.some((q) => q.type === "multiple_choice" && q.content.multiple),
  });
  return (
    <section aria-label={`Mã đề ${version.code}`} className="sheet paper font-paper" style={{ page: `de-${version.code}` }}>
      <div className="mb-5 border-b pb-4">
        <h1 className="text-center text-2xl font-bold wrap-anywhere">{paper.title}</h1>
        <p className="mt-1 flex justify-between gap-4">
          <span>
            Đề có {questions.length} câu
            {paper.timeLimitMinutes && `, thời gian làm bài: ${paper.timeLimitMinutes} phút`}
          </span>
          <b>Mã đề {version.code}</b>
        </p>
        <p className="mt-4 flex gap-4">
          <Blank label="Họ và tên" className="flex-[3]" />
          <Blank label="Lớp" className="flex-1" />
        </p>
        <ul className="mt-4 list-disc pl-5 text-[0.9em]/[1.4]">
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
      <div className="space-y-4">
        {questions.map((q, i) => {
          const startsGroup = q.groupId && q.groupId !== questions[i - 1]?.groupId;
          const group = startsGroup && paper.groups.find((g) => g.id === q.groupId);
          const places = questions.flatMap((other, n) => (other.groupId === q.groupId ? [n] : []));
          return (
            <div key={q.number} className="space-y-4">
              {group && <SharedPrompt group={group} label={groupLabel(places)} paper />}
              <QuestionCard
                question={{ ...q, position: i + 1, penalty: 0, answer: null, marked: false }}
                entry={EMPTY}
                onEntry={ignore}
                disabled
                paper
                written
                markable={false}
              />
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center font-bold">HẾT</p>
    </section>
  );
});

const Blank = ({ label, className }: { label: string; className: string }) => (
  <span className={`flex items-end gap-2 ${className}`}>
    {label}: <span className="flex-1 border-b border-dotted" />
  </span>
);

function Keys({ paper }: { paper: PrintedPaper }) {
  const columns = paper.versions.map((v) => ({ code: v.code, keys: versionQuestions(paper, v).map(keyText) }));
  const tables = Array.from({ length: Math.ceil(columns.length / COLUMNS) }, (_, i) =>
    columns.slice(i * COLUMNS, (i + 1) * COLUMNS),
  );
  return (
    <section aria-label="Đáp án" className="sheet paper font-paper">
      <h1 className="text-center text-2xl font-bold wrap-anywhere">Đáp án: {paper.title}</h1>
      {tables.map((versions) => (
        <table key={versions[0].code} className="mt-5 w-full table-fixed border-collapse text-center [&_:is(th,td)]:border [&_:is(th,td)]:px-1.5 [&_:is(th,td)]:py-0.5">
          <thead>
            <tr>
              <th scope="col" className="w-14">
                Câu
              </th>
              {versions.map(({ code }) => (
                <th key={code} scope="col">
                  Mã {code}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paper.questions.map((_, row) => (
              <tr key={row}>
                <th scope="row">{row + 1}</th>
                {versions.map(({ code, keys }) => (
                  <td key={code} className="wrap-anywhere">
                    {keys[row]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </section>
  );
}
