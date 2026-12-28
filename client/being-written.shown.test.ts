import { expect, test } from "vitest";

import { onLines, pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { isNowhere, nothingWritten, writtenOf } from "./being-written";
import type { BeingWritten } from "./being-written";
import type { FileInto } from "./focus-into";

const target = { path: "a.txt", side: "new", line: 3 } as const;
const comment = { target, id: undefined, where: "line" } as const;
const edit = { target, id: 1, said: "Why?", where: "line" } as const;
const { pullRequest } = replyOf();
const reply = { pullRequest, thread: "t1", id: undefined, said: "", where: "line" } as const;
const replyEdit = { ...reply, id: 1, said: "Done." } as const;

const underLines: BeingWritten[] = [comment, edit, reply, replyEdit];

const inLists: BeingWritten[] = [
  { ...edit, where: "list" },
  { ...reply, where: "list" },
  { ...replyEdit, where: "review" },
];

const file: FileInto = { group: "modified", path: "a.txt" };

type ShownBy = Parameters<typeof isNowhere>[1];

// What shows each once its box does, but none does yet, as its file isn't open.
const shown: ShownBy = {
  isShown: false,
  isListed: true,
  commentsIn: () => ({ editing: comment }),
  threads: { onLines: [onLines(pullThread(), target)], onFiles: [] },
  isInTab: (thread) => thread === "t1",
  isReading: () => false,
  fileOf: () => file,
};

function noFile(): undefined {}

// Whether nothing can show each.
function nowhere(each: readonly BeingWritten[], given: Partial<ShownBy>): boolean[] {
  return each.map((writing) =>
    isNowhere(writtenOf(writing, "Half a thought"), { ...shown, ...given }),
  );
}

test("what's being written can show while its lines are in a file that's listed, or where it's written lists it", () => {
  expect(nowhere([...underLines, ...inLists], {})).not.toContain(true);
  expect(
    nowhere(inLists, {
      commentsIn: () => ({ editing: undefined }),
      threads: { onLines: [], onFiles: [] },
    }),
  ).toStrictEqual([false, false, false]);
  expect(isNowhere(nothingWritten, { ...shown, fileOf: noFile })).toBe(false);
});

test("nothing can show what's being written under a line once that's gone from its file, or its thread's on none, or no file that's listed has it", () => {
  const all = [true, true, true, true];

  expect(
    nowhere(underLines, {
      commentsIn: () => ({ editing: undefined }),
      threads: { onLines: [], onFiles: [] },
    }),
  ).toStrictEqual(all);
  expect(nowhere(underLines, { fileOf: noFile })).toStrictEqual(all);
  expect(
    nowhere([reply], {
      threads: { onLines: [onLines(pullThread({ id: "t2" }), target)], onFiles: [] },
    }),
  ).toStrictEqual([true]);
});

test("nothing can show a reply written in the pull request's tab once that doesn't list its thread", () => {
  expect(nowhere(inLists, { isInTab: () => false })).toStrictEqual([false, true, true]);
});

test("while its box shows, it does, though its lines are gone", () => {
  const gone = {
    commentsIn: () => ({ editing: undefined }),
    threads: { onLines: [], onFiles: [] },
    isInTab: () => false,
  };

  expect(nowhere([...underLines, ...inLists], { ...gone, isShown: true })).not.toContain(true);
});

test("it may show while it's still being read which file does, or what the groups list isn't known", () => {
  const unread = { threads: { onLines: [], onFiles: [] }, isInTab: () => false, fileOf: noFile };
  const each = [...underLines, ...inLists];

  expect(nowhere(each, { ...unread, isReading: () => true })).not.toContain(true);
  expect(nowhere(each, { ...unread, isListed: false })).not.toContain(true);
});
