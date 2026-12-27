import { saying } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, hint, hunkBar } from "./keyboard";
import { openFile } from "./panel";
import { openOverview, openPullOf, pullBar, reviewBy } from "./pull-overview";
import { changeA } from "./review";
import { answerGitHub, onLine, threadBy, threadOf } from "./threads";

test("with focus on a thread, arrow right unfolds all its comments have in a <details>, in one another too, and arrow left folds it back before it goes back to its lines", async ({
  app,
  page,
  repository,
}) => {
  const inner = "<details><summary>All of it</summary>\n\nAt line 40.\n\n</details>";
  const body = `Slow.\n\n<details><summary>The trace</summary>\n\nIt hangs here.\n\n${inner}\n\n</details>`;

  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace", { body }), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await shown.focus();
  await expect(hint(page, "→", "Show more")).toBeVisible();
  await page.keyboard.press("ArrowRight");

  await expect(shown.getByText("It hangs here.", { exact: true })).toBeVisible();
  await expect(shown.getByText("At line 40.", { exact: true })).toBeVisible();
  await expect(shown).toBeFocused();
  await expect(hint(page, "→", "Show more")).toHaveCount(0);
  await expect(hint(page, "←", "Fold")).toBeVisible();

  await page.keyboard.press("ArrowLeft");

  await expect(shown.getByText("It hangs here.", { exact: true })).toHaveCount(0);
  await expect(shown).toBeFocused();

  await page.keyboard.press("ArrowLeft");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
});

test("E in the overview unfolds what the description has in a <details>, or a review does, and folds it back", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const body = "Why:\n\n<details><summary>The trace</summary>\n\nIt hangs here.\n\n</details>";
  const pull = await openPullOf(repository, pullRequest, { body });

  await pull.review({
    author: "grace",
    state: "CHANGES_REQUESTED",
    body: body.replace("hangs", "stops"),
  });
  await openOverview(page, app, pull);
  await fileBar(page, "COMMITTED a.txt").focus();
  await page.keyboard.press("ArrowUp");
  await expect(reviewBy(page, "grace")).toBeFocused();
  await page.keyboard.press("e");

  await expect(saying(page, "It stops here.")).toBeVisible();
  await expect(saying(page, "It hangs here.")).toHaveCount(0);

  await page.keyboard.press("ArrowUp");
  await expect(pullBar(page)).toBeFocused();
  await expect(hint(page, "E", "Show more")).toBeVisible();
  await page.keyboard.press("e");

  await expect(saying(page, "It hangs here.")).toBeVisible();
  await expect(hint(page, "E", "Show less")).toBeVisible();

  await page.keyboard.press("e");

  await expect(saying(page, "It hangs here.")).toHaveCount(0);
  await expect(saying(page, "It stops here.")).toBeVisible();
  await expect(hint(page, "E", "Show more")).toBeVisible();
});
