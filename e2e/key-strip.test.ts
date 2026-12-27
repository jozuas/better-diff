import { expect, test } from "./fixtures";
import { changeTwoHunks, heading, hint, hunkBar, strip } from "./keyboard";
import { box, button, line, openFile } from "./panel";
import { changeA } from "./review";
import { answerGitHub, onLine, threadBy, threadOf } from "./threads";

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
