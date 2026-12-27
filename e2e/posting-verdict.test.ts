import type { Locator, Page } from "@playwright/test";

import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint, hunkBar } from "./keyboard";
import { box, line } from "./panel";
import {
  confirmButton,
  notice,
  onPull,
  openEmptyReview,
  postButton,
  postQuestion,
  verdictOption,
} from "./posting";
import { losePosts } from "./refusing";
import { comment, messageBox, openReview, pending, review } from "./review";

const needs = "Needs a comment or a message";

test("a pull request is approved from the panel by A, the arrows down and right, and Enter twice, and focus is back where it was", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await expect(line(page, "BRAVO")).toBeVisible();
  await hunkBar(page, "a.txt").focus();
  await expect(hint(page, "A", "Review")).toBeVisible();
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(verdictOption(opened, "Comment")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(verdictOption(opened, "Approve")).toBeFocused();
  await expect(verdictOption(opened, "Approve")).toBeChecked();
  await page.keyboard.press("Enter");
  await expect(postQuestion(opened)).toHaveText("Approve octo/sample #12, as ada?");
  await expect(verdictOption(opened, "Approve")).toBeFocused();
  await expect(confirmButton(opened, "Approve")).toBeEnabled();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Approved pull request #12.", { exact: true })).toBeVisible();
  await expect(opened).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  expect(pull.posts).toMatchObject([
    { verdict: "APPROVE", comments: [], replies: [], message: "" },
  ]);
});

test("the verdicts are one stop between the message and what's pending, for Tab and the arrows, which choose one a press, round from the last to the first", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(verdictOption(opened, "Comment")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(verdictOption(opened, "Request changes")).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(verdictOption(opened, "Comment")).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(verdictOption(opened, "Request changes")).toBeFocused();
  await expect(verdictOption(opened, "Request changes")).toBeChecked();
  await expect(verdictOption(opened, "Approve")).not.toBeChecked();
  await page.keyboard.press("ArrowDown");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(verdictOption(opened, "Request changes")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(messageBox(opened)).toBeFocused();
});

test("a verdict the review can't be posted with says what it needs, and its button is disabled until it has that, though it can be chosen", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();

  const opened = await openEmptyReview(page);

  await expect(opened.getByText(needs, { exact: true })).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();
  await verdictOption(opened, "Approve").click();
  await expect(opened.getByText(needs, { exact: true })).toHaveCount(0);
  await expect(postButton(opened, "Approve")).toBeEnabled();
  await verdictOption(opened, "Request changes").click();
  await expect(opened.getByText(needs, { exact: true })).toBeVisible();
  await expect(postButton(opened, "Request changes")).toBeDisabled();
  await messageBox(opened).fill("Rename it");
  await expect(opened.getByText(needs, { exact: true })).toHaveCount(0);
  await expect(postButton(opened, "Request changes")).toBeEnabled();
});

test("a review none of whose comments can be posted says so, rather than that it needs one", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page, { placeOf: () => ({ kind: "not", why: "unpushed" }) });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 2);

  await expect(
    opened.getByText("None of the 2 comments can be posted: each says why", { exact: true }),
  ).toBeVisible();
  await expect(opened.getByText("Push its line to post it", { exact: true })).toHaveCount(2);
  await expect(postButton(opened)).toBeDisabled();
});

test("in a locked conversation no verdict can be chosen, and the review says it's locked", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page, { read: threadsRead({ threads: [], isLocked: true }) });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(opened.getByText("The conversation is locked", { exact: true })).toBeVisible();
  await expect(opened.getByRole("radio", { disabled: true })).toHaveCount(3);
  await expect(postButton(opened)).toBeDisabled();
});

test("the verdict chosen and the message stay as the review's closed and opened again, and as the pull request's read again", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await page.clock.install();
  await app.openPanel();

  const opened = await openEmptyReview(page);

  await verdictOption(opened, "Request changes").click();
  await messageBox(opened).fill("Rename it");
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  await openEmptyReview(page);
  await expect(verdictOption(opened, "Request changes")).toBeChecked();

  const { reads } = pull.asked();

  await page.clock.runFor(61_000);
  await expect.poll(() => pull.asked().reads).toBeGreaterThan(reads);
  await expect(verdictOption(opened, "Request changes")).toBeChecked();
  await expect(messageBox(opened)).toHaveValue("Rename it");
  await expect(messageBox(opened)).toBeFocused();
});

test("once a review GitHub didn't answer is known to have got there, the verdict is Comment again, with focus on it where it was on another", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);
  const posts = await losePosts(page);

  await page.clock.install();
  await app.openPanel();

  const opened = await openEmptyReview(page);

  await posts.refuse();
  pull.change({ settled: { isSettled: false, attempt: "a1" } });
  await verdictOption(opened, "Approve").click();
  await page.keyboard.press("Enter");
  await expect(confirmButton(opened, "Approve")).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(notice(opened, "GitHub didn't answer.")).toBeVisible();
  await expect(verdictOption(opened, "Approve")).toBeFocused();

  pull.change({
    settled: {
      isSettled: true,
      came: {
        kind: "posted",
        comments: 0,
        replies: 0,
        hasMessage: false,
        verdict: "APPROVE",
        resolved: 0,
        unresolved: [],
      },
    },
  });
  await page.clock.runFor(16_000);

  await expect(notice(opened, "It got there: approved.")).toBeVisible();
  await expect(verdictOption(opened, "Comment")).toBeChecked();
  await expect(verdictOption(opened, "Comment")).toBeFocused();
});

// Expects the review to be within the window, with what's in it within the review.
async function expectWithin(page: Page, opened: Locator, shown: Locator[]): Promise<void> {
  const window = page.viewportSize();
  const outer = await box(opened);

  expect(outer.x).toBeGreaterThanOrEqual(0);
  expect(outer.y).toBeGreaterThanOrEqual(0);
  expect(outer.x + outer.width).toBeLessThanOrEqual(Number(window?.width));
  expect(outer.y + outer.height).toBeLessThanOrEqual(Number(window?.height));

  const inner = await Promise.all(
    shown.map(async (each) => {
      const bounds = await box(each);

      return bounds;
    }),
  );

  for (const each of inner) {
    expect(each.x).toBeGreaterThanOrEqual(outer.x);
    expect(each.x + each.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(each.y).toBeGreaterThanOrEqual(outer.y);
    expect(each.y + each.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
}

test("the review stays in the window as its size changes, with its message, its verdicts, the question whole, and what answers it", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?\n\nIt's lowercase in every other file");
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 2);

  await verdictOption(opened, "Request changes").click();
  await postButton(opened, "Request changes").click();
  await expect(confirmButton(opened, "Request changes")).toBeFocused();

  const shown = [
    messageBox(opened),
    opened.getByRole("radiogroup"),
    postQuestion(opened),
    confirmButton(opened, "Request changes"),
    opened.getByRole("button", { name: "Cancel posting", exact: true }),
  ];

  await expectWithin(page, opened, shown);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(async () => {
    await expectWithin(page, opened, shown);
  }).toPass();
  await page.setViewportSize({ width: 700, height: 420 });
  await expect(async () => {
    await expectWithin(page, opened, shown);
  }).toPass();
  await expect(postQuestion(opened)).toHaveText(
    "Request changes to octo/sample #12 with 2 comments, as ada?",
  );
});
