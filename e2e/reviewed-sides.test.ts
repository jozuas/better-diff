import { runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { status } from "./keyboard";
import { openFile } from "./panel";
import { changeA } from "./review";
import { reviewedBox, reviewedCheck } from "./reviewed";

test("a partly staged file is marked as reviewed where it's as it was marked, as it is in the worktree or in the index, and unmarking it in one unmarks it in both", async ({
  app,
  page,
  repository,
}) => {
  const [inWorktree, inIndex] = ["MODIFIED FILES (1)", "STAGED FILES (1)"];

  changeA(repository);
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "KEPT\nalpha\nBRAVO\ncharlie\ndelta\n");

  await app.openPanel();
  await openFile(page, inIndex, "a.txt");
  await reviewedBox(page, "STAGED a.txt").click();

  await expect(reviewedCheck(page, inIndex, "a.txt")).toBeVisible();
  await expect(reviewedCheck(page, inWorktree, "a.txt")).toHaveCount(0);

  await openFile(page, inWorktree, "a.txt");
  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();
  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedCheck(page, inWorktree, "a.txt")).toBeVisible();
  await expect(reviewedCheck(page, inIndex, "a.txt")).toBeVisible();

  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedCheck(page, inWorktree, "a.txt")).toHaveCount(0);
  await expect(reviewedCheck(page, inIndex, "a.txt")).toHaveCount(0);
  expect(status(repository)).toBe("MM a.txt\n");
});
