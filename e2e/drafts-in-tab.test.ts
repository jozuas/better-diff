import { writeFile } from "../test/repository";
import { sidebarTab } from "./commits";
import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { changeA, editor, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onSide,
  pendingReply,
  pressOnRow,
  pullIn,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const discard = "Discard draft?";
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
  await expect(threadRow(page, "grace")).not.toHaveAccessibleName(/resolved/iu);
  await page.keyboard.type(" heard");

  await expect(replyEditor(listedThread(page, "grace"))).toHaveValue("So it's heard");
});

test("starting a comment while a reply's written in its thread's row goes to that, showing the sidebar and the Pull request tab, where Escape discards it, with focus on the row", async ({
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
  await page.keyboard.type("So it's heard");
  await sidebarTab(page, "Files").click();
  await button(page, "Hide sidebar").click();
  await startComment(page, "BRAVO");

  await expect(replyEditor(pullIn(page))).toBeFocused();
  await expect(replyEditor(page)).toHaveValue("So it's heard");
  await expect(buttonIn(pullIn(page), discard)).toBeVisible();
  await expect(editor(page)).toHaveCount(0);

  await page.keyboard.press("Escape");

  await expect(replyEditor(page)).toHaveCount(0);
  await expect(threadRow(page, "grace")).toBeFocused();
});

test("a reply being written to a thread whose line is gone from the diffs goes on in the thread's row, once another comment's started", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's heard");
  github.places.set("grace", gone);
  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\ndelta\n");
  await expect(button(page, "Discard reply")).toBeVisible();
  await startComment(page, "Bravo");

  await expect(replyEditor(listedThread(page, "grace"))).toBeFocused();
  await expect(replyEditor(page)).toHaveValue("So it's heard");
  await expect(button(page, "Discard reply")).toHaveCount(0);
  await expect(buttonIn(pullIn(page), discard)).toBeVisible();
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

  const strays = pullIn(page).getByRole("list", { name: "Its thread is gone" });

  await buttonIn(pendingReply(strays, "So it's heard"), "Edit reply").click();

  await expect(replyEditor(strays)).toBeFocused();

  await replyEditor(strays).fill("So it's seen");
  await page.keyboard.press("Enter");

  await expect(pendingReply(strays, "So it's seen")).toBeFocused();
});
