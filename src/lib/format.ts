export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor(s / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(s % 60)}` : `${minutes}:${pad(s % 60)}`;
}

export function duration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const parts = [
    [Math.floor(s / 3600), "giờ"],
    [Math.floor(s / 60) % 60, "phút"],
    [s % 60, "giây"],
  ] as const;
  return parts.filter(([n]) => n).map(([n, unit]) => `${n} ${unit}`).join(" ") || "0 giây";
}

/** 0,25 và −0,25, tối đa hai chữ số thập phân. */
export const points = (value: number) =>
  value.toLocaleString("vi-VN", { maximumFractionDigits: 2 }).replace("-", "−");

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export const modeNames = { exam: "Kiểm tra", practice: "Luyện tập", arena: "Đấu trường" };

/** Mã nhập tay: không phân biệt chữ hoa, dấu gạch và khoảng trắng. */
export const plainCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
