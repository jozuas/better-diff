import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { lines } from "../test/lines";
import { commitFile, committedBars, fact, hint, saying } from "./commits";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { OpenPull } from "./github";
import { headingOf, hunkBar } from "./keyboard";
import { hold, requestOf } from "./messages";
import type { Held } from "./messages";
import { box, button, line } from "./panel";
import { openPullOf, paragraphs, pullBar } from "./pull-overview";
import { pullIn } from "./threads";

// Whether focus is on the heading of the branch's files. A string, since the tests typecheck without the
// DOM library.
const onHeading = `document.activeElement?.ariaLabel?.startsWith("COMMITTED FILES (")`;

// Opens the panel on a branch with the author's pull request, and more changed than shows at once, whose
// reading waits until what it gives is released, and waits until the panel has focus, and no longer, as
// the panel only waits for a second to know whose the pull request is.
async function openAwaited(
  page: Page,
  app: App,
  repository: string,
  open: OpenPull,
  author = "ada",
): Promise<Held> {
  const pull = await openPullOf(repository, open, {
    title: "Fix it",
    body: paragraphs("reason", 40),
    author,
  });

  commitFile(repository, "c.txt", lines(), "Add c");

  const read = await hold(page, requestOf("pull-request.threads"));

  await app.openPanel(pull.found);
  await page.waitForFunction(onHeading);

  return read;
}

test("while someone else's pull request is read, focus is on the heading of the files a panel opened on it lists, and stays there as they open under its overview", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const read = await openAwaited(page, app, repository, pullRequest);

  await expect(committedBars(page)).toHaveCount(0);
  await expect(saying(page, "Reading #12…").first()).toBeVisible();

  read.release();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(headingOf(page, "COMMITTED FILES")).toBeFocused();
});

test("P pressed as a panel opens, before the pull request is read, shows its tab, where focus stays as its overview shows", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const read = await openAwaited(page, app, repository, pullRequest);
  const bar = pullIn(page).getByRole("button", { name: /^#12/u });

  await page.keyboard.press("p");

  await expect(bar).toBeFocused();

  read.release();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(bar).toBeFocused();
  await expect(hint(page, "→", "Overview")).toBeVisible();
});

test("→ pressed as a panel opens, before the pull request is read, moves focus into the branch's files, which stay where they are as its overview comes in over them", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const read = await openAwaited(page, app, repository, pullRequest);

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect(pullBar(page)).toContainText("Reading #12…");

  const bar = await box(hunkBar(page, "a.txt"));
  const before = await box(line(page, "changed a"));

  expect(before.y).toBeGreaterThanOrEqual(bar.y + bar.height);

  read.release();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  const after = await box(line(page, "changed a"));

  expect(await box(hunkBar(page, "a.txt"))).toEqual(bar);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");

  await expect(pullBar(page)).toBeFocused();
  await expect(pullBar(page)).toBeInViewport();
});

test("↓ pressed as a panel opens, before the pull request is read, opens the first file, which stays open, with focus in its row", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const read = await openAwaited(page, app, repository, pullRequest);

  await page.keyboard.press("ArrowDown");

  await expect(button(page, "a.txt")).toBeFocused();
  await expect(committedBars(page)).toHaveText([/a\.txt/u]);

  read.release();

  await expect(pullBar(page)).toHaveText("#12 Fix it · ada");
  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
  await expect(button(page, "a.txt")).toBeFocused();
});

test("once a panel opened on the viewer's own pull request has read it, focus goes on from its files' heading to the row of the first of them, as that opens", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const read = await openAwaited(page, app, repository, pullRequest, viewer);

  read.release();

  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
  await expect(button(page, "a.txt")).toBeFocused();
});
