import type { Locator } from "@playwright/test";

import type { ThreadComment } from "../shared/pull-threads";
import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { changeA, editor, pending, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  pendingReply,
  replyEditor,
  threadBy,
  threadOf,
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
    /^grace\s*2h ago.*Comment 1\.\s*ada \(you\)\s*1h ago\s*Comment 2\./su,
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
