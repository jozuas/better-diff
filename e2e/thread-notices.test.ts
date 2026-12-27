import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { button, clipboardOf, openFile } from "./panel";
import { changeA, comment, listedUnder, openReview, pending } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onLine,
  openedBy,
  pendingReply,
  pressOnRow,
  pullIn,
  pullRequest,
  pullTab,
  reply,
  showPull,
  standingAt,
  threadBy,
  threadOf,
} from "./threads";

// Expects the tab's notice to say that, and the bar under the diff, once Paseo reloads.
async function expectSaid(page: Page, standing: string, says: RegExp): Promise<void> {
  await page.reload();
  await expect(standingAt(page, `#12, ${standing}`)).toBeVisible();
  await expect(pullIn(page).getByRole("status")).toHaveText(says);
}

test("where GitHub can't be asked, as gh isn't installed or signed in, or can't be reached, the bar under the diff says so, and the Pull request tab what to do about it, and lines are commented on as without a pull request", async ({
  app,
  context,
  page,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  changeA(repository);

  const github = await answerGitHub(page, []);

  github.failure = { kind: "missing" };
  await app.openPanel();
  await showPull(page);
  await expectSaid(
    page,
    "GitHub's CLI isn't installed",
    /^GitHub's CLI isn't installedPull requests are read with gh\. Install it.*https:\/\/cli\.github\.comTry again$/u,
  );

  github.failure = { kind: "unanswered", reason: "Could not resolve host" };
  await expectSaid(
    page,
    "GitHub couldn't be reached",
    /^GitHub couldn't be reached.*Could not resolve hostTry again$/u,
  );

  github.failure = { kind: "limited", reason: "API rate limit exceeded" };
  await expectSaid(
    page,
    "GitHub is limiting how often you can ask",
    /^GitHub is limiting how often you can ask.*read again once GitHub allows that\.API rate limit exceededTry again$/u,
  );

  github.failure = { kind: "signedOut" };
  await expectSaid(
    page,
    "Signed out of github.com",
    /^Signed out of github\.com.*gh auth login --hostname github\.comCopyTry again$/u,
  );
  await buttonIn(pullIn(page), "Copy command").click();

  await expect.poll(clipboardOf(page)).toBe("gh auth login --hostname github.com");

  github.failure = undefined;
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(standingAt(page, "#12")).toBeVisible();
  await expect(pullIn(page)).toContainText("No review threads yet");
  await expect(buttonIn(pullIn(page), "#12 Fix the login")).toBeFocused();
});

test("where an organization's single sign-on has yet to let in who's signed in, the bar under the diff says so, and the Pull request tab, with the page that authorizes them", async ({
  app,
  page,
  repository,
}) => {
  const signOn = "https://github.com/orgs/octo/sso";

  changeA(repository);

  const github = await answerGitHub(page, []);

  github.failure = { kind: "unauthorized", url: `${signOn}?authorization_request=A1` };
  await app.openPanel();
  await showPull(page);
  await expectSaid(
    page,
    "Your sign-in to GitHub needs to be authorized for this organization",
    /^Your sign-in to GitHub needs to be authorized for this organization.*single sign-on\. Authorize gh for it, then try again:Authorize on GitHubTry again$/u,
  );
  expect(
    await openedBy(
      page,
      async () => {
        await pullIn(page).getByRole("link", { name: "Authorize on GitHub", exact: true }).click();
      },
      signOn,
    ),
  ).toBe(`${signOn}?authorization_request=A1`);
});

test("lines are commented on while GitHub can't be asked", async ({ app, page, repository }) => {
  changeA(repository);

  const github = await answerGitHub(page, []);

  github.failure = { kind: "missing" };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(button(page, "Review (1)")).toBeVisible();
});

test("threads read before still show once GitHub can't be reached, and the Pull request tab says why, and when they were read, until it can", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  const offline = { kind: "unanswered", reason: "Could not resolve host" } as const;

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();

  github.failure = offline;
  github.refusal = offline;
  // GitHub's read again once it's asked to resolve a thread, whatever it answers.
  await buttonIn(threadOf(page, "grace"), "Resolve thread").click();

  await expect(
    page.getByText("The thread wasn't resolved: GitHub couldn't be reached. Try again", {
      exact: true,
    }),
  ).toBeVisible();

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toHaveText(
    /^GitHub couldn't be reached.*Could not resolve hostTry againAs of \d{1,2}:\d\d/u,
  );
  await expect(listedThread(page, "grace")).toBeVisible();

  github.failure = undefined;
  github.refusal = undefined;
  await pressOnRow(page, "grace", "Resolve thread");

  await expect(buttonIn(listedThread(page, "grace"), "Unresolve thread")).toBeVisible();
  await expect(listed.getByRole("status")).toHaveCount(0);
});

test("nothing of the pull request shows once Paseo says the branch has none, but for what's pending, which the review lists, and which shows again with it", async ({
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
  await expect(pullTab(page)).toHaveCount(0);
  await expect(
    listedUnder(await openReview(page, 1), "For #12, which this branch doesn't have now"),
  ).toContainText("So it's heard");
  await page.keyboard.press("Escape");

  github.give(pullRequest);

  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeVisible({
    timeout: 15_000,
  });
  await expect(button(page, "Review (1)")).toBeVisible();
});
