import type { Locator, Page } from "@playwright/test";

import type { ThreadComment } from "../shared/pull-threads";
import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import { box, line, openFile, row } from "./panel";
import { changeA, editor, pending, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  onSide,
  pendingReply,
  replyEditor,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const hour = 60 * 60 * 1000;

// As many comments by grace, each an hour after the one before, and each saying which it is, but for
// what's given of some, by which they are.
function discussion(
  count: number,
  given: Readonly<Record<number, Partial<ThreadComment>>> = {},
): ThreadComment[] {
  return Array.from({ length: count }, (_, at) =>
    threadComment({
      id: `c${at + 1}`,
      author: "grace",
      written: Date.now() - (count - at) * hour,
      body: `Comment ${at + 1}.`,
      ...given[at + 1],
    }),
  );
}

// The comments of the thread that show, of those that say which they are.
function commentsIn(shown: Locator): Locator {
  return shown.getByText(/^Comment \d+\.$/u);
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: { defaultView: { getComputedStyle: (element: Styled) => { color: string } } };
}

async function colorOf(shown: Locator): Promise<string> {
  const color = await shown.evaluate(
    (element: Styled) => element.ownerDocument.defaultView.getComputedStyle(element).color,
  );

  return color;
}

// How tall it is, for expect.poll.
function heightOf(shown: Locator): () => Promise<number> {
  return async () => {
    const { height } = await box(shown);

    return height;
  };
}

// Whether a bar's at the start of the numbers of the line with the text, for expect.poll.
function isMarked(page: Page, text: string): () => Promise<boolean> {
  return async () => {
    const { x, y, height } = await box(line(page, text).last().locator(".."));

    return page.evaluate<boolean>(
      `document.elementsFromPoint(${x + 1}, ${y + height / 2}).some((each) => each.offsetWidth === 3)`,
    );
  };
}

test("the viewer's comments in a thread are marked as theirs, and no one else's", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", { comments: discussion(2, { 2: { author: "ada" } }) }),
      place: onLine(2),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(threadOf(page, "grace")).toContainText(
    /^“Comment 1\.”\. Last by ada: “Comment 2\.”grace\s*2h ago.*Comment 1\.\s*ada \(you\)\s*1h ago\s*Comment 2\./su,
  );
});

test("a thread's buttons have no background, and Resolve and Send to agent are dimmer than Reply until the pointer's over them", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");
  const label = shown.getByText("Resolve", { exact: true });

  const bright = await colorOf(shown.getByText("Reply", { exact: true }));

  await expect(label).not.toHaveCSS("color", bright);
  await expect(shown.getByText("Send to agent", { exact: true })).not.toHaveCSS("color", bright);
  await expect(buttonIn(shown, "Resolve thread")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await buttonIn(shown, "Resolve thread").hover();

  await expect(label).toHaveCSS("color", bright);
});

test("a pending comment, and a pending reply, show as Markdown, as they'll be read, with an edge of their own", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Why **uppercase**?");
  await editor(page).press("Enter");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's `heard`");
  await replyEditor(page).press("Enter");

  await expect(pending(page, "Why uppercase?")).toHaveCSS("border-left-width", "3px");
  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toHaveCSS(
    "border-left-width",
    "3px",
  );
  await expect(page.locator("strong", { hasText: "uppercase" })).toBeVisible();
  await expect(page.locator("code", { hasText: "heard" })).toBeVisible();
  await expect(threadOf(page, "grace")).toHaveCSS("border-left-width", "1px");
});

test("a thread with more than five comments shows its first and its last two, with how many are between, and how many of those are new, which shows them", async ({
  app,
  page,
  repository,
}) => {
  const comments = discussion(8, { 3: { author: "ada" } });

  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { comments }), place: onLine(2) },
    {
      thread: threadBy("linus", { comments: discussion(5, { 1: { author: "linus" } }) }),
      place: onLine(4),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await expect(commentsIn(shown)).toHaveText(["Comment 1.", "Comment 7.", "Comment 8."]);
  await expect(commentsIn(threadOf(page, "linus"))).toHaveCount(5);

  await buttonIn(shown, "Show 5 more comments, 3 new").click();

  await expect(commentsIn(shown)).toHaveCount(8);
  await expect(shown).toBeFocused();
});

test("with focus on a long thread, arrow right shows all of it, as the strip of keys says while there's more", async ({
  app,
  page,
  repository,
}) => {
  const long = Array.from({ length: 30 }, (_, at) => `Line ${at + 1}`).join("\n\n");

  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", { comments: discussion(7, { 6: { body: long, author: "ada" } }) }),
      place: onLine(2),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await expect(buttonIn(shown, "Show more")).toBeVisible();
  await shown.focus();
  await expect(hint(page, "→", "Show more")).toBeVisible();
  await page.keyboard.press("ArrowRight");

  await expect(commentsIn(shown)).toHaveCount(6);
  await expect(buttonIn(shown, "Show more")).toHaveCount(0);
  await expect(hint(page, "→", "Show more")).toHaveCount(0);
  await expect(shown).toBeFocused();
});

test("a long comment is cut short, with Show more, which shows all of it, but not the last of those new to the viewer", async ({
  app,
  page,
  repository,
}) => {
  const long = Array.from({ length: 30 }, (_, at) => `Line ${at + 1}`).join("\n\n");

  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", {
        comments: discussion(1, { 1: { body: long, written: Date.now() - 3 * hour } }),
      }),
      place: onLine(2),
    },
    {
      thread: threadBy("linus", {
        comments: discussion(2, { 1: { author: "ada" }, 2: { author: "linus", body: long } }),
      }),
      place: onLine(4),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const cut = threadOf(page, "grace");
  const whole = threadOf(page, "ada");
  const { height } = await box(line(page, "BRAVO"));

  await expect(buttonIn(cut, "Show more")).toBeVisible();
  await expect(whole.getByText("Line 30", { exact: true })).toBeVisible();
  await expect(buttonIn(whole, "Show more")).toHaveCount(0);
  await expect.poll(heightOf(cut)).toBeLessThan(18 * height);

  await buttonIn(cut, "Show more").click();

  await expect(buttonIn(cut, "Show more")).toHaveCount(0);
  await expect.poll(heightOf(cut)).toBeGreaterThan(30 * height);
});

test("what a comment has in a <details> is folded to its summary, which unfolds it, and a tag GitHub doesn't know shows as it's written", async ({
  app,
  page,
  repository,
}) => {
  const body =
    "Give a Promise<void>.\n\n<details><summary>The trace</summary>\n\nIt **hangs** here.\n\n</details>\n\nWhy?";

  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace", { body }), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");
  const folded = shown.getByText("It hangs here.", { exact: true });

  await expect(shown.getByText("Give a Promise<void>.", { exact: true })).toBeVisible();
  await expect(shown.getByText("Why?", { exact: true })).toBeVisible();
  await expect(folded).toHaveCount(0);

  await buttonIn(shown, "The trace").click();
  await expect(folded).toBeVisible();

  await buttonIn(shown, "The trace").click();
  await expect(folded).toHaveCount(0);
});

test("the lines of a thread on several are marked at the start of their numbers while the pointer's over it, or it has focus, or its row in the sidebar does", async ({
  app,
  page,
  repository,
}) => {
  const from = { path: "a.txt", side: "new" } as const;

  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace"),
      place: { kind: "lines", on: [{ ...from, line: 3, start: { side: "new", line: 2 } }] },
    },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await expect(shown).toContainText("Lines 2–3");
  await row(page, "MODIFIED FILES (1)", "a.txt").hover();
  await expect.poll(isMarked(page, "alpha")).toBe(false);

  await shown.hover();
  await expect.poll(isMarked(page, "alpha")).toBe(true);
  await expect.poll(isMarked(page, "BRAVO")).toBe(true);
  await expect.poll(isMarked(page, "kept")).toBe(false);

  await threadOf(page, "linus").hover();
  await expect.poll(isMarked(page, "alpha")).toBe(false);

  await shown.focus();
  await expect.poll(isMarked(page, "alpha")).toBe(true);

  await threadOf(page, "linus").focus();
  await expect.poll(isMarked(page, "alpha")).toBe(false);

  await showPull(page);
  await threadRow(page, "grace").focus();
  await expect.poll(isMarked(page, "alpha")).toBe(true);
});

test("a thread's name says which it is of those to resolve, who by, where, and how many comments it has, and resolving it is read out", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { comments: discussion(3) }), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 3) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const linus = threadOf(page, "linus");

  await expect(threadOf(page, "grace")).toHaveAccessibleName(
    "Unresolved thread 1 of 2 by grace, line 2 of a.txt, 3 comments",
  );
  await expect(linus).toHaveAccessibleName(
    "Unresolved thread 2 of 2 by linus, line 3 of a.txt, 1 comment",
  );

  await buttonIn(linus, "Resolve thread").click();

  await expect(linus).toHaveAccessibleName("Resolved thread by linus, line 3 of a.txt, 1 comment");
  await expect(
    page.locator("[aria-live=polite]").getByText("Thread resolved, 1 unresolved", { exact: true }),
  ).toBeAttached();
});
