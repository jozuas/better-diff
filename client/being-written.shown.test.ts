import { expect, test } from "vitest";

import { onLines, pullThread } from "../test/pull-threads";
import { shownNowhere, writtenOf } from "./being-written";
import type { BeingWritten } from "./being-written";

const target = { path: "a.txt", side: "new", line: 3 } as const;
const comment = { target, id: undefined, where: "line" } as const;
const edit = { target, id: 1, said: "Why?", where: "line" } as const;
const reply = { thread: "t1", id: undefined, said: "", where: "line" } as const;
const replyEdit = { thread: "t1", id: 1, said: "Done.", where: "line" } as const;

// What each writes over, or nothing.
const written: [BeingWritten, string][] = [
  [comment, ""],
  [edit, "Why?"],
  [reply, ""],
  [replyEdit, "Done."],
];

function noFile(): undefined {}

// Each is on its lines, but no file listed shows them.
const unlisted = {
  isShown: false,
  isListed: true,
  commentsIn: () => ({ editing: comment }),
  onLines: [onLines(pullThread(), target)],
  isInTab: () => true,
  isReading: () => false,
  fileOf: noFile,
};

test("a draft shows while its box does, or is to, though its lines are gone", () => {
  const shown = { ...unlisted, isShown: true, commentsIn: () => ({ editing: undefined }) };
  const drafts = written.map(([writing]) => shownNowhere(writtenOf(writing, "Half"), shown));

  expect(drafts).toStrictEqual([undefined, undefined, undefined, undefined]);
});

test("a draft on lines no file listed shows may show while those aren't known, or while it has no words to lose", () => {
  const unknown = written.map(([writing]) =>
    shownNowhere(writtenOf(writing, "Half"), { ...unlisted, isListed: false }),
  );

  const unsaid = written.map(([writing, said]) => shownNowhere(writtenOf(writing, said), unlisted));

  expect([...unknown, ...unsaid].filter((nowhere) => nowhere !== undefined)).toStrictEqual([]);
});
