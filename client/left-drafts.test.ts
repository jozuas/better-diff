import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keptDraft, losingDraft } from "../test/drafts";
import { pageStorage } from "../test/page-storage";
import { nothingWritten, writtenOf } from "./being-written";
import type { BeingWritten } from "./being-written";
import { leftDrafts } from "./left-drafts";

const comment: BeingWritten = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const draft = writtenOf(comment, "Half a thought");

test("a draft a view left goes on as it was in the workspace's next view, no longer asking, and in no other after it", () => {
  fc.assert(
    fc.property(losingDraft(), (held) => {
      const storage = pageStorage();
      const next = leftDrafts("w", "two", storage);

      leftDrafts("w", "one", storage).leave(held);

      expect(next.take()).toStrictEqual(Object.assign(held, { losing: "changed" }));
      expect(next.take()).toBeUndefined();
      expect(storage).toHaveLength(0);
    }),
  );
});

test("a view leaves no draft that leaving loses no words of", () => {
  fc.assert(
    fc.property(keptDraft, (held) => {
      const storage = pageStorage();

      leftDrafts("w", "one", storage).leave(held);

      expect(storage).toHaveLength(0);
    }),
  );
});

test("each view leaves its own, and takes only the workspace's", () => {
  // As its own are kept, but under a key that isn't one of its.
  const kept = JSON.stringify({ workspace: "w", writing: comment, text: "Not its own" });
  const storage = pageStorage({ "paseo.draft": kept });
  const other = writtenOf(comment, "Another");

  leftDrafts("elsewhere", "zero", storage).leave(draft);
  leftDrafts("w", "one", storage).leave(draft);
  leftDrafts("w", "two", storage).leave(other);

  const next = leftDrafts("w", "three", storage);

  expect([next.take(), next.take(), next.take()]).toStrictEqual([draft, other, undefined]);
  expect(leftDrafts("elsewhere", "four", storage).take()).toStrictEqual(draft);
  expect(storage.getItem("paseo.draft")).toBe(kept);
});

test("a view whose page stayed leaves only what's being written as it goes", () => {
  const storage = pageStorage();
  const left = leftDrafts("w", "one", storage);

  left.leave(writtenOf(comment, "Half"));
  left.leave(draft);

  expect(leftDrafts("w", "two", storage).take()).toStrictEqual(draft);

  left.leave(draft);
  left.leave(nothingWritten);

  expect(leftDrafts("w", "two", storage).take()).toBeUndefined();
});

test.each(["", "{", JSON.stringify({ workspace: "w", writing: { thread: "t1" }, text: "Half" })])(
  "one it can't read, as of another version of Better Diff, is none: %s",
  (text) => {
    const storage = pageStorage({ "better-diff.left-draft.one": text });

    leftDrafts("w", "two", storage).leave(draft);

    expect(leftDrafts("w", "three", storage).take()).toStrictEqual(draft);
  },
);
