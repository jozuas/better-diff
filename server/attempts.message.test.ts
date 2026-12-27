import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keeping, keptIn } from "../shared/kept-review";
import { changedBy, noReview } from "../shared/review";
import type { Review, ReviewChange } from "../shared/review";
import { reviewHost } from "../test/review-host";
import { text, typedAfter } from "../test/typed-after";
import { messageItem } from "./attempt-contents";
import type { Contents } from "./attempt-contents";
import { postingOn } from "./attempts";
import type { Started } from "./attempts";
import { inTurns } from "./workspace-metadata";

const started: Started = {
  state: "started",
  at: 0,
  pullRequest: { host: "github.com", repository: "ada/app", number: 1 },
  commit: "a".repeat(40),
  verdict: "COMMENT",
  last: null,
  review: null,
  comments: [],
  replies: [],
  message: messageItem("Hm", "Hm"),
};

interface Left {
  review: Review;
  // What's said to have been written in the message since.
  since: "added" | "changed" | undefined;
}

// What a workspace keeps of its review once an attempt has posted the message, and what's said of it.
async function leftOnce(sent: Contents["message"], pending: Partial<Review>): Promise<Left> {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());

  host.add("w", keeping({ review: { ...noReview, ...pending }, taken: [] }));

  const { summary } = await on.clear("1a", started, { comments: [], replies: [], message: sent });
  const kept = keptIn(host.metadata("w"));

  if (kept === "unreadable") {
    throw new Error("What the workspace keeps can't be read.");
  }

  return { review: kept.review, since: summary.since };
}

// The texts, each typed over the one before it.
function typing(texts: readonly string[]): ReviewChange[] {
  return texts
    .slice(1)
    .map((typed, at) => ({ kind: "message", text: typed, said: texts[at] ?? "" }));
}

// What a message says as it's typed on after what's posted of it, and how many of those reached the
// workspace before it was, with what's left of the last once it is.
const typedOn = fc
  .tuple(typedAfter, fc.array(text, { maxLength: 4 }), fc.nat(5))
  .map(([{ posted, gap, more }, between, reached]) => {
    const texts = [posted, ...between.map((typed) => posted + typed), posted + gap + more];
    const at = reached % texts.length;

    return {
      posted,
      before: texts[at] ?? posted,
      since: at === 0 ? undefined : ("added" as const),
      later: typing(texts.slice(at)),
      more,
    };
  });

test("once a message is posted, it says what's typed after it, however much of that reached the workspace before", async () => {
  await fc.assert(
    fc.asyncProperty(typedOn, async ({ posted, before, since, later, more }) => {
      const left = await leftOnce(messageItem(posted, posted.trim()), { message: before });

      expect(changedBy(left.review, later).message).toBe(more);
      expect(left.since).toBe(since);
    }),
  );
});

test.each([
  ["hm", "changed"],
  ["H", "changed"],
  ["And hm", "changed"],
  ["", undefined],
])(
  "a message posted that says %j by then, as it's been changed otherwise since, stays so, and what's said of it is %s",
  async (message, since) => {
    await expect(leftOnce(messageItem("Hm", "Hm"), { message })).resolves.toStrictEqual({
      review: { ...noReview, message },
      since,
    });
  },
);

test("a message that wasn't posted, or is for another pull request, stays, and nothing's said to be written in it since", async () => {
  const kept = { ...noReview, message: "Hm", messageTo: 12 };

  await expect(leftOnce(messageItem("", ""), kept)).resolves.toStrictEqual({
    review: kept,
    since: undefined,
  });
  await expect(leftOnce(null, { message: "Hm, and more" })).resolves.toStrictEqual({
    review: { ...noReview, message: "Hm, and more" },
    since: undefined,
  });
});

test("a message an earlier version of the plugin posted pends no more only where nothing's written in it since", async () => {
  const { length: _length, ...earlier } = messageItem("Hm", "Hm");

  await expect(leftOnce(earlier, { message: "Hm" })).resolves.toMatchObject({
    review: { message: "" },
    since: undefined,
  });
  await expect(leftOnce(earlier, { message: "Hm, and" })).resolves.toMatchObject({
    review: { message: "Hm, and" },
    since: "changed",
  });
});
