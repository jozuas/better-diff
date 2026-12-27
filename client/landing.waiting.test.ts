import { expect, test } from "vitest";

import { commits, compared, failure, first, hidden, ours, theirs, unread } from "../test/landing";
import { openedAs, openedBy, openedNow, openingOf, touched, waited } from "./landing";
import type { Opened } from "./landing";

const theFirst = { group: "committed", path: "a" } as const;
const listed = { changes: compared.listing, compared: "main" };

// What a tab has open that has waited to know whose the pull request is for as long as it does.
function openedUnsure(): Opened {
  const waits = waited(openedAs({ open: undefined, selected: undefined }));

  return openedNow(waits, openingOf(waits.starts, unread, compared, commits), "main", hidden);
}

test("a tab that has waited for long to know whose pull request it is opens the first file, and goes on starting", () => {
  expect(openedUnsure()).toStrictEqual({
    open: theFirst,
    last: theFirst,
    listed,
    starts: "unsure",
    landed: theFirst,
  });
  expect(openingOf("unsure", unread, compared, commits)).toStrictEqual({
    ...first,
    starts: "unsure",
  });
  expect(openingOf("anew", { ...unread, isLate: true }, compared, commits)).toStrictEqual({
    ...first,
    starts: "unsure",
  });
});

test.each([
  ["all its files in place of the first, once it's known to be someone else's", theirs, "all"],
  ["the first of its files still, once it's known to be the viewer's", ours, "first"],
  ["the first of its files still, once it can't be read", { ...unread, failure }, "first"],
] as const)("a tab that opened the first file for want of knowing has %s", (_, pull, has) => {
  const was = openedUnsure();
  const opens = { all: { group: "committed" }, first: theFirst };
  const now = openedNow(was, openingOf(was.starts, pull, compared, commits), "main", hidden);

  expect(now).toStrictEqual({
    ...was,
    open: opens[has],
    last: opens[has],
    starts: "done",
    landed: opens[has],
  });
});

test("the first file stays open once someone has touched the panel, or opened it, though the pull request turns out to be someone else's", () => {
  const was = openedUnsure();

  expect(touched(was)).toStrictEqual({ ...was, starts: "done" });

  for (const by of [touched(was), openedBy(was, theFirst)]) {
    const goesOn = openingOf(by.starts, theirs, compared, commits);

    expect(openedNow(by, goesOn, "main", hidden)).toStrictEqual(by);
  }
});

test("a touch changes nothing of a tab that still waits, or has started, nor does having waited, but of the first", () => {
  const anew = openedAs({ open: undefined, selected: undefined });
  const done = openedBy(anew, theFirst);

  expect(touched(anew)).toBe(anew);
  expect(touched(done)).toBe(done);
  expect(waited(anew)).toStrictEqual({ ...anew, starts: "unsure" });
  expect(waited(done)).toBe(done);
});

test("a tab opens all the files of a pull request that's known to be someone else's at once, before it's read again", () => {
  expect(openingOf("anew", { ...unread, isOwn: false }, compared, commits)).toStrictEqual(
    openingOf("anew", theirs, compared, commits),
  );
});

test("whose a pull request is is as it's read now, whatever was known of it before", () => {
  expect(openingOf("anew", { ...theirs, isOwn: true }, compared, commits)).toStrictEqual(
    openingOf("anew", theirs, compared, commits),
  );
  expect(openingOf("anew", { ...ours, isOwn: false }, compared, commits)).toStrictEqual(
    openingOf("anew", ours, compared, commits),
  );
});
