"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Field, type OpenPanel } from "@/components/bank/field";
import { Content } from "@/components/content";
import { Info } from "@/components/exam/intro";
import { Rules } from "@/components/exam/rules";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { api, errorText, type Exam } from "@/lib/api";
import { dateTime, modeNames, points } from "@/lib/format";
import {
  ACCESS,
  findErrors,
  fromInputTime,
  guestsUncounted,
  INFO_FIELDS,
  normalize,
  toInputTime,
  type OwnExam,
  type Package,
  type Section,
  type Settings,
} from "@/lib/manage";
import { summary } from "@/lib/question-text";
import { cn } from "@/lib/utils";
import type { TabLinks } from "./exam-page";
import { card, Cards, NumberField, SaveBar, textLink, Toggle, useUnsaved } from "./fields";
import { Share } from "./share";

const DISPLAY = {
  full: "Một trang dài",
  paged: "Theo số câu",
  grouped: "Theo nhóm câu",
  paper: "Bài giấy",
};

const settingsOf = (exam: Settings | OwnExam): Settings => {
  if (!("code" in exam)) return exam;
  const { code, attemptCount, hiddenReason, ...settings } = exam;
  void code;
  void attemptCount;
  void hiddenReason;
  return settings;
};

export function ExamForm({
  id,
  saved,
  initial,
  packages,
  owner,
  reload,
  tabs,
}: {
  id?: string;
  /** Không có khi bài chưa lưu lần nào. */
  saved?: OwnExam;
  initial: Settings;
  packages: Package[];
  owner: string;
  reload?: () => void;
  tabs?: TabLinks;
}) {
  const router = useRouter();
  const isPrivate = !saved || saved.access === "private";
  // Bài riêng tư chọn sẵn hạn chế, nhưng chỉ mở khi bấm Công bố.
  const [value, setValue] = useState<Settings>(() => ({
    ...settingsOf(initial),
    access: isPrivate ? "restricted" : initial.access,
  }));
  const [baseline, setBaseline] = useState(value);
  const [newCode, setNewCode] = useState(false);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [tried, setTried] = useState(0); // số lần bấm lưu
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const guard = useUnsaved(newCode || JSON.stringify(value) !== JSON.stringify(baseline));

  const s = normalize(value);
  const errors = findErrors(s);
  const shownErrors = tried ? errors : {}; // chỉ báo lỗi sau lần bấm lưu đầu tiên
  const pack = packages.find((p) => p.id === s.packageId);
  const split = !!pack && pack.splitAttempts !== null;
  const change = (next: Partial<Settings>) => {
    setValue((old) => ({ ...old, ...next }));
    setMessage(undefined);
  };

  async function save(access: Settings["access"]) {
    if (panel) return setMessage({ text: "Bấm Chèn hoặc Hủy ở khung đang mở rồi lưu lại.", bad: true });
    setTried((n) => n + 1);
    const [first] = Object.entries(errors);
    if (first) {
      setMessage({ text: first[1], bad: true });
      form.current?.querySelector(`[data-section="${first[0]}"]`)?.scrollIntoView({ block: "start" });
      return;
    }
    setBusy(true);
    setMessage(undefined);
    try {
      const body = { ...s, access, newCode };
      if (!id) {
        const created = await api<{ id: string }>("/manage/exams", { method: "POST", body });
        return router.replace(`/bai-kiem-tra/${created.id}`); // giữ nút khóa, để bấm hai lần không tạo hai bài
      }
      await api(`/manage/exams/${id}`, { method: "PUT", body });
      const stored = { ...s, access: access === "private" ? ("restricted" as const) : access };
      setValue(stored);
      setBaseline(stored);
      setNewCode(false);
      setMessage({ text: access === "private" ? "Đã lưu riêng tư." : isPrivate ? "Đã công bố." : "Đã lưu." });
      reload!();
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    }
    setBusy(false);
  }

  async function remove() {
    const count = saved!.attemptCount;
    if (!confirm(`Xóa bài “${saved!.title}”${count ? ` cùng ${count} lượt làm và điểm` : ""}? Không khôi phục lại được.`)) return;
    setBusy(true);
    try {
      await api(`/manage/exams/${id}`, { method: "DELETE" });
      router.replace("/bai-kiem-tra");
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
      setBusy(false);
    }
  }

  const field = { panel, onPanel: setPanel };
  const paperRows = pack && Math.ceil(pack.questionCount / 10) * 10;

  return (
    <div ref={form}>
      <Link href="/bai-kiem-tra" {...guard} className={textLink}>
        Bài kiểm tra
      </Link>
      <h1 className="mt-1 mb-3 text-[28px]/tight font-extrabold wrap-anywhere">{saved?.title ?? "Bài kiểm tra mới"}</h1>
      {tabs?.(guard)}
      {saved && (
        <section aria-label="Mã bài" className={cn(card, "mb-4 flex flex-wrap items-center justify-between gap-3")}>
          <div>
            <p className="text-lg font-bold">{saved.code}</p>
            <p className="text-muted-foreground">
              {isPrivate ? "Đang riêng tư, chưa ai vào được bằng mã hay liên kết." : `Đang ${ACCESS[saved.access].toLowerCase()}.`}
            </p>
          </div>
          {!isPrivate && <Share title={saved.title} code={saved.code} />}
        </section>
      )}
      {saved?.hiddenReason && (
        <p className="mb-4 rounded-[14px] bg-destructive-muted px-3.5 py-2.5 wrap-anywhere">
          <b>Quản trị viên đã ẩn bài này.</b> Lý do: {saved.hiddenReason} Bạn vẫn sửa và lưu riêng tư được, nhưng chưa công
          bố được cho tới khi quản trị viên bỏ ẩn.
        </p>
      )}
      {!!saved?.attemptCount && (
        <p className="mb-4 rounded-[14px] bg-accent px-3.5 py-2.5">
          Bài đã có {saved.attemptCount} lượt làm. Giờ đóng, số phút, công bố điểm và đáp án đổi ngay cho mọi lượt. Các
          thiết lập khác, như gói câu hỏi và cách tính điểm, chỉ áp dụng cho lượt mới.
        </p>
      )}

      <div className="space-y-4">
        <section data-section="content" className={cn(card, "scroll-mt-4 space-y-4")}>
          <h2 className="text-xl font-bold">Nội dung</h2>
          <Cards
            legend="Chế độ"
            name="mode"
            value={s.mode}
            options={(
              [
                ["exam", "Làm hết bài, nộp rồi mới biết đáp án"],
                ["practice", "Chốt câu nào biết đáp án câu đó, làm lại được các câu sai"],
                ["arena", "Tính giờ từng câu, có bảng xếp hạng, mỗi người một lượt"],
              ] as const
            ).map(([mode, hint]) => ({
              value: mode,
              label: modeNames[mode],
              hint,
              off: saved?.attemptCount && saved.mode !== mode ? "Bài đã có người làm nên không đổi được" : undefined,
            }))}
            onChange={(mode) =>
              // Đấu trường điền sẵn thang 1.000, trừ khi thang điểm đã được sửa.
              change({
                mode,
                ...(mode === "arena" && s.totalPoints === 10 && { totalPoints: 1000 }),
                ...(mode !== "arena" && s.mode === "arena" && s.totalPoints === 1000 && { totalPoints: 10 }),
              })
            }
          />
          {s.mode === "arena" && (
            <Cards
              legend="Cách thi"
              name="live"
              value={s.live ? "live" : "solo"}
              options={[
                { value: "solo", label: "Mỗi người tự thi", hint: "Vào thi lúc nào cũng được khi bài đang mở" },
                { value: "live", label: "Cả lớp thi cùng lúc", hint: "Bạn mở phòng và chuyển câu, mọi người thấy câu hỏi cùng lúc" },
              ].map((o) => ({
                ...o,
                off: saved?.attemptCount && saved.live !== (o.value === "live") ? "Bài đã có người làm nên không đổi được" : undefined,
              }))}
              onChange={(value) => change({ live: value === "live" })}
            />
          )}
          {saved && saved.mode !== s.mode && (
            <p className="text-muted-foreground">Lưu xong, bài nhận mã mới. Mã {saved.code}, liên kết và mã QR cũ sẽ hết dùng được.</p>
          )}
          <label className="block">
            <span className="mb-1.5 block font-semibold">Tên bài</span>
            <Input
              value={s.title}
              onChange={(e) => change({ title: e.target.value })}
              placeholder="Ví dụ: Kiểm tra giữa kỳ 1"
              maxLength={200}
              aria-invalid={!!shownErrors.content}
            />
          </label>
          <SectionError text={shownErrors.content} />
          <div>
            <label className="block">
              <span className="mb-1.5 block font-semibold">Gói câu hỏi</span>
              <NativeSelect value={s.packageId} onChange={(e) => change({ packageId: e.target.value })}>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </NativeSelect>
            </label>
            {pack && (
              <p className="mt-1.5 text-muted-foreground">
                Mỗi đề {pack.questionCount} câu.
                {split && ` Mỗi người làm được ${pack.splitAttempts} lần không trùng câu.`}{" "}
                <Link href={`/goi-cau-hoi/${pack.id}`} {...guard} className={textLink}>
                  Sửa gói
                </Link>
              </p>
            )}
            {pack?.problem && (
              <p className="mt-1.5 font-medium text-destructive">{pack.problem} Bài chỉ lưu riêng tư được cho tới khi đủ câu.</p>
            )}
          </div>
          <div>
            <Toggle
              label="Trộn câu hỏi"
              hint="Mỗi lượt có thứ tự câu khác nhau. Các câu trong một nhóm luôn đi liền nhau."
              checked={s.shuffleQuestions}
              onChange={(shuffleQuestions) => change({ shuffleQuestions })}
            />
            <Toggle
              label="Trộn đáp án"
              hint="Mỗi lượt có thứ tự đáp án khác nhau."
              checked={s.shuffleOptions}
              onChange={(shuffleOptions) => change({ shuffleOptions })}
            />
          </div>
        </section>

        <Collapsible
          title="Trước khi làm bài"
          summary={`Hiện ${s.infoFields.length} trên ${INFO_FIELDS.length} dòng thông tin${s.description.trim() ? ", có lời giới thiệu" : ""}${s.rules.trim() ? ", có quy tắc thêm" : ""}`}
        >
          <fieldset>
            <legend className="font-semibold">Thông tin hiện cho người làm</legend>
            <div className="grid sm:grid-cols-3">
              {INFO_FIELDS.map(([name, label]) => (
                <Toggle
                  key={name}
                  label={label}
                  checked={s.infoFields.includes(name)}
                  onChange={(on) =>
                    change({
                      infoFields: INFO_FIELDS.map(([f]) => f).filter((f) => (f === name ? on : s.infoFields.includes(f))),
                    })
                  }
                />
              ))}
            </div>
          </fieldset>
          <Field
            id="description"
            label="Lời giới thiệu (không bắt buộc)"
            hint="Nội dung ôn tập, dặn dò trước khi làm bài"
            rows={3}
            value={s.description}
            onChange={(description) => change({ description })}
            {...field}
          />
          <Field
            id="rules"
            label="Quy tắc thêm (không bắt buộc)"
            hint="Ví dụ: Được dùng máy tính cầm tay"
            rows={3}
            value={s.rules}
            onChange={(rules) => change({ rules })}
            {...field}
          />
          <Dialog>
            <DialogTrigger render={<Button variant="secondary" />}>Xem trước</DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-180">
              <DialogTitle className="pr-12 text-xl font-bold wrap-anywhere">{s.title || "Chưa có tên bài"}</DialogTitle>
              <Preview settings={s} pack={pack} owner={owner} split={split} />
            </DialogContent>
          </Dialog>
        </Collapsible>

        {s.mode === "exam" && (
        <Collapsible
          title="Cách hiển thị đề"
          section="display"
          error={shownErrors.display}
          tried={tried}
          summary={s.display === "paged" ? `Mỗi trang ${s.questionsPerPage} câu` : DISPLAY[s.display]}
        >
          <Cards
            legend="Kiểu hiển thị"
            name="display"
            value={s.display}
            options={[
              { value: "full", label: DISPLAY.full, hint: "Mọi câu trên một trang" },
              { value: "paged", label: DISPLAY.paged, hint: "Chia thành nhiều trang" },
              { value: "grouped", label: DISPLAY.grouped, hint: "Mỗi trang một nhóm hoặc một câu đơn" },
              { value: "paper", label: DISPLAY.paper, hint: "Đề như trên giấy, phiếu trả lời bên phải" },
            ]}
            onChange={(display) => change({ display })}
          />
          {s.display === "paged" && (
            <div className="max-w-60">
              <NumberField
                label="Số câu mỗi trang"
                value={s.questionsPerPage}
                onChange={(n) => change({ questionsPerPage: n ?? 0 })}
              />
            </div>
          )}
          {s.display === "paper" && pack?.types.join() === "multiple_choice" && (
            <p className="text-muted-foreground">Phiếu trả lời có {paperRows} ô, là số câu làm tròn lên bội số của 10.</p>
          )}
        </Collapsible>
        )}

        <Collapsible
          title="Tính điểm"
          section="scoring"
          error={shownErrors.scoring}
          tried={tried}
          summary={[
            s.scoring === "fair" ? "Công bằng" : "Tự do",
            s.totalPoints === null ? "cộng điểm các câu" : `thang ${points(s.totalPoints)}`,
            s.penalizeWrong ? "có trừ điểm khi sai" : "không trừ điểm",
          ].join(", ")}
        >
          <Cards
            legend="Điểm từng câu"
            name="scoring"
            value={s.scoring}
            options={[
              { value: "fair", label: "Công bằng", hint: "Lấy điểm đặt ở từng phần của gói" },
              { value: "free", label: "Tự do", hint: "Đặt điểm riêng cho từng câu" },
            ]}
            onChange={(scoring) => change({ scoring })}
          />
          {s.scoring === "fair" ? (
            <Toggle
              label="Nhân điểm với mức độ"
              hint="Câu mức 3 được gấp ba điểm câu mức 1. Câu chưa có mức độ tính là mức 1."
              checked={s.multiplyByLevel}
              onChange={(multiplyByLevel) => change({ multiplyByLevel })}
            />
          ) : (
            <QuestionPoints
              key={s.packageId}
              packageId={s.packageId}
              value={s.points}
              onChange={(points) => change({ points })}
            />
          )}
          {pack?.types.includes("true_false") && (
            <Cards
              legend="Câu đúng sai"
              name="true-false"
              value={s.trueFalseScale}
              options={[
                { value: "even", label: "Chia đều cho các ý", hint: "Đúng 3 trên 4 ý được 0,75 điểm của câu" },
                {
                  value: "thpt_2025",
                  label: "Theo đề THPT 2025",
                  hint: "Đúng 1 ý được 0,1; 2 ý 0,25; 3 ý 0,5; 4 ý được 1. Chỉ áp dụng cho câu có đúng 4 ý, câu khác vẫn chia đều.",
                },
              ]}
              onChange={(trueFalseScale) => change({ trueFalseScale })}
            />
          )}
          <Cards
            legend="Thang điểm"
            name="total"
            value={s.totalPoints === null ? "sum" : "scale"}
            options={[
              { value: "scale", label: "Quy về một thang", hint: "Mọi đề có cùng điểm tối đa" },
              { value: "sum", label: "Cộng điểm các câu", hint: "Điểm tối đa là tổng điểm các câu trong đề" },
            ]}
            onChange={(total) => change({ totalPoints: total === "sum" ? null : 10 })}
          />
          {s.totalPoints !== null && (
            <div className="max-w-60">
              <NumberField
                label="Điểm tối đa"
                step="any"
                value={s.totalPoints || null}
                onChange={(n) => change({ totalPoints: n ?? 0 })}
              />
            </div>
          )}
          {s.mode === "exam" && (
          <Toggle
            label="Trừ điểm khi sai"
            hint="Chỉ với câu trắc nghiệm. Câu bỏ trống không bị trừ. Tổng điểm có thể âm."
            checked={s.penalizeWrong}
            onChange={(penalizeWrong) => change({ penalizeWrong })}
          />
          )}
          {s.penalizeWrong && (
            <div className="max-w-80">
              <NumberField
                label="Trừ bao nhiêu phần trăm điểm của câu"
                step="any"
                placeholder="Mặc định"
                hint="Để trống thì lấy điểm của câu chia cho số đáp án, ví dụ 4 đáp án thì trừ 25%."
                value={s.penaltyRate === null ? null : Math.round(s.penaltyRate * 1e6) / 1e4}
                onChange={(n) => change({ penaltyRate: n === null ? null : n / 100 })}
              />
            </div>
          )}
        </Collapsible>

        <Collapsible
          title="Thời gian và số lần làm"
          section="time"
          error={shownErrors.time}
          tried={tried}
          summary={[
            s.opensAt ? `Mở ${dateTime(s.opensAt)}` : "Mở ngay",
            s.closesAt ? `đóng ${dateTime(s.closesAt)}` : "không có giờ đóng",
            s.questionSeconds !== null
              ? `${s.questionSeconds} giây mỗi câu`
              : s.timeLimitMinutes
                ? `${s.timeLimitMinutes} phút`
                : "không giới hạn phút",
            s.maxAttempts ? `tối đa ${s.maxAttempts} lần` : "không giới hạn số lần",
          ].join(", ")}
        >
          <div className="flex flex-wrap gap-4">
            <TimeField label="Giờ mở" hint="Để trống thì mở ngay." value={s.opensAt} onChange={(opensAt) => change({ opensAt })} />
            <TimeField
              label="Giờ đóng"
              hint="Để trống thì không đóng. Bài đang làm lúc đóng sẽ tự nộp."
              value={s.closesAt}
              onChange={(closesAt) => change({ closesAt })}
            />
          </div>
          {s.mode === "arena" ? (
            <div className="max-w-80">
              <NumberField
                label="Số giây mỗi câu"
                hint="Đúng ngay được trọn điểm, đúng ở giây cuối được một nửa. Mỗi người làm một lượt."
                value={s.questionSeconds || null}
                onChange={(n) => change({ questionSeconds: n ?? 0 })}
              />
            </div>
          ) : (
          <div className="flex flex-wrap gap-4">
            <NumberField
              label="Số phút làm bài"
              placeholder="Không giới hạn"
              hint="Hết giờ thì bài tự nộp."
              value={s.timeLimitMinutes}
              onChange={(timeLimitMinutes) => change({ timeLimitMinutes })}
            />
            <NumberField
              label="Số lần làm của mỗi người"
              placeholder="Không giới hạn"
              value={s.maxAttempts}
              onChange={(maxAttempts) => change({ maxAttempts })}
            />
          </div>
          )}
          <p className="text-sm text-muted-foreground">Giờ mở và giờ đóng tính theo giờ Việt Nam.</p>
        </Collapsible>

        <Collapsible
          title="Quyền truy cập"
          summary={`${ACCESS[s.access]}${isPrivate ? " sau khi công bố" : ""}${newCode ? ", sẽ đổi mã khi lưu" : ""}`}
        >
          <Cards
            legend={isPrivate ? "Khi công bố, ai tìm được bài" : "Ai tìm được bài"}
            name="access"
            value={s.access}
            options={[
              { value: "restricted" as const, label: ACCESS.restricted, hint: "Chỉ người có mã, liên kết hoặc mã QR" },
              { value: "public" as const, label: ACCESS.public, hint: "Hiện trên trang chủ cho mọi người" },
              ...(isPrivate
                ? []
                : [{ value: "private" as const, label: ACCESS.private, hint: "Ngừng nhận lượt mới, người đang làm vẫn làm tiếp" }]),
            ]}
            onChange={(access) => change({ access })}
          />
          {saved && (
            <Toggle
              label="Đổi mã bài khi lưu"
              hint={`Mã ${saved.code}, liên kết và mã QR cũ sẽ hết dùng được.`}
              checked={newCode}
              onChange={(on) => {
                setNewCode(on);
                setMessage(undefined);
              }}
            />
          )}
        </Collapsible>

        <Collapsible
          title="Ai được làm"
          summary={[
            s.allowGuests && !split ? "Khách làm được" : "Phải đăng nhập",
            s.safekey?.trim() && "có mã khóa",
            s.requireJoinkey && "mỗi lần một mã làm bài",
          ]
            .filter(Boolean)
            .join(", ")}
        >
          <Toggle
            label="Cho khách làm bài"
            hint={
              split
                ? "Không dùng được: gói bốc kiểu chia ra cần tài khoản để biết câu nào đã gặp."
                : guestsUncounted(s)
                  ? "Không dùng được: bài giới hạn số lần cần tài khoản để đếm, hoặc mã làm bài."
                  : "Khách chỉ cần nhập họ tên, không phải đăng nhập."
            }
            disabled={split || guestsUncounted(s)}
            checked={s.allowGuests && !split}
            onChange={(allowGuests) => change({ allowGuests })}
          />
          <label className="block max-w-80">
            <span className="mb-1.5 block font-semibold">Mã khóa của đề (không bắt buộc)</span>
            <Input
              value={s.safekey ?? ""}
              onChange={(e) => change({ safekey: e.target.value.trim() ? e.target.value : null })}
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
            />
            <span className="mt-1 block text-sm text-muted-foreground">Một mã chung cho cả lớp, phân biệt chữ hoa.</span>
          </label>
          <Toggle
            label="Cần mã làm bài riêng cho mỗi lần làm"
            hint="Lưu xong, tạo mã ở mục Mã làm bài rồi phát cho từng người. Mỗi mã dùng một lần. Thư mời tự kèm mã."
            checked={s.requireJoinkey}
            onChange={(requireJoinkey) => change({ requireJoinkey })}
          />
        </Collapsible>

        <Collapsible
          title="Sau khi nộp"
          summary={[
            s.mode === "exam" &&
              (s.showScore === "after_submit" ? "Có điểm ngay" : "Ẩn điểm tới khi bài đóng"),
            s.mode === "exam" &&
              { after_submit: "xem đáp án ngay", after_close: "xem đáp án khi bài đóng", never: "không công khai đáp án" }[
                s.showAnswers
              ],
            s.emailScores ? "có email báo điểm" : "không gửi email báo điểm",
          ]
            .filter(Boolean)
            .join(", ")
            .replace(/^./, (c) => c.toUpperCase())}
        >
          {s.mode === "exam" && (
            <Cards
              legend="Công bố điểm"
              name="score"
              value={s.showScore}
              options={[
                { value: "after_submit", label: "Ngay khi nộp", hint: "Người làm thấy điểm liền" },
                {
                  value: "after_close",
                  label: "Khi bài đóng",
                  hint: "Ẩn điểm tới lúc đó",
                  off: s.closesAt ? undefined : "Cần đặt giờ đóng trước",
                },
              ]}
              onChange={(showScore) => change({ showScore })}
            />
          )}
          <Toggle
            label="Gửi email báo điểm cho Learner"
            hint="Gửi khi điểm được công bố, cho người làm bài bằng tài khoản. Khách xem điểm trên trang."
            checked={s.emailScores}
            onChange={(emailScores) => change({ emailScores })}
          />
          {s.mode === "exam" && (
            <Cards
              legend="Công khai đáp án và lời giải"
              name="answers"
              value={s.showAnswers}
              options={[
                {
                  value: "after_submit",
                  label: "Ngay khi nộp",
                  hint: "Hợp với bài ôn tập",
                  off: s.showScore === "after_close" ? "Đáp án làm lộ điểm đang ẩn" : undefined,
                },
                {
                  value: "after_close",
                  label: "Khi bài đóng",
                  hint: "Người nộp trước không chuyển được đáp án",
                  off: s.closesAt ? undefined : "Cần đặt giờ đóng trước",
                },
                { value: "never", label: "Không công khai", hint: "Chỉ giáo viên thấy" },
              ]}
              onChange={(showAnswers) => change({ showAnswers })}
            />
          )}
        </Collapsible>
      </div>

      <SaveBar message={message}>
        {isPrivate ? (
          <>
            <Button disabled={busy || !!pack?.problem} onClick={() => save(s.access)}>
              Công bố
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => save("private")}>
              Lưu riêng tư
            </Button>
          </>
        ) : (
          <Button disabled={busy} onClick={() => save(s.access)}>
            Lưu
          </Button>
        )}
        {saved && (
          <Button variant="ghost" className="text-destructive" disabled={busy} onClick={remove}>
            Xóa bài
          </Button>
        )}
      </SaveBar>
    </div>
  );
}

const SectionError = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="font-medium text-destructive">
      {text}
    </p>
  ) : null;

/** Phần thu gọn thành một dòng tóm tắt, tự mở khi bấm lưu mà có lỗi. */
function Collapsible({
  title,
  summary,
  section,
  error,
  tried,
  children,
}: {
  title: string;
  summary: string;
  section?: Section;
  error?: string;
  tried?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(tried);
  if (tried !== seen) {
    setSeen(tried);
    if (error) setOpen(true);
  }
  return (
    <details
      data-section={section}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className={cn(card, "group scroll-mt-4")}
    >
      <summary className="flex cursor-pointer items-center gap-3 rounded-lg outline-ring focus-visible:outline-2">
        <span className="min-w-0 flex-1">
          <h2 className="text-xl font-bold">{title}</h2>
          <span className="block text-muted-foreground group-open:hidden">{summary}</span>
        </span>
        <span className="text-sm font-semibold text-ring group-open:hidden">Sửa</span>
        <span className="hidden text-sm font-semibold text-ring group-open:inline">Thu gọn</span>
      </summary>
      <div className="mt-4 space-y-5">
        <SectionError text={error} />
        {children}
      </div>
    </details>
  );
}

function TimeField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="block min-w-0 flex-[1_1_230px]">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <Input type="datetime-local" max="2099-12-31T23:59" value={toInputTime(value)} onChange={(e) => onChange(fromInputTime(e.target.value))} />
      <span className="mt-1 block text-sm text-muted-foreground">{hint}</span>
    </label>
  );
}

function QuestionPoints({
  packageId,
  value,
  onChange,
}: {
  packageId: string;
  value: Settings["points"];
  onChange: (value: Settings["points"]) => void;
}) {
  const { data, error, reload } = useApi<{ questions: { number: number; prompt: string; points: number }[] }>(
    `/packages/${packageId}/questions`,
  );
  if (error)
    return (
      <p role="alert">
        {errorText(error)}{" "}
        <Button variant="secondary" onClick={reload}>
          Thử lại
        </Button>
      </p>
    );
  if (!data) return <p className="loading text-muted-foreground">Đang tải câu hỏi…</p>;
  const own = new Map(value.map((p) => [p.number, p.points]));
  return (
    <div>
      <p className="mb-2 text-muted-foreground">Ô để trống thì lấy điểm của gói.</p>
      <ul className="max-h-120 divide-y overflow-y-auto rounded-[14px] border">
        {data.questions.map((q) => (
          <li key={q.number} className="flex items-center gap-3 px-3.5 py-2">
            <span className="font-semibold tabular-nums">#{q.number}</span>
            <Content inline text={summary(q.prompt)} className="line-clamp-1 min-w-0 flex-1" />
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              aria-label={`Điểm của câu #${q.number}`}
              placeholder={points(q.points)}
              value={own.get(q.number) ?? ""}
              onChange={(e) =>
                onChange([
                  ...value.filter((p) => p.number !== q.number),
                  ...(e.target.value === "" ? [] : [{ number: q.number, points: Number(e.target.value) }]),
                ])
              }
              className="h-11 w-24 flex-none"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Hai bước người làm đi qua: thông tin bài, rồi quy tắc khi đồng hồ chưa chạy. */
function Preview({ settings, pack, owner, split }: { settings: Settings; pack?: Package; owner: string; split: boolean }) {
  const exam: Exam = {
    ...settings,
    code: "",
    owner,
    questionCount: pack?.questionCount ?? 0,
    questionTypes: pack?.types ?? [],
    hasMultipleAnswers: pack?.hasMultipleAnswers ?? false,
    needsSignIn: !settings.allowGuests || split,
    needsSafekey: !!settings.safekey,
    needsJoinkey: settings.requireJoinkey,
    state: "open",
    attemptsUsed: null,
    roomOpen: false,
    attempt: null,
  };
  return (
    <div className="min-w-0">
      <h3 className="mb-2 font-semibold text-muted-foreground">Bước 1: thông tin bài và ghi danh</h3>
      <Info exam={exam} />
      <h3 className="mb-2 font-semibold text-muted-foreground">Bước 2: quy tắc, đồng hồ chưa chạy</h3>
      <Rules exam={exam} />
    </div>
  );
}
