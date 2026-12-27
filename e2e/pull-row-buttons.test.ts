import type { Locator, Page } from "@playwright/test";

import { pullReview } from "../test/pull-reviews";
import { expect, test } from "./fixtures";
import { box } from "./panel";
import { changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onLine,
  pendingReply,
  pressOnRow,
  pullTab,
  replyEditor,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const long = "a-sliding-window-that-limits-how-many-requests-are-let-through-in-any-minute.ts";

// Expects what shows once the pointer rests on what's pressed to say that.
async function expectTip(page: Page, pressed: Locator, says: RegExp): Promise<void> {
  await pressed.hover();
  await expect(page.getByRole("tooltip")).toHaveText(says);
}

test("the icons of a row of the Pull request tab say their names, and their keys after them, once the pointer rests on them", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus", { isResolved: true }), place: onLine(4) },
  ]);

  github.read = { reviews: [pullReview({ body: "Not yet." })] };
  await app.openPanel();

  const listed = await showPull(page);
  const grace = listedThread(page, "grace");

  await pressOnRow(page, "grace", "Reply to thread");
  await replyEditor(threadOf(page, "grace")).fill("So it's heard");
  await buttonIn(threadOf(page, "grace"), "Save reply").click();
  await expectTip(page, buttonIn(grace, "Reply to thread"), /^Reply\s+(?:↩|Enter)$/u);
  await expectTip(page, buttonIn(grace, "Resolve thread"), /^Resolve\s+D$/u);
  await expectTip(page, buttonIn(grace, "Send to agent"), /^Send to agent\s+G$/u);
  await expectTip(
    page,
    grace.getByRole("link", { name: "Open thread on GitHub" }),
    /^Open on GitHub\s+O$/u,
  );

  const pending = pendingReply(grace, "So it's heard");

  await expectTip(page, buttonIn(pending, "Edit reply"), /^Edit\s+(?:↩|Enter)$/u);
  await expectTip(page, buttonIn(pending, "Delete reply"), /^Delete\s+(?:⌫|Backspace)$/u);

  await listed.getByRole("listitem", { name: "Review by grace" }).hover();
  await expectTip(
    page,
    listed.getByRole("link", { name: "Open review on GitHub" }),
    /^Open on GitHub\s+O$/u,
  );
});

function widthOf(shown: Locator): () => Promise<number> {
  return async () => {
    const { width } = await box(shown);

    return width;
  };
}

test("a row's icons are beside where its thread is, which is cut short for them, inside its focus ring, and nothing moves as they come", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace"),
      place: {
        kind: "lines",
        on: [{ path: `src/${long}`, side: "new", line: 41 }],
        change: { how: "changed", by: "uncommitted", instead: [], was: [] },
      },
    },
  ]);
  await app.openPanel();
  await showPull(page);

  const row = threadRow(page, "grace");
  const where = row.getByText(`${long}:41`, { exact: true });
  const mark = row.getByText("Changed, not committed", { exact: true });

  await pullTab(page).hover();

  const before = { row: await box(row), mark: await box(mark) };
  const { width } = await box(where);

  await row.hover();
  await expect.poll(widthOf(where)).toBeLessThan(width);

  const cut = await box(where);
  const first = await box(buttonIn(listedThread(page, "grace"), "Reply to thread"));
  const icon = await box(buttonIn(listedThread(page, "grace"), "Reply to thread").locator("svg"));
  const last = await box(listedThread(page, "grace").getByRole("link"));

  expect({ row: await box(row), mark: await box(mark) }).toStrictEqual(before);
  expect(cut.x + cut.width).toBeLessThanOrEqual(first.x);
  expect(first.y).toBeGreaterThanOrEqual(before.row.y + 2);
  expect(icon.y + icon.height).toBeLessThanOrEqual(before.mark.y);
  expect(last.x + last.width).toBeLessThanOrEqual(before.row.x + before.row.width - 2);
});
