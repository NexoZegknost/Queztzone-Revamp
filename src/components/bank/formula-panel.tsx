"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { mathError } from "@/lib/math";
import { Panel, PanelButtons } from "./panel";

// [tên, mã chèn, mặt nút, đặt trên dòng riêng]. @ là chỗ đặt phần đang chọn hoặc con trỏ.
type Key = [name: string, code: string, face?: string, block?: boolean];
const KEYS: Record<string, Key[]> = {
  "Cơ bản": [
    ["Phân số", "\\dfrac{@}{}", "\\frac{a}{b}"],
    ["Số mũ", "^{@}", "x^n"],
    ["Chỉ số dưới", "_{@}", "x_n"],
    ["Căn bậc hai", "\\sqrt{@}", "\\sqrt{x}"],
    ["Căn bậc n", "\\sqrt[n]{@}", "\\sqrt[n]{x}"],
    ["Ngoặc tự co giãn", "\\left( @ \\right)", "\\left(x\\right)"],
    ["Giá trị tuyệt đối", "\\left| @ \\right|", "|x|"],
    ["Nhân", "\\cdot "],
    ["Cộng trừ", "\\pm "],
    ["Hệ phương trình", "\\begin{cases} @ \\\\  \\end{cases}", "\\begin{cases}a\\\\b\\end{cases}"],
    ["Chữ thường", "\\text{@}", "\\text{chữ}"],
  ],
  "So sánh, tập hợp": [
    ["Nhỏ hơn hoặc bằng", "\\le "],
    ["Lớn hơn hoặc bằng", "\\ge "],
    ["Khác", "\\ne "],
    ["Xấp xỉ", "\\approx "],
    ["Thuộc", "\\in "],
    ["Không thuộc", "\\notin "],
    ["Tập con", "\\subset "],
    ["Hợp", "\\cup "],
    ["Giao", "\\cap "],
    ["Tập rỗng", "\\varnothing "],
    ["Tập số thực", "\\mathbb{R} "],
    ["Suy ra", "\\Rightarrow "],
    ["Tương đương", "\\Leftrightarrow "],
    ["Vô cực", "\\infty "],
  ],
  "Giải tích": [
    ["Giới hạn", "\\lim_{x \\to @} ", "\\lim\\limits_{x\\to a}"],
    ["Tổng", "\\sum_{@}^{} ", "\\sum\\limits_{i=1}^{n}"],
    ["Nguyên hàm", "\\int @ \\, dx", "\\int f\\,dx"],
    ["Tích phân", "\\int_{@}^{}  \\, dx", "\\int_a^b f\\,dx"],
    ["Lôgarit", "\\log_{@} ", "\\log_a x"],
    [
      "Bảng biến thiên",
      "\\begin{array}{c|ccccc} x & -\\infty & & 0 & & +\\infty \\\\ \\hline y' & & - & 0 & + & \\\\ \\hline y & +\\infty & \\searrow & @ & \\nearrow & +\\infty \\end{array}",
      "\\text{Bảng biến thiên}",
      true,
    ],
  ],
  "Hình học": [
    ["Vectơ", "\\overrightarrow{@}", "\\overrightarrow{AB}"],
    ["Góc", "\\widehat{@}", "\\widehat{ABC}"],
    ["Độ", "^\\circ ", "90^\\circ"],
    ["Tam giác", "\\triangle "],
    ["Vuông góc", "\\perp "],
    ["Song song", "\\parallel "],
    ["Cung", "\\overset{\\frown}{@}", "\\overset{\\frown}{AB}"],
  ],
  "Chữ Hi Lạp":
    "alpha beta gamma delta Delta varepsilon theta lambda mu pi rho sigma varphi omega Omega"
      .split(" ")
      .map((name): Key => [name, `\\${name} `]),
  "Hóa học": [
    ["Công thức hóa học", "\\ce{@}", "\\ce{H2SO4}"],
    ["Phản ứng", "\\ce{@ -> }", "\\ce{A -> B}"],
    ["Phản ứng thuận nghịch", "\\ce{@ <=> }", "\\ce{A <=> B}"],
    ["Phản ứng có điều kiện", "\\ce{@ ->[t^o] }", "\\ce{A ->[t^o] B}"],
    ["Ion", "\\ce{SO4^2-}"],
    ["Đồng vị", "\\ce{^{23}_{11}Na}"],
  ],
};

/** Bỏ dấu $ dán kèm và dòng trống, vì cả hai đều cắt công thức trong Markdown. */
const clean = (tex: string) =>
  tex
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\n\s*\n/g, "\n")
    .trim();

export function FormulaPanel({
  tex: initial,
  block: initialBlock,
  editing,
  onDone,
  onClose,
}: {
  tex: string;
  block: boolean;
  editing: boolean;
  onDone: (markdown: string, block: boolean) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState("Cơ bản");
  const [tex, setTex] = useState(initial);
  const [block, setBlock] = useState(initialBlock);
  const input = useRef<HTMLTextAreaElement>(null);
  const code = clean(tex);
  const error = code.includes("$")
    ? "Trong công thức không dùng được dấu $."
    : code && mathError(code, block);
  const off = !code || !!error;
  const done = () =>
    !off && onDone(block ? `$$\n${code}\n$$` : `$${code.replace(/\s*\n\s*/g, " ")}$`, block);

  function put([, insert, , onOwnLine]: Key) {
    const box = input.current!;
    const { selectionStart: start, selectionEnd: end } = box;
    const picked = tex.slice(start, end);
    const at = insert.indexOf("@");
    const added = insert.replace("@", () => picked);
    let caret = at < 0 ? added.length : at + picked.length;
    const nextGap = picked ? added.indexOf("{}", caret) : -1;
    if (nextGap >= 0) caret = nextGap + 1;
    flushSync(() => {
      setTex(tex.slice(0, start) + added + tex.slice(end));
      if (onOwnLine) setBlock(true);
    });
    box.focus();
    box.setSelectionRange(start + caret, start + caret);
  }

  return (
    <Panel title={editing ? "Sửa công thức" : "Chèn công thức"} onClose={onClose}>
      <div role="group" aria-label="Nhóm ký hiệu" className="flex flex-wrap gap-1.5">
        {Object.keys(KEYS).map((name) => (
          <Button
            key={name}
            variant={name === tab ? "default" : "outline"}
            aria-pressed={name === tab}
            onClick={() => setTab(name)}
            className="px-3.5 text-[15px] font-medium"
          >
            {name}
          </Button>
        ))}
      </div>
      <div role="group" aria-label="Ký hiệu" className="flex flex-wrap gap-1.5">
        {KEYS[tab].map((key) => (
          <Button
            key={key[0]}
            variant="outline"
            aria-label={key[0]}
            title={key[0]}
            onClick={() => put(key)}
            className="min-h-12 min-w-13 rounded-lg border-border px-2.5 font-normal"
          >
            <span aria-hidden>
              <Content inline text={`$${(key[2] ?? key[1]).trim()}$`} />
            </span>
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block min-w-0">
          <span className="mb-1 block font-semibold">Mã LaTeX</span>
          <Textarea
            ref={input}
            autoFocus
            value={tex}
            onChange={(e) => setTex(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                done();
              }
            }}
            spellCheck={false}
            autoCapitalize="off"
            aria-invalid={!!error}
            className="min-h-30 font-mono"
          />
        </label>
        <div className="min-w-0">
          <div className="mb-1 font-semibold">Hiển thị</div>
          <div
            aria-live="polite"
            className="grid min-h-30 place-items-center overflow-x-auto rounded-lg border px-3 py-2.5 text-xl"
          >
            {!off && <Content text={block ? `$$\n${code}\n$$` : `$${code}$`} className="max-w-full" />}
          </div>
        </div>
      </div>
      {error && <p className="font-medium text-destructive">{error}</p>}
      <PanelButtons onClose={onClose} onDone={done} off={off} verb={editing ? "Cập nhật" : "Chèn"}>
        <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={block}
            onChange={(e) => setBlock(e.target.checked)}
            className="size-5 accent-primary"
          />
          Đặt trên dòng riêng
        </label>
      </PanelButtons>
    </Panel>
  );
}
