import { expect, test } from "vitest";

import { committedFile, readCompared, readOf } from "../test/compared";
import { threadsRead } from "../test/pull-threads";
import { basesGiven, openedAs, openedBy, openedNow, openingOf } from "./landing";
import type { PullAwaited } from "./landing";

const asked = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const unread: PullAwaited = { asked, read: undefined, failure: undefined, isLate: false };
const noPull: PullAwaited = { ...unread, asked: null };
const theirs: PullAwaited = { ...unread, read: threadsRead({ isOwn: false }) };
const ours: PullAwaited = { ...unread, read: threadsRead({ isOwn: true }) };
const failure = { kind: "unanswered", reason: "Offline" } as const;

const compared = readCompared({
  changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
  files: readOf([committedFile("a")]),
});

// A tab that's starting with the branch's commits, as nothing's uncommitted, and one with the
// uncommitted changes.
const commits = { selected: undefined, keep: "commits", opens: undefined } as const;
const uncommitted = { ...commits, keep: "uncommitted" } as const;

const first = {
  listing: compared.listing,
  opens: undefined,
  selected: "commits",
  placeholder: "No uncommitted changes",
  awaits: undefined,
};

const waiting = {
  listing: undefined,
  opens: undefined,
  selected: undefined,
  placeholder: "Reading #12\u2026",
  awaits: { group: "committed" },
  starts: true,
};

test("a tab starts anew unless it kept something open or selected, or was opened to a file", () => {
  const staged = { group: "staged" } as const;

  expect([
    openedAs({ open: undefined, selected: undefined }),
    openedAs({ open: staged, selected: undefined }),
    openedAs({ open: undefined, selected: "commits" }),
  ]).toStrictEqual([
    { open: undefined, last: undefined, listed: undefined, starts: true, landed: false },
    { open: staged, last: staged, listed: undefined, starts: false, landed: false },
    { open: undefined, last: undefined, listed: undefined, starts: false, landed: false },
  ]);
});

test("a tab that starts with nothing uncommitted opens all the files of someone else's pull request, once it's read", () => {
  expect(openingOf(true, unread, compared, commits)).toStrictEqual(waiting);
  expect(openingOf(true, theirs, compared, commits)).toStrictEqual({
    ...first,
    opens: { open: { group: "committed" } },
    starts: false,
  });
});

test.each([
  ["the pull request is the viewer's", ours],
  ["the branch has none", noPull],
  ["it can't be read", { ...unread, failure }],
  ["reading it takes long", { ...unread, isLate: true }],
  ["it's another host's", { ...unread, asked: { ...asked, isGitHub: false } }],
  ["Paseo hasn't said whether there's one", { ...unread, asked: undefined }],
])("a tab that starts opens the first file it lists where %s", (_, pull) => {
  expect(openingOf(true, pull, compared, commits)).toStrictEqual({ ...first, starts: false });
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

  expect(openingOf(true, awaited, undefined, { ...commits, keep: undefined })).toMatchObject({
    placeholder: "Reading #12\u2026",
  });
  expect(openingOf(true, late, undefined, { ...commits, keep: undefined })).toMatchObject({
    placeholder: "",
  });
});

test("what the branch of any other is compared with doesn't wait, and it's closed as soon as GitHub says so, though Paseo doesn't yet", () => {
  const given = { bases: {}, pullRequest: asked };
  const closed = { ...asked, state: "closed" } as const;
  const { pullAt } = basesGiven(given, theirs);

  expect(basesGiven(given, unread)).toStrictEqual({ ...given, pullAt: undefined });
  expect(basesGiven({ ...given, pullRequest: closed }, unread).pullRequest).toBe(closed);
  expect(basesGiven({ ...given, pullRequest: null }, noPull).pullRequest).toBeNull();
  expect(pullAt?.isMerged).toBe(false);
  expect(
    basesGiven(given, { ...unread, read: threadsRead({ state: "closed" }) }).pullRequest,
  ).toStrictEqual(closed);
});

test("a tab that starts with uncommitted changes opens the first of them at once, whoever's the pull request is", () => {
  const opened = { ...first, selected: "uncommitted", starts: false };

  expect(openingOf(true, unread, compared, uncommitted)).toStrictEqual(opened);
  expect(openingOf(true, theirs, compared, uncommitted)).toStrictEqual(opened);
});

test("a tab that has started shows what it has, whatever's read of the pull request since", () => {
  const opens = { open: { group: "committed", path: "a" } } as const;
  const shows = { selected: "commits", keep: undefined, opens } as const;

  expect(openingOf(false, unread, compared, shows)).toStrictEqual({
    ...first,
    opens,
    starts: false,
  });
  expect(openingOf(false, theirs, compared, shows)).toStrictEqual({
    ...first,
    opens,
    starts: false,
  });
});

test("a tab goes on starting until what it compares is read", () => {
  expect(openingOf(true, theirs, [compared][1], { ...commits, keep: undefined })).toStrictEqual({
    listing: undefined,
    opens: undefined,
    selected: undefined,
    placeholder: "",
    awaits: undefined,
    starts: true,
  });
});

const hidden = { filter: "", collapsed: [] };

test("a tab opens what its opening has as it starts, then stays as it is until something else is listed, compared or opened", () => {
  const started = openedAs({ open: undefined, selected: undefined });
  const waits = openedNow(started, openingOf(true, unread, compared, commits), "main", hidden);

  expect(waits).toBe(started);

  const all = openingOf(true, theirs, compared, commits);
  const opened = openedNow(waits, all, "main", hidden);

  expect(opened).toStrictEqual({
    open: { group: "committed" },
    last: { group: "committed" },
    listed: { changes: compared.listing, compared: "main" },
    starts: false,
    landed: true,
  });

  const goesOn = openingOf(false, theirs, compared, {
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
  const all = openingOf(true, theirs, compared, commits);
  const listed = { changes: compared.listing, compared: "main" };
  const open = { group: "committed" } as const;
  const was = { open, last: open, listed, starts: true, landed: false } as const;

  expect(openedNow(was, { ...all, opens: { open } }, "main", hidden)).toStrictEqual({
    ...was,
    starts: false,
    landed: true,
  });
});

test("a tab that waits to know whose pull request it is awaits the branch's files, but not until they're listed, nor where it changes none", () => {
  const empty = readCompared({
    changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
    files: readOf([]),
  });

  expect(openingOf(true, unread, empty, commits)).toStrictEqual({ ...waiting, awaits: undefined });
  expect(openingOf(true, unread, undefined, commits)).toStrictEqual({
    ...waiting,
    awaits: undefined,
  });
});

test("a tab someone has opened something in hasn't landed there, whatever's listed since", () => {
  const was = { ...openedAs({ open: { group: "committed" }, selected: "commits" }) };
  const goesOn = openingOf(false, theirs, compared, { ...commits, keep: undefined });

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
    landed: true,
  };

  const goesOn = openingOf(false, theirs, after, { ...uncommitted, keep: undefined });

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

  const goesOn = openingOf(false, theirs, nothing, { ...uncommitted, keep: undefined });
  const now = openedNow(was, goesOn, "main", hidden);

  expect([now.open, now.last]).toStrictEqual([undefined, open]);
});

test("what someone opens is what's open last, until they open nothing, in a tab that's started and hasn't landed", () => {
  const started = { ...openedAs({ open: undefined, selected: undefined }), landed: true };
  const open = { group: "modified", path: "a" } as const;
  const opened = openedBy(started, open);
  const { nobody } = { nobody: undefined };

  expect(opened).toStrictEqual({ ...started, open, last: open, starts: false, landed: false });
  expect(openedBy(opened, nobody)).toStrictEqual({ ...opened, open: undefined });
});

test("a tab with nothing open opens what it starts with, wherever focus is", () => {
  const started = openedAs({ open: undefined, selected: undefined });
  const all = openingOf(true, theirs, compared, commits);

  expect(openedNow(started, all, "main", hidden, true)).toStrictEqual(
    openedNow(started, all, "main", hidden),
  );
});
