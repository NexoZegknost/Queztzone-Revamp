"use client";

import { Button } from "@/components/ui/button";
import { newOption, type Matching } from "@/lib/bank";
import { Field, type OpenPanel } from "./field";

const MAX_ITEMS = 10;

/** Mỗi hàng là một cặp đúng, bên dưới là các vế phải gây nhiễu. */
export function MatchingFields({
  value: { content, answer },
  onChange,
  panel,
  onPanel,
}: {
  value: Matching;
  onChange: (change: Partial<Pick<Matching, "content" | "answer">>) => void;
  panel: OpenPanel | null;
  onPanel: (panel: OpenPanel | null) => void;
}) {
  const { left, right } = content;
  const { pairs } = answer;
  const extras = right.filter(({ id }) => !Object.values(pairs).includes(id));
  const field = (side: "left" | "right", id: string, name: string) => (
    <Field
      id={id}
      name={name}
      hint={name}
      value={content[side].find((o) => o.id === id)?.text ?? ""}
      onChange={(text) =>
        onChange({ content: { ...content, [side]: content[side].map((o) => (o.id === id ? { ...o, text } : o)) } })
      }
      panel={panel}
      onPanel={onPanel}
    />
  );
  const remove = (label: string, leftId: string | undefined, rightId: string) => (
    <Button
      variant="ghost"
      aria-label={label}
      onClick={() => {
        if (panel && [leftId, rightId].includes(panel.field)) onPanel(null);
        const rest = Object.fromEntries(Object.entries(pairs).filter(([id]) => id !== leftId));
        onChange({
          content: {
            left: left.filter((o) => o.id !== leftId),
            // Vế phải còn được cặp khác dùng thì giữ lại.
            right: right.filter((o) => o.id !== rightId || Object.values(rest).includes(rightId)),
          },
          answer: { pairs: rest },
        });
      }}
      className="rounded-lg px-2 text-[15px] text-destructive"
    >
      Xóa
    </Button>
  );
  return (
    <div>
      <h2 className="text-[17px] font-bold">Các cặp đúng</h2>
      <p className="text-muted-foreground">Vế phải luôn được xếp lẫn khi học sinh làm bài.</p>
      <ol className="mt-2 space-y-4">
        {left.map(({ id }, i) => (
          <li key={id} className="grid gap-2 rounded-[14px] border p-3 sm:grid-cols-2">
            <div className="flex items-center justify-between sm:col-span-2">
              <b>Cặp {i + 1}</b>
              {left.length > 2 && remove(`Xóa cặp ${i + 1}`, id, pairs[id])}
            </div>
            {field("left", id, `Vế trái ${i + 1}`)}
            {pairs[id] && field("right", pairs[id], `Vế phải ${i + 1}`)}
          </li>
        ))}
      </ol>
      {extras.length > 0 && <h3 className="mt-4 mb-1.5 font-semibold">Vế phải gây nhiễu</h3>}
      <ul className="space-y-3">
        {extras.map(({ id }, i) => (
          <li key={id} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">{field("right", id, `Vế gây nhiễu ${i + 1}`)}</div>
            {remove(`Xóa vế gây nhiễu ${i + 1}`, undefined, id)}
          </li>
        ))}
      </ul>
      {right.length < MAX_ITEMS && (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {left.length < MAX_ITEMS && (
            <Button
              variant="outline"
              onClick={() => {
                const [l, r] = [newOption(), newOption()];
                onChange({
                  content: { left: [...left, l], right: [...right, r] },
                  answer: { pairs: { ...pairs, [l.id]: r.id } },
                });
              }}
            >
              Thêm cặp
            </Button>
          )}
          <Button variant="outline" onClick={() => onChange({ content: { left, right: [...right, newOption()] } })}>
            Thêm vế gây nhiễu
          </Button>
        </div>
      )}
    </div>
  );
}
