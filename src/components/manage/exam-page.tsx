"use client";

import Link from "next/link";
import { use } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Leaderboard } from "@/components/exam/leaderboard";
import { Fresh } from "@/components/fresh";
import { useApi } from "@/hooks/use-api";
import type { Me } from "@/lib/api";
import { newSettings, type OwnExam, type Package } from "@/lib/manage";
import { cn } from "@/lib/utils";
import { Attempts } from "./attempts";
import { Essays } from "./essays";
import { ExamForm } from "./exam-form";
import { Feedback } from "./feedback";
import { textLink } from "./fields";
import { Invitations } from "./invitations";
import { Joinkeys } from "./joinkeys";
import { Prints } from "./prints";
import { Statistics } from "./statistics";
import { Submission } from "./submission";

const TABS = [
  ["", "Thiết lập"],
  ["luot-lam", "Lượt làm"],
  ["cham-bai", "Chấm tự luận"],
  ["thong-ke", "Thống kê"],
  ["ma-lam-bai", "Mã làm bài"],
  ["xep-hang", "Bảng xếp hạng"],
  ["nguoi-duoc-moi", "Người được mời"],
  ["gop-y", "Góp ý"],
  ["in-de", "In đề"],
] as const;

const Loading = () => <p className="loading text-muted-foreground">Đang tải bài kiểm tra…</p>;

export function ExamPage({ params, searchParams }: Pick<PageProps<"/bai-kiem-tra/[id]">, "params" | "searchParams">) {
  const { id } = use(params);
  const { muc, luot, package: packageId } = use(searchParams);
  return (
    <Fresh key={`${id} ${muc} ${luot}`}>
      {id === "moi" ? <Settings wanted={String(packageId)} /> : <LoadExam id={id} tab={String(muc ?? "")} attempt={luot && String(luot)} />}
    </Fresh>
  );
}

/** Trên điện thoại hàng mục dài hơn màn hình, nên cuộn tới mục đang mở. */
const showTab = (link: HTMLAnchorElement | null) => link?.parentElement?.scrollTo({ left: link.offsetLeft - 48 });

export type TabLinks = (guard?: Pick<Parameters<typeof Link>[0], "onNavigate">) => React.ReactNode;

function LoadExam({ id, tab, attempt }: { id: string; tab: string; attempt?: string }) {
  const { data: exam, error, reload } = useApi<OwnExam>(`/manage/exams/${encodeURIComponent(id)}`);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!exam) return <Loading />;
  const tabs: TabLinks = (guard) => (
    <nav aria-label="Các mục của bài" className="mb-5 flex overflow-x-auto border-b sm:gap-1">
      {TABS.filter(([value]) => (value !== "xep-hang" || exam.mode === "arena") && (value !== "cham-bai" || exam.mode !== "arena")).map(([value, label]) => (
        <Link
          key={value}
          href={`/bai-kiem-tra/${id}${value && `?muc=${value}`}`}
          ref={tab === value ? showTab : undefined}
          aria-current={tab === value ? "page" : undefined}
          {...guard}
          className="flex min-h-11 flex-none items-center border-b-3 border-transparent px-1.5 font-medium sm:px-3.5 outline-ring focus-visible:-outline-offset-2 focus-visible:outline-2 aria-[current=page]:border-ring aria-[current=page]:font-semibold"
        >
          {label}
        </Link>
      ))}
      {exam.live && (
        <Link
          href={`/bai-kiem-tra/${id}/truc-tiep`}
          {...guard}
          className={cn(textLink, "ml-auto flex min-h-11 flex-none items-center px-1.5 sm:px-3.5")}
        >
          Phòng thi
        </Link>
      )}
    </nav>
  );
  if (!tab) return <Settings id={id} saved={exam} reload={reload} tabs={tabs} />;
  return (
    <>
      <Link href="/bai-kiem-tra" className={textLink}>
        Bài kiểm tra
      </Link>
      <h1 className="mt-1 mb-3 text-[28px]/tight font-extrabold wrap-anywhere">{exam.title}</h1>
      {tabs()}
      {attempt ? (
        <Submission examId={id} attemptId={attempt} />
      ) : tab === "thong-ke" ? (
        <Statistics id={id} title={exam.title} />
      ) : tab === "cham-bai" ? (
        <Essays id={id} />
      ) : tab === "ma-lam-bai" ? (
        <Joinkeys id={id} exam={exam} />
      ) : tab === "xep-hang" ? (
        <Leaderboard code={exam.code} />
      ) : tab === "nguoi-duoc-moi" ? (
        <Invitations id={id} exam={exam} />
      ) : tab === "gop-y" ? (
        <Feedback id={id} />
      ) : tab === "in-de" ? (
        <Prints id={id} />
      ) : (
        <Attempts id={id} exam={exam} />
      )}
    </>
  );
}

function Settings({
  wanted,
  ...props
}: {
  /** Gói chọn sẵn cho bài mới. */
  wanted?: string;
  id?: string;
  saved?: OwnExam;
  reload?: () => void;
  tabs?: TabLinks;
}) {
  const packages = useApi<{ packages: Package[] }>("/packages");
  const { data: me } = useApi<Me>("/me");
  if (packages.error) return <LoadError error={packages.error} reload={packages.reload} />;
  if (!packages.data) return <Loading />;
  const list = packages.data.packages;
  if (!list.length)
    return (
      <p>
        Bài kiểm tra lấy câu hỏi từ một gói, mà bạn chưa có gói nào.{" "}
        <Link href="/goi-cau-hoi/moi" className={textLink}>
          Tạo gói câu hỏi
        </Link>
      </p>
    );
  const initial = props.saved ?? newSettings((list.find((p) => p.id === wanted) ?? list[0]).id);
  return <ExamForm {...props} initial={initial} packages={list} owner={me?.name ?? ""} />;
}
