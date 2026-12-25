import { expect, test } from "vitest";
import { findErrors, fromInputTime, newSettings, normalize, readEmails, toInputTime } from "./manage";

const base = { ...newSettings("p"), title: "Giữa kỳ" };
const closesAt = "2026-12-25T10:00:00.000Z";

test("thiết lập mặc định gửi được ngay", () => {
  expect(normalize(base)).toEqual(base);
  expect(findErrors(base)).toEqual({});
});

test("bỏ giờ đóng thì đáp án đang ẩn không bị lộ", () => {
  const hidden = { ...base, showScore: "after_close", showAnswers: "after_close" } as const;
  expect(normalize({ ...hidden, closesAt })).toEqual({ ...hidden, closesAt });
  expect(normalize(hidden)).toMatchObject({ showScore: "after_submit", showAnswers: "never" });
});

test("ẩn điểm thì không công khai đáp án sớm hơn", () => {
  expect(normalize({ ...base, closesAt, showScore: "after_close" }).showAnswers).toBe("after_close");
  expect(normalize({ ...base, closesAt, showScore: "after_close", showAnswers: "never" }).showAnswers).toBe("never");
});

test("giới hạn số lần thì khách cần joinkey", () => {
  expect(normalize({ ...base, maxAttempts: 1 }).allowGuests).toBe(false);
  expect(normalize({ ...base, maxAttempts: 1, requireJoinkey: true }).allowGuests).toBe(true);
});

test("luyện tập và đấu trường luôn làm từng câu và biết đáp án ngay", () => {
  const strict = { ...base, closesAt, showScore: "after_close", showAnswers: "never", penalizeWrong: true, penaltyRate: 0.5 } as const;
  const shared = { display: "paged", questionsPerPage: 1, showScore: "after_submit", showAnswers: "after_submit", penalizeWrong: false, penaltyRate: null };
  expect(normalize({ ...strict, mode: "practice", questionSeconds: 30 })).toMatchObject({ ...shared, questionSeconds: null });
  const arena = { ...strict, mode: "arena", timeLimitMinutes: 45 } as const;
  expect(normalize(arena)).toMatchObject({ ...shared, questionSeconds: 30, maxAttempts: 1, timeLimitMinutes: null, allowGuests: false });
  expect(normalize({ ...arena, requireJoinkey: true }).allowGuests).toBe(true);
  expect(findErrors(normalize({ ...arena, questionSeconds: 0 }))).toHaveProperty("time");
});

test("báo lỗi ở đúng phần", () => {
  expect(findErrors({ ...base, title: " ", opensAt: closesAt, closesAt })).toEqual({
    content: "Nhập tên bài.",
    time: "Giờ đóng phải sau giờ mở.",
  });
  expect(Object.keys(findErrors({ ...base, totalPoints: 0, maxAttempts: 1.5 }))).toEqual(["scoring", "time"]);
});

test("ô chọn giờ theo giờ Việt Nam", () => {
  expect(toInputTime(closesAt)).toBe("2026-12-25T17:00");
  expect(fromInputTime("2026-12-25T17:00")).toBe(closesAt);
  expect(fromInputTime("")).toBe(null);
});

test("tách email dán vào, báo địa chỉ sai và bỏ địa chỉ trùng", () => {
  expect(readEmails(" An@x.vn, binh@x.vn;an@x.vn\nchi@x\n@x.vn a@b@x.vn ")).toEqual({
    emails: ["an@x.vn", "binh@x.vn"],
    invalid: ["chi@x", "@x.vn", "a@b@x.vn"],
  });
});
