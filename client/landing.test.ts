import { expect, test } from "vitest";

import { committedFile, readCompared, readOf } from "../test/compared";
import {
  asked,
  commits,
  compared,
  failure,
  first,
  hidden,
  noPull,
  ours,
  theirs,
  unread,
} from "../test/landing";
import { threadsRead } from "../test/pull-threads";
import { basesGiven, openedAs, openedBy, openedNow, openingOf } from "./landing";

// What's selected in a tab that's starting with the uncommitted changes.
const uncommitted = { ...commits, keep: "uncommitted" } as const;

const waiting = {
  listing: undefined,
  opens: undefined,
  selected: undefined,
  placeholder: "Reading #12\u2026",
  awaits: { group: "committed" },
  waits: 1000,
  starts: "anew",
};

test("a tab starts anew unless it kept something open or selected, or was opened to a file", () => {
  const staged = { group: "staged" } as const;

  expect([
    openedAs({ open: undefined, selected: undefined }),
    openedAs({ open: staged, selected: undefined }),
    openedAs({ open: undefined, selected: "commits" }),
  ]).toStrictEqual([
    { open: undefined, last: undefined, listed: undefined, starts: "anew", landed: undefined },
    { open: staged, last: staged, listed: undefined, starts: "done", landed: undefined },
    { open: undefined, last: undefined, listed: undefined, starts: "done", landed: undefined },
  ]);
});

test("a tab that starts with nothing uncommitted opens all the files of someone else's pull request, once it's read", () => {
  expect(openingOf("anew", unread, compared, commits)).toStrictEqual(waiting);
  expect(openingOf("anew", theirs, compared, commits)).toStrictEqual({
    ...first,
    opens: { open: { group: "committed" } },
    starts: "done",
  });
});

test.each([
  ["the pull request is the viewer's", ours],
  ["the branch has none", noPull],
  ["it can't be read", { ...unread, failure }],
  ["it's known to be the viewer's, before it's read again", { ...unread, isOwn: true }],
  ["it's another host's", { ...unread, asked: { ...asked, isGitHub: false } }],
  ["Paseo hasn't said whether there's one", { ...unread, asked: undefined }],
])("a tab that starts opens the first file it lists where %s", (_, pull) => {
  expect(openingOf("anew", pull, compared, commits)).toStrictEqual({ ...first, starts: "done" });
});

const merged = { ...asked, state: "merged" } as const;

test("what a merged pull request's branch is compared with waits until that's read, as its base can have all its commits, but not for long, nor where it can't be read", () => {
  const given = { bases: { "refs/heads/a": "refs/heads/b" }, pullRequest: merged };
  const awaited = { ...unread, asked: merged };
  const late = { ...awaited, isLate: true };
  const read = threadsRead({ state: "merged", head: "aaaa1111", base: "bbbb2222" });
  const at = { commits: { head: "aaaa1111", base: "bbbb2222" }, isMerged: true };

  expect(basesGiven(given, awaited)).toStrictEqual({
    ...given,
    pullRequest: undefined,
    pullAt: undefined,
  });
  expect(basesGiven(given, late)).toStrictEqual({ ...given, pullAt: undefined });
  expect(basesGiven(given, { ...awaited, failure })).toStrictEqual({ ...given, pullAt: undefined });
  expect(basesGiven(given, { ...awaited, read })).toStrictEqual({ ...given, pullAt: at });
});

test("a tab says that it's reading a merged pull request, while what's compared waits for that", () => {
  const awaited = { ...unread, asked: merged };
  const late = { ...awaited, isLate: true };

  expect(openingOf("anew", awaited, undefined, { ...commits, keep: undefined })).toMatchObject({
    placeholder: "Reading #12\u2026",
  });
  expect(openingOf("anew", late, undefined, { ...commits, keep: undefined })).toMatchObject({
    placeholder: "",
  });
});

test("what the branch of any other is compared with doesn't wait", () => {
  const given = { bases: {}, pullRequest: asked };
  const { pullAt } = basesGiven(given, theirs);

  expect(basesGiven(given, unread)).toStrictEqual({ ...given, pullAt: undefined });
  expect(basesGiven({ ...given, pullRequest: null }, noPull).pullRequest).toBeNull();
  expect(pullAt?.isMerged).toBe(false);
});

test("a tab that starts with uncommitted changes opens the first of them at once, whoever's the pull request is", () => {
  const opened = { ...first, selected: "uncommitted", starts: "done" };

  expect(openingOf("anew", unread, compared, uncommitted)).toStrictEqual(opened);
  expect(openingOf("anew", theirs, compared, uncommitted)).toStrictEqual(opened);
});

test("a tab that has started shows what it has, whatever's read of the pull request since", () => {
  const opens = { open: { group: "committed", path: "a" } } as const;
  const shows = { selected: "commits", keep: undefined, opens } as const;

  expect(openingOf("done", unread, compared, shows)).toStrictEqual({
    ...first,
    opens,
    starts: "done",
  });
  expect(openingOf("done", theirs, compared, shows)).toStrictEqual({
    ...first,
    opens,
    starts: "done",
  });
});

test("a tab goes on starting until what it compares is read", () => {
  expect(openingOf("anew", theirs, [compared][1], { ...commits, keep: undefined })).toStrictEqual({
    listing: undefined,
    opens: undefined,
    selected: undefined,
    placeholder: "",
    awaits: undefined,
    waits: undefined,
    starts: "anew",
  });
});

test("a tab opens what its opening has as it starts, then stays as it is until something else is listed, compared or opened", () => {
  const started = openedAs({ open: undefined, selected: undefined });
  const waits = openedNow(started, openingOf("anew", unread, compared, commits), "main", hidden);

  expect(waits).toBe(started);

  const all = openingOf("anew", theirs, compared, commits);
  const opened = openedNow(waits, all, "main", hidden);

  expect(opened).toStrictEqual({
    open: { group: "committed" },
    last: { group: "committed" },
    listed: { changes: compared.listing, compared: "main" },
    starts: "done",
    landed: { group: "committed" },
  });

  const goesOn = openingOf("done", theirs, compared, {
    ...commits,
    keep: undefined,
    selected: "commits",
  });

  expect(openedNow(opened, goesOn, "main", hidden)).toBe(opened);

  const again = readCompared({ files: readOf([committedFile("a"), committedFile("b")]) }).listing;

  expect(openedNow(opened, { ...goesOn, listing: again }, "main", hidden)).toStrictEqual({
    ...opened,
    listed: { changes: again, compared: "main" },
  });

  const opens = { open: { group: "committed", path: "a" } } as const;

  expect(openedNow(opened, { ...goesOn, opens }, "main", hidden)).toStrictEqual({
    ...opened,
    open: opens.open,
    last: opens.open,
  });
});

test("a tab that's opened something is started, though what it opened stays open", () => {
  const all = openingOf("anew", theirs, compared, commits);
  const open = { group: "committed" } as const;
  const listed = { changes: compared.listing, compared: "main" };
  const was = { open, last: open, listed, starts: "anew", landed: undefined } as const;

  expect(openedNow(was, { ...all, opens: { open } }, "main", hidden)).toStrictEqual({
    ...was,
    starts: "done",
    landed: open,
  });
});

test("a tab that waits to know whose pull request it is awaits the branch's files, but not until they're listed, nor where it changes none", () => {
  const empty = readCompared({
    changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
    files: readOf([]),
  });

  expect(openingOf("anew", unread, empty, commits)).toStrictEqual({
    ...waiting,
    awaits: undefined,
  });
  expect(openingOf("anew", unread, undefined, commits)).toStrictEqual({
    ...waiting,
    awaits: undefined,
  });
});

test("a tab someone has opened something in hasn't landed there, whatever's listed since", () => {
  const was = { ...openedAs({ open: { group: "committed" }, selected: "commits" }) };
  const goesOn = openingOf("done", theirs, compared, { ...commits, keep: undefined });

  expect(openedNow(was, goesOn, "main", hidden)).toStrictEqual({
    ...was,
    listed: { changes: compared.listing, compared: "main" },
  });
});

test("what's open stays while focus is in a box under a line, though its group lists it no more, and moves on once it's let go of", () => {
  const before = readCompared({
    changes: { modified: ["a", "b"], untracked: [], staged: [], head: "aaaa1111" },
  }).listing;

  const after = readCompared({
    changes: { modified: ["b"], untracked: [], staged: [], head: "aaaa1111" },
  });

  const was = {
    ...openedAs({ open: { group: "modified", path: "a" }, selected: "uncommitted" }),
    listed: { changes: before, compared: "main" },
  };

  const goesOn = openingOf("done", theirs, after, { ...uncommitted, keep: undefined });

  expect(openedNow(was, goesOn, "main", hidden, true)).toBe(was);
  expect(openedNow(was, goesOn, "main", hidden).open).toStrictEqual({
    group: "modified",
    path: "b",
  });
});

test("what was open last is known once nothing is, as once all that was uncommitted is committed", () => {
  const open = { group: "modified", path: "a" } as const;

  const nothing = readCompared({
    changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
  });

  const was = {
    ...openedAs({ open, selected: "uncommitted" }),
    listed: { changes: { ...nothing.listing, modified: ["a"] }, compared: "main" },
  };

  const goesOn = openingOf("done", theirs, nothing, { ...uncommitted, keep: undefined });
  const now = openedNow(was, goesOn, "main", hidden);

  expect([now.open, now.last]).toStrictEqual([undefined, open]);
});

test("what someone opens is what's open last, until they open nothing, in a tab that's started and hasn't landed", () => {
  const started = {
    ...openedAs({ open: undefined, selected: undefined }),
    landed: { group: "committed" },
  } as const;

  const open = { group: "modified", path: "a" } as const;
  const opened = openedBy(started, open);
  const { nobody } = { nobody: undefined };

  expect(opened).toStrictEqual({ ...started, open, last: open, starts: "done", landed: undefined });
  expect(openedBy(opened, nobody)).toStrictEqual({ ...opened, open: undefined });
});

test("a tab with nothing open opens what it starts with, wherever focus is", () => {
  const started = openedAs({ open: undefined, selected: undefined });
  const all = openingOf("anew", theirs, compared, commits);

  expect(openedNow(started, all, "main", hidden, true)).toStrictEqual(
    openedNow(started, all, "main", hidden),
  );
});
