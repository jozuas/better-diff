import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import type { Agents } from "./agents";
import { branchOff, commitFile } from "./commits";
import { expect } from "./fixtures";
import { openFile } from "./panel";
import { comment, openReview, review, sendTo } from "./review";

// Starts `fix-login` with a commit that changes `a.txt`, and leaves a change to its last line, and
// `new.txt`, uncommitted.
export function startWork(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nbravo\ncharlie\n");
  branchOff(repository);
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\n", "Shout bravo");
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\nCHARLIE\n");
  writeFile(repository, "new.txt", "new\n");
}

// Sends the review of the worktree, with one comment, to an agent it starts.
export async function sendReview(page: Page, agents: Agents, title = "Reviewer"): Promise<void> {
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "CHARLIE", "Why uppercase?");
  await agents.start(title);
  await sendTo(page, await openReview(page, 1), title);
  await expect(page.getByText(`Feedback sent to ${title}.`, { exact: true })).toBeVisible();
  await expect(review(page)).toBeHidden();
}

// Does what an agent does with a review: commits what was uncommitted with a change to it, then
// changes it again, and adds a file, uncommitted.
export function answer(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\nCharlie\n");
  commitFile(repository, "new.txt", "new\nnewer\n", "Answer the review");
  writeFile(repository, "a.txt", "kept\nALPHA\nBRAVO\nCharlie\n");
  writeFile(repository, "later.txt", "later\n");
}

// The bars of the files whose diffs show, each by its status and its path.
export function changedBars(page: Page): Locator {
  return page.getByRole("group", { name: /^CHANGED /u });
}
