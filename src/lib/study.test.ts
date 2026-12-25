import { expect, test } from "vitest";
import { dayMonth, lastWeek, nextGoal } from "./study";

test("bảy ngày gần nhất qua năm mới", () => {
  const week = lastWeek({ today: "2027-01-02", days: ["2026-12-31", "2027-01-02"] });
  expect(week.map((d) => d.name)).toEqual(["CN", "T2", "T3", "T4", "T5", "T6", "T7"]);
  expect(week.filter((d) => d.studied).map((d) => d.day)).toEqual(["2026-12-31", "2027-01-02"]);
  expect(week[0].day).toBe("2026-12-27");
  expect(dayMonth(week[0].day)).toBe("27/12");
});

test("mốc huy hiệu kế tiếp", () => {
  expect(nextGoal(0, [3, 7])).toBe(3);
  expect(nextGoal(3, [3, 7])).toBe(7);
  expect(nextGoal(9, [3, 7])).toBeUndefined();
});
