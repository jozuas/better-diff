import { expect, test } from "vitest";

import { failedRead, readCompared, readOf, selectedCommit, selectedRange } from "../test/compared";
import type { Narrowing } from "./committed-files";
import { selectedListedIn } from "./compared-model";
import type { Selected } from "./tab-state";

const hash = "a1b2c3d4e5f6";
const atCommit = { group: "commits", hash } as const;
const range = { group: "commits", anchor: "3333cccc4444", reached: "1111aaaa2222" } as const;

// What's compared with what's given selected, and what narrows the committed files as read of it.
function selectedWith(selected: Selected, narrowing: Narrowing) {
  return readCompared({ selected, narrowing: readOf(narrowing) });
}

test("the commit selected in a group of commits is one the group lists once it's read so, and in no other group", () => {
  const read = selectedWith(atCommit, {
    kind: "commit",
    group: "commits",
    commit: selectedCommit({ hash }),
  });

  expect(new Set(selectedListedIn(read, "commits"))).toStrictEqual(new Set([hash]));
  expect(selectedListedIn(read, "newOnBase")).toStrictEqual([]);
});

test("both ends of the range of commits selected in a group are ones the group lists once it's read so, and in no other group", () => {
  const read = selectedWith(range, { kind: "range", selected: range, commits: selectedRange() });

  expect(new Set(selectedListedIn(read, "commits"))).toStrictEqual(
    new Set([range.anchor, range.reached]),
  );
  expect(selectedListedIn(read, "newOnBase")).toStrictEqual([]);
});

test.each([
  ["nothing is read of what's compared", undefined],
  [
    "the comparison can't be read",
    readCompared({ comparison: failedRead("git failed"), selected: atCommit }),
  ],
  ["its group no longer lists it", selectedWith(atCommit, { kind: "all" })],
  ["its group no longer lists the range selected", selectedWith(range, { kind: "all" })],
  ["all the group's commits are", selectedWith("commits", { kind: "all" })],
  [
    "another commit is read in its place",
    selectedWith(atCommit, {
      kind: "commit",
      group: "commits",
      commit: selectedCommit({ hash: "9999ffff" }),
    }),
  ],
])("nothing selected in a group of commits is one it lists where %s", (_, compared) => {
  expect(selectedListedIn(compared, "commits")).toStrictEqual([]);
});
