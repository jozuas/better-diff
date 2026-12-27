import type { Page } from "@playwright/test";

import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { OpenPull, PullOnGitHub } from "./github";
import { hint } from "./keyboard";
import { button } from "./panel";
import { confirmButton, notice, onPull, postAs, postButton, postQuestion } from "./posting";
import { messageBox, openReview, review } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onSide,
  pendingReply,
  reply,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const resolves = "Resolves once posted";

// Starts a reply to the author's thread, under its line, and writes it.
async function writeReply(page: Page, author: string, body: string): Promise<void> {
  await buttonIn(threadOf(page, author), "Reply to thread").click();
  await replyEditor(page).fill(body);
}

test("a reply saved with Reply and resolve, or ⌘Enter, says that it resolves its thread once it's posted, under the thread, in its row and in the review", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");

  await expect(hint(page, "↩|Enter", "Add reply")).toBeVisible();
  await expect(hint(page, "⌘↩|Ctrl\\+Enter", "Reply and resolve")).toBeVisible();

  await buttonIn(threadOf(page, "grace"), "Reply and resolve").click();

  const shown = pendingReply(threadOf(page, "grace"), "Renamed it");

  await expect(shown).toContainText(resolves);
  await expect(buttonIn(threadOf(page, "grace"), "Resolve thread")).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(pendingReply(opened, "Renamed it")).toContainText(resolves);
  await page.keyboard.press("Escape");
  await expect(review(page)).toBeHidden();
  await showPull(page);
  await expect(pendingReply(listedThread(page, "grace"), "Renamed it")).toContainText(resolves);

  await expect
    .poll(() => github.replies)
    .toMatchObject([
      { kind: "add", reply: { thread: "grace", body: "Renamed it", resolves: ["grace's"] } },
    ]);
  expect(github.asked).toStrictEqual([]);
});

test("an edit of a reply saved with Save, or Enter, keeps whether it resolves its thread, and the button beside it, or its key, changes that", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");
  await buttonIn(pendingReply(page, "Renamed it"), "Edit reply").click();
  await replyEditor(page).fill("Renamed both");

  await expect(hint(page, "⇧⌘↩|Ctrl\\+Shift\\+Enter", "Save, don't resolve")).toBeVisible();
  await expect(buttonIn(threadOf(page, "grace"), "Save and resolve")).toHaveCount(0);

  await page.keyboard.press("Enter");

  const edited = pendingReply(threadOf(page, "grace"), "Renamed both");

  await expect(edited).toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await buttonIn(threadOf(page, "grace"), "Save, don't resolve").click();

  await expect(edited).toBeVisible();
  await expect(edited).not.toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(edited).not.toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(edited).toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");

  await expect(edited).not.toContainText(resolves);
  await expect
    .poll(() => github.replies.map((change) => "resolves" in change))
    .toStrictEqual([false, true, false, false, true, false]);
});

test("a reply to a thread the viewer can't resolve, or that's resolved, has no Reply and resolve, and ⌘Enter saves it as Enter does", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { canResolve: false }), place: onSide("new", 3) },
    { thread: threadBy("linus", { isResolved: true }), place: onSide("new", 5) },
  ]);
  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");

  await expect(button(page, "Save reply")).toBeVisible();
  await expect(button(page, "Reply and resolve")).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(pendingReply(page, "Renamed it")).toBeVisible();
  await expect(pendingReply(page, "Renamed it")).not.toContainText(resolves);

  await threadOf(page, "linus")
    .getByRole("button", { name: /^Resolved/u })
    .click();
  await writeReply(page, "linus", "Too late");

  await expect(button(page, "Save reply")).toBeVisible();
  await expect(button(page, "Reply and resolve")).toHaveCount(0);
});

// The thread `t1`, by grace, with the comments after hers.
function threadWith(...comments: Parameters<typeof threadComment>[0][]) {
  return threadsRead({
    threads: [
      pullThread({
        comments: [threadComment({ author: "grace" }), ...comments.map(threadComment)],
      }),
    ],
  });
}

test("a review whose replies resolve threads asks how many, and says how many it did", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
  });

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");
  await postAs(
    await openReview(page, 1),
    "Comment",
    "Post 1 reply to octo/sample #12, and resolve 1 thread, as ada?",
  );

  await expect(
    page.getByText("Posted 1 reply to pull request #12, and resolved 1 thread.", { exact: true }),
  ).toBeVisible();
  await expect(review(page)).toBeHidden();
  expect(pull.posts).toMatchObject([{ replies: [{ thread: "t1", resolves: ["c1"] }] }]);
});

test("a reply says that it won't resolve its thread once someone else has written in that, and the question that asks to post it does, until it's saved again to", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
  });

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");

  const shown = pendingReply(threadOf(page, "grace"), "Renamed it");

  await expect(shown).toContainText(resolves);
  pull.change({ read: threadWith({ id: "c2", author: "linus", body: "And here?" }) });
  await page.reload();
  await expect(shown).toContainText("Won't resolve: linus has written since");

  const opened = await openReview(page, 1);

  await expect(pendingReply(opened, "Renamed it")).toContainText(
    "Won't resolve: linus has written since",
  );
  await postButton(opened).click();
  await expect(postQuestion(opened)).toContainText("Post 1 reply to octo/sample #12, as ada?");
  await expect(postQuestion(opened)).toContainText(
    "1 thread won't be resolved: linus has written since",
  );

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(review(page)).toBeHidden();
  await buttonIn(shown, "Edit reply").click();
  await buttonIn(threadOf(page, "grace"), "Save and resolve").click();

  await expect(shown).toContainText(resolves);
});

test("a thread that wasn't resolved with its reply is said to be, with why, and a link that shows it, where D resolves it", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
    post: () => ({
      kind: "posted",
      url: "https://github.com/octo/sample/pull/12#pullrequestreview-1",
      comments: 0,
      replies: 1,
      left: [],
      resolved: 0,
      unresolved: [{ thread: "t1", why: { kind: "refused", reason: "Resource not accessible" } }],
    }),
  });

  await app.openPanel();
  await reply(page, "grace", "Thanks");
  await buttonIn(pendingReply(page, "Thanks"), "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Enter");
  await postAs(await openReview(page, 1), "Comment", "and resolve 1 thread, as ada?");

  const said = notice(
    review(page),
    "Posted 1 reply. 1 thread wasn't resolved: Resource not accessible.",
  );

  await expect(said).toBeVisible();
  await said.getByRole("button", { name: /^Show thread on a\.txt/u }).click();

  await expect(review(page)).toBeHidden();
  await expect(threadOf(page, "grace")).toBeFocused();
  expect(pull.posts).toHaveLength(1);
});

// Opens the panel on a pull request that Bob has asked about, and then Grace, and gives it, with the ID of
// her thread.
async function openAsked(
  { app, page, repository }: { app: App; page: Page; repository: string },
  open: OpenPull,
): Promise<{ pull: PullOnGitHub; second: string }> {
  const pull = await askAbout(repository, open);

  const { threads } = await pull.review({
    author: "grace",
    threads: [{ path: "a.txt", line: 5, body: "Why this?" }],
  });

  await openDiscussed(page, app, pull);
  await expect(threadOf(page, "grace")).toBeVisible();

  return { pull, second: String(threads[0]) };
}

// Replies to the author's thread, to resolve it once that's posted.
async function replyAndResolve(page: Page, author: string, body: string): Promise<void> {
  await writeReply(page, author, body);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(pendingReply(threadOf(page, author), body)).toContainText(resolves);
}

// Posts the review with focus on the reply to Bob's thread, in the pull request's tab, as it opens.
async function postFrom(page: Page, body: string): Promise<void> {
  await showPull(page);
  await pendingReply(listedThread(page, "bob"), body).focus();
  await page.keyboard.press("a");
  await expect(messageBox(review(page))).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(confirmButton(review(page))).toBeEnabled();
  await page.keyboard.press("Enter");
}

test("once a reply that resolves its thread is posted, focus that was on it in the Pull request tab is on the thread's row", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  await openAsked({ app, page, repository }, pullRequest);
  await replyAndResolve(page, "bob", "Renamed it");
  await postFrom(page, "Renamed it");

  await expect(review(page)).toBeHidden();
  await expect(threadRow(page, "bob")).toBeFocused();
  await expect(threadRow(page, "bob")).toContainText("Resolved");

  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();
});

test("once a reply that resolves its thread is posted, and that's gone into RESOLVED, folded, by the time the review closes, focus is on RESOLVED", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const { pull, second } = await openAsked({ app, page, repository }, pullRequest);

  await replyAndResolve(page, "bob", "Renamed it");
  await replyAndResolve(page, "grace", "And this");
  await pull.review({ author: "ada", replies: [{ thread: second, body: "And why not that?" }] });
  await postFrom(page, "Renamed it");

  await expect(
    notice(review(page), "1 thread wasn't resolved: ada has written since."),
  ).toBeVisible();
  await expect(sectionOf(page, "RESOLVED (1)")).toHaveAttribute("aria-expanded", "false");
  await expect(threadRow(page, "bob")).toHaveCount(0);

  await page.keyboard.press("Escape");

  await expect(sectionOf(page, "RESOLVED (1)")).toBeFocused();
});
