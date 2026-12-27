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
  await threadRow(page, "grace").hover();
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

// Where the elements end across the page, and start.
async function edgesOf(shown: readonly Locator[]): Promise<{ starts: number[]; ends: number[] }> {
  const boxes = await Promise.all(shown.map(box));

  return { starts: boxes.map(({ x }) => x), ends: boxes.map(({ x, width }) => x + width) };
}

test("a file's name too long for its thread's row is cut short in its middle, and the line shows whole after how it ends, beside the row's icons too", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(41, `src/${long}`) }]);
  await app.openPanel();
  await showPull(page);

  const row = threadRow(page, "grace");
  const where = row.getByText(`${long}:41`, { exact: true });
  const start = row.getByText(long.slice(0, -"inute.ts".length), { exact: true });
  const end = row.getByText("inute.ts", { exact: true });
  const line = row.getByText(":41", { exact: true });

  // Expects each to start where the one before it ends, and the last to end within where they're to.
  async function expectWhole(): Promise<void> {
    const { starts, ends } = await edgesOf([start, end, line]);
    const all = await edgesOf([where]);

    expect(starts[1]).toBeCloseTo(Number(ends[0]), 0);
    expect(starts[2]).toBeCloseTo(Number(ends[1]), 0);
    expect(ends[2]).toBeLessThanOrEqual(Number(all.ends[0]) + 0.5);
  }

  await pullTab(page).hover();

  const { width } = await box(start);

  await expectWhole();
  await row.hover();
  await expect.poll(widthOf(start)).toBeLessThan(width);
  await expectWhole();
});
