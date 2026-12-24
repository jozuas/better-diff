import {
  branchOff,
  commitBar,
  commitFile,
  commitOnBase,
  commitRow,
  committedBars,
  highlightedIn,
  rangeBar,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { countSent, hold, requestOf } from "./messages";
import { line } from "./panel";

// Commits a change to `a.txt` and a new `b.txt` on `fix-login`, one after the other, after another
// file landed on `main`.
function commitTwo(repository: string): void {
  branchOff(repository);
  commitOnBase(repository, "fix-login");
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");
}

test("while a commit pressed is read, its row is highlighted, and the file that was open stays shown, and nothing else is read or shown before the commit's files", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  const commits = await hold(page, requestOf("commits.read"));
  const reads = countSent(page, requestOf("commits.diffs"));

  await app.openPanel();

  await expect(committedBars(page)).toHaveText([/^COMMITTEDa\.txt/u]);

  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change b.txt").click();
  await expect.poll(commits.held).toBe(1);

  await expect.poll(highlightedIn(page, "COMMITS (2)")).toStrictEqual(["Change b.txt"]);
  await expect(rangeBar(page)).toBeVisible();
  await expect(line(page, "changed a")).toBeVisible();
  await expect(committedBars(page)).toHaveText([/^COMMITTEDa\.txt/u]);
  expect(reads()).toBe(0);

  commits.release();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();
  await expect(committedBars(page)).toHaveText([/^COMMITTEDb\.txt/u]);
  expect(reads()).toBe(1);
});
