import { expect, test } from "vitest";

import { verdictLooks } from "./verdict-look";

test("a verdict looks chosen though the pointer's over it, and dimmed besides where the review can't be posted with it", () => {
  expect(verdictLooks({ hovered: true, chosen: true, refused: true })).toStrictEqual([
    "hovered",
    "chosen",
    "refused",
  ]);
  expect(verdictLooks({ hovered: false, chosen: true, refused: false })).toStrictEqual(["chosen"]);
  expect(verdictLooks({ hovered: false, chosen: false, refused: false })).toStrictEqual([]);
});
