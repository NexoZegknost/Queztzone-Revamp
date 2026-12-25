"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Fresh } from "@/components/fresh";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { LEVELS, type Bank } from "@/lib/bank";
import { QUESTION_TYPE, type Package, type Part, type QuestionType, type Tried } from "@/lib/manage";
import { cn } from "@/lib/utils";
import { card, Cards, NumberField, SaveBar, textLink, useUnsaved } from "./fields";

const newPart = (): Part => ({ chapterId: null, level: null, type: null, draw: "random", groupSize: null, drawCount: 10, points: 1 });

export function PackageEditor({ params }: Pick<PageProps<"/goi-cau-hoi/[id]">, "params">) {
  const { id } = use(params);
  return <Fresh key={id}>{id === "moi" ? <Load /> : <LoadPackage id={id} />}</Fresh>;
}

const Loading = () => <p className="text-muted-foreground">Đang tải gói câu hỏi…</p>;

function LoadPackage({ id }: { id: string }) {
  const { data, error, reload } = useApi<Package>(`/packages/${encodeURIComponent(id)}`);
  if (error) return <LoadError error={error} reload={reload} />;
  return data ? <Load saved={data} /> : <Loading />;
}

function Load({ saved }: { saved?: Package }) {
  const { data, error, reload } = useApi<{ banks: Bank[] }>("/banks");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loading />;
  if (!data.banks.length)
    return (
      <p>
        Chưa có ngân hàng câu hỏi.{" "}
        <Link href="/ngan-hang" className={textLink}>
          Tạo ngân hàng
        </Link>
      </p>
    );
  return <Form banks={data.banks} saved={saved} />;
}

function Form({ banks, saved }: { banks: Bank[]; saved?: Package }) {
  const router = useRouter();
  const [value, setValue] = useState(() => ({
    title: saved?.title ?? "",
    bankId: saved?.bankId ?? banks[0].id,
    parts: saved?.parts ?? [newPart()],
  }));
  const [baseline, setBaseline] = useState(value);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [showPapers, setShowPapers] = useState(false);
  const { tried, problem, again } = useTry(value.bankId, value.parts);
  const guard = useUnsaved(JSON.stringify(value) !== JSON.stringify(baseline));
  const bank = banks.find((b) => b.id === value.bankId)!;

  const change = (next: Partial<typeof value>) => {
    setValue({ ...value, ...next });
    setMessage(undefined);
  };
  const changePart = (index: number, next: Partial<Part>) =>
    change({ parts: value.parts.map((p, i) => (i === index ? { ...p, ...next } : p)) });

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(undefined);
    try {
      const body = { title: value.title, parts: value.parts };
      if (saved) {
        await api(`/packages/${saved.id}`, { method: "PUT", body });
        setBaseline(value);
        setMessage({ text: "Đã lưu." });
      } else {
        const { id } = await api<{ id: string }>(`/banks/${value.bankId}/packages`, { method: "POST", body });
        return router.replace(`/goi-cau-hoi/${id}`); // giữ nút khóa, để bấm hai lần không tạo hai gói
      }
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    }
    setBusy(false);
  }

  async function remove() {
    if (!confirm(`Xóa gói “${saved!.title}”? Câu hỏi trong ngân hàng vẫn còn.`)) return;
    setBusy(true);
    try {
      await api(`/packages/${saved!.id}`, { method: "DELETE" });
      router.replace("/goi-cau-hoi");
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <Link href="/goi-cau-hoi" {...guard} className={textLink}>
        Gói câu hỏi
      </Link>
      <h1 className="mt-1 mb-5 text-[28px]/tight font-extrabold">{saved ? "Sửa gói câu hỏi" : "Gói câu hỏi mới"}</h1>
      {saved && saved.examCount > 0 && (
        <p className="mb-4 rounded-[14px] bg-accent px-3.5 py-2.5">
          Gói đang dùng trong {saved.examCount} bài kiểm tra. Thay đổi chỉ áp dụng cho các lượt làm bắt đầu sau khi lưu.
        </p>
      )}
      <section className={cn(card, "flex flex-wrap gap-4")}>
        <label className="min-w-0 flex-[2_1_260px]">
          <span className="mb-1.5 block font-semibold">Tên gói</span>
          <Input
            value={value.title}
            onChange={(e) => change({ title: e.target.value })}
            placeholder="Ví dụ: Ôn tập chương 1"
            required
            maxLength={200}
          />
        </label>
        <label className="min-w-0 flex-[1_1_200px]">
          <span className="mb-1.5 block font-semibold">Ngân hàng</span>
          <NativeSelect
            value={value.bankId}
            disabled={!!saved}
            onChange={(e) =>
              change({ bankId: e.target.value, parts: value.parts.map((p) => ({ ...p, chapterId: null, type: null })) })
            }
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </NativeSelect>
        </label>
      </section>

      {value.parts.map((part, i) => (
        <PartFields
          key={i}
          index={i}
          part={part}
          bank={bank}
          bankTypes={tried?.bankTypes ?? []}
          units={tried?.partUnits[i]}
          onChange={(next) => changePart(i, next)}
          onRemove={value.parts.length > 1 ? () => change({ parts: value.parts.filter((_, j) => j !== i) }) : undefined}
        />
      ))}
      <Button variant="outline" className="mt-4" onClick={() => change({ parts: [...value.parts, newPart()] })}>
        Thêm phần
      </Button>

      <section aria-label="Kết quả bốc câu" className={cn(card, "mt-5")}>
        <div role="status">
          {problem ? (
            <p className="font-medium text-destructive">{problem}</p>
          ) : (
            tried && (
              <p>
                <b>Mỗi đề có {tried.questionCount} câu.</b>
                {tried.splitAttempts !== null && ` Mỗi người làm được ${tried.splitAttempts} lần không trùng câu.`}
              </p>
            )
          )}
        </div>
        {problem && <p className="mt-1 text-sm text-muted-foreground">Gói vẫn lưu được nếu chỉ thiếu câu, nhưng chưa mở bài được.</p>}
        <Button
          variant="secondary"
          className="mt-3"
          disabled={!tried?.papers}
          onClick={() => {
            if (showPapers) again();
            setShowPapers(true);
          }}
        >
          {showPapers ? "Bốc thử lại" : "Bốc thử 2 lần"}
        </Button>
        {showPapers && tried?.papers && <Papers papers={tried.papers} once={tried.splitAttempts === 1} />}
      </section>

      <SaveBar message={message}>
        <Button type="submit" disabled={busy}>
          {saved ? "Lưu" : "Tạo gói"}
        </Button>
        {saved && saved.examCount === 0 && (
          <Button variant="ghost" className="text-destructive" disabled={busy} onClick={remove}>
            Xóa gói
          </Button>
        )}
      </SaveBar>
    </form>
  );
}

/** Hỏi server số câu phù hợp sau mỗi lần sửa. */
function useTry(bankId: string, parts: Part[]) {
  const key = JSON.stringify([bankId, parts]);
  const [state, setState] = useState<{ key: string; tried?: Tried; problem: string }>();
  const [round, setRound] = useState(0);
  const missing = parts.findIndex((p) => (p.draw !== "all" && !p.drawCount) || !p.points || p.groupSize === 0);
  useEffect(() => {
    if (missing >= 0) return;
    let live = true;
    const [bank, body] = JSON.parse(key);
    const timer = setTimeout(
      () =>
        api<Tried>(`/banks/${bank}/packages/try`, { method: "POST", body: { parts: body } }).then(
          (tried) => live && setState({ key, tried, problem: tried.problem }),
          (error) => live && setState({ key, problem: errorText(error) }),
        ),
      300,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, missing, round]);
  if (missing >= 0) return { problem: `Phần ${missing + 1}: nhập số lượng và điểm lớn hơn 0.`, again: () => {} };
  const current = state?.key === key ? state : undefined;
  return { tried: current?.tried, problem: current?.problem ?? "", again: () => setRound((n) => n + 1) };
}

function PartFields({
  index,
  part,
  bank,
  bankTypes,
  units,
  onChange,
  onRemove,
}: {
  index: number;
  part: Part;
  bank: Bank;
  bankTypes: QuestionType[];
  units?: number;
  onChange: (next: Partial<Part>) => void;
  onRemove?: () => void;
}) {
  const grouped = part.groupSize !== null;
  const unit = part.draw === "all" ? "câu hoặc nhóm" : grouped ? "nhóm" : "câu";
  const label = "min-w-0 flex-[1_1_170px]";
  const title = "mb-1.5 block font-semibold";
  return (
    <fieldset className={cn(card, "mt-4")}>
      <legend className="float-left mb-3 text-xl font-bold">Phần {index + 1}</legend>
      {onRemove && (
        <Button variant="ghost" className="float-right -mt-2 text-destructive" onClick={onRemove}>
          Xóa phần
        </Button>
      )}
      <div className="clear-both space-y-4">
        <Cards
          legend="Cách bốc"
          name={`draw-${index}`}
          value={part.draw}
          options={[
            { value: "all", label: "Toàn bộ", hint: "Lấy mọi câu và nhóm phù hợp" },
            { value: "random", label: "Ngẫu nhiên", hint: "Lần làm sau có thể trùng câu" },
            { value: "split", label: "Chia ra", hint: "Lần làm sau không trùng câu, người làm phải đăng nhập" },
          ]}
          onChange={(draw) =>
            onChange(draw === "all" ? { draw, groupSize: null, drawCount: null } : { draw, drawCount: part.drawCount ?? 10 })
          }
        />
        <div className="flex flex-wrap gap-4">
          <label className={label}>
            <span className={title}>Chương</span>
            <NativeSelect value={part.chapterId ?? ""} onChange={(e) => onChange({ chapterId: e.target.value || null })}>
              <option value="">Mọi chương</option>
              {bank.chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className={label}>
            <span className={title}>Mức độ</span>
            <NativeSelect value={part.level ?? ""} onChange={(e) => onChange({ level: Number(e.target.value) || null })}>
              <option value="">Mọi mức độ</option>
              {LEVELS.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </label>
          {!grouped && (bankTypes.length > 1 || part.type) && (
            <label className={label}>
              <span className={title}>Dạng câu</span>
              <NativeSelect
                value={part.type ?? ""}
                onChange={(e) => onChange({ type: (e.target.value || null) as QuestionType | null })}
              >
                <option value="">Mọi dạng</option>
                {Object.entries(QUESTION_TYPE).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-4">
          {part.draw !== "all" && (
            <>
              <label className={label}>
                <span className={title}>Lấy</span>
                <NativeSelect
                  value={grouped ? "group" : "single"}
                  onChange={(e) =>
                    onChange(e.target.value === "group" ? { groupSize: 5, type: null, drawCount: 1 } : { groupSize: null, drawCount: 10 })
                  }
                >
                  <option value="single">Câu đơn</option>
                  <option value="group">Nhóm câu hỏi</option>
                </NativeSelect>
              </label>
              {grouped && (
                <NumberField label="Số câu của mỗi nhóm" value={part.groupSize} onChange={(n) => onChange({ groupSize: n ?? 0 })} />
              )}
              <NumberField
                label={grouped ? "Số nhóm" : "Số câu"}
                value={part.drawCount}
                onChange={(drawCount) => onChange({ drawCount })}
              />
            </>
          )}
          <NumberField label="Điểm mỗi câu" step="any" value={part.points || null} onChange={(n) => onChange({ points: n ?? 0 })} />
        </div>
        <p className="text-muted-foreground">{units === undefined ? "\u00a0" : `Ngân hàng có ${units} ${unit} phù hợp.`}</p>
      </div>
    </fieldset>
  );
}

/** once: chỉ đủ câu cho một lần làm. */
function Papers({ papers, once }: { papers: [number[], number[]]; once: boolean }) {
  const repeated = new Set(papers[0].filter((n) => papers[1].includes(n)));
  return (
    <div className="mt-4 space-y-3">
      {(once ? papers.slice(0, 1) : papers).map((numbers, i) => (
        <div key={i}>
          <h3 className="font-semibold">Lần {i + 1}</h3>
          <p className="flex flex-wrap gap-1.5 tabular-nums">
            {numbers.map((n) => (
              <Link
                key={n}
                href={`/ngan-hang/cau/${n}`}
                target="_blank"
                className={cn("rounded-md border px-2 py-0.5", repeated.has(n) && "border-transparent bg-highlight text-highlight-foreground")}
              >
                #{n}
              </Link>
            ))}
          </p>
        </div>
      ))}
      <p className="text-sm text-muted-foreground">
        {once
          ? "Không còn đủ câu mới cho lần 2."
          : repeated.size
            ? `${repeated.size} câu trùng được tô vàng.`
            : "Hai lần không trùng câu nào."}{" "}
        Đề chưa trộn thứ tự, và không
        có gì được lưu.
      </p>
    </div>
  );
}
