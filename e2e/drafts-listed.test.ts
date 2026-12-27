import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { confirmButton, onPull, openEmptyReview, postButton, postQuestion } from "./posting";
import {
  agentMenu,
  comment,
  editor,
  messageBox,
  openReview,
  pending,
  sendButton,
  startComment,
} from "./review";
import { buttonIn, replyEditor, threadOf } from "./threads";

const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

test("a comment that's still being written is listed first in its file, and goes nowhere with the review, which says so, until it's pressed, which goes to its box", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await agents.start("Reviewer");
  await comment(page, "BRAVO", "Why uppercase?");
  await startComment(page, "delta");
  await editor(page).fill("Half a thought");

  const opened = await openReview(page, 1);
  const listed = opened.getByRole("list", { name: "a.txt", exact: true });
  const unsaved = opened.getByRole("group", { name: "Unfinished", exact: true });

  await expect(listed.getByRole("group")).toHaveText([/Half a thought/u, /Why uppercase\?/u]);
  await expect(unsaved).toContainText("Half a thought");
  await expect(unsaved).toHaveAccessibleDescription("On line 5 of a.txt: “Half a thought”");

  await sendButton(opened).click();
  await expect(agentMenu(page)).toHaveAccessibleDescription(
    "Send 1 comment to Taken out of your review of #12 1 comment you haven't finished isn't part of it",
  );
  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);

  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    "Post 1 comment to octo/sample #12, as ada?1 comment you haven't finished isn't part of it",
  );
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(postQuestion(opened)).toHaveCount(0);

  await buttonIn(unsaved, "Go on writing").click();

  await expect(opened).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Half a thought");
  await expect(pending(page, "Half a thought")).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});

test("with only a comment that's still being written, the review says to finish it, and Enter on it there goes to its box", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await startComment(page, "delta");
  await editor(page).fill("Half a thought");

  const opened = await openEmptyReview(page);

  await expect(
    opened.getByText("Finish your comment, or add a message", { exact: true }),
  ).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();
  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(opened.getByRole("group", { name: "Unfinished", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(opened).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("!");
  await expect(editor(page)).toHaveValue("Half a thought!");
});

test("a reply that's still being written is listed under its thread's file, with who started the thread", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page, {
    read: threadsRead({
      threads: [pullThread({ comments: [threadComment({ author: "grace" })] })],
    }),
    threadPlaces: [["t1", onBravo]],
  });
  await app.openPanel();
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("Half a thought");

  const opened = await openEmptyReview(page);
  const listed = opened.getByRole("list", { name: "Replies on a.txt", exact: true });

  await expect(listed).toContainText("grace");
  await expect(
    listed.getByRole("group", { name: "Unfinished", exact: true }),
  ).toHaveAccessibleDescription(/^To grace, line \d of a\.txt: “Half a thought”$/u);
  await expect(
    opened.getByText("Finish your reply, or add a message", { exact: true }),
  ).toBeVisible();
});
