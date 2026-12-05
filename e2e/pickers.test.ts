import { basename } from "node:path";

import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitOnto,
  comparisonBar,
  hoursAgo,
  keepPaseoBase,
  picker,
  pickerField,
  pickerRow,
  saying,
  shortOf,
  showTab,
  sidebarTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { button, group } from "./panel";
import { refuseResolving } from "./refusing";

// Branches off `main` onto `fix-login`, commits a change to `a.txt` there an hour ago, and has the
// branch `feature`, off `origin/main`, at a commit of its own five hours ago, and `origin/HEAD` name
// `origin/main`.
function withFeature(repository: string): void {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login", { committed: hoursAgo(1) });
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work", hoursAgo(5));
  runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
}

test("the base's name opens its picker, with focus in its field: Default, with the default base, then the branches, local and remote, the most recently committed to first, but for the head and a remote's HEAD", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();

  const rows = picker(page, "base").getByRole("button");

  await expect(pickerField(page, "base")).toBeFocused();
  await expect(rows).toHaveText([
    /^Default: origin\/main/u,
    /^feature/u,
    /^main/u,
    /^origin\/main/u,
  ]);
  await expect(rows.nth(1)).toContainText("↑1 ↓1");
  await expect(rows.nth(1)).toContainText("Feature work · 5h ago");
  await expect(rows.nth(2)).toContainText("↑0 ↓1");
  expect(runGit(repository, ["rev-list", "--count", "--left-right", "feature...HEAD"])).toBe(
    "1\t1\n",
  );

  await page.keyboard.press("Escape");

  await expect(picker(page, "base")).toHaveCount(0);
});

test("the head's picker has the worktree for its Default, leaves out no branch, and names the worktree a local branch is checked out in", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();

  const rows = picker(page, "head").getByRole("button");

  await expect(rows).toHaveText([
    /^Default: fix-login/u,
    /^fix-login/u,
    /^feature/u,
    /^main/u,
    /^origin\/main/u,
  ]);
  await expect(rows.nth(1)).toContainText("↑1 ↓0");
  await expect(rows.nth(1)).toContainText(`Fix the login · 1h ago · ${basename(repository)}`);
});

test("typing in a picker lists only the branches with what's typed in them, whatever its case, and picking one compares with it, until Default forgets it", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();
  await pickerField(page, "base").fill("FEAT");

  await expect(picker(page, "base").getByRole("button")).toHaveText([/^feature/u]);

  await page.keyboard.press("Enter");

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await expect(heading(page, "NEW ON BASE (1)")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  await showTab(page, "Commits");
  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "Default: origin/main").click();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  await expect(headingOf(page, "NEW ON BASE")).toHaveCount(0);
});

test("a picker shows at most 100 branches, and then how many more there are", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const names = Array.from(
    { length: 105 },
    (_, index) => `topic-${String(index).padStart(3, "0")}`,
  );

  runGit(
    repository,
    ["update-ref", "--stdin"],
    names.map((name) => `create refs/heads/${name} HEAD\n`).join(""),
  );

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();

  await expect(picker(page, "base").getByRole("button")).toHaveCount(101);
  await expect(picker(page, "base").getByText("7 more", { exact: true })).toBeVisible();

  await pickerField(page, "base").fill("topic-10");

  await expect(picker(page, "base").getByRole("button")).toHaveCount(5);
  await expect(picker(page, "base").getByText(/more$/u)).toHaveCount(0);
});

test("a head other than the worktree has no uncommitted changes, so Commits has no row of them, and lists the head's commits, picking it while the uncommitted changes are selected selects COMMITS's heading in their place, and picking the branch checked out picks the worktree", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);
  writeFile(repository, "a.txt", "changed again\n");

  await app.openPanel();

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["a.txt"]);

  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "feature").click();

  await expect(comparisonBar(page, "origin/main...feature")).toBeVisible();
  await expect(group(page, "COMMITS (1)")).toHaveText([/^Feature work/u]);
  await expect(uncommittedRow(page)).toHaveCount(0);

  await showTab(page, "Files");

  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeVisible();
  await expect(headingOf(page, "MODIFIED FILES")).toHaveCount(0);
  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();
  await expect(saying(page, "No changes")).toBeVisible();

  await showTab(page, "Commits");

  await button(page, "Head: feature").click();
  await pickerRow(page, "head", "fix-login").click();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  await expect(uncommittedRow(page)).toBeVisible();

  await showTab(page, "Files");

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits, uncommitted changes");
  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);
  expect(runGit(repository, ["status", "--porcelain"])).toBe(" M a.txt\n");
});

test("what's typed in a picker that names a commit, as HEAD~1 does, is offered under the branches with its subject, and the bar names it by its short hash", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "one\n", "First change");
  commitFile(repository, "b.txt", "two\n", "Second change");

  const short = shortOf(repository, "HEAD~1");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerField(page, "head").fill("HEAD~1");

  const offered = pickerRow(page, "head", `Commit ${short}`);

  await expect(offered).toContainText("First change");

  await offered.click();

  await expect(comparisonBar(page, `origin/main...${short}`)).toBeVisible();
  await expect(group(page, "COMMITS (1)")).toHaveText([/^First change/u]);

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);
});

test("what's typed in a picker again once it names another commit, as HEAD~1 once HEAD moves, offers no commit until what it names now is read", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "one\n", "First change");
  commitFile(repository, "b.txt", "two\n", "Second change");

  const before = shortOf(repository, "HEAD~1");
  const resolving = await refuseResolving(page);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerField(page, "head").fill("HEAD~1");

  await expect(pickerRow(page, "head", `Commit ${before}`)).toContainText("First change");

  await pickerField(page, "head").fill("");
  commitFile(repository, "c.txt", "three\n", "Third change");
  await resolving.refuse();
  await pickerField(page, "head").fill("HEAD~1");

  await expect.poll(resolving.refused).toBeGreaterThanOrEqual(1);
  await expect(pickerRow(page, "head", `Commit ${before}`)).toHaveCount(0);

  await resolving.allow();

  await expect(pickerRow(page, "head", `Commit ${shortOf(repository, "HEAD~1")}`)).toContainText(
    "Second change",
    { timeout: 20_000 },
  );
});

test("the button between the two names swaps them, so the base's changes since the head left it show as the comparison's own, and swapping back picks the worktree again, with COMMITS's heading selected", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnBase(repository, "fix-login", "base.txt");
  writeFile(repository, "a.txt", "changed again\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["base.txt"]);
  await expect(heading(page, "MODIFIED FILES (1)")).toHaveCount(0);

  await showTab(page, "Commits");
  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  await showTab(page, "Commits");
  await uncommittedRow(page).click();
  await showTab(page, "Files");

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["a.txt"]);
  expect(runGit(repository, ["status", "--porcelain"])).toBe(" M a.txt\n");
});

test("while HEAD is detached, swapping the two compares HEAD's commit with the base, and swapping them back picks the worktree again, with its uncommitted changes", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  runGit(repository, ["checkout", "--quiet", "--detach"]);
  writeFile(repository, "a.txt", "changed again\n");

  const short = shortOf(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, `${short}...origin/main`)).toBeVisible();
  await expect(uncommittedRow(page)).toHaveCount(0);

  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, `origin/main...${short}`)).toBeVisible();

  await uncommittedRow(page).click();
  await showTab(page, "Files");

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["a.txt"]);
  expect(runGit(repository, ["status", "--porcelain"])).toBe(" M a.txt\n");
});

test("swapped, the head is the default base, whichever it is then, and swapped back, the base is the default one again, as before", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnto(repository, "refs/remotes/origin/develop", "origin/main", "Develop work");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();

  keepPaseoBase(repository, "refs/remotes/origin/develop");
  await app.focus();

  await expect(comparisonBar(page, "fix-login...origin/develop")).toBeVisible();

  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, "origin/develop...fix-login")).toBeVisible();

  keepPaseoBase(repository, "refs/remotes/origin/main");
  await app.focus();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
});

test("a base the repository no longer has is forgotten: the base is then the default one", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();
  await pickerRow(page, "base", "feature").click();

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  runGit(repository, ["branch", "--quiet", "--delete", "--force", "feature"]);
  await app.focus();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
});
