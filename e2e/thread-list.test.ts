import type { ThreadPlace } from "../shared/pull-threads";
import { threadComment } from "../test/pull-threads";
import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeLines } from "./numbered";
import { box, line, openFile } from "./panel";
import { changeA, changeAAndB } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onLine,
  onSide,
  openedBy,
  pendingReply,
  pressOnRow,
  pullIn,
  pullPage,
  reply,
  replyEditor,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const { position } = threadBy("grace");

const nowhere = { ...position, now: null };

// A thread someone starts, and another answers.
function answered(author: string, by: string, isResolved = false) {
  return threadBy(author, {
    isResolved,
    resolvedBy: isResolved ? "octo" : null,
    comments: [
      threadComment({ author, body: `Why ${author}?` }),
      threadComment({ id: "c2", author: "ada", written: 1 }),
      threadComment({ id: "c3", author: by, body: `So says ${by}`, written: 2 }),
    ],
  });
}

test("the Pull request tab lists the threads by whose turn it is, in sections, by file and line in each, the resolved and hidden ones collapsed until pressed", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: answered("ken", "grace"), place: onSide("new", 5) },
    { thread: answered("bob", "bob", true), place: onLine(4) },
    { thread: threadBy("dennis", { isResolved: true, resolvedBy: "ada" }), place: onLine(1) },
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
    { thread: threadBy("barbara"), place: { kind: "nowhere", why: "gone", path: "a.txt" } },
    { thread: threadBy("alan"), place: onLine(2) },
    {
      thread: threadBy("mallory", {
        comments: [threadComment({ author: "mallory", hidden: "spam" })],
      }),
      place: onLine(2),
    },
  ]);
  await app.openPanel();

  const listed = await showPull(page);
  const rows = listed.getByRole("listitem");

  await expect(
    page.getByRole("tab", { name: "Pull request #12, 2 waiting for you" }),
  ).toBeVisible();
  await expect(rows).toHaveText([
    /^a\.txt:4\s*Resolved\s*bob Why bob\?\s*↳ bob So says bob\s*3 comments/u,
    /^a\.txt:5\s*ken Why ken\?\s*↳ grace So says grace\s*3 comments/u,
    /^a\.txt:2\s*alan Why alan\?/u,
    /^a\.txt\s*Its line is gone\s*barbara Why barbara\?/u,
    /^b\.txt:2\s*linus Why linus\?/u,
  ]);
  await expect(listed.getByRole("list", { name: "WAITING FOR YOU (2)" })).toContainText("bob");
  await expect(listed.getByRole("list", { name: "UNRESOLVED (3)" })).toContainText("linus");

  await sectionOf(page, "RESOLVED (1)").click();

  await expect(rows.nth(5)).toContainText("Why dennis?");

  await sectionOf(page, "HIDDEN (1)").click();

  await expect(rows.nth(6)).toContainText("Hidden as spam");

  await sectionOf(page, "UNRESOLVED (3)").click();

  await expect(rows).toHaveCount(4);
});

test("a thread's row says its comments as text rather than Markdown, has the whole path once the pointer rests on its file's name, and a dot while someone's written there since the viewer's last word", async ({
  app,
  page,
  repository,
}) => {
  const path = "src/server/http/middleware.txt";

  changeA(repository);
  writeFile(repository, path, "one\n");
  await answerGitHub(page, [
    {
      thread: threadBy("grace", {
        body: "Use **`SCAN`**, or [a set](https://redis.io)\n\n- or not",
      }),
      place: onSide("new", 1, path),
    },
    {
      thread: threadBy("ada", {
        comments: [threadComment({ author: "ada", written: 5 })],
      }),
      place: onSide("new", 1, path),
    },
    {
      thread: threadBy("linus", {
        comments: [threadComment({ author: "linus", body: "Since", written: 6 })],
      }),
      place: onSide("new", 1, path),
    },
  ]);
  await app.openPanel();
  await showPull(page);

  await expect(threadRow(page, "grace")).toHaveText(
    /^middleware\.txt:1\s*grace Use SCAN, or a set or not$/u,
  );
  await expect(threadRow(page, "grace")).toHaveAccessibleName(/a set or not$/u);
  await expect(threadRow(page, "linus")).toHaveAccessibleName(/Since, new$/u);

  await threadRow(page, "linus").getByText("middleware.txt:1", { exact: true }).hover();

  await expect(page.getByRole("tooltip")).toHaveText(`${path}:1`);
});

test("a thread pressed in the Pull request tab shows in its diff, a resolved one unfolded, and on an unchanged line outside the hunks too, with the tab as it was", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100]);
  writeFile(repository, "b.txt", "one\n");
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onSide("new", 100) },
    { thread: threadBy("linus", { isResolved: true }), place: onLine(50) },
  ]);
  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await showPull(page);
  await threadRow(page, "grace").click();

  await expect(threadOf(page, "grace")).toBeInViewport();
  await expect(threadRow(page, "grace")).toBeFocused();
  await expect(line(page, "a 50")).toHaveCount(0);

  await sectionOf(page, "RESOLVED (1)").click();
  await threadRow(page, "linus").click();

  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(line(page, "a 50")).toBeVisible();
  await expect(buttonIn(threadOf(page, "linus"), "Resolved")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(pullIn(page)).toBeVisible();
});

// On a line of the file that uncommitted changes have changed.
function changedAt(path: string, at: number): ThreadPlace {
  return {
    kind: "lines",
    on: [{ path, side: "new", line: at }],
    change: { how: "changed", by: "uncommitted", instead: [], was: [] },
  };
}

test("a thread's row says how its lines have changed under where it is, however short that is", async ({
  app,
  page,
  repository,
}) => {
  const long = "sliding-window-rate-limiter.ts";

  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: changedAt("a.txt", 2) },
    { thread: threadBy("linus"), place: changedAt(`src/${long}`, 41) },
  ]);
  await app.openPanel();
  await showPull(page);

  const mark = "Changed, not committed";
  const short = await box(threadRow(page, "grace").getByText("a.txt:2", { exact: true }));
  const underShort = await box(threadRow(page, "grace").getByText(mark, { exact: true }));
  const far = await box(threadRow(page, "linus").getByText(`${long}:41`, { exact: true }));
  const underFar = await box(threadRow(page, "linus").getByText(mark, { exact: true }));

  expect([underShort.x, underFar.x]).toStrictEqual([short.x, far.x]);
  expect(underShort.y).toBeGreaterThanOrEqual(short.y + short.height);
  expect(underFar.y).toBeGreaterThanOrEqual(far.y + far.height);
});

test("a thread no diff here shows says why, and unfolds in its row, with the last four at most of the lines GitHub shows with it, and all it says", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("ada", {
        position: nowhere,
        isOutdated: true,
        hunk: "@@ -1,5 +1,5 @@\n one\n two\n three\n-four\n+FOUR",
        body: "Why **four**?",
      }),
      place: { kind: "nowhere", why: "gone", path: "a.txt" },
    },
    {
      thread: threadBy("alan", { position: { ...nowhere, isFile: true }, hunk: "" }),
      place: { kind: "nowhere", why: "file", path: "b.txt" },
    },
    {
      thread: threadBy("grace", { position: { ...position, path: "c.txt" } }),
      place: { kind: "nowhere", why: "noFile", path: null },
    },
    { thread: threadBy("linus"), place: { kind: "nowhere", why: "missing", path: "d.txt" } },
    { thread: threadBy("dennis"), place: { kind: "nowhere", why: "unread", path: "e.txt" } },
  ]);
  await app.openPanel();
  await showPull(page);

  await expect(pullIn(page).getByRole("listitem")).toHaveText([
    /^a\.txt\s*Its line is gone\s*Outdated\s*ada Why four\?/u,
    /^b\.txt\s*On the file\s*alan Why alan\?/u,
    /^c\.txt\s*The file isn't here\s*grace Why grace\?/u,
    /^d\.txt\s*Its commit couldn't be fetched\s*linus Why linus\?/u,
    /^e\.txt\s*Its file couldn't be read\s*dennis Why dennis\?/u,
  ]);

  await threadRow(page, "ada").click();

  await expect(threadRow(page, "ada")).toHaveAttribute("aria-expanded", "true");
  await expect(listedThread(page, "ada")).toContainText(
    / two\s* three\s*-four\s*\+FOUR\s*ada.*Why four\?/su,
  );
  await expect(listedThread(page, "ada")).not.toContainText(/@@| one/u);

  await threadRow(page, "ada").click();

  await expect(threadRow(page, "ada")).toHaveAttribute("aria-expanded", "false");
  await expect(listedThread(page, "ada")).not.toContainText("+FOUR");
});

test("the buttons a thread's row has while the pointer is over it reply under its line, or in the row where no diff shows it, resolve it, and open it on GitHub", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: { kind: "nowhere", why: "gone", path: "a.txt" } },
  ]);

  await app.openPanel();
  await showPull(page);
  await pressOnRow(page, "grace", "Reply to thread");
  await expect(replyEditor(threadOf(page, "grace"))).toBeFocused();
  await replyEditor(page).fill("So it's heard");
  await buttonIn(threadOf(page, "grace"), "Save reply").click();

  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeVisible();
  await expect(pendingReply(listedThread(page, "grace"), "So it's heard")).toBeVisible();

  await pressOnRow(page, "linus", "Reply to thread");
  await replyEditor(listedThread(page, "linus")).fill("Gone");
  await buttonIn(listedThread(page, "linus"), "Save reply").click();

  await expect(pendingReply(listedThread(page, "linus"), "Gone")).toBeVisible();

  await pressOnRow(page, "linus", "Resolve thread");

  await expect.poll(() => github.asked).toMatchObject([{ thread: "linus", isResolved: true }]);
  expect(
    await openedBy(page, async () => {
      await threadRow(page, "grace").hover();
      await listedThread(page, "grace")
        .getByRole("link", { name: "Open thread on GitHub" })
        .click();
    }),
  ).toBe(`${pullPage}#discussion_grace`);
});

test("a reply pending to a thread is listed under its row, in a collapsed section too, shows in its diff once pressed, and once its thread is gone, is still listed, and edited there", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus", { isResolved: true }), place: onLine(4) },
  ]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");
  await showPull(page);
  await pressOnRow(page, "grace", "Resolve thread");
  await line(page, "delta").click();

  await expect(sectionOf(page, "RESOLVED (2)")).toHaveAttribute("aria-expanded", "false");
  await expect(threadRow(page, "linus")).toHaveCount(0);

  const listed = pendingReply(listedThread(page, "grace"), "So it's heard");

  await expect(listed).toBeVisible();

  await buttonIn(listed, "Show reply").click();

  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeFocused();

  // As once it's deleted on GitHub.
  github.threads = github.threads.filter(({ id }) => id !== "grace");
  await page.clock.fastForward(60_000);

  const stray = pullIn(page).getByRole("list", { name: "Replies to deleted threads" });

  await buttonIn(pendingReply(stray, "So it's heard"), "Edit reply").click();
  await expect(replyEditor(stray)).toHaveValue("So it's heard");
  await replyEditor(stray).fill("So it's seen");
  await buttonIn(stray, "Save reply").click();

  await expect(pendingReply(stray, "So it's seen")).toBeVisible();
});
