import { expect, test } from "vitest";

import {
  byHand,
  posts,
  postsAndSettles,
  repeats,
  savesAgain,
  settles,
  surely,
  there,
} from "../test/posting-cases";
import type { Came, Item } from "../test/posting-cases";
import type { Runner } from "../test/posting-checker";
import { without } from "../test/posting-rules";
import type { Rule } from "../test/posting-rules";
import { tried } from "../test/posting-tried";
import type { Tried } from "../test/posting-tried";

const several: readonly Item[] = ["one", "reply"];

// Whether all of it's posted in the end, or settled, though what GitHub was asked for as something went
// wrong can still have been done after that.
const isPosted = { isPostedInTheEnd: true, isDoneBetween: true };
const isSettled = { isSettledInTheEnd: true, isDoneBetween: true };

// GitHub as two reviews started at once can both pend, and as its lists can be behind as well.
const allowsSeveral = { allowsSeveral: true };
const isBehind = { allowsSeveral: true, isBehind: true };

const twoAtOnce: Tried = { stages: [[posts("a", ["one"]), posts("b", ["one"])]], faults: 1 };

// What a runner is once a rule's left out of it.
type Leave = (runner: Runner<Came>) => Runner<Came>;

// The same, with nothing going wrong, by copies of the plugin that leave something out.
function twoCopies(leave: Leave): Tried {
  return { stages: twoAtOnce.stages.map((stage) => stage.map(leave)), faults: 0 };
}

test.each<[string, Tried]>([
  [
    "posted again where that goes wrong",
    {
      items: several,
      stages: [[posts("a", several)], [surely(posts("b", several, 1))]],
      faults: 1,
      ...isPosted,
    },
  ],
  [
    "posted again, and once more, where that goes wrong twice",
    {
      stages: [[posts("a", ["one"])], [posts("b", ["one"], 1)], [surely(posts("c", ["one"], 2))]],
      faults: 2,
      ...isPosted,
    },
  ],
  [
    "only replies, posted again where that goes wrong",
    {
      items: ["reply"],
      stages: [[posts("a", ["reply"])], [surely(posts("b", ["reply"], 1))]],
      faults: 1,
      ...isPosted,
    },
  ],
  [
    "only a message, posted again where that goes wrong",
    {
      items: ["message"],
      stages: [[posts("a", ["message"])], [surely(posts("b", ["message"], 1))]],
      faults: 1,
      ...isPosted,
    },
  ],
  [
    "settled where posting it goes wrong, as settling can too",
    {
      items: several,
      stages: [[posts("a", several)], [settles("b", 1)], [surely(settles("c", 2))]],
      faults: 2,
      ...isSettled,
    },
  ],
  [
    "settled as soon as posting it's gone wrong, by the server that did",
    { stages: [[postsAndSettles("a", ["one"])]], faults: 2 },
  ],
  [
    "settled by two copies of the plugin at once",
    {
      stages: [[posts("a", ["one"])], [settles("b", 1), settles("c", 1)]],
      faults: 1,
      ...isSettled,
    },
  ],
  [
    "settled as another copy of the plugin posts it again",
    {
      stages: [[posts("a", ["one"])], [settles("b", 1), posts("c", ["one"], 1)]],
      faults: 1,
      isPostedLater: true,
    },
  ],
  ["posted by two copies of the plugin at once", twoAtOnce],
  ["posted by two copies at once, where both reviews can pend", { ...twoAtOnce, ...allowsSeveral }],
  ["posted by two copies at once, where GitHub's lists are behind", { ...twoAtOnce, ...isBehind }],
  [
    "posted by two copies at once, and again after",
    { ...twoAtOnce, stages: [...twoAtOnce.stages, [posts("c", ["one"], 1)]] },
  ],
  [
    "posted by one copy as another posts a part of it",
    {
      items: ["one", "other"],
      stages: [[posts("a", ["one", "other"]), posts("b", ["other"])]],
      faults: 1,
      isKeptAgain: true,
    },
  ],
  [
    "posted as another copy keeps the review as it was before that, and again after",
    {
      items: several,
      stages: [[posts("a", several), savesAgain("b")], [posts("c", several, 1)]],
      faults: 1,
      isKeptAgain: true,
    },
  ],
  [
    "settled once another copy has kept it as it was before it was posted",
    {
      stages: [[posts("a", ["one"]), savesAgain("b")], [surely(settles("c", 1))]],
      faults: 1,
      isKeptAgain: true,
      ...isSettled,
    },
  ],
  [
    "only replies, settled once another copy has kept them as they were before they were posted",
    {
      items: ["reply"],
      stages: [[posts("a", ["reply"]), savesAgain("b")], [surely(settles("c", 1))]],
      faults: 1,
      isKeptAgain: true,
      ...isSettled,
    },
  ],
  [
    "that says what others of the viewer's did, posted again where that goes wrong",
    {
      earlier: [repeats(["other"]), repeats(["other"]), repeats(["one"])],
      stages: [[posts("a", ["one"])], [surely(posts("b", ["one"], 1))]],
      faults: 1,
      ...isPosted,
    },
  ],
  [
    "that says what one of the viewer's does on another commit since, settled where posting it goes wrong",
    {
      stages: [
        [posts("a", ["one"])],
        [byHand("user", repeats(["one"], "c".repeat(40)))],
        [surely(settles("b", 1))],
      ],
      faults: 1,
      ...isSettled,
    },
  ],
  [
    "that says what one the viewer posts on GitHub's page at once does, and settled after",
    {
      stages: [[posts("a", ["one"]), byHand("user", repeats(["one"]))], [surely(settles("b", 1))]],
      faults: 1,
      ...isSettled,
    },
  ],
  [
    "submitted on GitHub's page as it's posted, and posted again after",
    {
      items: several,
      stages: [[posts("a", several), byHand("user", there("submits"))], [posts("b", several, 1)]],
      faults: 1,
      isSubmittedByHand: true,
    },
  ],
  [
    "added to and submitted on GitHub's page as it's posted, and posted again after",
    {
      stages: [
        [posts("a", ["one"]), byHand("user", there("adds"), there("submits"))],
        [posts("b", ["one"], 1)],
      ],
      faults: 1,
      isSubmittedByHand: true,
    },
  ],
  [
    "submitted on GitHub's page without its first comment, and settled after",
    {
      items: ["one", "other", "message"],
      asMade: [there("takesOut"), there("submits")],
      stages: [[posts("a", ["one", "other", "message"])], [surely(settles("b", 1))]],
      faults: 1,
      isSubmittedByHand: true,
      ...isSettled,
    },
  ],
  [
    "submitted on GitHub's page once posting it's gone wrong, and settled after",
    {
      items: ["one", "message"],
      stages: [
        [posts("a", ["one", "message"])],
        [byHand("user", there("submits"))],
        [surely(settles("b", 1))],
      ],
      faults: 1,
      isSubmittedByHand: true,
      ...isSettled,
    },
  ],
])(
  "nothing's posted twice, or cleared without being posted, nor is anyone told what isn't so, with a review %s",
  async (_, given) => {
    const { wrong } = await tried(given);

    expect(wrong).toBeUndefined();
  },
);

// How each rule that keeps to that is needed: what there is once the copies of the plugin leave it out.
test.each<[Rule, string, (leave: Leave) => Tried]>([
  ["each attempt has a key of its own", "one is posted twice", twoCopies],
  [
    "an attempt is kept before it asks GitHub for anything",
    "one is posted twice",
    (leave) => ({
      stages: [
        [leave(posts("a", ["one"])), byHand("user", there("submits"))],
        [leave(posts("b", ["one"], 1))],
      ],
      faults: 1,
      isSubmittedByHand: true,
    }),
  ],
  [
    "the review's ID is kept before it's submitted",
    "message is posted twice",
    (leave) => ({
      items: ["message"],
      stages: [[leave(posts("a", ["message"]))], [leave(posts("b", ["message"], 1))]],
      faults: 1,
    }),
  ],
  ["it's all read again once the review's there", "one is posted twice", twoCopies],
  [
    "another review pending stops it",
    "one is posted twice",
    (leave) => ({ ...twoCopies(leave), ...isBehind }),
  ],
  ["an attempt started since stops it", "one is posted twice", twoCopies],
  [
    "what's posted stays known",
    "one is posted twice",
    (leave) => ({
      stages: [[leave(posts("a", ["one"])), savesAgain("b")], [leave(posts("c", ["one"], 1))]],
      faults: 0,
      isKeptAgain: true,
    }),
  ],
  [
    "a review's known by its mark",
    "something still pends",
    (leave) => ({
      stages: [[leave(posts("a", ["one"]))], [leave(surely(posts("b", ["one"], 1)))]],
      faults: 1,
      ...isPosted,
    }),
  ],
  ["a review that's lost its mark is known by what it says", "one is posted twice", twoCopies],
  [
    "an error doesn't say that nothing was done",
    "it says nothing was posted, but there's a review",
    (leave) => ({ stages: [[leave(posts("a", ["one"]))]], faults: 1 }),
  ],
  [
    "what the user adds to a review isn't touched",
    "what the user wrote on GitHub is deleted, or submitted",
    (leave) => ({
      stages: [
        [leave(posts("a", ["one"]))],
        [byHand("user", there("adds"))],
        [leave(posts("b", ["one"], 1))],
      ],
      faults: 1,
      isDoneBetween: true,
    }),
  ],
  [
    "another copy's attempt is left alone at first",
    "something still pends",
    (leave) => ({
      stages: [[leave(posts("a", ["one"])), leave(settles("b"))]],
      faults: 0,
      isPostedInTheEnd: true,
      isPostedLater: true,
    }),
  ],
])("%s, as otherwise %s", async (rule, why, given) => {
  const kept = await tried(given((runner) => runner));
  const left = await tried(given((runner) => without(rule, runner)));

  expect(kept.wrong).toBeUndefined();
  expect(left.wrong?.why).toContain(why);
});
