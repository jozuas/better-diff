import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { Locator, Page } from "@playwright/test";

import type { ReviewComment } from "../client/comments";
import { commentPlacesRpc, postReviewRpc, settlePostingRpc } from "../shared/posting";
import type { CommentPlace, Posting } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { pullThreadsRpc, threadPlacesRpc } from "../shared/pull-threads";
import type { ThreadPlace } from "../shared/pull-threads";
import { threadsRead } from "../test/pull-threads";
import { answerInPage } from "./answering";
import { expect } from "./fixtures";
import { button } from "./panel";
import { answerPullRequest } from "./pull-request";
import { review } from "./review";

type Posted = RpcInput<typeof postReviewRpc>;

// What the pull request, #12 into `main`, and what's posted to it, answer in a test.
interface Pull {
  // The branch it's of: by default, `fix-login`.
  branch: string;
  // The pull request and its threads, or undefined while they're still being read: by default another's than ada's, who reads it, without threads.
  read: RpcOutput<typeof pullThreadsRpc> | undefined;
  // Where its threads are here, by their IDs.
  threadPlaces: [string, ThreadPlace][];
  // Where a comment goes there, or null while its commits aren't here: by default, on its line, on the
  // side it's on here.
  placeOf: ((comment: ReviewComment) => CommentPlace) | null;
  // What comes of posting a review to it: by default, all of it's posted.
  post: (posted: Posted) => Posting | Promise<Posting>;
  // What came of the attempt to post that stopped in between, once that's settled: by default, there's
  // none.
  settled: RpcOutput<typeof settlePostingRpc>;
}

// What a test sees of the pull request, and changes of it.
export interface OnPull {
  // Has the branch have it no more, as Paseo has it from now on, or have one that differs from it as given.
  close: () => void;
  give: (given: Partial<PullRequest>) => void;
  change: (given: Partial<Pull>) => void;
  // The reviews the page asked to have posted.
  posts: Posted[];
  // How many times the page has read its threads, asked where comments go there, and asked for
  // posting to be settled.
  asked: () => Record<"reads" | "places" | "settles", number>;
}

// An answer that never comes.
async function never(): Promise<never> {
  const answer = await new Promise<never>(() => {});

  return answer;
}

function onItsLine({ path, line, side }: ReviewComment): CommentPlace {
  return {
    kind: "postable",
    place: { path, line, side: side === "old" ? "LEFT" : "RIGHT" },
    isWhole: true,
  };
}

// Where each of the comments goes, by its id, as the function says.
function placesBy(
  placeOf: Pull["placeOf"],
  comments: readonly ReviewComment[],
): [number, CommentPlace][] | null {
  return placeOf === null ? null : comments.map((comment) => [comment.id, placeOf(comment)]);
}

function allPosted({ comments, replies }: Posted): RpcOutput<typeof postReviewRpc> {
  return {
    kind: "posted",
    url: "https://github.com/octo/sample/pull/12#pullrequestreview-1",
    comments: comments.length,
    replies: replies.length,
    left: [],
    resolved: new Set(replies.filter(({ resolves }) => resolves).map(({ thread }) => thread)).size,
    unresolved: [],
  };
}

// Gives the branch a pull request to `main`, #12, which ada reads, and answers what the
// page asks of it in place of the plugin's server and GitHub, though the page reloads. Before the
// page connects.
export async function onPull(page: Page, given: Partial<Pull> = {}): Promise<OnPull> {
  const pull: Pull = {
    branch: "fix-login",
    read: threadsRead({ threads: [] }),
    threadPlaces: [],
    placeOf: onItsLine,
    post: allPosted,
    settled: { isSettled: true, came: null },
    ...given,
  };

  const posts: Posted[] = [];
  const asked = { reads: 0, places: 0, settles: 0 };

  const pullRequest = {
    number: 12,
    branch: pull.branch,
    base: "main",
    repository: "octo/sample",
    host: "github.com",
    isGitHub: true,
  };

  const answer = await answerPullRequest(page, { read: true, pullRequest });

  await answerInPage(page, pullThreadsRpc, async () => {
    asked.reads += 1;

    return pull.read ?? (await never());
  });
  await answerInPage(page, threadPlacesRpc, () => ({ places: pull.threadPlaces }));
  await answerInPage(page, commentPlacesRpc, ({ comments }) => {
    asked.places += 1;

    return { places: placesBy(pull.placeOf, comments) };
  });
  await answerInPage(page, settlePostingRpc, () => {
    asked.settles += 1;

    return pull.settled;
  });
  await answerInPage(page, postReviewRpc, async (posted) => {
    posts.push(posted);

    const posting = await pull.post(posted);

    return posting;
  });

  return {
    close: () => {
      answer({ read: true, pullRequest: null });
    },
    give: (its) => {
      answer({ read: true, pullRequest: { ...pullRequest, ...its } });
    },
    change: (changed) => {
      Object.assign(pull, changed);
    },
    posts,
    asked: () => ({ ...asked }),
  };
}

// Opens the review while nothing's pending, from the bar under the diff.
export async function openEmptyReview(page: Page): Promise<Locator> {
  await button(page, "Review").click();
  await expect(review(page)).toBeVisible();

  return review(page);
}

type VerdictName = "Comment" | "Approve" | "Request changes";

// What the button that asks to post a review with each verdict says, and the one that confirms it.
const verdictButtons: Record<VerdictName, { asks: string; confirms: string }> = {
  Comment: { asks: "Post comment\u2026", confirms: "Post" },
  Approve: { asks: "Approve\u2026", confirms: "Approve" },
  "Request changes": { asks: "Request changes\u2026", confirms: "Request changes" },
};

function named(opened: Locator, name: string): Locator {
  return opened.getByRole("button", { name, exact: true });
}

// The review's button that asks to post it with the verdict.
export function postButton(opened: Locator, verdict: VerdictName = "Comment"): Locator {
  return named(opened, verdictButtons[verdict].asks);
}

// The same button of a review that takes no verdict, as on the viewer's own pull request, or while it isn't
// known whose it is.
export function postTo12(opened: Locator): Locator {
  return named(opened, "Post to #12\u2026");
}

// The button that confirms it, once that's asked.
export function confirmButton(opened: Locator, verdict: VerdictName = "Comment"): Locator {
  return named(opened, verdictButtons[verdict].confirms);
}

export function verdictOption(opened: Locator, verdict: VerdictName): Locator {
  return opened
    .getByRole("radiogroup", { name: "Verdict", exact: true })
    .getByRole("radio", { name: verdict, exact: true });
}

// What's asked before the review's posted, in place of its buttons, whatever it asks.
export function postQuestion(opened: Locator): Locator {
  return opened.getByRole("alert").filter({ hasText: /, as \w+\?/u });
}

// Posts the review with the verdict, once it asks what's to be asked then.
export async function postAs(
  opened: Locator,
  verdict: VerdictName,
  question: string,
): Promise<void> {
  await verdictOption(opened, verdict).click();
  await postButton(opened, verdict).click();
  await expect(postQuestion(opened)).toContainText(question);
  await confirmButton(opened, verdict).click();
}

// What the review says at its top, of those things the one that says the words.
export function notice(opened: Locator, said: RegExp | string): Locator {
  return opened.getByRole("status").or(opened.getByRole("alert")).filter({ hasText: said });
}
