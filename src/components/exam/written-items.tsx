import { Content } from "@/components/content";
import type { Option, Question } from "@/lib/api";
import { letter } from "@/lib/layout";

const Item = ({ label, text, line }: { label: string; text: string; line?: boolean }) => (
  <li className="flex items-baseline gap-2 py-1">
    <b>{label}</b>
    <Content text={text} className="min-w-0 flex-1" />
    {line && <span className="w-12 flex-none border-b border-dotted" />}
  </li>
);
const lettered = (options: Option[]) => options.map(({ id, text }, i) => <Item key={id} label={`${letter(i)}.`} text={text} />);

/** Câu nối cặp, sắp xếp và tự luận trên giấy: học sinh viết bằng bút thay cho ô chọn, nút bấm và ô nhập. */
export function WrittenItems({ question }: { question: Extract<Question, { type: "matching" | "ordering" | "essay" }> }) {
  if (question.type === "essay")
    return Array.from({ length: 8 }, (_, i) => <div key={i} className="h-8 border-b border-dotted" />);
  if (question.type === "matching")
    return (
      <>
        <p className="italic">Viết chữ cái của vế nối được vào chỗ trống cạnh mỗi mục.</p>
        <div className="grid grid-cols-2 gap-x-8">
          <ol>
            {question.content.left.map(({ id, text }, i) => (
              <Item key={id} label={`${i + 1}.`} text={text} line />
            ))}
          </ol>
          <ul>{lettered(question.content.right)}</ul>
        </div>
      </>
    );
  return (
    <>
      <p className="italic">Viết các chữ cái theo đúng thứ tự, mục đầu tiên viết trước.</p>
      <ul>{lettered(question.content.items)}</ul>
      <p className="mt-2 flex items-end gap-2">
        Thứ tự: <span className="flex-1 border-b border-dotted" />
      </p>
    </>
  );
}
