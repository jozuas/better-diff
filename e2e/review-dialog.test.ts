import type { Locator, Page } from "@playwright/test";

import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import {
  confirmButton,
  notice,
  onPull,
  openEmptyReview,
  postAs,
  postButton,
  postQuestion,
  verdictOption,
} from "./posting";
import type { OnPull } from "./posting";
import {
  agentItem,
  agentMenu,
  answerWith,
  comment,
  messageBox,
  openReview,
  pending,
  review,
  sendButton,
} from "./review";
import { onSide, pendingReply, reply, threadBy } from "./threads";

// The branch's pull request, someone else's, with a thread by grace on the line `delta`.
async function onThreaded(page: Page): Promise<OnPull> {
  const pull = await onPull(page, {
    read: threadsRead({ threads: [threadBy("grace")] }),
    threadPlaces: [["grace", onSide("new", 5)]],
    post: () => ({
      kind: "stopped",
      why: "pending",
      url: "https://github.com/octo/sample/pull/12/files",
    }),
  });

  return pull;
}

function discardButton(opened: Locator): Locator {
  return opened.getByRole("button", { name: "Discard review", exact: true });
}

// Presses the keys for each of the stops in turn, which moves focus to it, and the strip says what Enter
// does there.
async function goesTo(
  page: Page,
  keys: string,
  stops: readonly [Locator, string][],
): Promise<void> {
  const [next, ...others] = stops;

  if (next !== undefined) {
    const [stop, does] = next;

    await page.keyboard.press(keys);
    await expect(stop).toBeFocused();
    await expect(hint(page, "↩|Enter", does)).toBeVisible();
    await goesTo(page, keys, others);
  }
}

test("goes round all the review has with Tab, its message, the verdict, what's pending, its buttons, and what's said at its top, and back round with Shift+Tab, and the strip says what Enter does on each", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThreaded(page);
  await app.openPanel();
  await agents.start("Reviewer");
  await comment(page, "BRAVO", "Why uppercase?");
  await reply(page, "grace", "Renamed it");

  const opened = await openReview(page, 2);

  await postAs(opened, "Comment", "Post 1 comment and 1 reply to octo/sample #12, as ada?");

  const said = notice(opened, "Nothing was posted");

  await expect(said).toBeVisible();
  await expect(postButton(opened)).toBeEnabled();
  await messageBox(opened).focus();

  const message: [Locator, string] = [messageBox(opened), "Post comment\u2026"];

  const others: [Locator, string][] = [
    [verdictOption(opened, "Comment"), "Post comment\u2026"],
    [pending(opened, "Why uppercase?"), "Edit"],
    [pendingReply(opened, "Renamed it"), "Edit"],
    [discardButton(opened), "Discard review"],
    [sendButton(opened), "Send to agent\u2026"],
    [postButton(opened), "Post comment\u2026"],
    [said.getByRole("link", { name: "Open on GitHub", exact: true }), "Open on GitHub"],
    [said.getByRole("button", { name: "Dismiss", exact: true }), "Dismiss"],
  ];

  await goesTo(page, "Tab", [...others, message]);

  await goesTo(page, "Shift+Tab", [...others.toReversed(), message]);

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(said).toHaveCount(0);
  await expect(messageBox(opened)).toBeFocused();
  await expect(review(page)).toBeVisible();
});

test("moves focus from the last thing the review lists to its last button with the arrow down, and back with the arrow up, and passes over those that can't be pressed", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();

  const empty = await openEmptyReview(page);

  await expect(postButton(empty)).toBeDisabled();
  await expect(hint(page, "↓", "Verdict")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(verdictOption(empty, "Comment")).toBeFocused();
  await expect(hint(page, "↓", "Buttons")).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(verdictOption(empty, "Comment")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(messageBox(empty)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(empty).toHaveCount(0);

  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(postButton(opened)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
});

test("moves focus up from the start of the message to what's said over it with the arrow up, from one link or button to another, and back to the message with the arrow down", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onThreaded(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(hint(page, "↑", "Notice")).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(messageBox(opened)).toBeFocused();
  await postAs(opened, "Comment", "Post 1 comment to octo/sample #12, as ada?");

  const said = notice(opened, "Nothing was posted");
  const link = said.getByRole("link", { name: "Open on GitHub", exact: true });
  const dismiss = said.getByRole("button", { name: "Dismiss", exact: true });

  await expect(said).toBeVisible();
  await messageBox(opened).focus();
  await expect(hint(page, "↑", "Notice")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(dismiss).toBeFocused();
  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(link).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(link).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(dismiss).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(messageBox(opened)).toBeFocused();
});

test("presses the review's second button with Shift and the key that presses its first, from anywhere in the review, as its tip and the strip of keys say", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(sendButton(opened)).toBeEnabled();
  await expect(hint(page, "⇧⌘↩|Ctrl\\+Shift\\+Enter", "Send to agent…")).toBeVisible();
  await sendButton(opened).hover();
  await expect(sendButton(opened).getByText(/^(?:⇧⌘↩|Ctrl\+Shift\+Enter)$/u)).toBeVisible();
  await postButton(opened).hover();
  await expect(postButton(opened).getByText(/^(?:⌘↩|Ctrl\+Enter)$/u)).toBeVisible();

  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);
  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("");

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "⇧⌘↩|Ctrl\\+Shift\\+Enter", "Send to agent…")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await answerWith(page, "Enter");

  await expect.poll(reviewer.sent).toHaveLength(1);
  await expect(opened).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});

test("asks to post the review of the viewer's own pull request with its second button's key, and answers with the same", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: threadsRead({ threads: [], isOwn: true }) });

  await app.openPanel();
  await agents.start("Reviewer");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(hint(page, "↩|Enter", "Send to agent…")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(postQuestion(opened)).toHaveText("Post 1 comment to octo/sample #12, as ada?");
  await expect(messageBox(opened)).toBeFocused();
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");

  await expect(opened).toHaveCount(0);
  expect(pull.posts).toHaveLength(1);
});

test("the question asked before a review's posted, asked from what it lists, has focus on what answers it, as the strip of keys says, and once it's taken back, focus is back there", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await verdictOption(opened, "Request changes").click();
  await page.keyboard.press("ArrowDown");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "⌘↩|Ctrl\\+Enter", "Request changes…")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(confirmButton(opened, "Request changes")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Request changes")).toBeVisible();
  await expect(hint(page, "Esc", "Cancel")).toBeVisible();

  await page.keyboard.press("ArrowUp");
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "⌘↩|Ctrl\\+Enter", "Request changes")).toBeVisible();
  await expect(hint(page, "Esc", "Cancel")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(confirmButton(opened, "Request changes")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(postQuestion(opened)).toHaveCount(0);
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Edit")).toBeVisible();
  await expect(hint(page, "Esc", "Close")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(confirmButton(opened, "Request changes")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(opened.getByRole("button", { name: "Cancel posting", exact: true })).toBeFocused();
  await expect(hint(page, "↩|Enter", "Cancel")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(opened).toHaveCount(0);
  expect(pull.posts).toMatchObject([{ verdict: "REQUEST_CHANGES" }]);
});
