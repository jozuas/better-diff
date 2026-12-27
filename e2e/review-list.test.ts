import { writeFile } from "../test/repository";
import { commitFile } from "./commits";
import { expect, test } from "./fixtures";
import { hunkBar } from "./keyboard";
import { button, openFile } from "./panel";
import {
  answerWith,
  changeA,
  changeAAndB,
  comment,
  editor,
  messageBox,
  openReview,
  pending,
  review,
} from "./review";

test("discarding the review asks for confirmation, then deletes the comments and the message", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 2);

  await messageBox(opened).fill("Fix these.");
  await opened.getByRole("button", { name: "Discard review", exact: true }).click();

  await expect(pending(opened, "Why uppercase?")).toBeVisible();

  await opened.getByRole("button", { name: "Confirm discard?", exact: true }).click();

  await expect(review(page)).toBeHidden();
  await expect(page.getByRole("group", { name: "Pending review comment" })).toHaveCount(0);

  await comment(page, "BRAVO", "Again");

  await expect(messageBox(await openReview(page, 1))).toHaveValue("");
});

test("the review lists the comments under their files, in the order of their lines, and shows one in its file's diff", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "In b");
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await comment(page, "delta", "Not needed");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 3);
  const files = opened.getByRole("list");

  await expect(files).toHaveCount(2);
  await expect(files.first()).toHaveAccessibleName("a.txt");
  await expect(files.first().getByRole("group")).toHaveText([
    /^On line 3 of a\.txt: “.+”\+3\s*BRAVO\s*uncommitted\s*Why uppercase\?/u,
    /^On line 5 of a\.txt: “.+”\+5\s*delta\s*uncommitted\s*Not needed/u,
  ]);
  await expect(files.last().getByRole("group")).toHaveText([
    /^On line 2 of b\.txt: “.+”\+2\s*TWO\s*uncommitted\s*In b/u,
  ]);

  await opened.getByRole("button", { name: "Show line 2 of b.txt", exact: true }).click();

  await expect(review(page)).toBeHidden();
  await expect(page.getByRole("heading").filter({ hasText: "b.txt" })).toBeVisible();
  await expect(pending(page, "In b")).toBeInViewport();
});

test("the review lists a comment on a blank line as that", async ({ app, page, repository }) => {
  commitFile(repository, "a.txt", "alpha\nbravo\n", "Add a");
  writeFile(repository, "a.txt", "alpha\n\nbravo\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("m");
  await editor(page).fill("Why the space?");
  await button(page, "Save review comment").click();

  await expect(pending(await openReview(page, 1), "Why the space?")).toHaveText(
    /^On line 2 of a\.txt: “.+”\+2\s*Blank line\s*uncommitted\s*Why the space\?/u,
  );
});

test("a comment edited in the review is edited there, and shows edited under its line", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await opened.getByRole("button", { name: "Edit review comment", exact: true }).click();

  await expect(editor(opened)).toHaveValue("Why uppercase?");
  await expect(editor(page)).toHaveCount(1);

  await editor(opened).fill("Keep it lowercase.");
  await opened.getByRole("button", { name: "Save review comment", exact: true }).click();

  await expect(pending(opened, "Keep it lowercase.")).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(review(page)).toBeHidden();
  await expect(pending(page, "Keep it lowercase.")).toBeVisible();
});

test("Escape leaves a comment being edited in the review, once it's asked, and the review stays open", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await opened.getByRole("button", { name: "Edit review comment", exact: true }).click();
  await editor(opened).fill("Changed my mind");
  await editor(opened).press("Escape");

  await expect(opened.getByRole("button", { name: "Discard draft?", exact: true })).toBeVisible();

  await answerWith(page, "Escape");

  await expect(editor(opened)).toHaveCount(0);
  await expect(pending(opened, "Why uppercase?")).toBeVisible();
  await expect(review(page)).toBeVisible();
});
