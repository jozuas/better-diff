import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { Locator, Page } from "@playwright/test";

import type { GitHubFailure } from "../shared/github";
import { pullApartRpc } from "../shared/pull-apart";
import type { PullRequest } from "../shared/pull-request";
import { pullThreadsRpc, resolveThreadRpc, threadPlacesRpc } from "../shared/pull-threads";
import type { PullThread, ThreadComment, ThreadPlace, ThreadsRead } from "../shared/pull-threads";
import { replyChangeRpc } from "../shared/replies";
import type { ReplyChange } from "../shared/replies";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { answerInPage } from "./answering";
import { expect } from "./fixtures";
import { box } from "./panel";
import { answerPullRequest } from "./pull-request";

// The pull request of `main`, which a test's repository starts on, and its page, which nothing opens but
// a test that answers it.
export const pullRequest = {
  number: 12,
  branch: "main",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

// The same, of the branch that branchOff checks out.
export const pullOfFixLogin = { ...pullRequest, branch: "fix-login" };

export const pullPage = "https://github.com/octo/sample/pull/12";

type Resolved = RpcOutput<typeof resolveThreadRpc>;

// A thread, and where it is here.
interface Placed {
  thread: PullThread;
  place: ThreadPlace;
}

// GitHub as the page has it, and what a test changes of it, and sees was asked of it.
export interface ThreadsInPage {
  // Has Paseo give the pull request from now on, or none, which the page asks it for each ten seconds.
  give: (pullRequest: PullRequest | null) => void;
  // The pull request's threads, as they're next read, and what else is.
  threads: PullThread[];
  read: Partial<ThreadsRead>;
  // Where its threads are here, by their IDs, as they're next asked for.
  places: Map<string, ThreadPlace>;
  // Why GitHub can't be read from now on, and why it doesn't resolve threads, while either's so.
  failure: GitHubFailure | undefined;
  refusal: GitHubFailure | undefined;
  // From the function's call on, has GitHub not answer what resolves threads, or what reads them, until
  // what it gives is called.
  hold: () => () => void;
  holdRead: () => () => void;
  // What it was asked to resolve, or unresolve.
  asked: RpcInput<typeof resolveThreadRpc>[];
  // How many times its threads were read.
  reads: () => number;
}

interface GitHubInPage extends ThreadsInPage {
  // The changes of the replies the workspace was to keep.
  replies: ReplyChange[];
}

// What answers wait for, and what has them wait from now on, until what that gives is called.
interface Holding {
  held: () => Promise<void>;
  hold: () => () => void;
}

function holding(): Holding {
  let answering = Promise.resolve();

  return {
    held: async () => {
      await answering;
    },
    hold: () => {
      let release: (() => void) | undefined;

      answering = new Promise((resolve) => {
        release = resolve;
      });

      return () => {
        release?.();
      };
    },
  };
}

// Has the page told that the branch has the pull request, the one above unless another's given, with
// the threads, each placed here, as ada, who can resolve them, has them from GitHub, and that all its
// commits are here, though the page reloads. Its workspace keeps the replies written to them. Before the
// page connects.
export async function answerThreads(
  page: Page,
  placed: readonly Placed[],
  pull: PullRequest = pullRequest,
): Promise<ThreadsInPage> {
  const answer = await answerPullRequest(page, { read: true, pullRequest: pull });
  const resolves = holding();
  const read = holding();
  let reads = 0;

  const github: ThreadsInPage = {
    give: (given) => {
      answer({ read: true, pullRequest: given });
    },
    threads: placed.map(({ thread }) => thread),
    read: {},
    places: new Map(placed.map(({ thread, place }) => [thread.id, place])),
    failure: undefined,
    refusal: undefined,
    hold: resolves.hold,
    holdRead: read.hold,
    asked: [],
    reads: () => reads,
  };

  await answerInPage(page, pullThreadsRpc, async () => {
    reads += 1;
    await read.held();

    return (
      github.failure ?? threadsRead({ ...github.read, threads: github.threads, url: pullPage })
    );
  });
  await answerInPage(page, pullApartRpc, () => ({
    apart: { behind: 0, ahead: 0 },
    at: { branch: `refs/heads/${pull.branch}`, here: null, pushed: null, isOrigins: false },
  }));
  await answerInPage(page, threadPlacesRpc, () => ({ places: [...github.places] }));
  await answerInPage(page, resolveThreadRpc, async (request): Promise<Resolved> => {
    const thread = github.threads.find(({ id }) => id === request.thread);

    github.asked.push(request);
    await resolves.held();

    if (thread === undefined || github.refusal !== undefined) {
      return github.refusal ?? { kind: "refused", reason: "There's no such thread" };
    }

    thread.isResolved = request.isResolved;
    thread.resolvedBy = request.isResolved ? "ada" : null;

    return { kind: "done" };
  });

  return github;
}

// Has the page told the same, and that the workspace keeps the replies, which a test sees in its place, so
// they're gone once the page reloads.
export async function answerGitHub(
  page: Page,
  placed: readonly Placed[],
  pull?: PullRequest,
): Promise<GitHubInPage> {
  const replies: ReplyChange[] = [];

  await answerInPage(page, replyChangeRpc, ({ writes }) => {
    replies.push(...writes.flatMap(({ changes }) => changes));

    return {};
  });

  return Object.assign(await answerThreads(page, placed, pull), { replies });
}

// A thread of one comment by the author, which says what's given, or else "Why <author>?", so that
// each author's is told from the others'.
export function threadBy(
  author: string,
  {
    body = `Why ${author}?`,
    ...given
  }: Partial<PullThread> & Pick<Partial<ThreadComment>, "body"> = {},
): PullThread {
  return pullThread({
    id: author,
    comments: [
      threadComment({ id: `${author}'s`, author, body, url: `${pullPage}#discussion_${author}` }),
    ],
    ...given,
  });
}

// On an unchanged line of the file, which each of its versions here has.
export function onLine(line: number, path = "a.txt"): ThreadPlace {
  return {
    kind: "lines",
    on: [
      { path, side: "old", line },
      { path, side: "new", line },
    ],
  };
}

// On a line only one side of its diff has.
export function onSide(side: "old" | "new", line: number, path = "a.txt"): ThreadPlace {
  return { kind: "lines", on: [{ path, side, line }] };
}

// The author's thread, under its line, whichever it is of those to resolve, wherever it is, and however
// many comments it has.
export function threadOf(scope: Page | Locator, author: string): Locator {
  return scope.getByRole("group", {
    name: new RegExp(
      `^(?:Unresolved|Resolved|Hidden) thread(?: \\d+ of \\d+)? by ${author}, `,
      "u",
    ),
  });
}

// One of the thread's buttons, or of a pending reply's.
export function buttonIn(shown: Locator, name: string): Locator {
  return shown.getByRole("button", { name, exact: true });
}

export function replyEditor(scope: Page | Locator): Locator {
  return scope.getByRole("textbox", { name: "Reply", exact: true });
}

// The pending reply that says the body, under its thread.
export function pendingReply(scope: Page | Locator, body: string): Locator {
  return scope.getByRole("group", { name: "Pending reply", exact: true }).filter({ hasText: body });
}

export function unfinishedReply(scope: Page | Locator, body: string): Locator {
  return scope
    .getByRole("group", { name: "Unfinished reply", exact: true })
    .filter({ hasText: body });
}

// Replies to the thread under its line, and waits for the reply to show.
export async function reply(page: Page, author: string, body: string): Promise<void> {
  await buttonIn(threadOf(page, author), "Reply to thread").click();
  await replyEditor(page).fill(body);
  await buttonIn(threadOf(page, author), "Save reply").click();
  await expect(pendingReply(threadOf(page, author), body)).toBeVisible();
}

// The field over the menu of agents threads are sent from, for a note to the one they're sent to.
export function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Note to the agent", exact: true });
}

// The sidebar's tab for the pull request, however many of its threads wait for the viewer.
export function pullTab(page: Page): Locator {
  return page.getByRole("tab", { name: /^Pull request #/u });
}

// What that lists of the pull request.
export function pullIn(page: Page): Locator {
  return page.getByRole("group", { name: "Pull request #12", exact: true });
}

// Shows it. Gives what it lists.
export async function showPull(page: Page): Promise<Locator> {
  await pullTab(page).click();
  await expect(pullIn(page)).toBeVisible();

  return pullIn(page);
}

// The heading of one of its sections, as "RESOLVED (1)", which collapses that, or expands it.
export function sectionOf(page: Page, heading: string): Locator {
  return pullIn(page).getByRole("button", { name: heading, exact: true });
}

// What the section with the heading lists.
export function listUnder(page: Page, heading: string): Locator {
  return pullIn(page).getByRole("list", { name: heading, exact: true });
}

// The author's thread as it's listed there, with its buttons and the replies pending to it.
export function listedThread(page: Page, author: string): Locator {
  return pullIn(page).getByRole("listitem", { name: `Review thread by ${author}`, exact: true });
}

// Its row, which takes focus.
export function threadRow(page: Page, author: string): Locator {
  return listedThread(page, author).getByRole("button", {
    name: new RegExp(`^${author} on `, "u"),
  });
}

// Presses one of the buttons its row has while the pointer's over it.
export async function pressOnRow(page: Page, author: string, name: string): Promise<void> {
  await threadRow(page, author).hover();
  await buttonIn(listedThread(page, author), name).click();
}

// Takes the pointer off what that lists, which stays where it is as long as it's there.
export async function leaveList(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
}

// What the bar under the diff says the pull request stands at, whole.
export function standingAt(page: Page, said: string): Locator {
  return page.getByRole("button", { name: said, exact: true });
}

// The page of GitHub's, of the pull request's, that what's done opens in a tab of its own, which is
// empty here, and closed again.
export async function openedBy(
  page: Page,
  act: () => Promise<void>,
  pull = pullPage,
): Promise<string> {
  await page.context().route(`${pull}*`, async (route) => {
    await route.fulfill({ contentType: "text/html", body: "" });
  });

  const opening = page.context().waitForEvent("page");

  await act();

  const opened = await opening;

  await opened.waitForURL(`${pull}*`);

  const url = opened.url();

  await opened.close();

  return url;
}

// Expects each to show under the one before it.
export async function expectDown(...shown: readonly Locator[]): Promise<void> {
  await expect(async () => {
    const boxes = await Promise.all(shown.map(box));

    for (const [index, { y }] of boxes.slice(1).entries()) {
      expect(y).toBeGreaterThan(Number(boxes[index]?.y));
    }
  }).toPass();
}
