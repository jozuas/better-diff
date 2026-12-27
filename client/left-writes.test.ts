import * as fc from "fast-check";
import { expect, test } from "vitest";

import { added, typed } from "../test/answered-view";
import { handedOne } from "../test/handed";
import { pageStorage } from "../test/page-storage";
import { replyOf } from "../test/replies";
import { leftHanded, leftReplies, leftWrites } from "./left-writes";

const sent = { writer: "one", writes: [{ write: 1, changes: [added] }] };
const later = { writer: "one", writes: [{ write: 2, changes: [typed("Fix.")] }] };
const other = { writer: "two", writes: [{ write: 1, changes: [typed("Why?")] }] };

test("each view's writes left are read as it last left them, until they're forgotten, though another view leaves some too", () => {
  const storage = pageStorage();
  const left = leftWrites("w", storage);

  left.keep(sent);
  left.keep(other);
  left.keep(later);

  expect(leftWrites("w", storage).read()).toStrictEqual([later, other]);

  left.forget("one");

  expect(leftWrites("w", storage).read()).toStrictEqual([other]);
});

const text = fc.string({ unit: "binary" });

test("only the workspace's own writes left are read, whatever any message says", () => {
  fc.assert(
    fc.property(text, text, text, (workspace, another, message) => {
      fc.pre(workspace !== another);

      const storage = pageStorage();
      const mine = { writer: "one", writes: [{ write: 1, changes: [typed(message)] }] };

      leftWrites(workspace, storage).keep(mine);
      leftWrites(another, storage).keep(other);

      expect(leftWrites(workspace, storage).read()).toStrictEqual([mine]);
    }),
  );
});

const reply = { kind: "add", reply: replyOf() } as const;

const handed = { kind: "handed", threads: [handedOne()] } as const;

const handedSent = { writer: "one", writes: [{ write: 1, changes: [handed] }] };

const repliesSent = { writer: "one", writes: [{ write: 1, changes: [reply] }] };

test.each([
  { of: "review", prefix: "better-diff.left-writes.", made: sent, leftBy: leftWrites },
  { of: "replies", prefix: "better-diff.left-replies.", made: repliesSent, leftBy: leftReplies },
  { of: "threads sent", prefix: "better-diff.left-handed.", made: handedSent, leftBy: leftHanded },
])(
  "of the writes left of the $of, what else the browser keeps isn't read, nor those that can't be",
  ({ prefix, made, leftBy }) => {
    const left = { workspace: "w", ...made };

    const storage = pageStorage({
      "paseo.settings": JSON.stringify(left),
      [`${prefix}broken`]: "{",
      [`${prefix}newer`]: JSON.stringify({ ...left, writes: "none" }),
      [`${prefix}one`]: JSON.stringify(left),
    });

    expect(leftBy("w", storage).read()).toStrictEqual([made]);
  },
);
