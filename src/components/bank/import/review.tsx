"use client";

import { memo, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Content } from "@/components/content";
import { Choices } from "@/components/exam/choices";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, errorText } from "@/lib/api";
import type { Bank } from "@/lib/bank";
import {
  isBad,
  replaceImages,
  requestBlock,
  requestQuestion,
  type Block,
  type Card,
  type Message,
  type Pictures,
} from "@/lib/import/blocks";
import type { SheetItem } from "@/lib/import/sheet";
import { KINDS, type ParsedQuestion } from "@/lib/import/text";
import { letter } from "@/lib/layout";
import { newId } from "@/lib/storage";
import { cn } from "@/lib/utils";

const MAX_QUESTIONS = 500;
const PAGE = 50;

type Verdict = { error: string | null; duplicate: number | null };
type ImportResult = { questions: Verdict[]; newChapters: string[]; imported: boolean };

const TONES = {
  bad: "bg-destructive-muted text-destructive",
  warn: "border border-notice-border bg-notice",
};
export const Note = ({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) => (
  <div className={cn("my-2 rounded-xl px-3.5 py-2.5 wrap-anywhere", TONES[tone])}>{children}</div>
);

// Ảnh đã tải lên, để bấm nhập lại sau khi lỗi mạng thì chỉ tải những ảnh còn thiếu.
const uploaded = new WeakMap<Blob, string>();

async function upload(images: Blob[], onProgress: (done: number) => void) {
  const waiting = images.filter((image) => !uploaded.has(image));
  let done = images.length - waiting.length;
  onProgress(done);
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let image = waiting.pop(); image; image = waiting.pop()) {
        const { path } = await api<{ path: string }>("/images", { method: "POST", body: image });
        uploaded.set(image, path);
        onProgress(++done);
      }
    }),
  );
}

const questionKey = ({ question }: Card, { group }: Block) =>
  JSON.stringify([group?.text, requestQuestion(question!, String)]);

/** Xem trước, hỏi server về câu trùng, rồi nhập những câu không có lỗi. */
export function Review({
  bank,
  blocks,
  errors = [],
  pictures,
  pending = false,
  onEdit,
  onLine,
  onImported,
}: {
  bank: Bank;
  blocks: Block[];
  /** Lỗi không thuộc câu nào. */
  errors?: Message[];
  pictures: Pictures;
  /** Nội dung vừa đổi và chưa được đọc lại. */
  pending?: boolean;
  onEdit?: (row: number, text: string) => void;
  onLine?: (line: number) => void;
  onImported: (cards: Card[], text: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | "bad" | "look">("all");
  const [limit, setLimit] = useState(PAGE);
  const [forced, setForced] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<"active" | "draft">("active");
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; result?: ImportResult; error?: string }>();
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState("");

  const cards = blocks.flatMap((block) => block.cards);
  const tooMany = cards.length > MAX_QUESTIONS;
  const path = `/banks/${bank.id}/import`;

  // Server so với cả ngân hàng, nên chỉ gửi đi kiểm tra những khối đã đọc được.
  const { sent, request } = useMemo(() => {
    const sent = blocks.filter((block) => !isBad(block));
    return { sent, request: JSON.stringify(sent.map((block) => requestBlock(block, block.cards, String))) };
  }, [blocks]);
  const key = `${attempt} ${request}`;
  const skipCheck = tooMany || !sent.length;
  useEffect(() => {
    if (skipCheck) return;
    let live = true;
    api<ImportResult>(path, {
      method: "POST",
      body: { dryRun: true, status: "active", blocks: JSON.parse(request) },
    }).then(
      (result) => live && setAnswer({ key, result }),
      (error) => live && setAnswer({ key, error: errorText(error) }),
    );
    return () => {
      live = false;
    };
  }, [path, key, request, skipCheck]);

  const checked = answer?.key === key ? answer : undefined;
  const verdicts = new Map<Card, Verdict>();
  sent.flatMap((block) => block.cards).forEach((card, i) => {
    const verdict = checked?.result?.questions[i];
    if (verdict) verdicts.set(card, verdict);
  });
  const isDuplicate = (card: Card) => (verdicts.get(card)?.duplicate ?? null) !== null;
  const ready = checked?.result
    ? sent
        .filter((block) => !block.cards.some((card) => verdicts.get(card)?.error))
        .map((block) => ({
          block,
          cards: block.cards.filter((card) => !isDuplicate(card) || forced.has(questionKey(card, block))),
        }))
        .filter((part) => part.cards.length > 0)
    : [];
  const count = ready.reduce((sum, part) => sum + part.cards.length, 0);

  const hasError = (card: Card) => card.errors.length > 0 || !!verdicts.get(card)?.error;
  const toLookAt = (card: Card) => !hasError(card) && (card.warnings.length > 0 || isDuplicate(card));
  const wrong = cards.filter(hasError).length + blocks.filter((block) => block.errors.length).length;
  const held = blocks.filter(isBad).flatMap((block) => block.cards).filter((card) => !hasError(card)).length;
  const skipped = cards.filter(isDuplicate).length - ready.flatMap((part) => part.cards).filter(isDuplicate).length;

  const matches = { all: () => true, bad: hasError, look: toLookAt }[filter];
  const shown = blocks
    .map((block) => ({ block, cards: block.cards.filter(matches) }))
    .filter(({ block, cards }) => cards.length || filter === "all" || (filter === "bad" && block.errors.length));

  async function run() {
    setFailure("");
    setBusy("Đang nhập…");
    try {
      const keys = new Set<string>();
      const list = ready.map(({ block, cards }) => {
        const body = requestBlock(block, cards, newId);
        return {
          ...body,
          questions: body.questions.map((q, i) => ({ ...q, allowDuplicate: forced.has(questionKey(cards[i], block)) })),
        };
      });
      const eachText = (replace: (text: string) => string) =>
        JSON.parse(JSON.stringify(list), (_, value) => (typeof value === "string" ? replace(value) : value));
      eachText((text) => replaceImages(text, (key) => (keys.add(key), "")));
      const jpeg = (key: string) => pictures.get(key)!.jpeg!;
      await upload([...keys].map(jpeg), (done) => keys.size && setBusy(`Đang tải ảnh ${done}/${keys.size}…`));
      setBusy("Đang nhập…");
      const result = await api<ImportResult>(path, {
        method: "POST",
        body: {
          dryRun: false,
          status,
          blocks: eachText((text) => replaceImages(text, (key, alt) => `![${alt}](${uploaded.get(jpeg(key))})`)),
        },
      });
      if (result.imported) {
        setForced(new Set());
        setFilter("all");
        onImported(
          ready.flatMap((part) => part.cards),
          `Đã nhập ${count} câu, ${status === "active" ? "dùng được ngay" : "ở trạng thái nháp"}.`,
        );
      } else setFailure("Ngân hàng vừa có thay đổi nên chưa nhập câu nào. Xem lại các câu trùng rồi bấm nhập lại.");
    } catch (error) {
      setFailure(errorText(error));
    }
    // Mất mạng giữa chừng thì có thể đã nhập xong, nên luôn hỏi lại server.
    setAttempt((n) => n + 1);
    setBusy("");
  }

  const newChapters = checked?.result?.newChapters ?? [];
  const cardProps = { pictures, onEdit, onLine, busy: !!busy };

  return (
    <div>
      {errors.length > 0 && <Messages list={errors} tone="bad" onLine={onLine} />}
      {tooMany && (
        <Note tone="bad">
          Có {cards.length} câu, tối đa {MAX_QUESTIONS} câu mỗi lần. Hãy tách thành nhiều lần nhập.
        </Note>
      )}
      {newChapters.length > 0 && (
        <Note tone="warn">
          Sẽ tạo chương mới: <b>{newChapters.join(", ")}</b>. Nếu gõ nhầm tên chương đã có, hãy sửa lại trước khi nhập.
        </Note>
      )}
      {cards.length > 0 && (
        <div role="group" aria-label="Lọc câu hỏi" className="my-3 flex flex-wrap gap-2">
          {(
            [
              ["all", `Tất cả ${cards.length}`],
              ["bad", `Có lỗi ${wrong}`],
              ["look", `Nên xem lại ${cards.filter(toLookAt).length}`],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              variant="outline"
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
                setLimit(PAGE);
              }}
              className="aria-pressed:border-ring aria-pressed:bg-accent aria-pressed:text-ring"
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {!shown.length && (
        <p className="py-3 text-muted-foreground">{cards.length ? "Không có câu nào ở mục này." : "Chưa có câu hỏi nào."}</p>
      )}
      <div className="space-y-3.5">
        {shown.slice(0, limit).map(({ block, cards }) => {
          const list = cards.map((card) => {
            const verdict = verdicts.get(card);
            const forceKey = isDuplicate(card) ? questionKey(card, block) : "";
            return (
              <QuestionCard
                key={(card.item?.row ?? card.question!.line) + (card.item?.text ?? "")}
                card={card}
                verdict={verdict}
                forced={forced.has(forceKey)}
                onForce={(on) => {
                  const next = new Set(forced);
                  if (on) next.add(forceKey);
                  else next.delete(forceKey);
                  setForced(next);
                }}
                {...cardProps}
              />
            );
          });
          const { group, item } = block;
          if (!group && !item) return list;
          const row = item?.row ?? group!.line;
          return (
            <section key={`g${row}`} aria-label={`Nhóm ở dòng ${row}`} className="space-y-3.5 rounded-[22px] border-2 p-3.5">
              <Editable item={item} {...cardProps} title={
                <>
                  Dòng {row} · <b className="text-foreground">Nhóm {block.cards.length} câu</b>
                  {group?.chapter && ` · ${group.chapter}`}
                  {group?.level && ` · Mức ${group.level}`}
                </>
              }>
                <Messages list={block.errors} tone="bad" onLine={onLine} />
                {isBad(block) && (
                  <p className="text-sm text-muted-foreground">
                    Nhóm được nhập cùng lúc. Sửa hết lỗi trong nhóm thì cả nhóm mới được nhập.
                  </p>
                )}
                {group && <Content text={withPictures(group.text, pictures)} />}
              </Editable>
              {list}
            </section>
          );
        })}
      </div>
      {shown.length > limit && (
        <Button variant="secondary" className="mt-3.5" onClick={() => setLimit(limit + PAGE)}>
          Xem thêm
        </Button>
      )}

      {cards.length > 0 && (
        <div className="sticky bottom-0 z-10 mt-5 rounded-t-[18px] border bg-card px-4 py-3">
          {(failure || checked?.error) && (
            <p role="alert" className="mb-2 font-medium text-destructive">
              {failure || checked?.error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5">
            <fieldset disabled={!!busy} className="flex flex-wrap items-center gap-x-4">
              <legend className="sr-only">Sau khi nhập</legend>
              {(
                [
                  ["active", "Dùng ngay"],
                  ["draft", "Để nháp"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    checked={status === value}
                    onChange={() => setStatus(value)}
                    className="size-4.5 accent-primary"
                  />
                  {label}
                </label>
              ))}
              {status === "active" && (
                <span className="text-sm text-muted-foreground">Câu có thể được bốc vào bài đang mở.</span>
              )}
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 max-sm:w-full">
              <span role="status" className="text-sm text-muted-foreground">
                {busy ||
                  (errors.length
                    ? "Sửa các lỗi ở đầu phần xem trước để nhập."
                    : [
                        wrong && `${wrong} lỗi`,
                        held && `${held} câu chờ cả nhóm`,
                        skipped && `bỏ qua ${skipped} câu trùng`,
                      ]
                        .filter(Boolean)
                        .join(", "))}
              </span>
              {checked?.error ? (
                <Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>
              ) : (
                <Button
                  disabled={!count || !!busy || pending || errors.length > 0 || tooMany}
                  onClick={run}
                  className="max-sm:w-full"
                >
                  {skipCheck || checked ? `Nhập ${count} câu` : "Đang kiểm tra…"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Messages({ list, tone, onLine }: { list: Message[]; tone: "bad" | "warn"; onLine?: (line: number) => void }) {
  return list.map(({ text, where, line }, i) => (
    <Note key={i} tone={tone}>
      {where && <b>{where}: </b>}
      {line && onLine && (
        <>
          <button type="button" onClick={() => onLine(line)} className="min-h-6 font-bold underline underline-offset-4">
            Dòng {line}
          </button>
          {": "}
        </>
      )}
      {text}
    </Note>
  ));
}

/** Dòng của bảng tính sửa được ngay trên thẻ, dưới dạng văn bản có thẻ. */
function Editable({
  item,
  title,
  busy,
  onEdit,
  children,
}: {
  item?: SheetItem;
  title: ReactNode;
  busy: boolean;
  onEdit?: (row: number, text: string) => void;
  children: ReactNode;
}) {
  const [draft, setDraft] = useState<string>();
  return (
    <div className="space-y-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm wrap-anywhere text-muted-foreground">{title}</p>
        {item && draft === undefined && (
          <Button variant="outline" disabled={busy} aria-label={`Sửa dòng ${item.row}`} onClick={() => setDraft(item.text)}>
            Sửa
          </Button>
        )}
      </div>
      {item && draft !== undefined ? (
        <>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted-foreground">Sửa tại đây. File trên máy của bạn không đổi.</span>
            <Textarea
              autoFocus
              rows={6}
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="font-mono text-[15px]/6"
            />
          </label>
          <div className="flex gap-2.5">
            <Button
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                onEdit!(item.row, draft);
              }}
            >
              Xong
            </Button>
            <Button variant="outline" onClick={() => setDraft(undefined)}>
              Hủy
            </Button>
          </div>
        </>
      ) : (
        children
      )}
    </div>
  );
}

function QuestionCard({
  card: { question, item, errors, warnings },
  verdict,
  forced,
  onForce,
  pictures,
  busy,
  onEdit,
  onLine,
}: {
  card: Card;
  verdict?: Verdict;
  forced: boolean;
  onForce: (on: boolean) => void;
  pictures: Pictures;
  busy: boolean;
  onEdit?: (row: number, text: string) => void;
  onLine?: (line: number) => void;
}) {
  const bad = errors.length > 0 || !!verdict?.error;
  const duplicate = verdict?.duplicate ?? null;
  const details = question && [
    !question.group && question.chapter,
    question.level && `Mức ${question.level}`,
    question.fixed && "Không trộn",
  ];
  return (
    <article className={cn("min-w-0 rounded-[18px] border bg-card px-4.5 pt-2 pb-4", bad && "border-destructive")}>
      <Editable
        item={item}
        busy={busy}
        onEdit={onEdit}
        title={
          <>
            Dòng {item?.row ?? question!.line} ·{" "}
            <b className="text-foreground">{question ? KINDS[question.kind] : "Chưa rõ loại"}</b>
            {details && details.filter(Boolean).map((text) => ` · ${text}`)}
          </>
        }
      >
        <Messages list={errors} tone="bad" onLine={onLine} />
        {verdict?.error && <Note tone="bad">{verdict.error}</Note>}
        <Messages list={warnings} tone="warn" onLine={onLine} />
        {duplicate !== null && (
          <Note tone="warn">
            {duplicate ? `Trùng câu #${duplicate} đã có trong ngân hàng.` : "Trùng với một câu phía trên."}{" "}
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={forced}
                disabled={busy}
                onChange={(e) => onForce(e.target.checked)}
                className="size-4.5 accent-primary"
              />
              Vẫn nhập
            </label>
          </Note>
        )}
        {question && (
          <QuestionBody question={question} pictures={pictures} text={JSON.stringify(requestQuestion(question, String))} />
        )}
      </Editable>
    </article>
  );
}

const withPictures = (text: string, pictures: Pictures) =>
  replaceImages(text, (key, alt) => (pictures.get(key)?.url ? `![${alt}](${pictures.get(key)!.url})` : "*[thiếu ảnh]*"));

/** Mỗi lần gõ, văn bản được đọc lại thành các đối tượng mới, nên so nội dung để không vẽ lại mọi công thức. */
const QuestionBody = memo(
  function QuestionBody({ question: q, pictures }: { question: ParsedQuestion; pictures: Pictures; text: string }) {
    const show = (text: string) => withPictures(text.trim(), pictures);
    const right = q.choices.flatMap((c, i) => (c.correct ? [i] : []));
    const promptId = useId();
    return (
      <div className="space-y-3">
        <div id={promptId}>
          <Content text={show(q.prompt)} className="font-semibold" />
        </div>
        {q.kind === "tn" && q.choices.length > 0 && (
          <Choices
            content={{ options: q.choices.map((c, i) => ({ id: String(i), text: show(c.text) })), multiple: right.length > 1 }}
            selected={right.map(String)}
            onChange={() => {}}
            disabled
            paper={false}
            labelledBy={promptId}
          />
        )}
        {q.kind === "tn" && right.length > 0 && (
          <p className="font-medium text-success">Đáp án đúng: {right.map(letter).join(", ")}</p>
        )}
        {q.kind === "ds" && (
          <ul className="divide-y rounded-[14px] border">
            {q.choices.map((c, i) => (
              <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
                <b>{letter(i).toLowerCase()})</b>
                <Content inline text={show(c.text)} className="min-w-0 flex-1" />
                <span className={cn("font-semibold", c.correct ? "text-success" : "text-destructive")}>
                  {c.correct ? "Đúng" : "Sai"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {q.value !== null && (
          <p className="font-medium text-success">
            Đáp án: {q.value.replace(".", ",")}.{" "}
            {q.exact ? `Chính xác, ${q.decimals} chữ số sau dấu phẩy` : "Tự do"}
            {!q.exact && q.decimals !== null && `, làm tròn đến ${q.decimals} chữ số`}.
          </p>
        )}
        {q.explanation.trim() && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Giải thích</summary>
            <Content text={show(q.explanation)} />
          </details>
        )}
      </div>
    );
  },
  (a, b) => a.text === b.text && a.pictures === b.pictures,
);
