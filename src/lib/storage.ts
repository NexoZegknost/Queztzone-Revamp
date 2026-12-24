// Trình duyệt có thể chặn localStorage hoặc hết chỗ. Khi đó trang vẫn chạy, chỉ mất bản lưu trên máy.
export function readStore<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function writeStore(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** crypto.randomUUID không có khi mở trang bằng http qua địa chỉ mạng nội bộ. */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

let memoryDeviceId = "";
export function deviceId() {
  const id = readStore<string>("device-id") ?? (memoryDeviceId ||= newId());
  writeStore("device-id", id);
  return id;
}

/** Mã các bài đang làm dở trên trình duyệt này. */
export const unfinishedCodes = () => readStore<string[]>("unfinished") ?? [];

export function rememberUnfinished(code: string) {
  writeStore("unfinished", [code, ...unfinishedCodes().filter((c) => c !== code)]);
}

/** Xóa mọi thứ đã lưu trên máy về một bài: khi đã nộp hoặc hết giờ. */
export function forgetAttempt(code: string) {
  writeStore("unfinished", unfinishedCodes().filter((c) => c !== code));
  writeStore(`draft:${code}`, null);
  writeStore(`locked:${code}`, null);
}
