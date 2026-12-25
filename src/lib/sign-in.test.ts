import { expect, it } from "vitest";
import { safeNext } from "./sign-in";

it("only goes back to pages of this site", () => {
  expect(safeNext("/bai/EX-1?joinkey=A#b")).toBe("/bai/EX-1?joinkey=A#b");
  for (const next of [undefined, ["/a", "/b"], "", "a", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)"])
    expect(safeNext(next)).toBe("/");
});
