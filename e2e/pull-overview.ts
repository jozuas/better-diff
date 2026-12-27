import type { Locator, Page } from "@playwright/test";

import { branchOff, commitFile } from "./commits";
import { expect } from "./fixtures";
import type { App } from "./fixtures";
import type { OpenPull, PullOnGitHub } from "./github";

// Paragraphs of a line each, as "<name> 1", as many as are asked for.
export function paragraphs(name: string, count: number): string {
  return Array.from({ length: count }, (_, index) => `${name} ${index + 1}`).join("\n\n");
}

// Has `fix-login`, checked out in the repository off its `main`, change `a.txt` and add `b.txt`, in
// two commits, with a pull request on the tests' GitHub, Ada's unless another author's given.
export async function openPullOf(
  repository: string,
  open: OpenPull,
  opening: Parameters<OpenPull>[0] = {},
): Promise<PullOnGitHub> {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n", "Change a");
  commitFile(repository, "b.txt", "added b\n", "Add b");

  const pull = await open(opening);

  return pull;
}

// The pull request's bar, over the diffs of all its files, or of one of them.
export function pullBar(page: Page): Locator {
  return page.getByRole("group", { name: "Overview of pull request #12", exact: true });
}

// What the reviewer says of the pull request as a whole.
export function reviewBy(page: Page, author: string): Locator {
  return page.getByRole("group", { name: `Review by ${author}`, exact: true });
}

// Opens the panel on the branch, which opens the pull request's overview, as it's someone else's.
export async function openOverview(page: Page, app: App, pull: PullOnGitHub): Promise<void> {
  await app.openPanel(pull.found);
  await expect(pullBar(page).getByRole("group", { name: "Author", exact: true })).toBeVisible();
}
