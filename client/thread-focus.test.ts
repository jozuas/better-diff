import { expect, test } from "vitest";

import { threadKey } from "./pull-threads";
import { replyKey } from "./replying";
import { markedThread, threadFocus } from "./thread-focus";
import type { Marked } from "./thread-focus";

test("the thread with focus is told once as focus comes to it, and stays the one while focus moves within it, until it's on another, or on none", () => {
  const focus = threadFocus();
  const told: (string | undefined)[] = [];

  const stop = focus.subscribe(() => {
    told.push(focus.state());
  });

  expect(focus.state()).toBeUndefined();

  for (const thread of ["t1", "t1", "t2", undefined, undefined]) {
    focus.on(thread);
  }

  expect(told).toStrictEqual(["t1", "t2", undefined]);

  stop();
  focus.on("t1");

  expect([told.length, focus.state()]).toStrictEqual([3, "t1"]);
});

// What focus is on: in what's marked with each of the keys, from the innermost.
function inside(...visits: string[]): Marked {
  return {
    closest: (selectors) => {
      const [, start = ""] = /^\[data-visit\^="(?<start>.*)"\]$/u.exec(selectors) ?? [];
      const visit = visits.find((each) => each.startsWith(start));

      return visit === undefined ? null : { dataset: { visit } };
    },
  };
}

test("what focus is on is of the thread it's inside of, if any, as a reply to it is", () => {
  const id = "PRRT_1";

  expect(markedThread(inside(threadKey({ id })))).toBe(id);
  expect(markedThread(inside(replyKey(1), threadKey({ id })))).toBe(id);
  expect(
    [inside(), inside(replyKey(1)), { closest: () => ({}) }, {}, null].map((target) =>
      markedThread(target),
    ),
  ).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
});
