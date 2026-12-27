import type { Page } from "@playwright/test";

import type { Posting } from "../shared/posting";
import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { stopTime } from "./keyboard";
import {
  confirmButton,
  notice,
  onPull,
  postAs,
  postButton,
  postQuestion,
  verdictOption,
} from "./posting";
import { agentMenu, comment, messageBox, openReview, pending, sendButton } from "./review";

async function pressEnter(page: Page, times: number): Promise<void> {
  if (times > 0) {
    await page.keyboard.press("Enter");
    await pressEnter(page, times - 1);
  }
}

test("Enter in the message to someone else's pull request asks what's posted, where, and who as, and only another, once that has shown, posts it, with an agent there to send it to that gets nothing", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await page.clock.install();
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(messageBox(opened)).toBeFocused();
  await expect(postButton(opened)).toBeEnabled();
  await page.keyboard.type("Looks odd");
  await stopTime(page);
  await pressEnter(page, 12);

  await expect(postQuestion(opened)).toHaveText(
    "Post 1 comment and the message to octo/sample #12, as ada?",
  );
  await expect(messageBox(opened)).toBeFocused();
  await expect(agentMenu(page)).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);

  await page.clock.resume();
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.press("Enter");

  await expect(opened).toBeHidden();
  expect(pull.posts).toMatchObject([{ verdict: "COMMENT", message: "Looks odd" }]);
  expect(pull.posts).toHaveLength(1);
  await expect(agentMenu(page)).toHaveCount(0);
  expect(reviewer.sent()).toStrictEqual([]);
});

const waiting = {
  "its threads are yet to be read": { read: undefined },
  "its commits aren't here": { placeOf: null },
  "a review the viewer has started waits on GitHub": {
    read: threadsRead({ threads: [], pending: "https://github.com/octo/sample/pull/12#r" }),
  },
  "its conversation is locked": { read: threadsRead({ threads: [], isLocked: true }) },
};

for (const [why, given] of Object.entries(waiting)) {
  test.describe(`while ${why}`, () => {
    test("no Enter in the message reaches an agent, nor posts anything", async ({
      agents,
      app,
      page,
      repository,
    }) => {
      commitTwice(repository);

      const pull = await onPull(page, given);

      await app.openPanel();
      await comment(page, "BRAVO", "Why uppercase?");

      const reviewer = await agents.start("Reviewer");
      const opened = await openReview(page, 1);

      await expect(sendButton(opened)).toBeEnabled();
      await expect(messageBox(opened)).toBeFocused();
      await page.keyboard.type("Looks odd");
      await pressEnter(page, 6);
      await page.keyboard.press("ControlOrMeta+Enter");

      await expect(agentMenu(page)).toHaveCount(0);
      await expect(postQuestion(opened)).toHaveCount(0);
      await expect(messageBox(opened)).toHaveValue("Looks odd");
      expect(pull.posts).toStrictEqual([]);
      expect(reviewer.sent()).toStrictEqual([]);
    });
  });
}

test("Enter held down asks, and does nothing more", async ({ app, page, repository }) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");

  await expect(postQuestion(opened)).toBeVisible();
  expect(pull.posts).toStrictEqual([]);
});

test("where the pull request can't be read again before it's asked, as signed out, Enter says why, and what to do, rather than ask, and asks as soon as it can be", async ({
  app,
  page,
  repository,
}) => {
  const signedOut =
    "Nothing was posted. Sign in with gh auth login --hostname github.com to post to pull request #12.";

  commitTwice(repository);

  const pull = await onPull(page);

  await page.clock.install();
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  pull.change({ read: { kind: "signedOut" } });
  await page.clock.runFor(6000);
  await messageBox(opened).press("Enter");

  await expect(opened.getByRole("alert")).toHaveText(signedOut);
  await expect(postQuestion(opened)).toHaveCount(0);
  await expect(messageBox(opened)).toBeFocused();

  pull.change({ read: threadsRead({ threads: [] }) });
  await page.clock.runFor(1000);
  await messageBox(opened).press("Enter");

  await expect(postQuestion(opened)).toContainText("Post 1 comment to octo/sample #12, as ada?");
  await expect(opened.getByText(signedOut, { exact: true })).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});

test("the question stays for as long as it takes, until Escape, which leaves the review open, Cancel, another verdict or more of the message takes it back", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await page.clock.install();
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);
  const question = postQuestion(opened);

  await postButton(opened).click();
  await expect(confirmButton(opened)).toBeFocused();
  await page.clock.runFor(60_000);
  await expect(question).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(postButton(opened)).toBeFocused();

  await postButton(opened).click();
  await opened.getByRole("button", { name: "Cancel posting", exact: true }).click();
  await expect(question).toHaveCount(0);

  await postButton(opened).click();
  await expect(question).toBeVisible();
  await verdictOption(opened, "Approve").click();
  await expect(question).toHaveCount(0);

  await messageBox(opened).press("Enter");
  await expect(question).toHaveText("Approve octo/sample #12 with 1 comment, as ada?");
  await page.keyboard.type("Wait");
  await expect(question).toHaveCount(0);
  await expect(messageBox(opened)).toHaveValue("Wait");

  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});

test("the question, and one a comment's deleted by, aren't asked at once", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);
  const discard = opened.getByRole("button", { name: "Discard review", exact: true });
  const armed = opened.getByRole("button", { name: "Confirm discard?", exact: true });

  await discard.click();
  await expect(armed).toBeVisible();
  await postButton(opened).click();
  await expect(postQuestion(opened)).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(postQuestion(opened)).toHaveCount(0);
  await expect(discard).toBeVisible();
  await expect(armed).toHaveCount(0);
});

test("a review's posted once at a time, though the review's closed and opened again while it is, and the bar under the diff says it's on its way", async ({
  app,
  page,
  repository,
}) => {
  const answers: ((posting: Posting) => void)[] = [];

  commitTwice(repository);

  const pull = await onPull(page, {
    post: async () => {
      const posting = await new Promise<Posting>((resolve) => {
        answers.push(resolve);
      });

      return posting;
    },
  });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", "Post 1 comment to octo/sample #12, as ada?");
  await expect(opened.getByRole("status").getByText("Posting to #12…")).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(opened).toBeHidden();
  await expect(page.getByText("Posting to #12…", { exact: true })).toBeVisible();
  await openReview(page, 1);
  await expect(postButton(opened)).toBeDisabled();
  await messageBox(opened).press("Enter");

  for (const answer of answers) {
    answer({ kind: "stopped", why: "elsewhere", url: null });
  }

  await expect(postButton(opened)).toBeEnabled();
  await expect(notice(opened, "is posting the review")).toBeVisible();
  await expect(page.getByText("Posting to #12…", { exact: true })).toHaveCount(0);
  await expect(pending(opened, "Why uppercase?")).toBeVisible();
  expect(pull.posts).toHaveLength(1);
});
