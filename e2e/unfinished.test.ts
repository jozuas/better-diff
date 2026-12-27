import type { Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { reviewKey, unfinishedKey } from "../test/review-writes";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hunkBar } from "./keyboard";
import { button, openFile } from "./panel";
import { confirmButton, onPull, postButton, postQuestion } from "./posting";
import {
  agentItem,
  agentMenu,
  answerWith,
  changeA,
  comment,
  confirmDelete,
  deleteButton,
  editor,
  messageBox,
  openReview,
  pending,
  review,
  saveWithEnter,
  sendButton,
  startComment,
  unfinished,
} from "./review";
import { buttonIn, replyEditor, threadOf, unfinishedReply } from "./threads";
import { metadataSetter } from "./workspace-metadata";

const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

// Writes half a comment on the line, and sets it aside by starting one on the line `kept`, which is left.
async function setAside(page: Page, text: string, body: string): Promise<void> {
  await startComment(page, text);
  await editor(page).fill(body);
  await startComment(page, "kept");
  await expect(editor(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(unfinished(page, body)).toBeVisible();
}

test("a comment set aside is listed in the review as unfinished, stays there as that's sent to an agent without it, and is sent once it's finished", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await setAside(page, "delta", "Half a thought");

  const opened = await openReview(page, 2);

  await expect(opened).toContainText("REVIEW · 1 comment, 1 unfinished");
  await expect(unfinished(opened, "Half a thought")).toContainText("Unfinished");

  await sendButton(opened).click();
  await expect(agentMenu(page)).toHaveAccessibleDescription(
    "1 comment you haven't finished isn't part of it",
  );
  await agentItem(page, "Reviewer").click();

  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(JSON.stringify(reviewer.sent())).not.toContain("Half a thought");
  await expect(review(page)).toHaveCount(0);
  await expect(pending(page, "")).toHaveCount(0);

  await openReview(page, 1);

  await expect(
    opened.getByText("Finish your comment to send it to an agent", { exact: true }),
  ).toBeVisible();
  await expect(sendButton(opened)).toBeDisabled();

  await buttonIn(unfinished(opened, "Half a thought"), "Edit review comment").click();
  await editor(opened).fill("A whole thought");
  await saveWithEnter(page);

  await expect(pending(opened, "A whole thought")).toBeVisible();
  await expect(sendButton(opened)).toBeEnabled();
});

test("what's set aside isn't posted, which the question says, and with nothing else, the review says to finish it", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadsRead({
      threads: [pullThread({ comments: [threadComment({ author: "grace" })] })],
    }),
    threadPlaces: [["t1", onBravo]],
  });

  await app.openPanel();
  await setAside(page, "delta", "Half a thought");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's");
  await startComment(page, "alpha");
  await expect(unfinishedReply(threadOf(page, "grace"), "So it's")).toBeVisible();
  await page.keyboard.press("Escape");

  const opened = await openReview(page, 2);

  await expect(
    opened.getByText("Finish your comment, or add a message", { exact: true }),
  ).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();

  await messageBox(opened).fill("All in all");
  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    "Post the message to octo/sample #12, as ada?1 comment and 1 reply you haven't finished aren't part of it",
  );
  await confirmButton(opened).click();

  await expect(button(page, "Review (2)")).toBeVisible();
  expect(pull.posts).toMatchObject([{ comments: [], replies: [] }]);
});

test("N goes to a comment set aside, where Enter edits it and Backspace deletes it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await setAside(page, "BRAVO", "Half a thought");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("n");

  await expect(unfinished(page, "Half a thought")).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Half a thought");

  await page.keyboard.press("Escape");

  await expect(unfinished(page, "Half a thought")).toBeFocused();

  await page.keyboard.press("Backspace");
  await expect(confirmDelete(unfinished(page, "Half a thought"))).toBeVisible();
  await answerWith(page, "Backspace");

  await expect(unfinished(page, "Half a thought")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Review/u })).toHaveCount(0);
});

test("a comment set aside shows on another client and once Paseo reloads, and is kept apart from the review, where a version of Better Diff that knows of none would send it", async ({
  app,
  otherDevice,
  page,
  repository,
  workspace,
}) => {
  changeA(repository);

  const setMetadata = await metadataSetter(page, workspace);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await setAside(page, "delta", "Half a thought");

  await otherDevice.app.openPanel();
  await openFile(otherDevice.page, "MODIFIED FILES (1)", "a.txt");

  await expect(unfinished(otherDevice.page, "Half a thought")).toBeVisible();

  await page.reload();

  await expect(unfinished(page, "Half a thought")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toBeVisible();

  const { [reviewKey]: kept, [unfinishedKey]: apart } = await setMetadata({});

  expect(kept).toMatchObject({ review: { comments: [{ body: "Why uppercase?" }] } });
  expect(apart).toMatchObject([{ body: "Half a thought", unfinished: true }]);

  await deleteButton(unfinished(otherDevice.page, "Half a thought")).click();
  await confirmDelete(unfinished(otherDevice.page, "Half a thought")).click();

  await expect(unfinished(page, "Half a thought")).toHaveCount(0);
  await expect(button(page, "Review (1)")).toBeVisible();
});
