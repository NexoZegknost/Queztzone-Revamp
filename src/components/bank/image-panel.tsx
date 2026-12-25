"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import { toJpeg } from "@/lib/image";
import { Panel, PanelButtons } from "./panel";

export function ImagePanel({
  file: pasted,
  onDone,
  onClose,
}: {
  file?: File;
  onDone: (markdown: string, block: boolean) => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState(pasted);
  const [picture, setPicture] = useState<{ jpeg: Blob; src: string }>();
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  useEffect(() => {
    if (!file) return;
    let src = "";
    let live = true;
    toJpeg(file).then(
      (jpeg) => {
        if (!live) return;
        src = URL.createObjectURL(jpeg);
        setPicture({ jpeg, src });
      },
      () => live && setError("Không đọc được ảnh này. Hãy thử ảnh PNG, JPEG hoặc WebP khác."),
    );
    return () => {
      live = false;
      URL.revokeObjectURL(src);
    };
  }, [file]);

  async function done() {
    setBusy(true);
    setError("");
    try {
      const { path } = await api<{ path: string }>("/images", { method: "POST", body: picture!.jpeg });
      if (open.current) onDone(`![${alt.replace(/[[\]\\\n]/g, " ").trim()}](${path})`, true);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <Panel title="Chèn hình ảnh" onClose={onClose}>
      <p className="text-muted-foreground">
        PNG, JPEG hoặc WebP. Ảnh được tự thu nhỏ và đổi sang JPEG, nền trong suốt thành trắng. Bạn cũng có thể dán ảnh
        thẳng vào ô soạn.
      </p>
      <input
        type="file"
        aria-label="Chọn ảnh"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          setPicture(undefined);
          setError("");
          setFile(e.target.files?.[0]);
        }}
        className="block w-full file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-input file:bg-card file:px-5 file:font-semibold"
      />
      {picture && (
        // eslint-disable-next-line @next/next/no-img-element -- ảnh còn ở trong trình duyệt
        <img src={picture.src} alt="Ảnh vừa chọn" className="max-h-55 max-w-full rounded-xl border bg-white" />
      )}
      <label className="block">
        <span className="mb-1 block font-semibold">Mô tả hình</span>
        <Input value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Ví dụ: Tam giác ABC vuông tại A" />
        <span className="mt-1 block text-sm text-muted-foreground">
          Đọc cho học sinh khiếm thị và hiện ra khi ảnh không tải được.
        </span>
      </label>
      {error && (
        <p role="alert" className="font-medium text-destructive">
          {error}
        </p>
      )}
      <PanelButtons onClose={onClose} onDone={done} off={!picture || busy} verb={busy ? "Đang tải lên…" : "Chèn hình"} />
    </Panel>
  );
}
