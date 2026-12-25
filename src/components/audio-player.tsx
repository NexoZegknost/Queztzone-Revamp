"use client";

import { useState } from "react";

/** File nghe trong đề. Chỉ dùng thẻ trong dòng, vì có thể nằm trong label. */
export function AudioPlayer({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="audio my-2 block font-sans text-base font-normal">
      {name && <span className="mb-1 block font-semibold">{name}</span>}
      <audio
        controls
        preload="metadata"
        src={src}
        aria-label={name || "File nghe"}
        onError={() => setFailed(true)}
        onLoadedMetadata={() => setFailed(false)}
        className="block h-11 w-full max-w-md"
      />
      {failed && (
        <span role="alert" className="mt-1 block text-destructive">
          Chưa tải được file nghe. Kiểm tra mạng rồi tải lại trang, câu trả lời vẫn được giữ.
        </span>
      )}
    </span>
  );
}
