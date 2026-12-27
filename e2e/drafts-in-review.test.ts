import type { Locator, Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { viewer } from "../test/github";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { askAbout } from "./discussed";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { onPull, postAs, verdictOption } from "./posting";
import { comment, editor, messageBox, openReview, pending, review, startComment } from "./review";
import { buttonIn, pendingReply, reply, replyEditor, threadOf } from "./threads";

const discard = "Discard draft?";
const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

// Gives the branch a pull request with a thread by grace on the line `BRAVO`.
async function onThread(page: Page): Promise<void> {
  await onPull(page, {
    read: threadsRead({
      threads: [pullThread({ comments: [threadComment({ author: "grace" })] })],
    }),
    threadPlaces: [["t1", onBravo]],
  });
}

function repliesIn(opened: Locator): Locator {
  return opened.getByRole("list", { name: "Replies on a.txt", exact: true });
}

test("starting an edit in the review, with focus in its message or its verdict before, closes it for what's being written under its line, with focus there", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await comment(page, "delta", "Not needed");
  await startComment(page, "BRAVO");
  await editor(page).fill("Half a thought");

  const opened = await openReview(page, 1);

  await messageBox(opened).fill("All in all");
  await buttonIn(pending(opened, "Not needed"), "Edit review comment").click();

  await expect(opened).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await expect(button(page, discard)).toBeVisible();

  await page.keyboard.type(" more");
  await openReview(page, 1);
  await expect(messageBox(opened)).toHaveValue("All in all");
  await verdictOption(opened, "Approve").click();
  await expect(verdictOption(opened, "Approve")).toBeFocused();
  await buttonIn(pending(opened, "Not needed"), "Edit review comment").click();

  await expect(opened).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Half a thought more");
});

test("an edit of a reply left in the review as that closes goes on under its thread's line, once a comment's started", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThread(page);
  await app.openPanel();
  await reply(page, "grace", "Renamed it");

  const opened = await openReview(page, 1);

  await buttonIn(repliesIn(opened), "Edit reply").click();
  await replyEditor(opened).fill("Renamed both");
  // Its middle is under the review.
  await button(page, "Close review").click({ position: { x: 5, y: 5 } });
  await expect(opened).toHaveCount(0);
  await expect(replyEditor(page)).toHaveCount(0);
  await startComment(page, "delta");

  await expect(replyEditor(threadOf(page, "grace"))).toBeFocused();
  await expect(replyEditor(page)).toHaveValue("Renamed both");
  await expect(editor(page)).toHaveCount(0);
});

test("a comment being written stays as the review's posted, and focus goes back to it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await app.openPanel(pull.found);
  await expect(threadOf(page, "bob")).toBeVisible();
  await comment(page, "delta", "Not needed");
  await startComment(page, "alpha");
  await page.keyboard.type("Half a thought");
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
  );

  await expect(review(page)).toHaveCount(0);
  await expect(pending(page, "Not needed")).toHaveCount(0);
  await expect(editor(page)).toHaveValue("Half a thought");
  await expect(editor(page)).toBeFocused();
});

test("an edit of a reply in the review goes on as a new reply under its thread's line, once the review's posted with what the reply said", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await app.openPanel(pull.found);
  await reply(page, "bob", "So it's heard");

  const opened = await openReview(page, 1);

  await buttonIn(opened, "Edit reply").click();
  await replyEditor(opened).fill("So it's seen");
  await postAs(opened, "Comment", `Post 1 reply to ${pull.repository} #12, as ${viewer}?`);

  await expect(review(page)).toHaveCount(0);

  const thread = threadOf(page, "bob");

  await expect(thread).toContainText("So it's heard");
  await expect(replyEditor(thread)).toHaveValue("So it's seen");
  await expect(pendingReply(page, "So it's heard")).toHaveCount(0);

  await buttonIn(thread, "Save reply").click();

  await expect(pendingReply(thread, "So it's seen")).toBeVisible();
});
