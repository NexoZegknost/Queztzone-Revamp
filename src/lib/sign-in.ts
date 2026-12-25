/** Chỉ nhận đường dẫn trong trang, giống safeNext ở backend, để link lạ không đưa người dùng ra ngoài. */
export function safeNext(next: unknown) {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  const site = "http://queztzone.invalid";
  return URL.canParse(next, site) && new URL(next, site).origin === site ? next : "/";
}

/** Đây là địa chỉ của backend, nên dùng thẻ a chứ không dùng Link. */
export const googleUrl = (next: string) => `/auth/google?next=${encodeURIComponent(next)}`;
