import { expect, test, vi } from "vitest";

import type { ReviewChange } from "../shared/review";
import type { OpenFile } from "./groups";
import { markingFiles, pressReviewed } from "./marks";
import type { MarkedFiles, Marker } from "./marks";

const a = { group: "modified", path: "a" } as const;
const b = { group: "modified", path: "b" } as const;

test("a file shows as being marked from when that starts until it ends, or once it's marked, until what's marked is read again", () => {
  const marking = markingFiles();

  marking.start([a, b]);
  marking.read();

  expect(marking.files()).toStrictEqual([a, b]);
  expect(marking.marked(a)).toBe(true);
  expect(marking.files()).toStrictEqual([a, b]);

  marking.read();

  expect(marking.files()).toStrictEqual([b]);

  marking.end([b]);

  expect(marking.files()).toStrictEqual([]);
});

test("a file no longer being marked, or another group's at its path, isn't marked once it would be", () => {
  const marking = markingFiles();

  marking.start([a, { group: "staged", path: "b" }]);
  marking.end([a]);

  expect(marking.marked(a)).toBe(false);
  expect(marking.marked(b)).toBe(false);
  expect(marking.files()).toStrictEqual([{ group: "staged", path: "b" }]);
});

test("those that listen hear each time the files being marked change, and only then, until they stop", () => {
  const marking = markingFiles();
  const heard = vi.fn<() => void>();
  const stop = marking.subscribe(heard);

  marking.start([a]);

  const files = marking.files();

  marking.read();

  expect(marking.files()).toBe(files);
  expect(heard).toHaveBeenCalledTimes(1);

  marking.marked(a);
  marking.read();

  expect(heard).toHaveBeenCalledTimes(3);

  stop();
  marking.start([b]);

  expect(heard).toHaveBeenCalledTimes(3);
});

// The marks the workspace keeps, two of them of one file.
const marksKept = [
  { path: "a", version: "100644 1111" },
  { path: "a", version: "100644 2222" },
  { path: "b", version: "none" },
  { path: "c", version: "100644 3333" },
];

type Made = Awaited<ReturnType<Marker["mark"]>>;

interface Recorded {
  marker: Marker;
  // What pressing did, in order.
  done: unknown[];
  // What it had read out.
  said: string[];
  // Answers what's asked to be marked.
  answer: (made: Made) => void;
  refuse: (error: Error | string) => void;
}

// What pressing Reviewed acts with, while the files in the groups are marked, over diffs shown at
// their paths' versions.
function markerOf(marked: MarkedFiles, given: Partial<Marker> = {}): Recorded {
  const done: unknown[] = [];
  const said: string[] = [];
  const answers: Pick<Recorded, "answer" | "refuse">[] = [];

  return {
    done,
    said,
    answer: (made) => {
      answers.shift()?.answer(made);
    },
    refuse: (error) => {
      answers.shift()?.refuse(error);
    },
    marker: {
      marked,
      marks: marksKept,
      repositories: undefined,
      committed: undefined,
      hideWhitespace: true,
      shownDiff: ({ group, path }) => ({ kind: "text", version: `${group} ${path}` }),
      marking: markingFiles(),
      mark: async (input) => {
        done.push(input);

        const made = await new Promise<Made>((resolve, reject) => {
          answers.push({ answer: resolve, refuse: reject });
        });

        return made;
      },
      onChange: (change: ReviewChange) => {
        done.push(change);
      },
      say: (text) => {
        said.push(text);
      },
      onStale: (message) => {
        done.push({ stale: message });
      },
      failed: (message) => {
        done.push({ failed: message });
      },
      ...given,
    },
  };
}

const unmarked: MarkedFiles = {
  modified: new Set(),
  untracked: new Set(),
  staged: new Set(),
  committed: new Set(),
};

// The file as it's marked.
function markOf({ path }: Pick<OpenFile, "path">) {
  return { path, version: `100644 ${path}` };
}

test("pressing Reviewed marks a file as its diff shows it, and it shows as marked at once, until what's marked is read again", async () => {
  const { marker, done, answer } = markerOf(unmarked);
  const pressed = pressReviewed("modified", ["a"], marker);

  const asked = {
    to: { side: "unstaged", hideWhitespace: true },
    files: [{ path: "a", version: "modified a" }],
  };

  expect(marker.marking.files()).toStrictEqual([a]);
  expect(done).toStrictEqual([asked]);

  answer({ marks: [markOf(a)], stale: [] });
  await pressed;

  expect(done).toStrictEqual([asked, { kind: "mark", marks: [markOf(a)] }]);
  expect(marker.marking.files()).toStrictEqual([a]);

  marker.marking.read();

  expect(marker.marking.files()).toStrictEqual([]);
});

test.each([
  ["staged", { side: "staged", hideWhitespace: false }],
  ["untracked", { side: "unstaged", hideWhitespace: false }],
  ["committed", { commit: "8888bbbb" }],
] as const)("a %s file is marked as its diff goes to it", (group, to) => {
  const { marker, done } = markerOf(unmarked, {
    hideWhitespace: false,
    committed: { between: { from: "1111eeee", to: "8888bbbb" } },
  });

  void pressReviewed(group, ["a"], marker);

  expect(done).toStrictEqual([{ to, files: [{ path: "a", version: `${group} a` }] }]);
});

test("a file whose diff isn't shown is marked as it is", () => {
  const shown = new Map([["b", { kind: "text" as const, version: "2" }]]);
  const { marker, done } = markerOf(unmarked, { shownDiff: ({ path }) => shown.get(path) });

  void pressReviewed("staged", ["a", "b"], marker);

  expect(done).toMatchObject([
    {
      files: [
        { path: "a", version: null },
        { path: "b", version: "2" },
      ],
    },
  ]);
});

test("pressing Reviewed on several files marks those that aren't marked yet, or once they all are, unmarks them", () => {
  const some = markerOf({ modified: new Set(["a"]) });
  const all = markerOf({ modified: new Set(["a", "b", "c"]) });

  void pressReviewed("modified", ["a", "b"], some.marker);
  void pressReviewed("modified", ["a", "b"], all.marker);

  expect(some.done).toMatchObject([{ files: [{ path: "b" }] }]);
  expect(all.done).toStrictEqual([
    { kind: "unmark", paths: ["a", "b"], marks: marksKept.slice(0, 3) },
  ]);
  expect(all.marker.marking.files()).toStrictEqual([]);
});

test("submodules whose files alone changed, and repositories in the worktree, are left out of the files marked, in the worktree's groups alone", () => {
  const repositories: Marker["repositories"] = {
    modified: [
      ["a", "submodule files"],
      ["b", "submodule"],
    ],
    untracked: [["c", "repository"]],
    staged: [],
  };

  const committed = { between: { from: null, to: "8888bbbb" } };

  const { marker, done } = markerOf(unmarked, {
    repositories,
    committed,
    shownDiff: vi.fn<Marker["shownDiff"]>(),
  });

  void pressReviewed("modified", ["a", "b"], marker);
  void pressReviewed("untracked", ["c"], marker);
  void pressReviewed("staged", ["a"], marker);
  void pressReviewed("committed", ["a"], marker);

  expect(done).toMatchObject([
    { files: [{ path: "b" }] },
    { files: [{ path: "a" }] },
    { files: [{ path: "a" }] },
  ]);
});

test("a submodule can be marked as its diff shows it, however it was as the files were listed", () => {
  const repositories: Marker["repositories"] = {
    modified: [
      ["a", "submodule files"],
      ["b", "submodule"],
    ],
    untracked: [],
    staged: [],
  };

  const kinds = new Map([
    ["a", { kind: "submodule" as const, version: "2" }],
    ["b", { kind: "submodule files" as const, version: "2" }],
  ]);

  const { marker, done } = markerOf(unmarked, {
    repositories,
    shownDiff: ({ path }) => kinds.get(path),
  });

  void pressReviewed("modified", ["a", "b"], marker);

  expect(done).toMatchObject([{ files: [{ path: "a", version: "2" }] }]);
});

test("pressing Reviewed does nothing to files that can't be marked, or that no diff shows", () => {
  const { marker, done } = markerOf({ modified: new Set() });
  const none = markerOf(unmarked, { committed: { between: undefined } });
  const unread = markerOf(unmarked);

  void pressReviewed("committed", ["a"], marker);
  void pressReviewed("modified", [], marker);
  void pressReviewed("committed", ["a"], none.marker);
  void pressReviewed("committed", ["a"], unread.marker);

  expect([...done, ...none.done, ...unread.done]).toStrictEqual([]);
  expect(marker.marking.files()).toStrictEqual([]);
});

test("it's read out that files are marked, once they are, and that they aren't any more, by how many they are", async () => {
  const { marker, said, answer } = markerOf(unmarked);
  const one = pressReviewed("modified", ["a"], marker);
  const two = pressReviewed("staged", ["a", "b"], marker);

  expect(said).toStrictEqual([]);

  answer({ marks: [markOf(a)], stale: [] });
  answer({ marks: [markOf(a), markOf(b)], stale: [] });
  await Promise.all([one, two]);

  expect(said.splice(0)).toStrictEqual(["Marked as reviewed", "2 files marked as reviewed"]);

  const marked = { ...marker, marked: { modified: new Set(["a", "b"]) } };

  await pressReviewed("modified", ["a"], marked);
  await pressReviewed("modified", ["a", "b"], marked);

  expect(said).toStrictEqual(["Not reviewed any more", "2 files not reviewed any more"]);
});

test("a file unmarked while it's being marked stays unmarked, and only that's read out", async () => {
  const { marker, done, said, answer } = markerOf(unmarked);
  const pressed = pressReviewed("modified", ["a"], marker);

  await pressReviewed("modified", ["a"], { ...marker, marked: { modified: new Set(["a"]) } });

  expect(marker.marking.files()).toStrictEqual([]);

  answer({ marks: [markOf(a)], stale: [] });
  await pressed;

  expect(done.slice(1)).toMatchObject([{ kind: "unmark", paths: ["a"] }]);
  expect(said).toStrictEqual(["Not reviewed any more"]);
});

test("a file unmarked in one group is no longer being marked in another, nor is it once it would be, and other files still are", async () => {
  const { marker, done, answer } = markerOf(unmarked);
  const pressed = pressReviewed("staged", ["a", "b"], marker);

  await pressReviewed("modified", ["a"], { ...marker, marked: { modified: new Set(["a"]) } });

  const left = [{ group: "staged", path: "b" }];

  expect(marker.marking.files()).toStrictEqual(left);

  answer({ marks: [markOf(a), markOf(b)], stale: [] });
  await pressed;

  expect(marker.marking.files()).toStrictEqual(left);
  expect(done.slice(1)).toMatchObject([
    { kind: "unmark", paths: ["a"] },
    { kind: "mark", marks: [markOf(b)] },
  ]);
});

test.each([
  [["a"], "a changed after it was shown, so it isn't marked as reviewed. It's been reloaded."],
  [
    ["a", "b"],
    "2 files changed after they were shown, so they aren't marked as reviewed. They've been reloaded.",
  ],
])("files %j changed since they were shown aren't marked, and it says so", async (stale, says) => {
  const { marker, done, answer } = markerOf(unmarked);
  const pressed = pressReviewed("modified", ["a", "b", "c"], marker);

  answer({ marks: [markOf({ path: "c" })], stale });
  await pressed;

  expect(done.slice(1)).toStrictEqual([
    { kind: "mark", marks: [markOf({ path: "c" })] },
    { stale: says },
  ]);
  expect(marker.marking.files().map(({ path }) => path)).not.toContain("a");
});

test.each([
  ["what failed", new Error("git failed"), "git failed"],
  ["what it was told", "The host can't be reached.", "The host can't be reached."],
])("a file that couldn't be marked isn't, and it says why, by %s", async (_, error, says) => {
  const { marker, done, said, refuse } = markerOf(unmarked);
  const pressed = pressReviewed("modified", ["a"], marker);

  refuse(error);
  await pressed;

  expect(done.slice(1)).toStrictEqual([{ failed: says }]);
  expect(said).toStrictEqual([]);
  expect(marker.marking.files()).toStrictEqual([]);
});
