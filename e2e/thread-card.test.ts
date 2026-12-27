import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { changeA, editor, pending, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  pendingReply,
  replyEditor,
  threadBy,
  threadOf,
} from "./threads";

test("a pending comment, and a pending reply, show as Markdown, as they'll be read, with an edge of their own", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Why **uppercase**?");
  await editor(page).press("Enter");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's `heard`");
  await replyEditor(page).press("Enter");

  await expect(pending(page, "Why uppercase?")).toHaveCSS("border-left-width", "3px");
  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toHaveCSS(
    "border-left-width",
    "3px",
  );
  await expect(page.locator("strong", { hasText: "uppercase" })).toBeVisible();
  await expect(page.locator("code", { hasText: "heard" })).toBeVisible();
  await expect(threadOf(page, "grace")).toHaveCSS("border-left-width", "1px");
});

test("what a comment has in a <details> is folded to its summary, which unfolds it, and a tag GitHub doesn't know shows as it's written", async ({
  app,
  page,
  repository,
}) => {
  const body =
    "Give a Promise<void>.\n\n<details><summary>The trace</summary>\n\nIt **hangs** here.\n\n</details>\n\nWhy?";

  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace", { body }), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");
  const folded = shown.getByText("It hangs here.", { exact: true });

  await expect(shown.getByText("Give a Promise<void>.", { exact: true })).toBeVisible();
  await expect(shown.getByText("Why?", { exact: true })).toBeVisible();
  await expect(folded).toHaveCount(0);

  await buttonIn(shown, "The trace").click();
  await expect(folded).toBeVisible();

  await buttonIn(shown, "The trace").click();
  await expect(folded).toHaveCount(0);
});
