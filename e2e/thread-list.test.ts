import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeLines } from "./numbered";
import { button, line, openFile } from "./panel";
import { changeA, changeAAndB, comment, openReview, review } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  onSide,
  openedBy,
  pendingReply,
  pullIn,
  pullPage,
  replyEditor,
  threadBy,
  threadOf,
} from "./threads";

const { position } = threadBy("grace");

const nowhere = { ...position, now: null };

test("the review lists the pull request's threads after the comments pending, by file and line, the unresolved ones first, and the others once how many they are is pressed, with a link to it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: threadBy("ada", { isResolved: true, resolvedBy: "ada" }), place: onLine(1) },
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
    {
      thread: threadBy("grace", { position: { ...position, text: "BRAVO" } }),
      place: onSide("new", 3),
    },
    { thread: threadBy("alan"), place: onLine(2) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await comment(page, "delta", "Not needed");

  await expect(page.getByText("3 unresolved", { exact: true })).toBeVisible();

  const opened = await openReview(page, 1);
  const listed = pullIn(opened);
  const threads = listed.getByRole("group", { name: /^Review thread by /u });

  await expect(opened.getByRole("group", { name: /^(?:Pending|Pull) /u })).toContainText([
    "Not needed",
    "Pull request #12",
  ]);
  await expect(threads).toHaveText([
    /^2\s*alan Why alan\?GitHub$/u,
    /^3\s*BRAVO\s*grace Why grace\?GitHub$/u,
    /^2\s*linus Why linus\?GitHub$/u,
  ]);
  await expect(listed.getByRole("list", { name: "b.txt" })).toContainText("linus");

  await buttonIn(listed, "1 resolved").click();

  await expect(threads).toContainText(["alan", "grace", "linus", "Why ada?"]);
  expect(
    await openedBy(page, async () => {
      await listed.getByRole("link", { name: "Pull request #12" }).click();
    }),
  ).toBe(pullPage);
});

test("a thread pressed in the review shows in its diff, a resolved one unfolded, and on an unchanged line outside the hunks too", async ({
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
  await button(page, "Review").click();
  await buttonIn(review(page), "Show thread on line 100 of a.txt").click();

  await expect(review(page)).toHaveCount(0);
  await expect(threadOf(page, "grace")).toBeInViewport();
  await expect(line(page, "a 50")).toHaveCount(0);

  await button(page, "Review").click();
  await buttonIn(review(page), "1 resolved").click();
  await buttonIn(review(page), "Show thread on line 50 of a.txt").click();

  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(line(page, "a 50")).toBeVisible();
  await expect(buttonIn(threadOf(page, "linus"), "Resolved")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("a thread without a line here says why in the review, and shows the lines GitHub shows with it, and all it says", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("ada", { position: nowhere, isOutdated: true }),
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
    {
      thread: threadBy("linus"),
      place: { kind: "nowhere", why: "missing", path: "d.txt" },
    },
    { thread: threadBy("dennis"), place: { kind: "nowhere", why: "unread", path: "e.txt" } },
  ]);
  await app.openPanel();
  await button(page, "Review").click();

  const listed = pullIn(review(page));
  const hunk = String.raw`@@ -1 \+1 @@\s*-a\s*\+b`;

  await expect(listed.getByRole("list")).toHaveText([
    new RegExp(
      String.raw`^a\.txt\s*Its line is gone\s*Outdated\s*${hunk}\s*ada.*Why ada\?GitHub$`,
      "u",
    ),
    /^b\.txt\s*On the file\s*alan.*Why alan\?GitHub$/u,
    new RegExp(
      String.raw`^c\.txt\s*The file isn't here\s*${hunk}\s*grace.*Why grace\?GitHub$`,
      "u",
    ),
    new RegExp(
      String.raw`^d\.txt\s*Its commit couldn't be fetched\s*${hunk}\s*linus.*Why linus\?GitHub$`,
      "u",
    ),
    new RegExp(
      String.raw`^e\.txt\s*Its file couldn't be read\s*${hunk}\s*dennis.*Why dennis\?GitHub$`,
      "u",
    ),
  ]);
  await expect(listed.getByRole("button", { name: /^Show thread/u })).toHaveCount(0);
});

test("a thread is replied to and resolved in the review, whose replies show there after it, and in its diff", async ({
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
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await button(page, "Review").click();

  const listed = pullIn(review(page));

  await buttonIn(threadOf(listed, "grace"), "Reply to thread").click();
  await replyEditor(listed).fill("So it's heard");
  await buttonIn(listed, "Save reply").click();

  await expect(pendingReply(listed, "So it's heard")).toBeVisible();

  await buttonIn(threadOf(listed, "linus"), "Resolve thread").click();

  await expect(threadOf(listed, "linus")).toHaveCount(0);
  await expect(buttonIn(listed, "1 resolved")).toBeVisible();
  await expect.poll(() => github.asked).toMatchObject([{ thread: "linus", isResolved: true }]);

  await buttonIn(pendingReply(listed, "So it's heard"), "Show reply").click();

  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeInViewport();
});
