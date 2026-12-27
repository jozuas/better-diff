import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { showTab } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { button, line } from "./panel";
import { confirmPost, openMenu } from "./posting";
import { openReview } from "./review";
import { buttonIn, expectDown, pendingReply, reply, threadOf } from "./threads";

// Has the page show what's on GitHub now, rather than what it was told before.
async function reload(page: Page): Promise<void> {
  await page.reload();
  await showTab(page, "Commits");
}

test("a thread resolved here is resolved on GitHub, by whoever gh is signed in as, and unresolved there too", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const bobs = threadOf(page, "bob");

  await openDiscussed(page, app, await askAbout(repository, pullRequest));
  await buttonIn(bobs, "Resolve thread").click();
  await expect(buttonIn(bobs, `Resolved by ${viewer}`)).toBeVisible();
  await reload(page);

  await buttonIn(bobs, `Resolved by ${viewer}`).click();
  await buttonIn(bobs, "Unresolve thread").click();
  await expect(buttonIn(bobs, "Resolve thread")).toBeVisible();
  await reload(page);

  await expect(buttonIn(bobs, "Resolve thread")).toBeVisible();
});

test("a thread stays unresolved where GitHub no longer lets the viewer resolve it, which says so", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const bobs = threadOf(page, "bob");
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await pull.change({ permission: "READ" });
  await buttonIn(bobs, "Resolve thread").click();

  await expect(
    page.getByText(
      `The thread wasn't resolved: ${viewer} does not have the correct permissions to execute \`ResolveReviewThread\``,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(bobs).toContainText("Why loud?");
  // As GitHub says once the threads are read again.
  await expect(buttonIn(bobs, "Resolve thread")).toHaveCount(0);
});

test("a reply shows on another client of the host, and once the page opens again, and isn't on GitHub yet", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await openDiscussed(other, otherDevice.app, pull);
  await reply(page, "bob", "So it's heard");

  await expect(pendingReply(threadOf(other, "bob"), "So it's heard")).toBeVisible();

  await reload(page);

  await expectDown(
    line(page, "BRAVO"),
    pendingReply(threadOf(page, "bob"), "So it's heard"),
    line(page, "charlie"),
  );
  await expect(button(page, "Review (1)")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob", comments: [{}] }]);
});

test("a thread someone else resolves shows a reply pending to it still, which is posted there", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const bobs = threadOf(page, "bob");
  const pull = await askAbout(repository, pullRequest);
  const [asked] = await pull.reviews();

  await openDiscussed(page, app, pull);
  await reply(page, "bob", "So it's heard");
  await pull.change({ resolved: { thread: String(asked?.comments[0]?.thread), by: "ada" } });
  await reload(page);

  await expect(buttonIn(bobs, "Resolved by ada")).toBeVisible();
  await expect(pendingReply(bobs, "So it's heard")).toBeVisible();

  await openMenu(page, await openReview(page, 1));
  await confirmPost(page, "Comment", `Confirm: post 1 reply as ${viewer}?`);

  await expect(bobs).toContainText("So it's heard");
  await expect(pendingReply(page, "So it's heard")).toHaveCount(0);
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ thread: asked?.comments[0]?.thread, isReply: true }] },
  ]);
});
