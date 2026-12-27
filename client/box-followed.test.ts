import { expect, test } from "vitest";

import type { BeingWritten } from "./being-written";
import { lostFor } from "./box-followed";
import type { FileInto } from "./focus-into";

const comment: BeingWritten = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const committed: FileInto = { group: "committed", path: "a.txt" };

const { nothing } = { nothing: undefined };

// Where the diffs show what's being written, or don't.
function placeOf(file: FileInto | undefined, reading = false) {
  return { fileOf: () => file, isReading: () => reading };
}

test("the diff that shows the line of what's being written opens at once, where another's open", () => {
  const { opens } = lostFor(comment, placeOf(committed), { group: "modified", path: "a.txt" });

  expect(opens).toStrictEqual({ file: committed, after: 0 });
  expect(lostFor(comment, placeOf(committed), nothing).opens).toStrictEqual(opens);
});

test("a diff that's open and doesn't show the line in a while opens again, as what's selected in Commits may change it otherwise", () => {
  const { opens, patience } = lostFor(comment, placeOf(committed), committed);
  const inGroup = lostFor(comment, placeOf(committed), { group: "committed" });

  expect(opens?.file).toStrictEqual(committed);
  expect(opens?.after).toBeGreaterThan(0);
  expect(opens?.after).toBeLessThan(patience);
  expect(inGroup.opens).toStrictEqual(opens);
});

test("nothing opens for what no diff shows, or what's written where it's listed", () => {
  const listed: BeingWritten = { ...comment, id: 1, where: "list" };

  expect(lostFor(comment, placeOf(nothing), committed).opens).toBeUndefined();
  expect(lostFor(listed, placeOf(committed), nothing).opens).toBeUndefined();
});

test("it's given up at once where nothing's being written, and later while a diff may show it than where none does", () => {
  const none = lostFor(nothing, placeOf(committed), nothing);
  const nowhere = lostFor(comment, placeOf(nothing), nothing);
  const reading = lostFor(comment, placeOf(nothing, true), nothing);
  const found = lostFor(comment, placeOf(committed), nothing);
  const listed = lostFor({ ...comment, id: 1, where: "list" }, placeOf(committed, true), nothing);

  expect(none).toStrictEqual({ opens: undefined, patience: 0 });
  expect(nowhere.patience).toBeGreaterThan(0);
  expect(reading.patience).toBeGreaterThan(nowhere.patience);
  expect(found.patience).toBe(reading.patience);
  expect(listed.patience).toBe(nowhere.patience);
});
