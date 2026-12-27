import type { Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import { button } from "./panel";
import { confirmButton, notice, onPull, postAs, postButton, postQuestion } from "./posting";
import { messageBox, openReview, review } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onSide,
  pendingReply,
  reply,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const resolves = "Resolves once posted";

// Starts a reply to the author's thread, under its line, and writes it.
async function writeReply(page: Page, author: string, body: string): Promise<void> {
  await buttonIn(threadOf(page, author), "Reply to thread").click();
  await replyEditor(page).fill(body);
}

test("a reply saved with Reply and resolve, or ⌘Enter, says that it resolves its thread once it's posted, under the thread, in its row and in the review", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");

  await expect(hint(page, "↩|Enter", "Add reply")).toBeVisible();
  await expect(hint(page, "⌘↩|Ctrl\\+Enter", "Reply and resolve")).toBeVisible();

  await buttonIn(threadOf(page, "grace"), "Reply and resolve").click();

  const shown = pendingReply(threadOf(page, "grace"), "Renamed it");

  await expect(shown).toContainText(resolves);
  await expect(buttonIn(threadOf(page, "grace"), "Resolve thread")).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(pendingReply(opened, "Renamed it")).toContainText(resolves);
  await page.keyboard.press("Escape");
  await expect(review(page)).toBeHidden();
  await showPull(page);
  await expect(pendingReply(listedThread(page, "grace"), "Renamed it")).toContainText(resolves);

  await expect
    .poll(() => github.replies)
    .toMatchObject([
      { kind: "add", reply: { thread: "grace", body: "Renamed it", resolves: ["grace's"] } },
    ]);
  expect(github.asked).toStrictEqual([]);
});

test("an edit of a reply saved with Save, or Enter, keeps whether it resolves its thread, and the button beside it, or its key, changes that", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");
  await buttonIn(pendingReply(page, "Renamed it"), "Edit reply").click();
  await replyEditor(page).fill("Renamed both");

  await expect(hint(page, "⇧⌘↩|Ctrl\\+Shift\\+Enter", "Save, don't resolve")).toBeVisible();
  await expect(buttonIn(threadOf(page, "grace"), "Save and resolve")).toHaveCount(0);

  await page.keyboard.press("Enter");

  const edited = pendingReply(threadOf(page, "grace"), "Renamed both");

  await expect(edited).toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await buttonIn(threadOf(page, "grace"), "Save, don't resolve").click();

  await expect(edited).toBeVisible();
  await expect(edited).not.toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(edited).not.toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(edited).toContainText(resolves);

  await buttonIn(edited, "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Shift+Enter");

  await expect(edited).not.toContainText(resolves);
  await expect
    .poll(() => github.replies.map((change) => "resolves" in change))
    .toStrictEqual([false, true, false, false, true, false]);
});

test("a reply to a thread the viewer can't resolve, or that's resolved, has no Reply and resolve, and ⌘Enter saves it as Enter does", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { canResolve: false }), place: onSide("new", 3) },
    { thread: threadBy("linus", { isResolved: true }), place: onSide("new", 5) },
  ]);
  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");

  await expect(button(page, "Save reply")).toBeVisible();
  await expect(button(page, "Reply and resolve")).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(pendingReply(page, "Renamed it")).toBeVisible();
  await expect(pendingReply(page, "Renamed it")).not.toContainText(resolves);

  await threadOf(page, "linus")
    .getByRole("button", { name: /^Resolved/u })
    .click();
  await writeReply(page, "linus", "Too late");

  await expect(button(page, "Save reply")).toBeVisible();
  await expect(button(page, "Reply and resolve")).toHaveCount(0);
});

// The thread `t1`, by grace, with the comments after hers.
function threadWith(...comments: Parameters<typeof threadComment>[0][]) {
  return threadsRead({
    threads: [
      pullThread({
        comments: [threadComment({ author: "grace" }), ...comments.map(threadComment)],
      }),
    ],
  });
}

test("a review whose replies resolve threads asks how many, and says how many it did", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
  });

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");
  await postAs(
    await openReview(page, 1),
    "Comment",
    "Post 1 reply to octo/sample #12, and resolve 1 thread, as ada?",
  );

  await expect(
    page.getByText("Posted 1 reply to pull request #12, and resolved 1 thread.", { exact: true }),
  ).toBeVisible();
  await expect(review(page)).toBeHidden();
  expect(pull.posts).toMatchObject([{ replies: [{ thread: "t1", resolves: ["c1"] }] }]);
});

test("a reply says that it won't resolve its thread once someone else has written in that, and the question that asks to post it does, until it's saved again to", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
  });

  await app.openPanel();
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");

  const shown = pendingReply(threadOf(page, "grace"), "Renamed it");

  await expect(shown).toContainText(resolves);
  pull.change({ read: threadWith({ id: "c2", author: "linus", body: "And here?" }) });
  await page.reload();
  await expect(shown).toContainText("Won't resolve: linus has written since");

  const opened = await openReview(page, 1);

  await expect(pendingReply(opened, "Renamed it")).toContainText(
    "Won't resolve: linus has written since",
  );
  await postButton(opened).click();
  await expect(postQuestion(opened)).toContainText("Post 1 reply to octo/sample #12, as ada?");
  await expect(postQuestion(opened)).toContainText(
    "1 thread won't be resolved: linus has written since",
  );

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(review(page)).toBeHidden();
  await buttonIn(shown, "Edit reply").click();
  await buttonIn(threadOf(page, "grace"), "Save and resolve").click();

  await expect(shown).toContainText(resolves);
});

test("a thread that wasn't resolved with its reply is said to be, with why, and a link that shows it, where D resolves it", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, {
    read: threadWith(),
    threadPlaces: [["t1", onSide("new", 3)]],
    post: () => ({
      kind: "posted",
      url: "https://github.com/octo/sample/pull/12#pullrequestreview-1",
      comments: 0,
      replies: 1,
      left: [],
      resolved: 0,
      unresolved: [{ thread: "t1", why: { kind: "refused", reason: "Resource not accessible" } }],
    }),
  });

  await app.openPanel();
  await reply(page, "grace", "Thanks");
  await buttonIn(pendingReply(page, "Thanks"), "Edit reply").click();
  await page.keyboard.press("ControlOrMeta+Enter");
  await postAs(await openReview(page, 1), "Comment", "and resolve 1 thread, as ada?");

  const said = notice(
    review(page),
    "Posted 1 reply. 1 thread wasn't resolved: Resource not accessible.",
  );

  await expect(said).toBeVisible();
  await said.getByRole("button", { name: /^Show thread on a\.txt/u }).click();

  await expect(review(page)).toBeHidden();
  await expect(threadOf(page, "grace")).toBeFocused();
  expect(pull.posts).toHaveLength(1);
});

// Two threads, and whether the first is resolved, as it is once a reply posted has done so.
function twoThreads(isResolved: boolean) {
  return threadsRead({
    threads: [
      pullThread({
        isResolved,
        resolvedBy: isResolved ? "ada" : null,
        comments: [threadComment({ author: "grace" })],
      }),
      pullThread({ id: "t2", comments: [threadComment({ id: "c2", author: "linus" })] }),
    ],
  });
}

// Has ada reply to both, to resolve them, and post that with focus on the reply to the first in the pull
// request's tab.
async function postBoth(page: Page): Promise<void> {
  await writeReply(page, "grace", "Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");
  await writeReply(page, "linus", "And this");
  await page.keyboard.press("ControlOrMeta+Enter");
  await showPull(page);
  await pendingReply(listedThread(page, "grace"), "Renamed it").focus();
  await page.keyboard.press("a");
  await expect(messageBox(review(page))).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(confirmButton(review(page))).toBeEnabled();
  await page.keyboard.press("Enter");
}

const twoPlaces: [string, ThreadPlace][] = [
  ["t1", onSide("new", 3)],
  ["t2", onSide("new", 5)],
];

test("once a reply that resolves its thread is posted, focus that was on it in the Pull request tab is on the thread's row", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: twoThreads(false), threadPlaces: twoPlaces });

  await app.openPanel();
  await postBoth(page);

  await expect(review(page)).toBeHidden();
  await expect(threadRow(page, "grace")).toBeFocused();

  pull.change({ read: twoThreads(true) });
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();
});

test("once a reply that resolves its thread is posted, and that's gone into RESOLVED, folded, by the time the review closes, focus is on RESOLVED", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: twoThreads(false), threadPlaces: twoPlaces });

  pull.change({
    post: () => {
      pull.change({ read: twoThreads(true) });

      return {
        kind: "posted",
        url: "https://github.com/octo/sample/pull/12#pullrequestreview-1",
        comments: 0,
        replies: 2,
        left: [],
        resolved: 1,
        unresolved: [{ thread: "t2", why: { kind: "refused", reason: "Resource not accessible" } }],
      };
    },
  });
  await app.openPanel();
  await postBoth(page);

  await expect(notice(review(page), "1 thread wasn't resolved")).toBeVisible();
  await expect(sectionOf(page, "RESOLVED (1)")).toHaveAttribute("aria-expanded", "false");
  await expect(threadRow(page, "grace")).toHaveCount(0);

  await page.keyboard.press("Escape");

  await expect(sectionOf(page, "RESOLVED (1)")).toBeFocused();
});
