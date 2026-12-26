import type { Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { confirmPost, onPull, openMenu } from "./posting";
import type { OnPull } from "./posting";
import { comment, openReview, review, sendTo } from "./review";

const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

// Gives the branch a pull request with a thread on the line `BRAVO`.
async function onThread(page: Page): Promise<OnPull> {
  const pull = await onPull(page, {
    read: threadsRead({ threads: [pullThread()] }),
    threadPlaces: [["t1", onBravo]],
  });

  return pull;
}

// Replies to the thread, under its line.
async function reply(page: Page, body: string): Promise<void> {
  await button(page, "Reply to thread").click();
  await page.getByRole("textbox", { name: "Reply", exact: true }).fill(body);
  await button(page, "Save reply").click();
  await expect(page.getByRole("group", { name: "Pending reply", exact: true })).toHaveText(
    new RegExp(body, "u"),
  );
}

test("replies alone can be posted, and count among what's posted", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onThread(page);

  await app.openPanel();
  await reply(page, "Renamed it");
  await openMenu(page, await openReview(page, 1));
  await confirmPost(page, "Comment", "Confirm: post 1 reply as ada?");

  await expect(
    page.getByText("Posted 1 reply to pull request #12.", { exact: true }),
  ).toBeVisible();
  await expect(review(page)).toBeHidden();
  expect(pull.posts).toMatchObject([
    { verdict: "COMMENT", comments: [], replies: [{ thread: "t1", body: "Renamed it" }] },
  ]);
});

test("a reply isn't sent to an agent with the review, and stays pending", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThread(page);
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await comment(page, "BRAVO", "Why uppercase?");
  await reply(page, "Renamed it");
  await sendTo(page, await openReview(page, 2), "Reviewer");

  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(JSON.stringify(reviewer.sent())).not.toContain("Renamed it");
  await expect(button(page, "Review (1)")).toBeVisible();
  await expect(page.getByRole("group", { name: "Pending reply", exact: true })).toBeVisible();
});
