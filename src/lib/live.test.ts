import { expect, it } from "vitest";
import { mergeLive, nextPoll, type PlayerLive } from "./live";

it("asks again when the question opens, and at most 2 seconds later in other phases", () => {
  expect(nextPoll({ phase: "lobby", seconds: null })).toBe(2000);
  expect(nextPoll({ phase: "ready", seconds: 3.5 })).toBe(3530);
  expect(nextPoll({ phase: "question", seconds: 20 })).toBe(2000);
  expect(nextPoll({ phase: "question", seconds: 0.5 })).toBe(600);
  expect(nextPoll({ phase: "question", seconds: 0 })).toBe(500);
  expect(nextPoll({ phase: "answer", seconds: 0 })).toBe(2000);
  expect(nextPoll({ phase: "ended", seconds: 0 })).toBeNull();
  expect(nextPoll(null)).toBeNull();
});

it("keeps the question while the version is the same, and drops it in the next phase", () => {
  const base = { position: 1, total: 2, seconds: 9, players: 3, locked: false };
  const question = { position: 1 } as PlayerLive["question"];
  const open: PlayerLive = { ...base, phase: "question", version: "question1", title: "Bài", learnerName: "An", question };
  const later = mergeLive(open, { ...base, phase: "question", version: "question1", seconds: 7, locked: true });
  expect(later).toMatchObject({ question, seconds: 7, locked: true });
  const next = mergeLive(later, { ...base, phase: "ready", version: "ready2", position: 2 });
  expect(next).toMatchObject({ title: "Bài", learnerName: "An", locked: false });
  expect(next.question).toBeUndefined();
});
