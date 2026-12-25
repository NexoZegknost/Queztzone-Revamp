"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { CodeForm } from "@/components/code-form";
import { card } from "@/components/manage/fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import type { AssignedExam, JoinedClass } from "@/lib/classes";
import { dateTime, modeNames, points } from "@/lib/format";

export function JoinedClasses() {
  const { data, error, reload } = useApi<{ classes: JoinedClass[] }>("/classes");
  const [failure, setFailure] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải lớp của bạn…</p>;

  async function leave(c: JoinedClass) {
    if (!confirm(`Rời lớp “${c.title}”? Bạn không thấy bài được giao cho lớp nữa. Bài đã làm vẫn còn.`)) return;
    setFailure("");
    try {
      await api(`/classes/${c.id}`, { method: "DELETE" });
    } catch (error) {
      setFailure(errorText(error));
    }
    reload();
  }

  return (
    <>
      <h1 className="mb-5 text-[28px]/tight font-extrabold">Lớp đang học</h1>
      {failure && (
        <p role="alert" className="mb-3 font-medium text-destructive">
          {failure}
        </p>
      )}
      <div className="space-y-4">
        {data.classes.map((c) => (
          <section key={c.id} className={card}>
            <div className="mb-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <h2 className="text-xl font-bold wrap-anywhere">{c.title}</h2>
                <p className="wrap-anywhere text-muted-foreground">
                  {c.owner}.{" "}
                  {c.exams.length > 0 && `Đã nộp ${c.exams.filter((e) => e.submitted).length}/${c.exams.length} bài.`}
                </p>
              </div>
              <Button variant="ghost" aria-label={`Rời lớp ${c.title}`} onClick={() => leave(c)}>
                Rời lớp
              </Button>
            </div>
            {!c.exams.length && <p className="text-muted-foreground">Giáo viên chưa giao bài nào.</p>}
            <ul className="divide-y">
              {c.exams.map((e) => (
                <Assigned key={e.code} exam={e} />
              ))}
            </ul>
          </section>
        ))}
        <section className={card}>
          <CodeForm label="Vào lớp bằng mã" hint="Nhập mã lớp giáo viên gửi, bắt đầu bằng LH." action="Vào lớp" />
        </section>
      </div>
    </>
  );
}

function Assigned({ exam: e }: { exam: AssignedExam }) {
  const todo = e.state === "open" && !e.submitted;
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-[2_1_220px]">
        <h3 className="font-bold wrap-anywhere">{e.title}</h3>
        <p className="text-sm text-muted-foreground">
          {e.mode !== "exam" && `${modeNames[e.mode]}. `}
          {e.state === "not_open"
            ? `Mở lúc ${dateTime(e.opensAt!)}.`
            : e.closesAt
              ? `${e.state === "closed" ? "Đã đóng lúc" : "Hạn nộp"} ${dateTime(e.closesAt)}.`
              : "Không có hạn nộp."}
        </p>
      </div>
      <p className="flex-[1_1_110px]">
        {e.running ? (
          <b>Đang làm dở</b>
        ) : e.score !== null ? (
          <b>
            {points(e.score)} / {points(e.maxScore!)}
          </b>
        ) : (
          <span className={todo ? "font-semibold" : "text-muted-foreground"}>{e.submitted ? "Đã nộp" : "Chưa nộp"}</span>
        )}
      </p>
      <Link
        href={`/bai/${e.code}`}
        aria-label={`${e.running ? "Làm tiếp" : todo ? "Làm bài" : "Xem"} ${e.title}`}
        className={buttonVariants({ variant: e.running || todo ? "default" : "secondary" })}
      >
        {e.running ? "Làm tiếp" : todo ? "Làm bài" : "Xem"}
      </Link>
    </li>
  );
}
