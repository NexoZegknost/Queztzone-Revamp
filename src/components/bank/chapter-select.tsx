"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, errorText } from "@/lib/api";
import { LEVELS, type Chapter } from "@/lib/bank";

/** Chọn chương, hoặc thêm chương mới ngay tại chỗ. */
export function ChapterSelect({
  bankId,
  chapters,
  onChapters,
  value,
  onChange,
}: {
  bankId: string;
  chapters: Chapter[];
  onChapters: (chapters: Chapter[]) => void;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  async function add() {
    if (!title.trim()) return setError("Nhập tên chương.");
    try {
      const chapter = await api<Chapter>(`/banks/${bankId}/chapters`, { method: "POST", body: { title } });
      if (!chapters.some((c) => c.id === chapter.id)) onChapters([...chapters, chapter]);
      onChange(chapter.id);
      setAdding(false);
      setTitle("");
      setError("");
    } catch (error) {
      setError(errorText(error));
    }
  }

  return (
    <div className="min-w-0 flex-[2_1_240px]">
      <label className="block">
        <span className="mb-1.5 block text-[17px] font-bold">Chương</span>
        <NativeSelect
          value={adding ? "new" : (value ?? "")}
          onChange={(e) => {
            setAdding(e.target.value === "new");
            if (e.target.value !== "new") onChange(e.target.value || null);
          }}
        >
          <option value="">Chưa xếp chương</option>
          {chapters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
          <option value="new">Thêm chương mới…</option>
        </NativeSelect>
      </label>
      {adding && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            autoFocus
            aria-label="Tên chương mới"
            placeholder="Tên chương mới"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            className="flex-[1_1_150px]"
          />
          <Button variant="outline" onClick={add}>
            Thêm chương
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1.5 font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function LevelSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (level: number | null) => void;
}) {
  return (
    <label className="block min-w-0 flex-[1_1_170px]">
      <span className="mb-1.5 block text-[17px] font-bold">{label}</span>
      <NativeSelect value={value ?? ""} onChange={(e) => onChange(Number(e.target.value) || null)}>
        <option value="">Chưa có mức độ</option>
        {LEVELS.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
