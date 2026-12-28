import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  onSide,
  pullRequest,
  showPull,
  standingAt,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

test("Resolve folds a thread at once, before GitHub answers, and Unresolve undoes it, neither with a question", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  const answer = github.hold();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(page.getByText("1 unresolved", { exact: true })).toBeVisible();

  const shown = threadOf(page, "grace");

  await buttonIn(shown, "Resolve thread").click();

  await expect(shown).toHaveText(/^“Why grace\?”Resolved by ada\s*grace Why grace\?GitHub$/u);
  await expect(standingAt(page, "#12, 1 thread resolved")).toBeVisible();
  await expect(page.getByText("Thread resolved, 0 unresolved", { exact: true })).toHaveCount(0);

  answer();
  await expect(page.getByText("Thread resolved, 0 unresolved", { exact: true })).toHaveCount(1);
  await buttonIn(shown, "Resolved by ada").click();
  await buttonIn(shown, "Unresolve thread").click();

  await expect(buttonIn(shown, "Resolve thread")).toBeVisible();
  await expect
    .poll(() => github.asked)
    .toStrictEqual([
      { pullRequest, thread: "grace", isResolved: true },
      { pullRequest, thread: "grace", isResolved: false },
    ]);
});

test("a thread GitHub doesn't resolve shows as it did, and says why", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  github.refusal = { kind: "refused", reason: "Resource not accessible" };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Resolve thread").click();

  await expect(
    page.getByText("The thread wasn't resolved: Resource not accessible", { exact: true }),
  ).toBeVisible();
  await expect(buttonIn(threadOf(page, "grace"), "Resolve thread")).toBeVisible();
  await expect(page.getByText("Thread 1 of 1", { exact: true })).toBeVisible();
});

test("in a locked conversation, a thread says so in place of Reply, but where GitHub lets the viewer reply all the same", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace", { canReply: false }), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 3) },
  ]);

  github.read = { isLocked: true };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(threadOf(page, "grace")).toContainText("Conversation locked");
  await expect(threadOf(page, "linus")).not.toContainText("Conversation locked");
});

test("a thread that GitHub doesn't let the viewer reply to, or resolve, has no button for it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { canReply: false }), place: onLine(2) },
    { thread: threadBy("linus", { canResolve: false }), place: onSide("new", 3) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const [grace, linus] = [threadOf(page, "grace"), threadOf(page, "linus")];

  await expect(buttonIn(grace, "Resolve thread")).toBeVisible();
  await expect(buttonIn(grace, "Reply to thread")).toHaveCount(0);
  await expect(grace).not.toContainText("Conversation locked");
  await expect(buttonIn(linus, "Reply to thread")).toBeVisible();
  await expect(buttonIn(linus, "Resolve thread")).toHaveCount(0);
});

test("a thread shown from its row folds once someone resolves it on GitHub, as any other does", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await page.clock.install();
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "grace").click();
  await expect(buttonIn(threadOf(page, "grace"), "Resolve thread")).toBeVisible();

  github.threads = [threadBy("grace", { isResolved: true, resolvedBy: "bob" })];
  await page.clock.fastForward(60_000);

  await expect(threadOf(page, "grace")).toHaveText(
    /^“Why grace\?”Resolved by bob\s*grace Why grace\?GitHub$/u,
  );
});
