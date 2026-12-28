import { commitAll, runGit, writeFile } from "../test/repository";
import { branchOff, commitFile, showTab, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, status, strip } from "./keyboard";
import { openFile } from "./panel";
import { changeAAndB, comment, pending } from "./review";
import { answerGitHub, onSide, pullOfFixLogin, threadBy, threadOf } from "./threads";

test("a thread with focus keeps it as its lines are staged and then committed, in the diff that has them then, rather than the view going on to another file", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeAAndB(repository);
  await answerGitHub(
    page,
    [{ thread: threadBy("grace"), place: onSide("new", 2, "b.txt") }],
    pullOfFixLogin,
  );
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  runGit(repository, ["add", "b.txt"]);

  await expect(fileBar(page, "STAGED b.txt")).toBeVisible();
  await expect(threadOf(page, "grace")).toBeFocused();

  commitAll(repository);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(threadOf(page, "grace")).toBeInViewport();
  expect(status(repository)).toBe("");
});

test("a comment with focus keeps it as its lines are committed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeAAndB(repository);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "Why two?");

  await expect(pending(page, "Why two?")).toBeFocused();

  commitAll(repository);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(pending(page, "Why two?")).toBeFocused();
  expect(status(repository)).toBe("");
});

test("a comment that focus left for the rest of Paseo, as for its button that commits, shows as its lines are committed, without taking it back", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeAAndB(repository);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "Why two?");

  await expect(pending(page, "Why two?")).toBeFocused();

  await page.keyboard.press("Tab");

  await expect(strip(page)).toHaveText("");

  commitAll(repository);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(pending(page, "Why two?")).toBeInViewport();
  await expect(strip(page)).toHaveText("");
  expect(status(repository)).toBe("");
});

test("a thread with focus in the branch's diff keeps it there as an agent changes more of its file, which is listed as modified too then", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "one\ntwo\nthree\n");
  await answerGitHub(
    page,
    [{ thread: threadBy("grace"), place: onSide("new", 2) }],
    pullOfFixLogin,
  );
  await app.openPanel();

  await showTab(page, "Commits");
  await expect(uncommittedRow(page, true)).toBeVisible();
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  writeFile(repository, "a.txt", "zero\none\ntwo\nthree\n");

  await expect(uncommittedRow(page)).toHaveText(/1 file$/u);
  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  expect(status(repository)).toBe(" M a.txt\n");
});

test("a file opened once a thread's had focus stays open as they're all committed, and nothing goes back to the thread", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeAAndB(repository);
  await answerGitHub(
    page,
    [{ thread: threadBy("grace"), place: onSide("new", 3) }],
    pullOfFixLogin,
  );
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  commitAll(repository);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(threadOf(page, "grace")).toHaveCount(0);
  expect(status(repository)).toBe("");
});
