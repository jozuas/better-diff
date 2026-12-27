import { expect, test } from "vitest";

import { pullThread } from "../test/pull-threads";
import type { BeingWritten } from "./being-written";
import { lostFor, placedOf } from "./box-followed";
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
  const { opens } = lostFor("draft", comment, placeOf(committed), {
    group: "modified",
    path: "a.txt",
  });

  expect(opens).toStrictEqual({ file: committed, after: 0 });
  expect(lostFor("draft", comment, placeOf(committed), nothing).opens).toStrictEqual(opens);
});

test("a diff that's open and doesn't show the line in a while opens again, as what's selected in Commits may change it otherwise", () => {
  const { opens, patience } = lostFor("draft", comment, placeOf(committed), committed);
  const inGroup = lostFor("draft", comment, placeOf(committed), { group: "committed" });

  expect(opens?.file).toStrictEqual(committed);
  expect(opens?.after).toBeGreaterThan(0);
  expect(opens?.after).toBeLessThan(patience);
  expect(inGroup.opens).toStrictEqual(opens);
});

test("nothing opens for what no diff shows, or what's written where it's listed", () => {
  const listed: BeingWritten = { ...comment, id: 1, where: "list" };

  expect(lostFor("draft", comment, placeOf(nothing), committed).opens).toBeUndefined();
  expect(lostFor("draft", listed, placeOf(committed), nothing).opens).toBeUndefined();
});

test("it's given up at once where nothing's being written, and later while a diff may show it than where none does", () => {
  const none = lostFor("draft", nothing, placeOf(committed), nothing);
  const nowhere = lostFor("draft", comment, placeOf(nothing), nothing);
  const reading = lostFor("draft", comment, placeOf(nothing, true), nothing);
  const found = lostFor("draft", comment, placeOf(committed), nothing);
  const inList: BeingWritten = { ...comment, id: 1, where: "list" };
  const listed = lostFor("draft", inList, placeOf(committed, true), nothing);

  expect(none).toStrictEqual({ opens: undefined, patience: 0 });
  expect(nowhere.patience).toBeGreaterThan(0);
  expect(reading.patience).toBeGreaterThan(nowhere.patience);
  expect(found.patience).toBe(reading.patience);
  expect(listed.patience).toBe(nowhere.patience);
});

test.each([[3], ["thread:t1"], ["reply:1"]] as const)(
  "what has the key %s goes to the diff that shows its line now, but not where the one open would, as it's gone from it otherwise",
  (key) => {
    const before = { group: "modified", path: "a.txt" } as const;
    const elsewhere = lostFor(key, comment, placeOf(committed), before);
    const here = lostFor(key, comment, placeOf(committed), committed);
    const reading = lostFor(key, comment, placeOf(committed, true), { group: "committed" });

    expect(elsewhere).toStrictEqual(lostFor("draft", comment, placeOf(committed), nothing));
    expect(here).toStrictEqual(lostFor(key, comment, placeOf(nothing), nothing));
    expect(reading).toStrictEqual(lostFor(key, comment, placeOf(nothing, true), nothing));
  },
);

test("what has a key is where its comment's lines are, or its thread, as long as there is one", () => {
  const { target } = comment;
  const written = { ...comment, id: 1 };
  const how = { ...target, id: 4, body: "How?" };

  const under = {
    writing: written,
    comments: [{ ...target, id: 3, line: 9, body: "Why?" }, how],
    replies: [
      { id: 1, thread: "t2" },
      { id: 2, thread: "t3" },
    ],
    threads: [{ thread: { ...pullThread(), id: "t1" } }, { thread: { ...pullThread(), id: "t2" } }],
  };

  const keys = ["draft", 4, "thread:t2", "reply:2", 5, "thread:t3", "reply:3"] as const;

  expect(keys.map((key) => placedOf(key, under))).toStrictEqual([
    written,
    { target: how, where: "line" },
    { thread: "t2", where: "line" },
    { thread: "t3", where: "line" },
    undefined,
    undefined,
    undefined,
  ]);
});
