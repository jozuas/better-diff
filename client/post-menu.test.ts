import { expect, test, vi } from "vitest";

import { placedComments, postable, pullRequest } from "../test/posting";
import { postSection } from "./post-menu";
import type { PostState } from "./post-state";
import { postButton } from "./posting";
import type { PostableReview } from "./posting";

const others = { viewer: "ada", isOwn: false };

const review = postable({ comments: placedComments(3), left: ["unpushed", "gone"] });

function ready(given: PostableReview): PostState {
  return { obstacle: undefined, review: given };
}

function sectionOf(
  state: PostState,
  { read = others, armed, onChoose = () => {} }: Partial<Options> = {},
): ReturnType<typeof postSection> {
  return postSection(pullRequest, read, state, armed, onChoose);
}

interface Options {
  read: typeof others;
  armed: string;
  onChoose: Parameters<typeof postSection>[4];
}

test("under the pull request's title, the menu posts the review with each verdict, and says how many comments it leaves", () => {
  const { title, note, items } = sectionOf(ready(review));

  expect({ title, note }).toStrictEqual({
    title: "Pull request #12",
    note: "2 comments can't be posted",
  });
  expect(
    items.map(({ label, icon, disabled, armed }) => [label, icon, disabled, armed]),
  ).toStrictEqual([
    ["Comment", "MessageSquare", false, false],
    ["Approve", "Check", false, false],
    ["Request changes", "FileDiff", false, false],
  ]);
});

test("a verdict chosen asks first, by the button that confirms it, with the menu staying open", () => {
  const onChoose = vi.fn<Options["onChoose"]>();
  const [comment, approve] = sectionOf(ready(review), { onChoose }).items;

  approve?.onPress();

  expect(onChoose.mock.calls).toStrictEqual([
    ["APPROVE", review, postButton("APPROVE", review, "ada")],
  ]);
  expect([comment?.stays, approve?.stays]).toStrictEqual([true, true]);
});

test("the verdict that asks says so in its place, and the others stay as they are", () => {
  const { items } = sectionOf(ready(review), {
    armed: postButton("REQUEST_CHANGES", review, "ada"),
  });

  expect(items.map(({ label, armed }) => [label, armed])).toStrictEqual([
    ["Comment", false],
    ["Approve", false],
    ["Confirm: request changes with 3 comments as ada?", true],
  ]);
});

test("a verdict that can't be chosen is disabled, with why", () => {
  const own = sectionOf(ready(postable()), { read: { viewer: "ada", isOwn: true } });

  expect(own.items.map(({ detail, disabled }) => [detail, disabled])).toStrictEqual([
    ["Nothing to post", true],
    ["It's your own", true],
    ["It's your own", true],
  ]);
  expect(sectionOf(ready(postable())).items.map(({ detail }) => detail)).toStrictEqual([
    "Nothing to post",
    undefined,
    "Nothing to post",
  ]);
});

test("while something keeps the review from being posted, the menu says what, and no verdict can be chosen", () => {
  const { note, items } = sectionOf({
    obstacle: { said: "Not yet.", url: undefined, passes: false },
    review: undefined,
  });

  expect(note).toBe("Not yet.");
  expect(items.map(({ label, icon, disabled }) => [label, icon, disabled])).toStrictEqual([
    ["Comment", "MessageSquare", true],
    ["Approve", "Check", true],
    ["Request changes", "FileDiff", true],
  ]);
});
