import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { changeA, comment, review } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  pendingReply,
  pullIn,
  pullRequest,
  reply,
  threadBy,
  threadOf,
} from "./threads";

// Expects the review to say that where the threads would be, once Paseo reloads.
async function expectSaid(page: Page, says: string): Promise<void> {
  await page.reload();
  await button(page, "Review").click();
  await expect(pullIn(review(page))).toHaveText(`Pull request #12${says}`);
}

test("where GitHub can't be asked, as gh isn't installed or signed in, or can't be reached, the review says so where the threads would be, and what to do about it, and lines are commented on as without a pull request", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, []);

  github.failure = { kind: "missing" };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expectSaid(page, "Install GitHub's CLI, `gh`, to review pull request #12");

  github.failure = { kind: "signedOut" };
  await expectSaid(
    page,
    "Sign in with `gh auth login --hostname github.com` to review pull request #12",
  );

  github.failure = { kind: "unanswered", reason: "Could not resolve host" };
  await expectSaid(page, "Couldn't read pull request #12: Could not resolve host");

  await page.keyboard.press("Escape");
  await comment(page, "BRAVO", "Why uppercase?");

  await expect(button(page, "Review (1)")).toBeVisible();
});

test("threads read before still show once GitHub can't be reached, and the review says they may be out of date, and why, until it can", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  const offline = { kind: "unanswered", reason: "Could not resolve host" } as const;

  const notice = "These may be out of date. Couldn't read pull request #12: Could not resolve host";

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();

  github.failure = offline;
  github.refusal = offline;
  // GitHub's read again once it's asked to resolve a thread, whatever it answers.
  await buttonIn(threadOf(page, "grace"), "Resolve thread").click();

  await expect(
    page.getByText("The thread wasn't resolved: Could not resolve host", { exact: true }),
  ).toBeVisible();

  await button(page, "Review").click();

  const listed = pullIn(review(page));

  await expect(listed.getByText(notice, { exact: true })).toBeVisible();
  await expect(threadOf(listed, "grace")).toBeVisible();

  github.failure = undefined;
  github.refusal = undefined;
  await buttonIn(threadOf(listed, "grace"), "Resolve thread").click();

  await expect(buttonIn(listed, "1 resolved")).toBeVisible();
  await expect(listed.getByText(notice, { exact: true })).toHaveCount(0);
});

test("nothing of the pull request shows once Paseo no longer gives it, as once gh is signed out, and what's pending shows again with it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");
  await expect(button(page, "Review (1)")).toBeVisible();

  github.give(null);

  await expect(threadOf(page, "grace")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: /^Review(?: \(|$)/u })).toHaveCount(0);

  github.give(pullRequest);

  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeVisible({
    timeout: 15_000,
  });
  await expect(button(page, "Review (1)")).toBeVisible();
});
