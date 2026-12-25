"use client";

import Link from "next/link";
import { Content } from "@/components/content";
import { Choices } from "@/components/exam/choices";
import { Matching } from "@/components/exam/matching";
import { Statements } from "@/components/exam/statements";
import { card, textLink } from "@/components/manage/fields";
import { showNumber } from "@/lib/answer";
import { TYPE, type SavedQuestion } from "@/lib/bank";

const ignore = () => {};
const shown = { disabled: true, paper: false, labelledBy: "de", onChange: ignore };

/** Câu trong ngân hàng của người khác: xem được đáp án và lời giải, không sửa được. */
export function SharedQuestion({ value }: { value: SavedQuestion }) {
  const step = (number: number | null, label: string) =>
    number !== null && (
      <Link href={`/ngan-hang/cau/${number}`} className={textLink}>
        {label}
      </Link>
    );
  return (
    <main className="mx-auto max-w-200 space-y-4 px-4 py-6">
      <div className="flex flex-wrap justify-between gap-x-5 gap-y-2">
        <Link href={`/ngan-hang?bank=${value.bankId}`} className={textLink}>
          Ngân hàng câu hỏi
        </Link>
        <span className="flex gap-5">
          {step(value.previous, "Câu trước")}
          {step(value.next, "Câu tiếp")}
        </span>
      </div>
      <h1 className="text-2xl font-extrabold">Câu #{value.number}</h1>
      <p className="text-muted-foreground">
        {TYPE[value.type]}, {value.level ? `mức độ ${value.level}` : "chưa có mức độ"}. Câu này được chia sẻ với bạn nên chỉ xem được. Muốn
        sửa, hãy chép câu về ngân hàng của bạn.
      </p>
      <article className={`${card} space-y-4.5`}>
        {value.group && <Content text={value.group.prompt} className="border-b pb-4.5" />}
        <div id="de">
          <Content
            text={value.prompt}
            blank={
              value.type === "fill_blank"
                ? (id) => (
                    <b className="rounded-md bg-success-muted px-2">
                      ({id}) {value.answer.blanks[id]?.join(" hoặc ") || "chưa có"}
                    </b>
                  )
                : undefined
            }
            className="text-xl font-semibold"
          />
        </div>
        {value.type !== "essay" && (
          <p className="text-muted-foreground">
            {value.type === "fill_blank"
              ? `Đáp án đúng nằm trong các chỗ trống${value.content.caseSensitive ? ", có phân biệt chữ hoa và chữ thường" : ""}.`
              : value.type === "ordering"
                ? "Thứ tự đúng:"
                : "Đáp án đúng:"}
          </p>
        )}
        {value.type === "multiple_choice" ? (
          <Choices content={value.content} selected={value.answer.correct} {...shown} />
        ) : value.type === "true_false" ? (
          <Statements statements={value.content.statements} chosen={value.answer.statements} {...shown} />
        ) : value.type === "matching" ? (
          <Matching content={value.content} pairs={value.answer.pairs} {...shown} />
        ) : value.type === "ordering" ? (
          <ol className="space-y-2">
            {value.answer.order.map((id, i) => (
              <li key={id} className="flex gap-2">
                <b>{i + 1}.</b>
                <Content text={value.content.items.find((item) => item.id === id)?.text ?? ""} className="min-w-0 flex-1" />
              </li>
            ))}
          </ol>
        ) : value.type === "numeric" ? (
          <p className="text-lg font-bold">{showNumber(value.answer.value) || "Chưa có"}</p>
        ) : null}
        {value.explanation.trim() && (
          <div className="rounded-[14px] bg-accent p-4">
            <h2 className="mb-1 font-semibold">{value.type === "essay" ? "Lời giải mẫu" : "Giải thích"}</h2>
            <Content text={value.explanation} />
          </div>
        )}
      </article>
    </main>
  );
}
