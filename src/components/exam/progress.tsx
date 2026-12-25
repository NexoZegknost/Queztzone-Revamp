"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Panel, ProgressChart, ShareBars, Tiles } from "@/components/charts";
import { textLink } from "@/components/manage/fields";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { TYPE } from "@/lib/answer";
import type { Mode } from "@/lib/api";
import { duration, modeNames } from "@/lib/format";
import { byLevel, groupShares, levelLabel, NO_CHAPTER, percent, type Progress as Data } from "@/lib/stats";

const ENOUGH = 3; // ít câu hơn thì chưa nói được chương đó mạnh hay yếu

export function Progress() {
  const { data, error, reload } = useApi<Data>("/me/progress");
  const [mode, setMode] = useState<Mode | "">("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tính tiến bộ…</p>;

  const { attempts, skills } = data;
  const heading = <h1 className="mb-5 text-[28px]/tight font-extrabold">Tiến bộ</h1>;
  if (!data.submitted)
    return (
      <>
        {heading}
        <p className="text-muted-foreground">
          Chưa có bài nào. Biểu đồ hiện ở đây sau khi bạn đăng nhập và nộp bài đầu tiên.{" "}
          <Link href="/" className={textLink}>
            Chọn bài để làm
          </Link>
        </p>
      </>
    );

  const shares = attempts.map((a) => a.score / a.maxScore);
  const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
  const modes = [...new Set(attempts.map((a) => a.mode))];
  const shown = attempts.filter((a) => !mode || a.mode === mode);
  const chapters = groupShares(skills, (s) => ({ label: s.chapter ?? NO_CHAPTER, note: s.bank })).sort((a, b) => a.credit - b.credit);
  const known = chapters.filter((c) => c.count >= ENOUGH && c.label !== NO_CHAPTER);
  const [weakest, strongest] = [known[0], known.at(-1)];
  return (
    <>
      {heading}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Tiles
          tiles={[
            { label: "Bài đã nộp", value: String(data.submitted) },
            { label: "Kết quả trung bình", value: shares.length ? percent(mean(shares)) : "Chưa có", note: "của điểm tối đa" },
            ...(shares.length > 5 ? [{ label: "5 bài gần nhất", value: percent(mean(shares.slice(-5))), note: "của điểm tối đa" }] : []),
            { label: "Tổng thời gian làm", value: duration(Math.round(data.seconds / 60) * 60 || data.seconds) },
          ]}
        />
        {attempts.length < data.submitted && attempts.length < 100 && (
          <p className="rounded-[14px] bg-accent px-3.5 py-2.5">
            {data.submitted - attempts.length} bài chưa công bố điểm nên chưa có trong biểu đồ.
          </p>
        )}
        {attempts.length > 0 && (
          <Panel title="Kết quả theo thời gian" note="Phần trăm của điểm tối đa. Chọn một chấm để xem lại bài đó.">
            {modes.length > 1 && (
              <NativeSelect
                aria-label="Chế độ"
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode | "")}
                className="mb-6 w-auto"
              >
                <option value="">Mọi chế độ</option>
                {modes.map((m) => (
                  <option key={m} value={m}>
                    {modeNames[m]}
                  </option>
                ))}
              </NativeSelect>
            )}
            <ProgressChart attempts={shown} />
          </Panel>
        )}
        {skills.length ? (
          <>
            <h2 className="mt-2 text-[22px] font-bold">Điểm mạnh và điểm yếu</h2>
            <p className="-mt-3 text-muted-foreground">
              Tỉ lệ đúng ở lần trả lời gần nhất của mỗi câu, trong các bài đã công bố đáp án.
              {weakest && strongest && weakest.credit < strongest.credit && (
                <>
                  {" "}
                  Bạn vững nhất ở <b className="text-foreground">{strongest.label}</b>, nên ôn thêm{" "}
                  <b className="text-foreground">{weakest.label}</b>.
                </>
              )}
            </p>
            {skills.some((s) => s.chapter) && (
              <Panel title="Theo chương" note="Chương yếu nhất ở trên">
                <ShareBars shares={chapters} />
              </Panel>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <Panel title="Theo mức độ" note="Từ dễ đến khó">
                <ShareBars shares={groupShares(byLevel(skills), levelLabel)} />
              </Panel>
              <Panel title="Theo dạng câu">
                <ShareBars shares={groupShares(skills, (s) => ({ label: TYPE[s.type] ?? "Dạng khác" }))} />
              </Panel>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground">Phần điểm mạnh, điểm yếu hiện khi có bài đã công bố đáp án.</p>
        )}
      </div>
    </>
  );
}
