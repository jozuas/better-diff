import { readFileSync } from "node:fs";
import { join } from "node:path";

import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitRow,
  committedBars,
  hint,
  pickerRow,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, headingOf, hunkBar, staged, status } from "./keyboard";
import { countSent, requestOf } from "./messages";
import { button, findInput, line, openFile, openFind } from "./panel";
import { changeAAndB } from "./review";
import { lapsedDot, reviewedBox, reviewedCheck } from "./reviewed";

test("the checkbox in a file's bar marks it as reviewed: only its bar shows among its group's, its row has a check, and its group's heading says how many are, until it's unmarked", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  const before = status(repository);

  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();
  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();

  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await expect(reviewedBox(page, "MODIFIED b.txt")).not.toBeChecked();
  await expect(line(page, "BRAVO")).toHaveCount(0);
  await expect(line(page, "TWO")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "b.txt")).toHaveCount(0);
  await expect(heading(page, "MODIFIED FILES (2), 1 of 2 reviewed")).toBeVisible();

  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();
  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);
  await expect(heading(page, "MODIFIED FILES (2)")).toBeVisible();
  expect(status(repository)).toBe(before);
});

test('"Show diff", or E, shows the diff of a file marked as reviewed, and "Hide diff", or E, hides it again, and opened on its own, it shows', async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(line(page, "BRAVO")).toHaveCount(0);

  await button(page, "Show diff").click();

  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();

  await button(page, "Hide diff").click();

  await expect(line(page, "BRAVO")).toHaveCount(0);

  await fileBar(page, "MODIFIED a.txt").focus();
  await expect(hint(page, "E", "Show diff")).toBeVisible();
  await page.keyboard.press("e");

  await expect(line(page, "BRAVO")).toBeVisible();

  await expect(hint(page, "E", "Hide diff")).toBeVisible();
  await page.keyboard.press("e");

  await expect(line(page, "BRAVO")).toHaveCount(0);

  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
});

test("V marks the file whose row, bar, hunk or lines have focus as reviewed, and pressed again unmarks it, and focus in a diff that goes moves to its file's bar", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await expect(hint(page, "V", "Reviewed")).toBeVisible();
  await page.keyboard.press("v");

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "b.txt")).toBeVisible();
  await expect(hint(page, "V", "Unmark")).toBeVisible();

  await page.keyboard.press("v");

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "b.txt")).toHaveCount(0);

  await headingOf(page, "MODIFIED FILES").click();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await page.keyboard.press("v");

  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await expect(line(page, "BRAVO")).toHaveCount(0);
  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(hunkBar(page, "b.txt")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(hint(page, "V", "Reviewed")).toBeVisible();
  await page.keyboard.press("v");

  await expect(fileBar(page, "MODIFIED b.txt")).toBeFocused();
  await expect(line(page, "TWO")).toHaveCount(0);
  await expect(heading(page, "MODIFIED FILES (2), 2 of 2 reviewed")).toBeVisible();

  await page.keyboard.press("v");

  await expect(line(page, "TWO")).toBeVisible();
  await expect(fileBar(page, "MODIFIED b.txt")).toBeFocused();
});

test("V in the row of one of the files selected marks each of them as reviewed, and once they all are, unmarks them", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  writeFile(repository, "c.txt", "three\n");
  runGit(repository, ["add", "c.txt"]);
  writeFile(repository, "c.txt", "THREE\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (3)", "b.txt");
  await page.keyboard.press("v");
  await expect(reviewedCheck(page, "MODIFIED FILES (3)", "b.txt")).toBeVisible();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(line(page, "THREE")).toBeVisible();
  await page.keyboard.press("v");

  await expect(heading(page, "MODIFIED FILES (3), 2 of 3 reviewed")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (3)", "a.txt")).toHaveCount(0);

  await page.keyboard.press("v");

  await expect(heading(page, "MODIFIED FILES (3)")).toBeVisible();
});

test("a file marked as reviewed stays marked as it's staged, committed and amended, among the branch's files too, until it changes, and is again once it's put back", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  branchOff(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(reviewedCheck(page, "MODIFIED FILES (1)", "a.txt")).toBeVisible();
  await button(page, "Stage").click();

  await expect(reviewedCheck(page, "STAGED FILES (1)", "a.txt")).toBeVisible();
  expect(staged(repository)).toContain("+Bravo");

  runGit(repository, ["commit", "--quiet", "--message", "Capitalize bravo"]);
  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Write bravo as a name"]);
  await showTab(page, "Commits");
  await headingOf(page, "COMMITS").click();

  await expect(reviewedBox(page, "COMMITTED a.txt")).toBeChecked();
  await expect(line(page, "Bravo")).toHaveCount(0);

  commitFile(repository, "a.txt", "kept\nalpha\nBravo!\ncharlie\n", "Shout");

  await expect(line(page, "Bravo!")).toBeVisible();
  await expect(reviewedBox(page, "COMMITTED a.txt")).not.toBeChecked();

  commitFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\n", "Don't");

  await expect(reviewedBox(page, "COMMITTED a.txt")).toBeChecked();
});

test("a file that has changed since it was marked as reviewed has a hollow dot where its check was, and doesn't count as reviewed, until it's marked again or put back", async ({
  app,
  page,
  repository,
}) => {
  const kept = countSent(page, requestOf("review.change"));

  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(heading(page, "MODIFIED FILES (2), 1 of 2 reviewed")).toBeVisible();
  await expect.poll(kept).toBe(1);
  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);

  const marked = readFileSync(join(repository, "a.txt"), "utf8");

  writeFile(repository, "a.txt", `${marked}more\n`);

  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);
  await expect(lapsedDot(page, "MODIFIED FILES (2)", "b.txt")).toHaveCount(0);
  await expect(heading(page, "MODIFIED FILES (2), 0 of 2 reviewed")).toBeVisible();

  writeFile(repository, "a.txt", marked);

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);

  writeFile(repository, "a.txt", `${marked}more\n`);
  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expect(line(page, "more")).toBeVisible();
  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);
  expect(status(repository)).toBe(" M a.txt\n M b.txt\n");
});

test("the files marked as reviewed are once Paseo reloads, and on the host's other clients, which show them as they're marked", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await otherDevice.app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(reviewedCheck(otherDevice.page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();

  await page.reload();

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();

  await openFile(otherDevice.page, "MODIFIED FILES (2)", "a.txt");
  await reviewedBox(otherDevice.page, "MODIFIED a.txt").click();

  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);
});

test("a file that changed after its diff was shown isn't marked as reviewed, and it says so and shows it as it is", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.holdWatches();
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await expect(line(page, "BRAVO")).toBeVisible();
  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\n");
  await reviewedBox(page, "MODIFIED a.txt").click();

  await expect(
    page.getByText(/^a\.txt changed after it was shown, so it isn't marked as reviewed\./u),
  ).toBeVisible();
  await expect(line(page, "Bravo")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();
  await expect(reviewedCheck(page, "MODIFIED FILES (2)", "a.txt")).toHaveCount(0);
});

test("marking a file as reviewed from the middle of its diff scrolls the view up to its bar, with the next file under it", async ({
  app,
  page,
  repository,
}) => {
  const lines = Array.from({ length: 80 }, (_, index) => `line ${index + 1}`);

  writeFile(repository, "a.txt", `${lines.join("\n")}\n`);
  writeFile(repository, "b.txt", `${lines.map((text) => `next ${text}`).join("\n")}\n`);

  await app.openPanel();
  await headingOf(page, "UNTRACKED FILES").click();
  await line(page, "line 60").scrollIntoViewIfNeeded();
  await expect(line(page, "line 60")).toBeInViewport();
  await expect(line(page, "line 1")).not.toBeInViewport();
  await reviewedBox(page, "UNTRACKED a.txt").click();

  await expect(line(page, "line 60")).toHaveCount(0);
  await expect(fileBar(page, "UNTRACKED a.txt")).toBeInViewport();
  await expect(line(page, "next line 1")).toBeInViewport();
});

test("the diff of a file marked as reviewed isn't found in until it shows, and the find bar counts it among the collapsed files", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(line(page, "BRAVO")).toHaveCount(0);
  await openFind(page, "TWO");
  await findInput(page).fill("BRAVO");

  await expect(page.getByText("1 collapsed file not searched", { exact: true })).toBeVisible();

  await button(page, "Show diff").click();

  await expect(page.getByText("1 collapsed file not searched", { exact: true })).toHaveCount(0);
  await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();
});

test("the files of a commit, those new on the base, and those of another branch can't be marked as reviewed", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");
  branchOff(repository);
  commitFile(repository, "a.txt", "b\n", "Change a");
  runGit(repository, ["branch", "feature"]);
  commitOnBase(repository, "fix-login");

  await app.openPanel();
  await showTab(page, "Commits");
  await headingOf(page, "COMMITS").click();
  await expect(reviewedBox(page, "COMMITTED a.txt")).toBeVisible();

  await commitRow(page, "COMMITS (1)", "Change a").click();

  await expect(reviewedBox(page, "COMMITTED a.txt")).toHaveCount(0);
  await expect(committedBars(page)).toHaveCount(1);

  await hunkBar(page, "a.txt").focus();
  await expect(hint(page, "→", "Lines")).toBeVisible();
  await expect(hint(page, "V", "Reviewed")).toHaveCount(0);

  await headingOf(page, "NEW ON BASE").click();

  await expect(fileBar(page, "COMMITTED base.txt")).toBeVisible();
  await expect(reviewedBox(page, "COMMITTED base.txt")).toHaveCount(0);

  await headingOf(page, "COMMITS").click();
  await expect(reviewedBox(page, "COMMITTED a.txt")).toBeVisible();
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "feature").click();

  await expect(reviewedBox(page, "COMMITTED a.txt")).toHaveCount(0);
  await expect(committedBars(page)).toHaveCount(1);
});
