import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { button } from "./panel";
import { notice, postAs, postButton } from "./posting";
import { comment, openReview, pending, review } from "./review";

const posting = "Posting to #12…";

// Has the pull request's last line be commented on, and the review posted, which GitHub holds as it's
// asked for the field, until what it gives is called.
async function postHeld(
  page: Page,
  app: App,
  pull: PullOnGitHub,
  field: string,
): Promise<() => Promise<void>> {
  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");

  const release = await pull.hold(field);

  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
  );
  await pull.askedFor(field);

  return release;
}

test("a review that's being posted says so though Paseo reloads, with nothing to post it again, and then what came of it, once, with its thread under its line", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const release = await postHeld(page, app, pull, "submitPullRequestReview");
  const came = "It got there: posted 1 comment.";

  await page.reload();

  await expect(page.getByText(posting, { exact: true })).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(notice(opened, posting)).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();

  await release();

  await expect(notice(opened, came)).toBeVisible();
  await expect(page.getByText(posting, { exact: true })).toHaveCount(0);
  await expect(pending(opened, "Not needed")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();

  await page.reload();
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();
  await button(page, "Review").click();
  await expect(postButton(review(page))).toBeVisible();
  await expect(notice(review(page), came)).toHaveCount(0);
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", comments: [{ body: "Not needed" }] },
  ]);
});

const refused = "Nothing was posted, as GitHub refused the review.";

// Has GitHub refuse the review as it's started, saying "Not now".
async function refuseStart(pull: PullOnGitHub): Promise<void> {
  const errors = [{ type: "UNPROCESSABLE", message: "Not now" }];

  await pull.fail({
    of: "addPullRequestReview",
    answer: { body: JSON.stringify({ data: { addPullRequestReview: null }, errors }) },
  });
}

test("a review that was being posted as Paseo reloaded, and that GitHub refuses then, says that nothing was posted, and why, and can be posted again", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await refuseStart(pull);

  const release = await postHeld(page, app, pull, "addPullRequestReview");

  await page.reload();

  const opened = await openReview(page, 1);

  await expect(notice(opened, posting)).toBeVisible();
  await release();

  await expect(notice(opened, refused)).toContainText("Not now");
  await expect(pending(opened, "Not needed")).toBeVisible();
  await expect(postButton(opened)).toBeEnabled();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);
});

test("what came of a review that nobody was told of, as Paseo showed something else by then, is said as the panel's opened next, and why, once", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await refuseStart(pull);

  const release = await postHeld(page, app, pull, "addPullRequestReview");

  await page.reload();
  await expect(page.getByText(posting, { exact: true })).toBeVisible();
  await page.goto("about:blank");
  await release();
  await app.openPanel();

  await expect(
    page.getByText(`Your review didn't get to pull request #12. ${refused.slice(0, -1)}: Not now`, {
      exact: true,
    }),
  ).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(notice(opened, refused)).toContainText("Not now");

  await page.reload();
  await openReview(page, 1);
  await expect(postButton(opened)).toBeEnabled();
  await expect(notice(opened, refused)).toHaveCount(0);
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);
});

test("a review another device posts says so where the panel's open meanwhile, and then that it got there, which the one that posted it says as its own", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await otherDevice.app.openPanel();
  await expect(threadSaying(otherDevice.page, "bob", "Why loud?")).toBeVisible();

  const release = await postHeld(page, app, pull, "submitPullRequestReview");

  await expect(otherDevice.page.getByText(posting, { exact: true })).toBeVisible();
  await expect(postButton(await openReview(otherDevice.page, 1))).toBeDisabled();
  await otherDevice.page.keyboard.press("Escape");
  await release();

  await expect(
    otherDevice.page.getByText("Your review got to pull request #12: posted 1 comment.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(threadSaying(otherDevice.page, viewer, "Not needed")).toBeVisible();
  await expect(
    page.getByText("Posted 1 comment to pull request #12.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Your review got to/u)).toHaveCount(0);
});
