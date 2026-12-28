import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { notice, postAs } from "./posting";
import { openReview, review } from "./review";
import { buttonIn, pendingReply, replyEditor, standingAt, threadOf } from "./threads";

// Replies to the thread that says the text, to resolve it once that's posted.
async function replyAndResolve(page: Page, said: string, body: string): Promise<void> {
  const thread = threadSaying(page, "bob", said);

  await buttonIn(thread, "Reply to thread").click();
  await replyEditor(page).fill(body);
  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(pendingReply(thread, body)).toContainText("Resolves once posted");
}

// Has Bob ask about a second line, and opens the panel on what's asked.
async function openAsked(page: Page, app: App, pull: PullOnGitHub): Promise<string> {
  const { threads } = await pull.review({
    author: "bob",
    threads: [{ path: "a.txt", line: 5, body: "Why this?" }],
  });

  await openDiscussed(page, app, pull);
  await expect(threadOf(page, "bob")).toHaveCount(2);

  return String(threads[0]);
}

test("the threads that replies resolve are resolved on GitHub once the review's posted, but for one someone else has written in since, which the review shows, where D resolves it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const second = await openAsked(page, app, pull);
  const loud = threadSaying(page, "bob", "Why loud?");
  const other = threadSaying(page, "bob", "Why this?");

  await replyAndResolve(page, "Why loud?", "So it's heard");
  await replyAndResolve(page, "Why this?", "Because");
  await pull.review({ author: "grace", replies: [{ thread: second, body: "And why not that?" }] });
  await postAs(
    await openReview(page, 2),
    "Comment",
    `Post 2 replies to ${pull.repository} #12, and resolve 2 threads, as ${viewer}?`,
  );

  const said = notice(
    review(page),
    "Posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
  );

  await expect(said).toBeVisible();
  await expect(buttonIn(loud, `Resolved by ${viewer}`)).toBeVisible();
  await said.getByRole("button", { name: "Show thread on a.txt:5", exact: true }).click();

  await expect(review(page)).toBeHidden();
  await expect(other).toBeFocused();
  await expect(other).toContainText("And why not that?");
  await expect(other).toContainText("Because");

  await page.keyboard.press("d");

  await expect(buttonIn(other, `Resolved by ${viewer}`)).toBeVisible();
  await expect(page.getByRole("group", { name: "Pending reply", exact: true })).toHaveCount(0);
});

test("a thread that a reply has resolved waits for the viewer once someone else has written in it since", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await replyAndResolve(page, "Why loud?", "So it's heard");
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?`,
  );
  await expect(standingAt(page, "#12, 1 thread resolved")).toBeVisible();

  const [asked] = await pull.reviews();
  const thread = String(asked?.comments[0]?.thread);

  await pull.review({ author: "bob", replies: [{ thread, body: "It's too loud" }] });
  await page.reload();

  await expect(standingAt(page, "#12, 1 waiting for you")).toBeVisible();
});

test("where GitHub doesn't resolve the thread a reply was to, the reply's there all the same, and the review says why the thread isn't resolved", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await replyAndResolve(page, "Why loud?", "So it's heard");
  await pull.fail({
    of: "resolveReviewThread",
    answer: { body: JSON.stringify({ errors: [{ message: "Something went wrong" }] }) },
  });
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?`,
  );

  await expect(
    notice(review(page), "Posted 1 reply. 1 thread wasn't resolved: GitHub had an error."),
  ).toBeVisible();
  await expect(threadOf(page, "bob")).toContainText("So it's heard");
  await expect(buttonIn(threadOf(page, "bob"), "Resolve thread")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", comments: [{ body: "So it's heard" }] },
  ]);
});

test("the review says it's being posted, and not that it needs anything, once all it had is posted, while its replies' threads are yet to be resolved", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await replyAndResolve(page, "Why loud?", "So it's heard");

  const release = await pull.hold("resolveReviewThread");
  const opened = await openReview(page, 1);

  await postAs(
    opened,
    "Comment",
    `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?`,
  );
  await expect(pendingReply(opened, "So it's heard")).toHaveCount(0);
  await expect(notice(opened, "Posting to #12\u2026")).toBeVisible();
  await expect(opened.getByText("Needs a comment or a message", { exact: true })).toHaveCount(0);

  await release();

  await expect(opened).toHaveCount(0);
  await expect(buttonIn(threadOf(page, "bob"), `Resolved by ${viewer}`)).toBeVisible();
});

test("a thread resolved, or unresolved, on one client of the host shows so on the others at once", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await openDiscussed(other, otherDevice.app, pull);
  await buttonIn(threadOf(page, "bob"), "Resolve thread").click();

  const theirs = buttonIn(threadOf(other, "bob"), `Resolved by ${viewer}`);

  await expect(theirs).toBeVisible();
  await expect(standingAt(other, "#12, 1 thread resolved")).toBeVisible();

  await theirs.click();
  await buttonIn(threadOf(other, "bob"), "Unresolve thread").click();

  await expect(buttonIn(threadOf(page, "bob"), "Resolve thread")).toBeVisible();
});
