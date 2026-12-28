import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { changeTwoHunks, heading, hint, hunkBar, strip } from "./keyboard";
import { box, button, line, openFile } from "./panel";
import { changeA, comment, pending } from "./review";
import {
  answerGitHub,
  onLine,
  pendingReply,
  pullIn,
  reply,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

// Expects the strip to show the keys a review goes on by whole, and to have no room for those that find.
async function expectGoingOn(page: Page): Promise<void> {
  await expect(hint(page, "A", "Review")).toBeInViewport({ ratio: 1 });
  await expect(hint(page, "T", "Threads")).toBeInViewport({ ratio: 1 });
  await expect(hint(page, "/", "Filter")).not.toBeInViewport();
}

test("a strip along the bottom of the panel shows the keys that work where focus is, and what each does there, the keys of its actions first", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(line(page, "first")).toBeVisible();

  await expect(hint(page, "↩|Enter", "Stage")).toBeVisible();
  await expect(hint(page, "⌫|Backspace", "Discard")).toBeVisible();
  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Stage(?:⌫|Backspace) DiscardV Reviewed↓ ↑ Move→ Diff/u,
  );

  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await expect(hint(page, "↩|Enter", "Stage Hunk")).toBeVisible();
  await expect(hint(page, "⇧↩|Shift\\+Enter", "Stage File")).toBeVisible();
  await expect(hint(page, "→", "Lines")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(hint(page, "↩|Enter", "Stage Lines")).toBeVisible();
  await expect(hint(page, "Esc", "Hunk")).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(hint(page, "↩|Enter", "Stage Hunk")).toBeVisible();

  await page.keyboard.press("ArrowUp");

  await expect(hint(page, "↩|Enter", "Stage")).toBeVisible();
  await expect(hint(page, "←", "File list")).toBeVisible();
});

test("the strip names what a key does where focus is now: Unstage in STAGED, Expand on a collapsed group's heading, and the filter's and the find bar's own keys", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await page.keyboard.press("Enter");
  await openFile(page, "STAGED FILES (1)", "a.txt");

  await expect(hint(page, "↩|Enter", "Unstage")).toBeVisible();
  await expect(hint(page, "⌫|Backspace", ".*")).toHaveCount(0);

  await page.keyboard.press("ArrowUp");
  await expect(heading(page, "STAGED FILES (1)")).toBeFocused();

  await expect(hint(page, "⇧↩|Shift\\+Enter", "Unstage All")).toBeVisible();
  await expect(hint(page, "←", "Collapse")).toBeVisible();

  await page.keyboard.press("ArrowLeft");

  await expect(hint(page, "→", "Expand")).toBeVisible();
  await expect(hint(page, "←", "Collapse")).toHaveCount(0);

  await page.keyboard.press("/");

  await expect(hint(page, "Esc", "File list")).toBeVisible();
  await expect(hint(page, "↓", "First file")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("/");

  await expect(hint(page, "↓", "First file")).toBeVisible();
  await expect(hint(page, "Esc", "File list")).toBeVisible();

  await page.keyboard.type("a");

  await expect(hint(page, "Esc", "Clear")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+F");

  await expect(hint(page, "⌥C|Alt\\+C", "Match case")).toBeVisible();
  await expect(strip(page).getByText(/Filter$/u)).toHaveCount(0);
});

test("the strip is one line, as tall with hints as without, leaves out whole the hints it has no room for, and is empty with focus outside the panel", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await page.setViewportSize({ width: 900, height: 700 });
  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(line(page, "first")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Stage Hunk")).toBeVisible();

  const shown = await box(strip(page));
  const hints = await strip(page).locator(":scope > *").all();
  const boxes = await Promise.all(hints.map(box));
  const inside = boxes.filter(({ y }) => y < shown.y + shown.height);

  expect(inside.length).toBeGreaterThan(0);
  expect(inside.length).toBeLessThan(boxes.length);
  expect(inside.filter(({ x, width }) => x + width > shown.x + shown.width)).toStrictEqual([]);

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Tab");

  await expect(strip(page)).toHaveText("");

  const empty = await box(strip(page));

  expect(empty.height).toBe(shown.height);

  await strip(page).click();

  await expect(hint(page, "↓", "File list")).toBeVisible();
  await expect(hint(page, "/", "Filter")).toBeVisible();
});

test("the strip names the keys of the sidebar's other tabs, whole in a window 1440 wide, and of the one that shows only while the sidebar's hidden", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();

  await expect(hint(page, "P", "Pull request")).toBeInViewport({ ratio: 1 });
  await expect(hint(page, "C", "Commits")).toBeInViewport({ ratio: 1 });
  await expect(hint(page, "F", "Files")).toHaveCount(0);

  await page.keyboard.press("p");

  await expect(hint(page, "F", "Files")).toBeInViewport({ ratio: 1 });
  await expect(hint(page, "P", "Pull request")).toHaveCount(0);

  await page.keyboard.press("s");

  await expect(hint(page, "P", "Pull request")).toBeInViewport({ ratio: 1 });
});

test("the strip names no key that does nothing where focus is: E on a hunk with no unchanged lines above it, ⇧E in a file without any, and the arrows and N on the only comment pending", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await expect(hint(page, "⇧E|Shift\\+E", "Entire file")).toBeVisible();
  await expect(hint(page, "E", "Lines above")).toHaveCount(0);

  await page.keyboard.press("ArrowDown");

  await expect(hint(page, "E", "Lines above")).toBeVisible();

  await comment(page, "last", "Why last?");
  await page.keyboard.press("n");

  await expect(pending(page, "Why last?")).toBeFocused();
  await expect(hint(page, "←", "Lines")).toBeVisible();
  await expect(hint(page, "↓ ↑", "Move")).toHaveCount(0);
  await expect(hint(page, "N", "Comments")).toHaveCount(0);

  await comment(page, "first", "Why first?");
  await page.keyboard.press("n");

  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await expect(hint(page, "N", "Comments")).toBeVisible();
});

test("a hunk, its lines and a thread name the keys a review goes on by before those that find, filter and pick, and in a window 1000 wide, whole", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onLine(4) },
  ]);
  await page.setViewportSize({ width: 1000, height: 800 });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Why?");
  await hunkBar(page, "a.txt").focus();

  await expect(hint(page, "→", "Lines")).toBeInViewport({ ratio: 1 });
  await expectGoingOn(page);

  await page.keyboard.press("ArrowRight");

  await expect(hint(page, "M", "Comment")).toBeInViewport({ ratio: 1 });
  await expectGoingOn(page);

  await page.keyboard.press("t");

  await expect(hint(page, "D", "Resolve")).toBeInViewport({ ratio: 1 });
  await expectGoingOn(page);
});

test("while a comment asks before it's deleted, the strip names first the key that deletes it, and Escape, which keeps it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await page.keyboard.press("n");
  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await page.keyboard.press("Backspace");

  await expect(strip(page)).toHaveText(
    /^(?:⌫|Backspace) DeleteEsc Keep(?:↩|Enter) EditG Send to agentA ReviewV Reviewed(?:⌥↓ ⌥↑|Alt\+↓ Alt\+↑) File← Lines/u,
  );

  await page.keyboard.press("Escape");

  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Edit(?:⌫|Backspace) DeleteG Send to agentA ReviewV Reviewed(?:⌥↓ ⌥↑|Alt\+↓ Alt\+↑) File← Lines/u,
  );
  await expect(pending(page, "Why uppercase?")).toBeFocused();
});

test("the strip names the keys that work anywhere in the panel on a reply pending in the Pull request tab, as on it in its diff", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "Renamed it");
  await page.keyboard.press("p");
  await threadRow(page, "grace").focus();
  await page.keyboard.press("ArrowDown");
  await expect(pendingReply(pullIn(page), "Renamed it")).toBeFocused();

  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Edit(?:⌫|Backspace) Delete↓ ↑ Move→ DiffA ReviewT ThreadsN Comments/u,
  );
  await expect(hint(page, "F", "Files")).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("n");

  await expect(pendingReply(threadOf(page, "grace"), "Renamed it")).toBeFocused();
});

test("side by side, the strip names each arrow by where it goes from lines selected: to the other side, or from the removals', back to the hunk", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);
  // Wide enough for the shared daemon's Auto style to show diffs side by side.
  await page.setViewportSize({ width: 2300, height: 900 });
  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await page.keyboard.press("ArrowRight");

  await expect(hint(page, "→", "Side")).toBeVisible();
  await expect(hint(page, "← Esc", "Hunk")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(hint(page, "←", "Side")).toBeVisible();
  await expect(hint(page, "Esc", "Hunk")).toBeVisible();

  await page.keyboard.press("ArrowLeft");
  await expect(hint(page, "→", "Side")).toBeVisible();
  await page.keyboard.press("ArrowLeft");

  await expect(hint(page, "→", "Lines")).toBeVisible();
});
