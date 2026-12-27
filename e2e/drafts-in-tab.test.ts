import { sidebarTab } from "./commits";
import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { changeA, editor, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  pendingReply,
  pressOnRow,
  pullIn,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadRow,
  unfinishedReply,
} from "./threads";

const gone = { kind: "nowhere", why: "gone", path: "a.txt" } as const;

test("a reply written in its thread's row stays while another tab shows, and as its thread is resolved on GitHub, in a section that's collapsed, and one that's typed in then keeps focus", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: gone }]);

  await page.clock.install();
  await app.openPanel();
  await showPull(page);
  await pressOnRow(page, "grace", "Reply to thread");
  await expect(replyEditor(pullIn(page))).toBeFocused();
  await page.keyboard.type("So it's");
  await sidebarTab(page, "Files").click();
  await expect(replyEditor(page)).toHaveCount(0);
  await showPull(page);

  await expect(replyEditor(pullIn(page))).toHaveValue("So it's");
  await expect(replyEditor(page)).not.toBeFocused();

  github.threads = [threadBy("grace", { isResolved: true, resolvedBy: "grace" })];
  await page.clock.fastForward(60_000);

  await expect(sectionOf(page, "RESOLVED (1)")).toHaveAttribute("aria-expanded", "false");
  await expect(replyEditor(listedThread(page, "grace"))).toHaveValue("So it's");

  await replyEditor(page).click();
  github.threads = [threadBy("grace")];
  await page.clock.fastForward(60_000);
  await expect(threadRow(page, "grace")).toHaveAccessibleName(/, Unresolved/u);
  await page.keyboard.type(" heard");

  await expect(replyEditor(listedThread(page, "grace"))).toHaveValue("So it's heard");
});

test("starting a comment while a reply's written in its thread's row sets the reply aside there, unfinished, though another tab shows, or none", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: gone }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await showPull(page);
  await pressOnRow(page, "grace", "Reply to thread");
  await page.keyboard.type("So it's");
  await sidebarTab(page, "Files").click();
  await button(page, "Hide sidebar").click();
  await startComment(page, "BRAVO");

  await expect(editor(page)).toBeFocused();
  await expect(button(page, "Review (1)")).toBeVisible();

  await button(page, "Show sidebar").click();
  await showPull(page);

  const aside = unfinishedReply(listedThread(page, "grace"), "So it's");

  await expect(aside).toContainText("Unfinished");
  await buttonIn(aside, "Edit reply").click();

  await expect(replyEditor(listedThread(page, "grace"))).toBeFocused();
  await expect(buttonIn(pullIn(page), "Save reply")).toHaveText("Add reply");

  await replyEditor(page).fill("So it's heard");
  await page.keyboard.press("Enter");

  await expect(pendingReply(listedThread(page, "grace"), "So it's heard")).toBeFocused();
});

test("a reply pending to a thread that's gone from GitHub is edited where the Pull request tab lists it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: gone },
    { thread: threadBy("linus"), place: gone },
  ]);

  await page.clock.install();
  await app.openPanel();
  await showPull(page);
  await pressOnRow(page, "grace", "Reply to thread");
  await page.keyboard.type("So it's heard");
  await page.keyboard.press("Enter");
  await expect(pendingReply(listedThread(page, "grace"), "So it's heard")).toBeVisible();
  github.threads = github.threads.filter(({ id }) => id !== "grace");
  await page.clock.fastForward(60_000);

  const strays = pullIn(page).getByRole("list", { name: "Replies to deleted threads" });

  await buttonIn(pendingReply(strays, "So it's heard"), "Edit reply").click();

  await expect(replyEditor(strays)).toBeFocused();

  await replyEditor(strays).fill("So it's seen");
  await page.keyboard.press("Enter");

  await expect(pendingReply(strays, "So it's seen")).toBeFocused();
});
