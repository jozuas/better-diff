import { execFileSync } from "node:child_process";
import { join } from "node:path";

import type { Locator, Page } from "@playwright/test";

import { branchAt, commit, remoteBranch, startOn } from "../test/commits";
import { runGit, worktreeFile, writeFile } from "../test/repository";
import { expect } from "./fixtures";
import { button, group } from "./panel";

// What git prints, a line each.
export function gitLines(repository: string, args: readonly string[]): string[] {
  return runGit(repository, args)
    .split("\n")
    .filter((printed) => printed !== "");
}

// The commit's hash as git abbreviates it.
export function shortOf(repository: string, revision = "HEAD"): string {
  return runGit(repository, ["rev-parse", "--short", revision]).trim();
}

// When a commit written or committed so many hours ago was, in seconds since 1970, a minute earlier,
// so that it's still as many hours ago once the page shows it.
export function hoursAgo(hours: number): number {
  return Math.floor(Date.now() / 1000) - hours * 3600 - 60;
}

// Writes the file, and commits it with the subject. Gives the commit's hash.
export function commitFile(
  repository: string,
  path: string,
  content: string,
  subject = `Change ${path}`,
): string {
  writeFile(repository, path, content);

  return commit(repository, subject);
}

// Starts the repository on `main` with what its worktree has committed, and `a.txt` unless it has
// one, has `origin/main` there, as a fetch leaves it, and checks out a new branch, `fix-login`.
export function branchOff(repository: string): void {
  startOn(repository, "main");
  commitFile(repository, "a.txt", worktreeFile(repository, "a.txt")?.toString() ?? "a\n", "Start");
  remoteBranch(repository, "origin/main");
  branchAt(repository, "fix-login");
}

// Has the repository's `origin` be an empty one on disk, which it can push to and fetch from. Gives
// its path.
export function addOrigin(repository: string): string {
  const remote = join(repository, ".git", "origin.git");

  runGit(repository, ["init", "--quiet", "--bare", remote]);
  runGit(repository, ["remote", "add", "origin", remote]);

  return remote;
}

// Starts `fix-login` from a `main` with `a.txt` as four lines, and commits two changes to it there:
// one that changes its third line, and one that adds a line at its end.
export function commitTwice(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nbravo\ncharlie\n");
  branchOff(repository);
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\n", "Shout bravo");
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\n", "Add delta");
}

// Commits a change to another file on `main`, its path as its line unless it's given other content,
// has `origin/main` follow it, and checks the branch out again, so that the base has a commit the
// branch hasn't.
export function commitOnBase(
  repository: string,
  branch: string,
  path = "base.txt",
  content = `${path}\n`,
): void {
  runGit(repository, ["checkout", "--quiet", "main"]);
  commitFile(repository, path, content, `Add ${path} on main`);
  remoteBranch(repository, "origin/main");
  runGit(repository, ["checkout", "--quiet", branch]);
}

// Commits on the branch checked out, with nothing changed in them, with the subjects "<name> 1" to
// "<name> <count>", the last the newest.
export function emptyCommits(repository: string, name: string, count: number): void {
  const branch = runGit(repository, ["symbolic-ref", "HEAD"]).trim();
  const person = "Test <test@example.com> 946684800 +0000";

  const commits = Array.from({ length: count }, (_, index) => {
    const subject = `${name} ${index + 1}`;

    return [
      `commit ${branch}`,
      `author ${person}`,
      `committer ${person}`,
      `data ${Buffer.byteLength(subject)}`,
      subject,
      ...(index === 0 ? [`from ${branch}^0`] : []),
      "",
    ].join("\n");
  });

  runGit(repository, ["fast-import", "--quiet"], commits.join(""));
}

// Keeps the branch as the worktree's base, as Paseo does for a worktree it made.
export function keepPaseoBase(repository: string, baseRef: string): void {
  const gitDirectory = runGit(repository, ["rev-parse", "--absolute-git-dir"]).trim();

  writeFile(
    gitDirectory,
    join("paseo", "worktree.json"),
    JSON.stringify({ version: 2, baseRef, baseRefName: baseRef.replace(/^.*\//u, "") }),
  );
}

// The bar that names what's compared, by the two it names, as "origin/main...fix-login".
export function comparisonBar(page: Page, name: string): Locator {
  return page.getByRole("group", { name, exact: true });
}

const pickers = { base: "Compare with base", head: "Compare head" };

// The picker of the base or the head.
export function picker(page: Page, picking: keyof typeof pickers): Locator {
  return page.getByRole("dialog", { name: pickers[picking], exact: true });
}

// The field of the picker of the base or the head.
export function pickerField(page: Page, picking: keyof typeof pickers): Locator {
  return page.getByRole("textbox", { name: pickers[picking], exact: true });
}

// One of the sidebar's tabs, Files or Commits, with a dot after its name or without.
export function sidebarTab(page: Page, name: "Files" | "Commits"): Locator {
  return page.getByRole("tab", { name: new RegExp(`^${name}(?:, uncommitted changes)?$`, "u") });
}

// Shows the sidebar's tab, Files or Commits.
export async function showTab(page: Page, name: "Files" | "Commits"): Promise<void> {
  await sidebarTab(page, name).click();
}

// The row of the uncommitted changes, at the top of Commits, by what it says: that there are some,
// or none.
export function uncommittedRow(page: Page, none = false): Locator {
  return page.getByRole("button", {
    name: none ? "No uncommitted changes" : "Uncommitted changes",
    exact: true,
  });
}

// The row of the changes since the last review, under it, by what it says: that there are some, or
// none.
export function sinceReviewRow(page: Page, none = false): Locator {
  return page.getByRole("button", {
    name: none ? "No changes since last review" : "Changes since last review",
    exact: true,
  });
}

// A row of a commits' group, by the group's heading and the commit's subject.
export function commitRow(page: Page, heading: string, subject: string): Locator {
  return group(page, heading).getByRole("button", { name: new RegExp(` ${subject}$`, "u") });
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  getAttribute: (name: string) => string | null;
  ownerDocument: {
    defaultView: { getComputedStyle: (element: Styled) => { backgroundColor: string } };
  };
}

// The subjects of the commits whose rows in the group with the heading are highlighted, as what's
// selected is, in the order they're listed, while neither the pointer nor focus is on another row.
export function highlightedIn(page: Page, heading: string): () => Promise<string[]> {
  return async () => {
    const labels = await group(page, heading)
      .getByRole("button")
      .evaluateAll((rows: Styled[]) =>
        rows.flatMap((row) => {
          const { backgroundColor } = row.ownerDocument.defaultView.getComputedStyle(row);

          return backgroundColor === "rgba(0, 0, 0, 0)"
            ? []
            : [row.getAttribute("aria-label") ?? ""];
        }),
      );

    return labels.map((label) => label.slice(label.indexOf(" ") + 1));
  };
}

// The bar of the commit selected, above its files' diffs.
export function commitBar(page: Page, short: string): Locator {
  return page.getByRole("group", { name: `Commit ${short}`, exact: true });
}

// The row of a commit's bar that says the fact with the label, as Authored or Hash.
export function fact(bar: Locator, label: string): Locator {
  return bar.getByRole("group", { name: label, exact: true });
}

// What says, above the committed files' diffs, which commits they're the files of, while no commit
// is selected.
export function rangeBar(page: Page): Locator {
  return page.getByRole("group", { name: "Commits shown", exact: true });
}

// What says, above the diffs of the files changed since the last review, when it was sent.
export function sinceReviewBar(page: Page): Locator {
  return page.getByRole("group", { name: "Changes shown", exact: true });
}

// The bars of the committed files whose diffs show, each by its status and its path.
export function committedBars(page: Page): Locator {
  return page.getByRole("group", { name: /^COMMITTED /u });
}

// What the diff view says in place of diffs.
export function saying(page: Page, text: string): Locator {
  return page.getByText(text, { exact: true });
}

// Has the ref at a new commit after the revision, with the subject and nothing changed, made
// without checking anything out, as a fetch or another worktree leaves a branch. Gives its hash.
export function commitOnto(
  repository: string,
  ref: string,
  revision: string,
  subject: string,
  committed = 946_684_800,
): string {
  const hash = execFileSync(
    "git",
    ["commit-tree", `${revision}^{tree}`, "-p", revision, "-m", subject],
    {
      cwd: repository,
      encoding: "utf8",
      env: { ...process.env, GIT_COMMITTER_DATE: `@${committed} +0000` },
    },
  ).trim();

  runGit(repository, ["update-ref", ref, hash]);

  return hash;
}

// The strip of keys along the bottom of the panel.
export function strip(page: Page): Locator {
  return page.getByRole("note", { name: "Keys", exact: true });
}

// A hint in the strip, by its keys, as a Mac writes them or as other computers do, and what they do.
export function hint(page: Page, keys: string, does: string): Locator {
  return strip(page).getByText(new RegExp(`^(?:${keys}) ${does}$`, "u"));
}

// A row of the picker of the base or the head, by what it's called.
export function pickerRow(page: Page, picking: keyof typeof pickers, name: string): Locator {
  return picker(page, picking).getByRole("button", { name, exact: true });
}

// Opens the base's picker from its name in the bar, types the branch's name, which moves to the
// first row that has it, and presses the keys that close the picker.
export async function pressOn(
  page: Page,
  base: string,
  branch: string,
  keys: string,
): Promise<void> {
  await button(page, `Base: ${base}`).click();
  await pickerField(page, "base").fill(branch);
  await expect(pickerRow(page, "base", branch)).toBeVisible();
  await page.keyboard.press(keys);
  await expect(picker(page, "base")).toHaveCount(0);
}
