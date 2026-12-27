import type { Locator, Page } from "@playwright/test";
import { z } from "zod";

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

// Has the browser's copy of the workspace, which Paseo shows until the daemon tells it of the
// workspace as it is, be from before a review was sent of it, with how far the daemon had told it of
// its workspaces forgotten too, as they are once Paseo reloads before it next saves both, a second
// later. Gives whether the copy had one sent. A string, since the tests typecheck without the DOM
// library.
export async function forgetSentReview(page: Page): Promise<boolean> {
  const forgotten = await page.evaluate(`new Promise((resolve, reject) => {
    const opening = indexedDB.open("paseo-replica-row-store");

    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const writing = opening.result.transaction("rows", "readwrite");
      const rows = writing.objectStore("rows");
      const reading = rows.getAll();
      let sent = false;

      reading.onsuccess = () => {
        for (const row of reading.result) {
          const copy = JSON.parse(row.payload);

          if (copy.metadata?.["better-diff.review"]?.review.reviewedOn !== undefined) {
            delete copy.metadata["better-diff.review"];
            sent = true;
          }

          if (row.kind === "checkpoint") {
            delete copy.cursors.workspaces;
          }

          rows.put({ ...row, payload: JSON.stringify(copy) });
        }
      };
      writing.onerror = () => reject(writing.error);
      writing.oncomplete = () => {
        opening.result.close();
        resolve(sent);
      };
    };
  })`);

  return z.boolean().parse(forgotten);
}
