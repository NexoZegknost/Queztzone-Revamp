import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Khung soạn công thức, bảng hoặc hình, mở ngay dưới ô đang soạn. */
export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="mt-2.5 space-y-3 rounded-[14px] border-[1.5px] border-ring bg-card p-4"
    >
      <h3 className="text-[17px] font-bold">{title}</h3>
      {children}
    </section>
  );
}

export function PanelButtons({
  onClose,
  onDone,
  off,
  verb,
  children,
}: {
  onClose: () => void;
  onDone: () => void;
  off?: boolean;
  verb: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      {children}
      <Button variant="outline" onClick={onClose}>
        Hủy
      </Button>
      <Button onClick={onDone} disabled={off}>
        {verb}
      </Button>
    </div>
  );
}
