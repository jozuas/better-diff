import { expect, test } from "vitest";

import { posts, postsAndSettles, settles, surely } from "../test/posting-cases";
import type { Item } from "../test/posting-cases";
import { without } from "../test/posting-rules";
import { tried } from "../test/posting-tried";
import type { Tried } from "../test/posting-tried";

const items: readonly Item[] = ["resolving"];

test.each<[string, Tried]>([
  [
    "posted again where that goes wrong",
    {
      stages: [[posts("a", items)], [surely(posts("b", items, 1))]],
      faults: 1,
      isPostedInTheEnd: true,
      isDoneBetween: true,
    },
  ],
  [
    "settled where posting it goes wrong, as settling can too",
    {
      stages: [[posts("a", items)], [settles("b", 1)], [surely(settles("c", 2))]],
      faults: 2,
      isSettledInTheEnd: true,
      isDoneBetween: true,
    },
  ],
  [
    "settled as soon as posting it's gone wrong, by the server that did",
    { stages: [[postsAndSettles("a", items)]], faults: 2 },
  ],
  [
    "settled by two copies of the plugin at once",
    {
      stages: [[posts("a", items)], [settles("b", 1), settles("c", 1)]],
      faults: 1,
      isSettledInTheEnd: true,
      isDoneBetween: true,
    },
  ],
])(
  "no thread's resolved before the reply that resolves it is posted, nor left as it was without anyone being told, with a review %s",
  async (_, given) => {
    const { wrong } = await tried({ ...given, items });

    expect(wrong).toBeUndefined();
  },
);

test("the threads left to resolve are kept, as otherwise one can stay as it was, though it's settled", async () => {
  const { wrong } = await tried({
    items,
    stages: [
      [without("the threads left to resolve are kept", posts("a", items))],
      [surely(settles("b", 1))],
    ],
    faults: 1,
  });

  expect(wrong?.why).toContain("it says it's settled, but something's left");
});
