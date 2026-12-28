import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { hint, strip } from "./keyboard";
import { line, openFile } from "./panel";
import { answerWith, changeA, changeAAndB, saveWithEnter } from "./review";
import {
  answerGitHub,
  buttonIn,
  leaveList,
  listedThread,
  onLine,
  onSide,
  pendingReply,
  pullIn,
  pullTab,
  reply,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const gone = { kind: "nowhere", why: "gone", path: "a.txt" } as const;

test("the arrows move focus through what the Pull request tab lists, each thread reached showing in its diff, and arrow right goes into it there, and arrow left back to its row", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
    { thread: threadBy("ken", { isResolved: true }), place: onLine(1, "b.txt") },
  ]);
  await app.openPanel();
  await expect(pullTab(page)).toBeVisible();
  await page.keyboard.press("p");
  await expect(buttonIn(pullIn(page), "#12 Fix the login")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "grace")).toBeFocused();
  await expect(threadOf(page, "grace")).toBeInViewport();

  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "linus")).toBeFocused();
  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(line(page, "TWO")).toBeVisible();
  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) ReplyD ResolveG Send to agent→ Diff↓ ↑ Move(?:A Review)?T ThreadsO GitHub(?:⌥|Alt\+)↓ (?:⌥|Alt\+)↑ Section/u,
  );

  await page.keyboard.press("ArrowRight");

  await expect(threadOf(page, "linus")).toBeFocused();

  await page.keyboard.press("ArrowLeft");

  await expect(threadRow(page, "linus")).toBeFocused();

  await page.keyboard.press("Alt+ArrowDown");

  await expect(sectionOf(page, "RESOLVED (1)")).toBeFocused();
  await expect(hint(page, "→", "Expand")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "ken")).toBeFocused();
  await expect(buttonIn(threadOf(page, "ken"), "Resolved")).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await page.keyboard.press("Alt+ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Alt+ArrowUp");
  await page.keyboard.press("ArrowUp");

  await expect(buttonIn(pullIn(page), "#12 Fix the login")).toBeFocused();
  await expect(threadRow(page, "ken")).toHaveCount(0);
});

test("Enter on a thread's row replies under its line, or in the row where no diff shows it, with focus on the reply's row under it once that's saved, and arrow right unfolds such a one, and arrow left folds it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: gone },
  ]);
  await app.openPanel();
  await showPull(page);
  await page.keyboard.press("p");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(replyEditor(threadOf(page, "grace"))).toBeFocused();
  await page.keyboard.type("So it's heard");
  await page.keyboard.press("Enter");

  await expect(pendingReply(listedThread(page, "grace"), "So it's heard")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");

  await expect(threadRow(page, "linus")).toBeFocused();
  await expect(threadRow(page, "linus")).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("ArrowLeft");

  await expect(threadRow(page, "linus")).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await expect(replyEditor(listedThread(page, "linus"))).toBeFocused();
  await page.keyboard.type("Gone since");
  await page.keyboard.press("Enter");

  await expect(pendingReply(listedThread(page, "linus"), "Gone since")).toBeFocused();
});

test("M and R reply to a thread, as Enter does, with focus on it under its line, or on its row, with focus back there, or on the reply's own row, once that's saved", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();
  await page.keyboard.press("m");

  await expect(replyEditor(page)).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("r");

  await expect(replyEditor(page)).toBeFocused();
  await expect(replyEditor(page)).toHaveValue("");

  await page.keyboard.type("So it's heard");
  await saveWithEnter(page);

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await expect(pullTab(page)).toBeVisible();
  await page.keyboard.press("p");
  await threadRow(page, "grace").focus();
  await page.keyboard.press("m");

  await expect(replyEditor(page)).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(threadRow(page, "grace")).toBeFocused();

  await page.keyboard.press("r");

  await expect(replyEditor(page)).toBeFocused();

  await page.keyboard.type("And read");
  await saveWithEnter(page);

  await expect(pendingReply(listedThread(page, "grace"), "And read")).toBeFocused();
  await expect(pendingReply(threadOf(page, "grace"), "And read")).toBeVisible();
});

test("Escape asks before it discards what's written of a reply in a thread's row, and once it's discarded, focus is back on the row", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("linus"), place: gone }]);
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "linus").click();
  await page.keyboard.press("Enter");
  await expect(replyEditor(listedThread(page, "linus"))).toBeFocused();
  await page.keyboard.type("Gone since");
  await page.keyboard.press("Escape");

  await expect(buttonIn(listedThread(page, "linus"), "Discard draft?")).toBeVisible();
  await expect(replyEditor(page)).toHaveValue("Gone since");

  await answerWith(page, "Escape");

  await expect(replyEditor(page)).toHaveCount(0);
  await expect(threadRow(page, "linus")).toBeFocused();
});

test("a reply deleted under its thread's row, with its key or its button, leaves focus on the row, rather than on the next thread's", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onLine(4) },
  ]);
  await app.openPanel();
  await reply(page, "grace", "So it's heard");
  await reply(page, "grace", "And so is this");
  await showPull(page);

  const row = listedThread(page, "grace");

  await pendingReply(row, "So it's heard").focus();
  await page.keyboard.press("Backspace");
  await answerWith(page, "Backspace");

  await expect(pendingReply(row, "So it's heard")).toHaveCount(0);
  await expect(threadRow(page, "grace")).toBeFocused();

  await buttonIn(pendingReply(row, "And so is this"), "Delete reply").click();
  await buttonIn(pendingReply(row, "And so is this"), "Confirm delete?").click();

  await expect(pendingReply(row, "And so is this")).toHaveCount(0);
  await expect(threadRow(page, "grace")).toBeFocused();
});

test("T and Shift+T go on from the thread whose row has focus, and N from the reply pending there that has it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("ken"), place: onSide("new", 5) },
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await reply(page, "grace", "So it's heard");
  await reply(page, "ken", "It's a list");
  await showPull(page);
  await threadRow(page, "ken").click();
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();

  await threadRow(page, "ken").focus();
  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "grace")).toBeFocused();

  await pendingReply(listedThread(page, "grace"), "So it's heard").focus();
  await page.keyboard.press("n");

  await expect(pendingReply(threadOf(page, "ken"), "It's a list")).toBeFocused();
});

test("the row of the thread T and Shift+T move focus to in the diff scrolls into view", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const readers = Array.from({ length: 30 }, (_, index) => `reader-${index + 10}`);

  await answerGitHub(
    page,
    readers.map((reader) => ({ thread: threadBy(reader), place: onLine(2) })),
  );
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "reader-10").focus();
  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "reader-39")).toBeFocused();
  await expect(threadRow(page, "reader-39")).toBeInViewport({ ratio: 1 });
  await expect(threadRow(page, "reader-10")).not.toBeInViewport();

  await page.keyboard.press("t");

  await expect(threadOf(page, "reader-10")).toBeFocused();
  await expect(threadRow(page, "reader-10")).toBeInViewport({ ratio: 1 });
});

test("D resolves a thread on its row, which stays where it is, marked Resolved, with focus on it, so that D again undoes it, and moves to its section once focus leaves it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onLine(4) },
  ]);

  await app.openPanel();
  await showPull(page);
  await threadRow(page, "grace").click();
  await leaveList(page);
  await page.keyboard.press("d");

  await expect(threadRow(page, "grace")).toContainText("Resolved");
  await expect(threadRow(page, "grace")).toBeFocused();
  await expect(sectionOf(page, "UNRESOLVED (2)")).toBeVisible();

  await page.keyboard.press("d");

  await expect(threadRow(page, "grace")).not.toContainText("Resolved");
  await expect
    .poll(() => github.asked)
    .toMatchObject([{ isResolved: true }, { isResolved: false }]);

  await page.keyboard.press("d");
  await expect(threadRow(page, "grace")).toContainText("Resolved");
  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "linus")).toBeFocused();
  await expect(sectionOf(page, "UNRESOLVED (1)")).toBeVisible();
  await expect(sectionOf(page, "RESOLVED (1)")).toBeVisible();
  await expect(threadRow(page, "grace")).toHaveCount(0);
});

test("a thread's row keeps focus as it's answered and resolved on GitHub, and once it's deleted there, focus moves to what takes its place", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onLine(4) },
  ]);

  await app.openPanel();
  await showPull(page);
  await threadRow(page, "grace").click();

  github.threads = [
    threadBy("grace", {
      isResolved: true,
      resolvedBy: "octo",
      comments: [
        threadComment({ author: "grace" }),
        threadComment({ id: "c2", author: "ken", body: "Done" }),
      ],
    }),
    threadBy("linus"),
  ];
  await page.clock.fastForward(60_000);

  await expect(threadRow(page, "grace")).toContainText(/Resolved.*ken Done/su);
  await expect(threadRow(page, "grace")).toBeFocused();

  github.threads = [threadBy("linus")];
  await page.clock.fastForward(60_000);

  await expect(threadRow(page, "grace")).toHaveCount(0);
  await expect(threadRow(page, "linus")).toBeFocused();
});
