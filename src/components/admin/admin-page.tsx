"use client";

import Link from "next/link";
import { use } from "react";
import { Exams } from "./exams";
import { Lecturers } from "./lecturers";

const TABS = [
  ["", "Giáo viên"],
  ["bai", "Bài kiểm tra"],
] as const;

export function AdminPage({ searchParams }: Pick<PageProps<"/quan-tri">, "searchParams">) {
  const tab = use(searchParams).muc === "bai" ? "bai" : "";
  return (
    <>
      <h1 className="mb-3 text-[28px]/tight font-extrabold">Quản trị</h1>
      <nav aria-label="Các mục quản trị" className="mb-5 flex border-b sm:gap-1">
        {TABS.map(([value, label]) => (
          <Link
            key={value}
            href={`/quan-tri${value && `?muc=${value}`}`}
            aria-current={tab === value ? "page" : undefined}
            className="flex min-h-11 items-center border-b-3 border-transparent px-3.5 font-medium outline-ring focus-visible:-outline-offset-2 focus-visible:outline-2 aria-[current=page]:border-ring aria-[current=page]:font-semibold"
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab ? <Exams /> : <Lecturers />}
    </>
  );
}
