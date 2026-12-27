import type { Locator } from "@playwright/test";

import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { line } from "./panel";
import { notice, onPull, openEmptyReview, postButton } from "./posting";
import { messageBox } from "./review";
import { standingAt } from "./threads";

// The right edge of what it shows, though something cuts it short.
async function endOf(shown: Locator): Promise<number> {
  const box = await shown.boundingBox();

  if (box === null) {
    throw new Error("It doesn't show.");
  }

  return box.x + box.width;
}

test("where GitHub can't be asked whether a review got there, the review says why and what to do, and the bar under the diff that it can't, cut short before the pull request's number is, until it's known", async ({
  app,
  page,
  repository,
}) => {
  const signedOut = { kind: "signedOut" } as const;
  const inBar = page.getByText("Can't check whether your review got to #12", { exact: true });

  const why =
    "Can't check whether your review got there. Signed out of github.com. Sign in with GitHub's CLI where Paseo's daemon runs: gh auth login --hostname github.com";

  commitTwice(repository);

  const pull = await onPull(page, {
    read: signedOut,
    settled: { isSettled: false, attempt: "a1", why: signedOut },
  });

  await page.setViewportSize({ width: 1000, height: 700 });
  await page.clock.install();
  await app.openPanel();
  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(inBar).toBeVisible();

  const standing = standingAt(page, "#12, Signed out of github.com");

  expect(await endOf(standing.getByText("#12", { exact: true }))).toBeLessThan(
    await endOf(standing),
  );

  const opened = await openEmptyReview(page);

  await expect(notice(opened, why)).toBeVisible();
  await messageBox(opened).fill("Again");
  await expect(postButton(opened)).toBeDisabled();

  pull.change({ settled: { isSettled: true, came: { kind: "nothing" } } });
  await page.clock.runFor(16_000);

  await expect(notice(opened, "It didn't get there, and nothing was posted.")).toBeVisible();
  await expect(notice(opened, why)).toHaveCount(0);
  await expect(inBar).toHaveCount(0);
});
