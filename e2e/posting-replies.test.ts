import type { Locator, Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { onPull, postAs } from "./posting";
import type { OnPull } from "./posting";
import { comment, editor, openReview, review, saveWithEnter, sendTo } from "./review";
import { unfinishedReply } from "./threads";

const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

// Gives the branch a pull request with a thread on the line `BRAVO`.
async function onThread(page: Page): Promise<OnPull> {
  const pull = await onPull(page, {
    read: threadsRead({
      threads: [pullThread({ comments: [threadComment({ author: "grace" })] })],
    }),
    threadPlaces: [["t1", onBravo]],
  });

  return pull;
}

function replyBox(scope: Page | Locator): Locator {
  return scope.getByRole("textbox", { name: "Reply", exact: true });
}

function pendingReply(scope: Page | Locator): Locator {
  return scope.getByRole("group", { name: "Pending reply", exact: true });
}

// Replies to the thread, under its line.
async function reply(page: Page, body: string): Promise<void> {
  await button(page, "Reply to thread").click();
  await replyBox(page).fill(body);
  await button(page, "Save reply").click();
  await expect(pendingReply(page)).toContainText(body);
}

test("replies alone can be posted, and count among what's posted", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onThread(page);

  await app.openPanel();
  await reply(page, "Renamed it");
  await postAs(await openReview(page, 1), "Comment", "Post 1 reply to octo/sample #12, as ada?");

  await expect(
    page.getByText("Posted 1 reply to pull request #12.", { exact: true }),
  ).toBeVisible();
  await expect(review(page)).toBeHidden();
  expect(pull.posts).toMatchObject([
    { verdict: "COMMENT", comments: [], replies: [{ thread: "t1", body: "Renamed it" }] },
  ]);
});

test("a reply whose thread was deleted on GitHub says so, and stays pending as the rest of the review is posted, which the question says", async ({
  app,
  page,
  repository,
}) => {
  const deleted = "Its thread was deleted. Put it in your message, or delete it";

  commitTwice(repository);

  const pull = await onThread(page);

  await app.openPanel();
  await reply(page, "Renamed it");
  await comment(page, "delta", "Not needed");
  pull.change({ read: threadsRead({ threads: [] }) });
  await page.reload();

  const opened = await openReview(page, 2);
  const listed = opened.getByRole("list", { name: "Replies to deleted threads", exact: true });

  await expect(pendingReply(listed)).toContainText(deleted);
  await postAs(opened, "Comment", "1 reply can't be posted and stays pending");

  await expect(
    opened.getByText("Posted 1 comment. 1 reply is still pending: it says why below.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(pendingReply(listed)).toContainText("Renamed it");
  expect(pull.posts).toMatchObject([{ comments: [{}], replies: [] }]);

  await listed.getByRole("button", { name: "Delete reply", exact: true }).click();
  await listed.getByRole("button", { name: "Confirm delete?", exact: true }).click();
  await expect(listed).toHaveCount(0);
});

test("the review lists a reply under its thread's file, with who started the thread, where it's edited, and shown in its diff once pressed", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThread(page);
  await app.openPanel();
  await reply(page, "Renamed it");

  const opened = await openReview(page, 1);
  const listed = opened.getByRole("list", { name: "Replies on a.txt", exact: true });

  await expect(listed).toContainText("grace");
  await listed.getByRole("button", { name: "Edit reply", exact: true }).click();
  await expect(replyBox(listed)).toHaveValue("Renamed it");
  await replyBox(listed).fill("Renamed both");
  await saveWithEnter(page);
  await expect(listed).toContainText("Renamed both");
  await expect(pendingReply(listed)).toBeFocused();
  await listed.getByRole("button", { name: "Show reply", exact: true }).click();

  await expect(opened).toHaveCount(0);
  await expect(pendingReply(page)).toBeFocused();
  await expect(pendingReply(page)).toContainText("Renamed both");
});

test("an edit of a reply written in the review is set aside there as another's started in it, and stays so once Paseo reloads", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThread(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await reply(page, "Renamed it");

  const opened = await openReview(page, 2);

  await opened.getByRole("button", { name: "Edit reply", exact: true }).click();
  await replyBox(opened).fill("Renamed both");
  await opened.getByRole("button", { name: "Edit review comment", exact: true }).click();

  await expect(editor(opened)).toBeFocused();
  await expect(unfinishedReply(opened, "Renamed both")).toBeVisible();

  await page.reload();
  await openReview(page, 2);

  await expect(unfinishedReply(opened, "Renamed both")).toBeVisible();
  await expect(editor(opened)).toHaveCount(0);
});

test("a reply isn't sent to an agent with the review, and stays pending", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThread(page);
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await comment(page, "BRAVO", "Why uppercase?");
  await reply(page, "Renamed it");
  await sendTo(page, await openReview(page, 2), "Reviewer");

  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(JSON.stringify(reviewer.sent())).not.toContain("Renamed it");
  await expect(button(page, "Review (1)")).toBeVisible();
  await expect(pendingReply(page)).toBeVisible();
});
