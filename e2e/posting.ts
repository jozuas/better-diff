import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { Locator, Page } from "@playwright/test";

import type { ReviewComment } from "../client/comments";
import { commentPlacesRpc, postReviewRpc, settlePostingRpc } from "../shared/posting";
import type { CommentPlace, Posting } from "../shared/posting";
import { pullThreadsRpc, threadPlacesRpc } from "../shared/pull-threads";
import type { ThreadPlace } from "../shared/pull-threads";
import { threadsRead } from "../test/pull-threads";
import { answerInPage } from "./answering";
import { expect } from "./fixtures";
import { button } from "./panel";
import { answerPullRequest } from "./pull-request";
import { agentMenu, review, sendButton } from "./review";

type Posted = RpcInput<typeof postReviewRpc>;

// What the pull request, #12 of `fix-login` into `main`, and what's posted to it, answer in a test.
interface Pull {
  // The pull request and its threads, or undefined while they're still being read: by default another's than ada's, who reads it, without threads.
  read: RpcOutput<typeof pullThreadsRpc> | undefined;
  // Where its threads are here, by their IDs.
  threadPlaces: [string, ThreadPlace][];
  // Where a comment goes there, or null while its commits aren't here: by default, on its line, on the
  // side it's on here.
  placeOf: ((comment: ReviewComment) => CommentPlace) | null;
  // What comes of posting a review to it: by default, all of it's posted.
  post: (posted: Posted) => Posting | Promise<Posting>;
  // Whether what posting left where it stopped in between is settled.
  isSettled: boolean;
}

// What a test sees of the pull request, and changes of it.
export interface OnPull {
  change: (given: Partial<Pull>) => void;
  // The reviews the page asked to have posted.
  posts: Posted[];
  // How many times the page has read its threads, asked where comments go there, and asked for
  // posting to be settled.
  asked: () => Record<"reads" | "places" | "settles", number>;
}

const settled = { isSettled: true, came: null } as const;

const unsettled = { isSettled: false, attempt: null } as const;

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
  };
}

// Gives the branch `fix-login` a pull request to `main`, #12, which ada reads, and answers what the
// page asks of it in place of the plugin's server and GitHub, though the page reloads. Before the
// page connects.
export async function onPull(page: Page, given: Partial<Pull> = {}): Promise<OnPull> {
  const pull: Pull = {
    read: threadsRead({ threads: [] }),
    threadPlaces: [],
    placeOf: onItsLine,
    post: allPosted,
    isSettled: true,
    ...given,
  };

  const posts: Posted[] = [];
  const asked = { reads: 0, places: 0, settles: 0 };

  await answerPullRequest(page, {
    read: true,
    pullRequest: {
      number: 12,
      branch: "fix-login",
      base: "main",
      repository: "octo/sample",
      host: "github.com",
      isGitHub: true,
    },
  });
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

    return pull.isSettled ? settled : unsettled;
  });
  await answerInPage(page, postReviewRpc, async (posted) => {
    posts.push(posted);

    const posting = await pull.post(posted);

    return posting;
  });

  return {
    change: (changed) => {
      Object.assign(pull, changed);
    },
    posts,
    asked: () => ({ ...asked }),
  };
}

// The part of the menu Send feedback opens that posts the review.
export function pullMenu(page: Page): Locator {
  return agentMenu(page).getByRole("group", { name: "Pull request #12", exact: true });
}

// Its item with the name, as `Comment`, or what it asks once it's chosen.
export function pullItem(page: Page, name: string): Locator {
  return pullMenu(page).getByRole("menuitem", { name, exact: true });
}

// Posts the review from its open menu, with the verdict, by what it asks then.
export async function confirmPost(page: Page, verdict: string, question: string): Promise<void> {
  await pullItem(page, verdict).click();
  await pullItem(page, question).click();
}

// Opens the review while nothing's pending, from the bar under the diff.
export async function openEmptyReview(page: Page): Promise<Locator> {
  await button(page, "Review").click();
  await expect(review(page)).toBeVisible();

  return review(page);
}

// Opens the menu Send feedback opens, once it can be.
export async function openMenu(page: Page, opened: Locator): Promise<void> {
  await sendButton(opened).click();
  await expect(agentMenu(page)).toBeVisible();
}

// What the review says of posting it, over the buttons that send it.
export function postNotice(opened: Locator): Locator {
  return opened.getByRole("status");
}
