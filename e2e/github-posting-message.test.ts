import type { Locator, Page } from "@playwright/test";

import { viewer } from "../test/github";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { notice, postAs } from "./posting";
import { comment, listedUnder, messageBox, openReview, pending } from "./review";

const posted = "Please verify.";

// Has the review say that, with a comment on the pull request's last line, and be posted, open on another
// device too, which GitHub holds until what it gives is called: that, and the review there and here.
async function postHeld(
  page: Page,
  app: App,
  pull: PullOnGitHub,
  other: { page: Page; app: App },
): Promise<{ release: () => Promise<void>; opened: Locator; theirs: Locator }> {
  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");

  const release = await pull.hold("submitPullRequestReview");
  const opened = await openReview(page, 1);

  await messageBox(opened).fill(posted);
  await other.app.openPanel();

  const theirs = await openReview(other.page, 1);

  await postAs(
    opened,
    "Comment",
    `Post 1 comment and your message to ${pull.repository} #12, as ${viewer}?`,
  );
  await pull.askedFor("submitPullRequestReview");
  await messageBox(opened).focus();

  return { release, opened, theirs };
}

// Expects one review of the viewer's on the pull request, which says what was posted.
async function expectPosted(pull: PullOnGitHub): Promise<void> {
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, body: posted, comments: [{ body: "Not needed" }] },
  ]);
}

test("what's typed after the message as the review's posted stays, in each window, with focus and the caret where they were", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const { release, opened, theirs } = await postHeld(page, app, pull, otherDevice);

  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Then merge.");
  await page.keyboard.press("ArrowLeft");
  await expect(messageBox(theirs)).toHaveValue(`${posted} Then merge.`);
  await release();

  await expect(
    notice(opened, "Posted 1 comment and your message. What you've written since is still here."),
  ).toBeVisible();
  await expect(messageBox(opened)).toHaveValue("Then merge.");
  await expect(messageBox(opened)).toBeFocused();
  await expect(pending(opened, "Not needed")).toHaveCount(0);
  await expect(
    notice(
      theirs,
      "It got there: posted 1 comment and your message. What you've written since is still here.",
    ),
  ).toBeVisible();
  await expect(messageBox(theirs)).toHaveValue("Then merge.");

  await page.keyboard.type(" it");

  await expect(messageBox(opened)).toHaveValue("Then merge it.");
  await expect(messageBox(theirs)).toHaveValue("Then merge it.");
  await expectPosted(pull);
});

test("a message typed on without a pause as the review's posted says just what's typed after what was, once, in each window", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const { release, opened, theirs } = await postHeld(page, app, pull, otherDevice);
  const more = "Then merge it, once the tests have passed, and tell whoever is on call today.";

  async function releaseAsTyped(): Promise<void> {
    await expect(messageBox(theirs)).toHaveValue(/Then merge/u);
    await release();
  }

  await page.keyboard.press("ControlOrMeta+End");
  await Promise.all([page.keyboard.type(` ${more}`, { delay: 60 }), releaseAsTyped()]);

  await expect(messageBox(opened)).toHaveValue(more);
  await expect(messageBox(theirs)).toHaveValue(more);
  await expect(listedUnder(opened, "Also written in another window")).toHaveCount(0);
  await expectPosted(pull);
});

test("a message changed otherwise as the review's posted stays as it is, in each window, which say that it was posted as it was", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const { release, opened, theirs } = await postHeld(page, app, pull, otherDevice);

  await messageBox(opened).fill("Never mind.");
  await expect(messageBox(theirs)).toHaveValue("Never mind.");
  await release();

  const since =
    "posted 1 comment and your message as it was. What you've changed it to is still here.";

  await expect(notice(opened, new RegExp(since, "iu"))).toBeVisible();
  await expect(notice(theirs, `It got there: ${since}`)).toBeVisible();
  await expect(messageBox(opened)).toHaveValue("Never mind.");
  await expect(messageBox(theirs)).toHaveValue("Never mind.");
  await expectPosted(pull);
});
