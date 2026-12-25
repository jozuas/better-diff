import * as fc from "fast-check";
import { expect, test } from "vitest";

import { added, typed } from "../test/answered-view";
import { pageStorage } from "../test/page-storage";
import { leftWrites } from "./left-writes";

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

test("what else the browser keeps isn't read, nor writes left that can't be", () => {
  const left = { workspace: "w", ...sent };

  const storage = pageStorage({
    "paseo.settings": JSON.stringify(left),
    "better-diff.left-writes.broken": "{",
    "better-diff.left-writes.newer": JSON.stringify({ ...left, writes: "none" }),
    "better-diff.left-writes.one": JSON.stringify(left),
  });

  expect(leftWrites("w", storage).read()).toStrictEqual([sent]);
});
