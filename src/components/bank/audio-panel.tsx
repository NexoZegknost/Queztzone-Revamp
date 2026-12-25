"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import { Panel, PanelButtons } from "./panel";

const MAX_BYTES = 4 * 1024 * 1024; // server không nhận file lớn hơn

export function AudioPanel({ onDone, onClose }: { onDone: (markdown: string, block: boolean) => void; onClose: () => void }) {
  const [audio, setAudio] = useState<{ file: File; src: string }>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  useEffect(() => () => URL.revokeObjectURL(audio?.src ?? ""), [audio]);

  function choose(file?: File) {
    setError("");
    setAudio(undefined);
    if (!file) return;
    if (file.size > MAX_BYTES)
      return setError("File này lớn hơn 4 MB. Hãy cắt ngắn, hoặc xuất lại MP3 ở 64 kbps: 4 MB chứa được khoảng 8 phút.");
    setAudio({ file, src: URL.createObjectURL(file) });
  }

  async function done() {
    setBusy(true);
    setError("");
    try {
      const { path } = await api<{ path: string }>("/audio", { method: "POST", body: audio!.file });
      if (open.current) onDone(`![${name.replace(/[[\]\\\n]/g, " ").trim()}](${path})`, true);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <Panel title="Chèn file nghe" onClose={onClose}>
      <p className="text-muted-foreground">MP3 hoặc M4A, tối đa 4 MB. Học sinh nghe lại được nhiều lần.</p>
      <input
        type="file"
        aria-label="Chọn file nghe"
        accept=".mp3,.m4a,audio/mpeg,audio/mp4"
        disabled={busy}
        onChange={(e) => choose(e.target.files?.[0])}
        className="block w-full file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-input file:bg-card file:px-5 file:font-semibold"
      />
      {audio && (
        <audio
          controls
          src={audio.src}
          aria-label="Nghe thử"
          onError={() => {
            setAudio(undefined);
            setError("Không mở được file này. Hãy thử file MP3 hoặc M4A khác.");
          }}
          className="w-full max-w-md"
        />
      )}
      <label className="block">
        <span className="mb-1 block font-semibold">Tên hiện trên trình phát (không bắt buộc)</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Bài nghe 1" />
      </label>
      {error && (
        <p role="alert" className="font-medium text-destructive">
          {error}
        </p>
      )}
      <PanelButtons onClose={onClose} onDone={done} off={!audio || busy} verb={busy ? "Đang tải lên…" : "Chèn file nghe"} />
    </Panel>
  );
}
