import type { Locator, Page } from "@playwright/test";

import { remoteBranch, startOn } from "../test/commits";
import { runGit } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitRow,
  commitTwice,
  committedBars,
  fact,
  gitLines,
  highlightedIn,
  hint,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { hunkBar, stopTime } from "./keyboard";
import { countSent, requestOf } from "./messages";
import { button, group, line } from "./panel";
import { comment, expectBetween, expectUnder, openReview, pending } from "./review";

// Commits four files on `fix-login`, each in a commit of its own, the third after a change to the
// second.
function commitFour(repository: string): void {
  branchOff(repository);
  commitFile(repository, "one.txt", "one\n", "Add one");
  commitFile(repository, "two.txt", "two\n", "Add two");
  commitFile(repository, "two.txt", "two again\n", "Change two");
  commitFile(repository, "three.txt", "three\n", "Add three");
}

// The bar over the diffs of the range of so many commits, between the two revisions.
function rangeBar(
  page: Page,
  repository: string,
  { count, older, newer }: { count: number; older: string; newer: string },
): Locator {
  const [from, to] = [shortOf(repository, older), shortOf(repository, newer)];

  return page.getByRole("group", { name: `${count} commits, ${from} to ${to}`, exact: true });
}

// Merges the branch into the one checked out, with a commit of its own.
function mergeIn(repository: string, branch: string, subject: string): void {
  runGit(repository, ["merge", "--quiet", "--no-ff", "--message", subject, branch]);
}

test("shift-clicking a commit selects the commits from the one selected to it, and highlights them: the files they change between them show in one view, under a bar that names the commits, and shift-clicking another selects from the same commit again", async ({
  app,
  page,
  repository,
}) => {
  commitFour(repository);

  const [older, newer, start] = ["HEAD~2", "HEAD~1", "HEAD~3"].map((revision) =>
    shortOf(repository, revision),
  );

  const bar = rangeBar(page, repository, { count: 2, older: "HEAD~2", newer: "HEAD~1" });

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (4)", "Change two").click();
  await commitRow(page, "COMMITS (4)", "Add two").click({ modifiers: ["Shift"] });

  await expect(committedBars(page)).toHaveText([/^COMMITTEDtwo\.txt/u]);
  await expect(line(page, "two again")).toBeVisible();
  await expect(bar.getByRole("listitem")).toHaveText([`${newer} Change two`, `${older} Add two`]);
  await expect(fact(bar, "Against")).toContainText(`${start}, just before ${older}`);
  await expect(fact(bar, "Changed")).toContainText("1 file +1");

  await commitRow(page, "COMMITS (4)", "Add one").click({ modifiers: ["Shift"] });

  await expect
    .poll(highlightedIn(page, "COMMITS (4)"))
    .toStrictEqual(["Change two", "Add two", "Add one"]);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDone\.txt/u, /^COMMITTEDtwo\.txt/u]);

  await showTab(page, "Files");

  await expect(group(page, "FILES IN 3 COMMITS (2)")).toHaveText(["one.txt", "two.txt"]);
  expect(gitLines(repository, ["diff", "--name-only", "HEAD~3^", "HEAD~1"])).toStrictEqual([
    "one.txt",
    "two.txt",
  ]);
});

test("a range from a commit without a parent, in RECENT COMMITS, shows its files as new, against nothing", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  commitFile(repository, "a.txt", "a\n", "Start");

  const root = shortOf(repository);

  commitFile(repository, "b.txt", "b\n", "Add b");
  remoteBranch(repository, "origin/main");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "RECENT COMMITS", "Add b").click();
  await commitRow(page, "RECENT COMMITS", "Start").click({ modifiers: ["Shift"] });

  const name = `2 commits, ${root} to ${shortOf(repository)}`;
  const bar = page.getByRole("group", { name, exact: true });

  await expect(fact(bar, "Against")).toContainText(`Nothing, as ${root} is a root commit`);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDa\.txt/u, /^COMMITTEDb\.txt/u]);
});

test("shift-clicking a commit across a merge of the base, whose changes aren't the branch's, selects it alone, and across a merge of a side branch, the side branch's commits too", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "one.txt", "one\n", "Add one");
  commitOnBase(repository, "fix-login");
  mergeIn(repository, "main", "Merge main");
  commitFile(repository, "two.txt", "two\n", "Add two");
  runGit(repository, ["checkout", "--quiet", "-b", "side"]);
  commitFile(repository, "side.txt", "side\n", "Add side");
  runGit(repository, ["checkout", "--quiet", "fix-login"]);
  commitFile(repository, "three.txt", "three\n", "Add three");
  mergeIn(repository, "side", "Merge side");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (6)", "Merge side").click();
  await commitRow(page, "COMMITS (6)", "Add one").click({ modifiers: ["Shift"] });

  await expect.poll(highlightedIn(page, "COMMITS (6)")).toStrictEqual(["Add one"]);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDone\.txt/u]);

  await commitRow(page, "COMMITS (6)", "Merge side").click();
  await commitRow(page, "COMMITS (6)", "Add three").click({ modifiers: ["Shift"] });

  await expect(committedBars(page)).toHaveText([/^COMMITTEDside\.txt/u, /^COMMITTEDthree\.txt/u]);

  const highlighted = await highlightedIn(page, "COMMITS (6)")();

  expect(highlighted.toSorted()).toStrictEqual(["Add side", "Add three", "Merge side"]);
  expect(gitLines(repository, ["diff", "--name-only", "HEAD^^", "HEAD"])).toStrictEqual([
    "side.txt",
    "three.txt",
  ]);
});

test("a line of a range of commits that HEAD still has is commented on as HEAD's, whether or not HEAD is at the newest of them, and none that a later commit changed is", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\nDELTA\n", "Shout delta");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();
  await commitRow(page, "COMMITS (3)", "Add delta").click({ modifiers: ["Shift"] });
  await line(page, "delta").hover();

  await expect(button(page, "Add review comment")).toHaveCount(0);

  await comment(page, "BRAVO", "Why uppercase?");

  await expectUnder(page, "Why uppercase?", "BRAVO");
  await expect(pending(await openReview(page, 1), "Why uppercase?")).toContainText(
    /^On line 4 of a\.txt: “.+”\+4\s*BRAVO/u,
  );

  await page.keyboard.press("Escape");
  await commitRow(page, "COMMITS (3)", "Shout delta").click({ modifiers: ["Shift"] });

  await expect(line(page, "DELTA")).toBeVisible();
  await expectUnder(page, "Why uppercase?", "BRAVO");
});

test("a line removed by a range of commits from the branch's first is commented on as one the branch removed, and none by a range from a later one is", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "a.txt", "kept\nALPHA\nBRAVO\ncharlie\ndelta\n", "Shout alpha");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();
  await commitRow(page, "COMMITS (3)", "Add delta").click({ modifiers: ["Shift"] });

  await expect(
    rangeBar(page, repository, { count: 2, older: "HEAD~2", newer: "HEAD~1" }),
  ).toBeVisible();

  await comment(page, "bravo", "Why not this?");
  await expectBetween(page, "Why not this?", "bravo", "BRAVO");

  await commitRow(page, "COMMITS (3)", "Shout alpha").click();
  await commitRow(page, "COMMITS (3)", "Add delta").click({ modifiers: ["Shift"] });

  await expect(
    rangeBar(page, repository, { count: 2, older: "HEAD~1", newer: "HEAD" }),
  ).toBeVisible();

  await line(page, "ALPHA").hover();

  await expect(button(page, "Add review comment")).toBeVisible();

  await line(page, "alpha").hover();

  await expect(button(page, "Add review comment")).toHaveCount(0);
  await expect(pending(await openReview(page, 1), "Why not this?")).toContainText(
    /^On removed line 3 of a\.txt: “.+”−3\s*bravo\s*on origin\/main/u,
  );
});

test("no line of a range of commits new on the base is commented on", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitOnBase(repository, "fix-login", "base.txt", "landed\n");
  commitOnBase(repository, "fix-login", "more.txt", "more landed\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "NEW ON BASE").click();
  await commitRow(page, "NEW ON BASE (2)", "Add base.txt on main").click();
  await commitRow(page, "NEW ON BASE (2)", "Add more.txt on main").click({ modifiers: ["Shift"] });

  await expect(line(page, "more landed")).toBeVisible();

  await line(page, "landed").hover();

  await expect(button(page, "Add review comment")).toHaveCount(0);
});

test("a range of commits stays selected once Paseo reloads, and as a commit lands on top, and no longer once one it goes between is amended, when COMMITS's heading is", async ({
  app,
  page,
  repository,
}) => {
  commitFour(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (4)", "Add three").click();
  await commitRow(page, "COMMITS (4)", "Change two").click({ modifiers: ["Shift"] });

  await expect(committedBars(page)).toHaveText([/^COMMITTEDthree\.txt/u, /^COMMITTEDtwo\.txt/u]);

  await page.mouse.move(0, 0);
  await page.reload();

  await expect.poll(highlightedIn(page, "COMMITS (4)")).toStrictEqual(["Add three", "Change two"]);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDthree\.txt/u, /^COMMITTEDtwo\.txt/u]);

  commitFile(repository, "four.txt", "four\n", "Add four");

  await expect.poll(highlightedIn(page, "COMMITS (5)")).toStrictEqual(["Add three", "Change two"]);
  await expect(committedBars(page)).toHaveCount(2);

  runGit(repository, ["reset", "--quiet", "--hard", "HEAD~1"]);
  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Add three better"]);

  await expect.poll(highlightedIn(page, "COMMITS (4)")).toStrictEqual([]);
  await expect(committedBars(page)).toHaveCount(3);
});

test("with Shift, ↓ and ↑ in a commit's row select one more commit or one fewer, and move focus to it, → moves focus into the diff of all those selected, and Escape selects just the commit with focus, and then COMMITS's heading", async ({
  app,
  page,
  repository,
}) => {
  commitFour(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (4)", "Add three").click();
  await page.mouse.move(0, 0);
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");

  await expect(commitRow(page, "COMMITS (4)", "Add two")).toBeFocused();
  await expect
    .poll(highlightedIn(page, "COMMITS (4)"))
    .toStrictEqual(["Add three", "Change two", "Add two"]);

  await page.keyboard.press("Shift+ArrowUp");

  await expect(commitRow(page, "COMMITS (4)", "Change two")).toBeFocused();
  await expect(committedBars(page)).toHaveText([/^COMMITTEDthree\.txt/u, /^COMMITTEDtwo\.txt/u]);
  await expect(line(page, "two again")).toBeVisible();
  await expect(hint(page, "Esc", "One commit")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "three.txt")).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");

  await expect(commitRow(page, "COMMITS (4)", "Change two")).toBeFocused();

  await page.keyboard.press("Escape");

  await expect.poll(highlightedIn(page, "COMMITS (4)")).toStrictEqual(["Change two"]);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDtwo\.txt/u]);
  await expect(hint(page, "Esc", "All commits")).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(committedBars(page)).toHaveCount(3);
});

test("with Shift, ↓ held down moves focus on through the commits, stopping at a merge of the base, and reads only those it stops at, once it's let go", async ({
  app,
  page,
  repository,
}) => {
  commitFour(repository);
  commitOnBase(repository, "fix-login");
  mergeIn(repository, "main", "Merge main");
  commitFile(repository, "four.txt", "four\n", "Add four");
  commitFile(repository, "five.txt", "five\n", "Add five");
  commitFile(repository, "six.txt", "six\n", "Add six");

  const reads = countSent(page, requestOf("commits.range"));

  await page.clock.install();
  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (8)", "Add six").click();

  await expect(committedBars(page)).toHaveText([/^COMMITTEDsix\.txt/u]);

  await page.keyboard.down("Shift");
  await page.keyboard.down("ArrowDown");

  await expect(committedBars(page)).toHaveCount(2);

  await stopTime(page);
  await page.keyboard.down("ArrowDown");
  await page.keyboard.down("ArrowDown");

  await expect(commitRow(page, "COMMITS (8)", "Add four")).toBeFocused();
  expect(reads()).toBe(1);

  await page.keyboard.up("ArrowDown");
  await page.keyboard.up("Shift");
  await page.clock.resume();

  await expect(committedBars(page)).toHaveCount(3);
  await expect(commitRow(page, "COMMITS (8)", "Add four")).toBeFocused();
  expect(reads()).toBe(2);
});
