import { branchAt, commit, remoteBranch, startOn } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitRow,
  comparisonBar,
  keepPaseoBase,
  saying,
  shortOf,
  showTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { box, button, group } from "./panel";

// Has the remote branches with the names, each at HEAD.
function remoteBranches(repository: string, names: readonly string[]): void {
  for (const name of names) {
    remoteBranch(repository, name);
  }
}

test("a bar in Commits, under the sidebar's tabs and above Commits's rows, names the base and then the head, as git writes a range, the head by the branch checked out, and Files has none", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  await app.openPanel();

  const bar = comparisonBar(page, "origin/main...fix-login");

  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeVisible();
  await expect(bar).toHaveCount(0);

  await showTab(page, "Commits");

  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button")).toHaveText(["‎origin/main", "", "‎fix-login"]);

  const row = await box(uncommittedRow(page, true));
  const shown = await box(bar);
  const tabs = await box(page.getByRole("tablist", { name: "Sidebar", exact: true }));

  expect(tabs.y + tabs.height).toBeLessThanOrEqual(shown.y);
  expect(shown.y + shown.height).toBeLessThanOrEqual(row.y);
  expect(runGit(repository, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("fix-login\n");
});

test("while HEAD is detached, the bar names the head by HEAD's short hash", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  runGit(repository, ["checkout", "--quiet", "--detach"]);

  await app.openPanel();

  const short = shortOf(repository);

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  await showTab(page, "Commits");

  await expect(comparisonBar(page, `origin/main...${short}`)).toBeVisible();
  await expect(button(page, `Head: ${short}`)).toBeVisible();
});

test('without a base, the base\'s name reads "No base", with nothing to swap with, NEW ON BASE isn\'t listed, and COMMITTED FILES is only while its view is open, from RECENT COMMITS\'s heading, where it shows "No base branch"', async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "work");
  commitFile(repository, "a.txt", "a\n");

  await app.openPanel();

  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeVisible();
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);

  await showTab(page, "Commits");

  await expect(comparisonBar(page, "No base...work")).toBeVisible();
  await expect(button(page, "Base: No base")).toBeVisible();
  await expect(button(page, "Swap base and head")).toHaveCount(0);

  await expect(group(page, "RECENT COMMITS")).toHaveText([/^Change a\.txt/u]);
  await expect(headingOf(page, "NEW ON BASE")).toHaveCount(0);

  await page.getByRole("heading", { name: "RECENT COMMITS", exact: true }).click();

  await expect(saying(page, "No base branch")).toBeVisible();

  await showTab(page, "Files");

  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();
});

test("while HEAD has no commit, as in a new repository, the bar names the branch alone, and the sidebar has only the worktree's groups", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "work");
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();

  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["a.txt"]);
  await expect(comparisonBar(page, "work")).toHaveText("work");
  await expect(comparisonBar(page, "work").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /COMMIT|NEW ON BASE/u })).toHaveCount(0);
});

test("while HEAD has no commit, as on an orphan branch, the bar names the branch alone, though the repository has a base", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["checkout", "--quiet", "--orphan", "fresh"]);

  await app.openPanel();

  await expect(group(page, "STAGED FILES (1)")).toHaveText(["a.txt"]);
  await expect(comparisonBar(page, "fresh")).toHaveText("fresh");
  await expect(comparisonBar(page, "fresh").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /COMMIT|NEW ON BASE/u })).toHaveCount(0);
});

test("where the two have no common history, the bar says \"No common history\" after their names, COMMITTED FILES lists none and its view says so, as NEW ON BASE's does, and the commits' groups list their commits all the same", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["checkout", "--quiet", "--orphan", "unrelated"]);
  commit(repository, "Start again");
  commitFile(repository, "b.txt", "b\n", "Add b");

  await app.openPanel();

  const bar = comparisonBar(page, "origin/main...unrelated");

  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();
  await expect(saying(page, "No common history")).toHaveCount(1);

  await showTab(page, "Commits");

  await expect(bar).toHaveText("‎origin/main‎unrelatedNo common history");

  await expect(group(page, "COMMITS (2)")).toHaveText([/^Add b/u, /^Start again/u]);
  await expect(saying(page, "No common history")).toHaveCount(2);

  await heading(page, "COMMITS (2)").click();

  await expect(saying(page, "No common history")).toHaveCount(2);

  await showTab(page, "Files");

  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();

  await showTab(page, "Commits");
  await heading(page, "NEW ON BASE (1)").click();

  await expect(saying(page, "No common history")).toHaveCount(2);

  await showTab(page, "Files");

  await expect(heading(page, "FILES NEW ON BASE (0)")).toBeVisible();

  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Add b").click();
  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository)} (1)`)).toHaveText(["b.txt"]);
  expect(() => runGit(repository, ["merge-base", "origin/main", "HEAD"])).toThrow();
});

test("until a base is picked, it's the base Paseo keeps for the worktree, before the remote's default branch", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  remoteBranches(repository, ["origin/develop", "origin/trunk"]);
  runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);
  keepPaseoBase(repository, "refs/remotes/origin/develop");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/develop...fix-login")).toBeVisible();
});

test("until a base is picked, it's the base Paseo kept as it made the worktree", async ({
  page,
  paseoWorktree,
  repository,
}) => {
  branchOff(repository);
  remoteBranches(repository, ["origin/develop", "origin/trunk"]);
  runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);

  const app = await paseoWorktree({ base: "origin/develop", branch: "fix-signup" });

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/develop...fix-signup")).toBeVisible();
});

test("a worktree Paseo keeps no base for compares with the remote's default branch, the one origin/HEAD names, before origin/main", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  remoteBranches(repository, ["origin/trunk", "origin/master"]);
  runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/trunk...fix-login")).toBeVisible();
});

test("without either, the default base is origin/main, then origin/master, then the local main, then master, worked out again as they change", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  remoteBranches(repository, ["origin/master"]);
  runGit(repository, ["branch", "master"]);

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  runGit(repository, ["update-ref", "-d", "refs/remotes/origin/main"]);

  await expect(comparisonBar(page, "origin/master...fix-login")).toBeVisible();

  runGit(repository, ["update-ref", "-d", "refs/remotes/origin/master"]);

  await expect(comparisonBar(page, "main...fix-login")).toBeVisible();

  runGit(repository, ["branch", "--quiet", "-D", "main"]);

  await expect(comparisonBar(page, "master...fix-login")).toBeVisible();

  runGit(repository, ["branch", "--quiet", "-D", "master"]);

  await expect(comparisonBar(page, "No base...fix-login")).toBeVisible();
});

test("the default base is never the branch checked out: the main checkout, on main, compares with origin/main, and without it, with master rather than itself", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["branch", "master"]);
  branchAt(repository, "main");
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/main...main")).toBeVisible();

  runGit(repository, ["update-ref", "-d", "refs/remotes/origin/main"]);

  await expect(comparisonBar(page, "master...main")).toBeVisible();
});

test("a name too long for its half of the bar is cut short at its start, and shows whole under the bar, no wider than it, once the pointer rests on it, with the key that opens its picker", async ({
  app,
  page,
  repository,
}) => {
  const long = `agents/${"a-very-long-branch-name-".repeat(4)}fix-login`;

  branchOff(repository);
  branchAt(repository, long);

  await app.openPanel();
  await showTab(page, "Commits");

  const head = button(page, `Head: ${long}`);
  const bar = await box(comparisonBar(page, `origin/main...${long}`));
  const shown = await box(head);

  expect(shown.x + shown.width).toBeLessThanOrEqual(bar.x + bar.width);
  await expect(head.getByText(long)).toHaveCSS("direction", "rtl");
  await expect(head.getByText(long)).toHaveCSS("text-overflow", "ellipsis");
  await expect(page.getByRole("tooltip")).toHaveCount(0);

  await head.hover();

  const tip = page.getByRole("tooltip");

  await expect(tip).toHaveText(`${long} H`);
  // None of it cut off by what it's in.
  await expect(tip).toBeInViewport({ ratio: 1 });

  const whole = await box(tip);

  expect(whole.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(whole.width).toBeLessThanOrEqual(bar.width);
});
