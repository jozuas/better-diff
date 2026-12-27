import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullReview, PullThread, ThreadsRead } from "../shared/pull-threads";
import { handedNote, stuckNote } from "../test/handed";
import { pullReview, pullReviews } from "../test/pull-reviews";
import { pullThread, pullThreads, threadComment, threadsRead } from "../test/pull-threads";
import type { HandedNote } from "./handed";
import { shownOf, standingLabel, standingOf } from "./pull-standing";
import { listedThreads } from "./pull-threads";
import { threadsBySection } from "./thread-sections";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.example.com",
  isGitHub: true,
};

const { failure } = { failure: undefined };

const notes: ReadonlyMap<string, HandedNote> = new Map();

const noThreads = {
  apart: { behind: 0, ahead: 0 },
  listed: [],
  notes,
  answered: new Map(),
  seen: [],
  focused: undefined,
};

// What's said of the pull request, read as given, with focus on the thread with the ID, if on one, and
// what threads say of agents.
function saidOf(given: Partial<ThreadsRead>, focused?: string, said = notes): string[] {
  const read = threadsRead({ threads: [], ...given });
  const listed = listedThreads(read.threads, new Map());

  return standingOf(
    { pullRequest, read, failure },
    { ...noThreads, listed, notes: said, focused },
  ).map((part) => part.said);
}

// A thread of grace's, that waits for nobody but the pull request's author.
function thread(id: string, given: Partial<PullThread> = {}): PullThread {
  return pullThread({ id, comments: [threadComment({ author: "grace" })], ...given });
}

test("nothing's said without a pull request, and until it's read, that it's being read", () => {
  const unread = { read: undefined, failure };

  expect(standingOf({ pullRequest: undefined, ...unread }, noThreads)).toStrictEqual([]);
  expect(standingOf({ pullRequest, ...unread }, noThreads)).toStrictEqual([
    { said: "Reading #12…", since: undefined, isWarning: false },
  ]);
});

test("why the pull request can't be read is said as something wrong, after its number, before what it stood at as it was last read", () => {
  const signedOut = { kind: "signedOut" } as const;
  const wrong = { said: "Signed out of github.example.com", since: undefined, isWarning: true };

  expect(standingOf({ pullRequest, read: undefined, failure: signedOut }, noThreads)).toStrictEqual(
    [{ said: "#12", since: undefined, isWarning: false }, wrong],
  );

  const read = threadsRead({ threads: [thread("t1")] });

  const said = standingOf(
    { pullRequest, read, failure: signedOut },
    { ...noThreads, listed: listedThreads(read.threads, new Map()) },
  );

  expect(said[1]).toStrictEqual(wrong);
  expect(said.map((part) => part.said)).toStrictEqual(["#12", wrong.said, "1 unresolved"]);
});

test("that it has commits that aren't here is said as something wrong, before an agent that's stuck at a thread, and all that can be cut short for them", () => {
  const read = threadsRead({ threads: [thread("t1")], isDraft: true });
  const listed = listedThreads(read.threads, new Map());
  const signedOut = { kind: "signedOut" } as const;
  const behind = { ...noThreads, listed, apart: { behind: 2, ahead: 1 } };

  const stuck = new Map([["t1", stuckNote("permission", "Docs pass")]]);

  expect(standingOf({ pullRequest, read, failure }, behind)[1]).toStrictEqual({
    said: "2 commits on GitHub aren't here",
    since: undefined,
    isWarning: true,
  });
  expect(
    standingOf(
      { pullRequest, read, failure: signedOut },
      { ...noThreads, listed, apart: null, notes: stuck },
    ).map(({ said }) => said),
  ).toStrictEqual([
    "#12",
    "Signed out of github.example.com",
    "Commits on GitHub aren't here",
    "Docs pass needs permission",
    "Draft",
    "1 unresolved",
  ]);
});

test("a pull request nobody's said anything of is said by its number, and whether it's a draft, merged or closed", () => {
  expect(saidOf({})).toStrictEqual(["#12"]);
  expect(saidOf({ isDraft: true })).toStrictEqual(["#12", "Draft"]);
  expect(saidOf({ state: "merged" })).toStrictEqual(["#12", "Merged"]);
  expect(saidOf({ state: "closed", isDraft: true })).toStrictEqual(["#12", "Closed"]);
});

// The verdict given by each of the authors, one after another.
function by(verdict: PullReview["verdict"], ...authors: (string | null)[]): PullReview[] {
  return authors.map((author, at) =>
    pullReview({ id: `${author}`, author, verdict, submitted: 9 - at }),
  );
}

test("who else requested changes, and who approved, is said by their names, or of more than two, by how many they are, and who only commented, or was dismissed, isn't", () => {
  const cases: [reviews: PullReview[], said: string[]][] = [
    [by("changesRequested", "grace"), ["grace requested changes"]],
    [by("approved", "grace", "bob"), ["grace and bob approved"]],
    [by("approved", "grace", null, "linus"), ["3 approved"]],
    [
      [...by("approved", "bob"), ...by("changesRequested", "grace", null)],
      ["grace and ghost requested changes", "bob approved"],
    ],
    [
      [...by("approved", "grace"), ...by("changesRequested", "ada")],
      ["grace approved", "You requested changes"],
    ],
    [[...by("commented", "grace"), ...by("dismissed", "bob")], []],
  ];

  expect(cases.map(([reviews]) => saidOf({ reviews }).slice(1))).toStrictEqual(
    cases.map(([, said]) => said),
  );
});

test("the viewer's own verdict is said as theirs, with since when, and their mere comments aren't", () => {
  const read = threadsRead({
    threads: [],
    reviews: [pullReview({ author: "ada", verdict: "approved", submitted: 5 })],
  });

  expect(standingOf({ pullRequest, read, failure }, noThreads)[1]).toStrictEqual({
    said: "You approved",
    since: 5,
    isWarning: false,
  });
  expect(saidOf(read)).toStrictEqual(["#12", "You approved"]);
  expect(saidOf({ reviews: [pullReview({ author: "ada", verdict: "commented" })] })).toStrictEqual([
    "#12",
  ]);
});

test("how many threads wait for the viewer is said, and how many others are unresolved, or which of all the unresolved ones has focus", () => {
  const threads = [
    thread("t1"),
    thread("t2", { isResolved: true }),
    thread("t3", {
      comments: [threadComment({ written: 1 }), threadComment({ author: "grace", written: 2 })],
    }),
  ];

  expect(saidOf({ threads })).toStrictEqual(["#12", "1 waiting for you", "1 other unresolved"]);
  expect(saidOf({ threads }, "t3")).toStrictEqual([
    "#12",
    "1 waiting for you",
    "2 of 2 unresolved",
  ]);
  expect(saidOf({ threads }, "t1").at(-1)).toBe("1 of 2 unresolved");
  expect(saidOf({ threads }, "t2").at(-1)).toBe("1 other unresolved");
  expect(saidOf({ threads: threads.slice(0, 2) }).at(-1)).toBe("1 unresolved");
});

// How many threads are said to be unresolved, beside those counted before them, if any.
function othersIn(said: readonly string[]): number {
  const count = /(?<count>\d+)(?: others?)? unresolved/u.exec(said.join(", "))?.groups?.["count"];

  return Number(count ?? 0);
}

test("as many threads are said to be unresolved beside those that wait for the viewer, and those agents have, as the tab lists as neither", () => {
  const sent = fc.constantFrom(notes, new Map([["t1", handedNote()]]));

  fc.assert(
    fc.property(pullThreads, fc.boolean(), sent, (threads, isOwn, given) => {
      const turns = { viewer: "ada", isOwn, notes: given, answered: new Map(), seen: [] };
      const { unresolved } = threadsBySection(listedThreads(threads, new Map()), turns);

      expect(othersIn(saidOf({ threads, isOwn }, undefined, given))).toBe(unresolved.length);
    }),
  );
});

test("on the viewer's own pull request, how many threads agents have is said after how many wait for the viewer, and how many others are unresolved, if any is", () => {
  const threads = ["t1", "t2", "t3"].map((id) => thread(id));
  const with1 = new Map([["t2", handedNote()]]);
  const with2 = new Map([...with1, ["t3", handedNote({ standing: "queued" })]]);

  expect(saidOf({ threads, isOwn: true })).toStrictEqual(["#12", "3 waiting for you"]);
  expect(saidOf({ threads, isOwn: true }, undefined, with1)).toStrictEqual([
    "#12",
    "2 waiting for you",
    "1 with an agent",
  ]);
  expect(saidOf({ threads, isOwn: true }, "t2", with2)).toStrictEqual([
    "#12",
    "1 waiting for you",
    "2 with agents",
    "2 of 3 unresolved",
  ]);

  const answered = ["t4", "t5"].map((id) =>
    thread(id, { comments: [threadComment({ author: "ada" })] }),
  );

  expect(saidOf({ threads: [...threads, ...answered], isOwn: true }, undefined, with1).at(-1)).toBe(
    "2 others unresolved",
  );
  expect(
    saidOf({ threads: [...threads, ...answered.slice(1)], isOwn: true }, undefined, with2),
  ).toStrictEqual(["#12", "1 waiting for you", "2 with agents", "1 other unresolved"]);
});

test("an agent that's stuck at a thread is said as something wrong, on anyone's pull request, before all but what keeps that from being read, and what waits for the viewer before what's been decided", () => {
  const read = threadsRead({ threads: [thread("t1")], reviews: [pullReview()], isDraft: true });

  const note = stuckNote("permission", "Docs pass");

  const parts = standingOf(
    { pullRequest, read, failure: { kind: "signedOut" } },
    {
      ...noThreads,
      listed: listedThreads(read.threads, new Map()),
      notes: new Map([["t1", note]]),
    },
  );

  expect(parts[2]).toStrictEqual({
    said: "Docs pass needs permission",
    short: "Docs pass needs permission",
    since: undefined,
    isWarning: true,
    of: note,
  });
  expect(parts.map(({ said }) => said)).toStrictEqual([
    "#12",
    "Signed out of github.example.com",
    "Docs pass needs permission",
    "Draft",
    "1 unresolved",
    "grace requested changes",
  ]);
});

test("the bar cuts a long title of an agent that's stuck, and is read aloud with all of it", () => {
  const read = threadsRead({ threads: [thread("t1")] });
  const title = "Address review feedback on the sliding window";

  const parts = standingOf(
    { pullRequest, read, failure },
    {
      ...noThreads,
      listed: listedThreads(read.threads, new Map()),
      notes: new Map([["t1", stuckNote("failed", title)]]),
    },
  );

  expect(parts.map(shownOf)).toStrictEqual([
    "#12",
    "Address review feedback… failed",
    "1 unresolved",
  ]);
  expect(standingLabel(parts)).toBe(`#12, ${title} failed, 1 unresolved`);
});

test("once no thread's unresolved, they're said to be resolved, but for those GitHub hides", () => {
  const resolved = { isResolved: true };
  const hidden = thread("t3", { comments: [threadComment({ hidden: "spam" })] });

  expect(saidOf({ threads: [thread("t1", resolved), hidden] })).toStrictEqual([
    "#12",
    "1 thread resolved",
  ]);
  expect(
    saidOf({ threads: [thread("t1", resolved), thread("t2", resolved), hidden] }),
  ).toStrictEqual(["#12", "All 2 threads resolved"]);
  expect(saidOf({ threads: [hidden] })).toStrictEqual(["#12"]);
});

test("the threads aren't said to be resolved while a resolved one waits for the viewer, with focus on it or not", () => {
  const written = [threadComment(), threadComment({ id: "c2", author: "grace" })];

  const threads = [
    thread("t1", { isResolved: true }),
    thread("t2", { isResolved: true, resolvedBy: "bob", comments: written }),
  ];

  for (const focused of [undefined, "t2"]) {
    expect(saidOf({ threads }, focused)).toStrictEqual(["#12", "1 waiting for you"]);
  }
});

test("each part's said once, and read aloud as it shows", () => {
  fc.assert(
    fc.property(pullThreads, pullReviews, (threads, reviews) => {
      const read = threadsRead({ threads, reviews });

      const parts = standingOf(
        { pullRequest, read, failure },
        {
          apart: { behind: 1, ahead: 0 },
          listed: listedThreads(threads, new Map()),
          notes,
          answered: new Map(),
          seen: [],
          focused: threads[0]?.id,
        },
      );

      const said = parts.map((part) => part.said);

      expect(new Set(said).size).toBe(said.length);
      expect(standingLabel(parts).split(", ")).toStrictEqual(said);
    }),
  );
});
