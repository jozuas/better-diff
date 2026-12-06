import type { Locator } from "@playwright/test";

import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitRow,
  emptyCommits,
  gitLines,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { box, button, group } from "./panel";

test.use({ locale: "en-GB", timezoneId: "UTC" });

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: {
    defaultView: {
      getComputedStyle: (element: Styled) => { fontSize: string; fontWeight: string };
    };
  };
}

// How large and heavy the element's text is, in pixels, as the page's computed styles give them
// after their number, and as CSS weighs it.
async function typeOf(locator: Locator): Promise<{ size: number; weight: number }> {
  const type = await locator.evaluate((element: Styled) => {
    const { fontSize, fontWeight } = element.ownerDocument.defaultView.getComputedStyle(element);

    return { size: Number(fontSize.slice(0, -"px".length)), weight: Number(fontWeight) };
  });

  return type;
}

// When a commit made in December 2026 on the day, at the time, in UTC, was made, in seconds since
// 1970.
function inDecember(day: number, hours: number, minutes: number): number {
  return Date.UTC(2026, 11, day, hours, minutes) / 1000;
}

test("COMMITS lists the commits HEAD has that the base hasn't, as git log base..HEAD lists them, the newest first, each as Sublime Merge's list of commits has one: its subject, with how many files it changes at the line's end where that's more than one, and under it, smaller, its author's name, with when it was written at the line's end, though a rebase committed them all just now", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  const rebased = inDecember(6, 11, 59);

  writeFile(repository, "a.txt", "shouted\n");
  commit(repository, "Shout the second line", {
    authored: Date.UTC(2025, 10, 28, 9, 5) / 1000,
    committed: rebased,
    author: "Ada Lovelace",
  });
  writeFile(repository, "lib/one.txt", "one\n");
  writeFile(repository, "lib/two.txt", "two\n");
  writeFile(repository, "lib/three.txt", "three\n");
  commit(repository, "Rename the library", {
    authored: inDecember(5, 20, 30),
    committed: rebased,
    author: "Grace Hopper",
  });
  writeFile(repository, "b.txt", "b\n");
  writeFile(repository, "c.txt", "c\n");
  commit(repository, "Add a new file", {
    authored: inDecember(6, 10, 57),
    committed: rebased,
    author: "Tess",
  });
  await page.clock.setFixedTime(inDecember(6, 12, 0) * 1000);

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(group(page, "COMMITS (3)")).toHaveText([
    "Add a new file2Tess10:57",
    "Rename the library3Grace HopperSat 20:30",
    "Shout the second lineAda Lovelace28 Nov 2025",
  ]);

  const renamed = commitRow(page, "COMMITS (3)", "Rename the library");
  const subject = await box(renamed.getByText("Rename the library", { exact: true }));
  const files = await box(renamed.getByText("3", { exact: true }));
  const author = await box(renamed.getByText("Grace Hopper", { exact: true }));
  const written = await box(renamed.getByText("Sat 20:30", { exact: true }));
  const whole = await box(renamed);

  expect(files.y).toBeLessThan(subject.y + subject.height);
  expect(whole.x + whole.width - (files.x + files.width)).toBeLessThan(16);
  expect(author.y).toBeGreaterThanOrEqual(subject.y + subject.height);
  expect(author.x).toBe(subject.x);
  expect(written.y).toBeGreaterThanOrEqual(subject.y + subject.height);
  expect(whole.x + whole.width - (written.x + written.width)).toBeLessThan(16);
  await expect(renamed).not.toContainText(shortOf(repository, "HEAD~1"));

  const subjectType = await typeOf(renamed.getByText("Rename the library", { exact: true }));

  const lineUnder = await Promise.all(
    ["Grace Hopper", "Sat 20:30"].map(async (text) => {
      const type = await typeOf(renamed.getByText(text, { exact: true }));

      return type;
    }),
  );

  expect(lineUnder.map(({ size }) => size < subjectType.size)).toStrictEqual([true, true]);
  expect(lineUnder.map(({ weight }) => weight < subjectType.weight)).toStrictEqual([true, true]);
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..HEAD"])).toStrictEqual([
    "Add a new file",
    "Rename the library",
    "Shout the second line",
  ]);
  expect(
    ["HEAD", "HEAD~1", "HEAD~2"].map(
      (revision) => gitLines(repository, ["diff", "--name-only", `${revision}~1`, revision]).length,
    ),
  ).toStrictEqual([2, 3, 1]);
  expect(gitLines(repository, ["log", "--format=%at %ct", "origin/main..HEAD"])).toStrictEqual(
    [inDecember(6, 10, 57), inDecember(5, 20, 30), Date.UTC(2025, 10, 28, 9, 5) / 1000].map(
      (authored) => `${authored} ${rebased}`,
    ),
  );
});

test("where HEAD has no commits the base hasn't, as in the main checkout with nothing unpushed, COMMITS is RECENT COMMITS: HEAD's newest 10, and then Show more commits, which lists more", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  commitFile(repository, "a.txt", "a\n", "Start");
  emptyCommits(repository, "Work", 11);
  remoteBranch(repository, "origin/main");

  await app.openPanel();

  const newest = Array.from(
    { length: 10 },
    (_, index) => new RegExp(`^Work ${11 - index}Test`, "u"),
  );

  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);

  await showTab(page, "Commits");

  await expect(group(page, "RECENT COMMITS")).toHaveText([...newest, "Show more commits"]);

  await button(page, "Show more commits").click();

  await expect(group(page, "RECENT COMMITS")).toHaveText([
    ...newest,
    /^Work 1Test/u,
    /^StartTest/u,
  ]);
  expect(runGit(repository, ["rev-list", "--count", "HEAD"])).toBe("12\n");
});

test("COMMITS lists the newest 100, and then Show more commits, which lists 100 more", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 105);

  await app.openPanel();
  await showTab(page, "Commits");

  const commits = group(page, "COMMITS (105)");

  await expect(commits).toHaveCount(101);
  await expect(commits.first()).toHaveText(/^Step 105Test/u);
  await expect(commits.nth(99)).toHaveText(/^Step 6Test/u);
  await expect(commits.last()).toHaveText("Show more commits");

  await button(page, "Show more commits").click();

  await expect(commits).toHaveCount(105);
  await expect(commits.last()).toHaveText(/^Step 1Test/u);
  await expect(button(page, "Show more commits")).toHaveCount(0);
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("105\n");
});

test("NEW ON BASE lists the commits the base has that HEAD hasn't, as git log HEAD..base lists them, and starts collapsed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnBase(repository, "fix-login", "base.txt");
  commitOnBase(repository, "fix-login", "other.txt");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(heading(page, "NEW ON BASE (2)")).toBeVisible();
  await expect(page.getByRole("button", { name: "NEW ON BASE", expanded: false })).toBeVisible();
  await expect(group(page, "NEW ON BASE (2)")).toHaveCount(0);

  await button(page, "NEW ON BASE").click();

  await expect(group(page, "NEW ON BASE (2)")).toHaveText([
    /^Add other\.txt on main/u,
    /^Add base\.txt on main/u,
  ]);
  expect(gitLines(repository, ["log", "--format=%s", "HEAD..origin/main"])).toStrictEqual([
    "Add other.txt on main",
    "Add base.txt on main",
  ]);
});
