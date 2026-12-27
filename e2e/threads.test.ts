import { remoteBranch } from "../test/commits";
import { threadComment } from "../test/pull-threads";
import { runGit, writeFile } from "../test/repository";
import { commitTwice, comparisonBar, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { hunkBar } from "./keyboard";
import { changeLines, countAtEnd, countOn, countOver } from "./numbered";
import { box, button, line, openFile } from "./panel";
import { changeA, changeOnlyInIndex, comment, pending } from "./review";
import {
  answerGitHub,
  buttonIn,
  expectDown,
  onLine,
  onSide,
  pullRequest,
  threadBy,
  threadOf,
} from "./threads";

const minute = 60 * 1000;

test("a thread of the pull request shows under its line, before the comments pending there, with who wrote each of its comments, how long ago, and what it says, as Markdown", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", {
        comments: [
          threadComment({
            author: "grace",
            written: Date.now() - 190 * minute,
            body: "Is it **loud** on purpose?\n\n- `BRAVO` is\n- <b>so</b> is this",
          }),
          threadComment({
            id: "c2",
            author: null,
            written: Date.now() - 3 * minute,
            body: "It is.",
          }),
          threadComment({ id: "c3", author: "linus", hidden: "spam", body: "Buy now" }),
        ],
      }),
      place: onSide("new", 3),
    },
  ]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const shown = threadOf(page, "grace");

  await expectDown(line(page, "BRAVO").first(), shown, pending(page, "Why uppercase?"));
  await expect(shown).toContainText(
    /grace\s*3h ago.*Is it loud on purpose\?.*BRAVO is\s*so is this\s*ghost\s*3m ago\s*It is\.\s*linus.*Hidden as spam/su,
  );
  await expect(shown).not.toContainText("Buy now");
  await expect(
    shown.getByRole("link", { name: "Open thread on GitHub", exact: true }),
  ).toBeVisible();
});

test("a change suggested in a comment is headed as one, and shows the lines it replaces as removed, and its own as added", async ({
  app,
  page,
  repository,
}) => {
  const thread = threadBy("grace", { body: "Louder:\n```suggestion\nALPHA\nBRAVO!\n```" });
  const made = { line: 3, start: { line: 2, side: "RIGHT" as const }, commit: "1a" };

  changeA(repository);
  await answerGitHub(page, [
    {
      thread: {
        ...thread,
        position: { ...thread.position, made },
        hunk: "@@ -1,4 +1,5 @@\n kept\n alpha\n-bravo\n+BRAVO",
      },
      place: onLine(2),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await expect(shown.getByText("Suggested change", { exact: true })).toBeVisible();
  await expect(shown).toContainText(/-alpha\s*-BRAVO\s*\+ALPHA\s*\+BRAVO!/u);
});

test("side by side, a thread on a line both sides have shows once, on the new side", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.setViewportSize({ width: 2048, height: 720 });
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(line(page, "alpha")).toHaveCount(2);
  await expect(threadOf(page, "grace")).toHaveCount(1);

  const right = await box(line(page, "alpha").last());
  const shown = await box(threadOf(page, "grace"));

  expect(shown.x + shown.width / 2).toBeGreaterThan(right.x);
  await expectDown(line(page, "alpha").last(), threadOf(page, "grace"), line(page, "BRAVO"));
});

test("a thread shows in every diff that has its line, and in no other", async ({
  app,
  page,
  repository,
}) => {
  changeOnlyInIndex(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(1) },
    { thread: threadBy("linus"), place: onSide("old", 2) },
  ]);
  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");

  await expectDown(line(page, "one"), threadOf(page, "grace"), line(page, "two"));
  await expectDown(line(page, "two"), threadOf(page, "linus"), line(page, "TWO"));

  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expectDown(line(page, "one"), threadOf(page, "grace"), line(page, "Two"));
  await expect(threadOf(page, "linus")).toHaveCount(0);
});

test("a thread follows its line, as the file changes", async ({ app, page, repository }) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expectDown(line(page, "BRAVO"), threadOf(page, "grace"), line(page, "charlie"));

  github.places.set("grace", onSide("new", 5));
  writeFile(repository, "a.txt", "first\nsecond\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");

  await expect(line(page, "second")).toBeVisible();
  await expectDown(line(page, "BRAVO"), threadOf(page, "grace"), line(page, "charlie"));
});

test("a resolved thread is one line, with who resolved it, who started it, and how, which unfolds once pressed, and folds again", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", {
        isResolved: true,
        resolvedBy: "linus",
        comments: [
          threadComment({ author: "grace", body: "Is it loud\non purpose?" }),
          threadComment({ id: "c2", author: "linus", body: "It is." }),
        ],
      }),
      place: onSide("new", 3),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");
  const fold = buttonIn(shown, "Resolved by linus");
  const answer = shown.getByText("It is.", { exact: true });

  await expect(fold).toHaveText(/^Resolved by linus\s*grace Is it loud on purpose\?$/u);
  await expect(answer).toHaveCount(0);

  const { height } = await box(line(page, "alpha"));
  const folded = await box(fold);

  expect(folded.height).toBeLessThan(2 * height);

  await fold.click();

  await expect(answer).toBeVisible();

  await fold.click();

  await expect(answer).toHaveCount(0);
});

test("a thread is marked Outdated only where GitHub says so, and it has no line in the pull request any more", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const { position } = threadBy("grace");

  const github = await answerGitHub(page, [
    {
      thread: threadBy("grace", { isOutdated: true, position: { ...position, now: null } }),
      place: onLine(2),
    },
    { thread: threadBy("linus", { isOutdated: true }), place: onLine(4) },
  ]);

  github.read = { head: runGit(repository, ["rev-parse", "HEAD"]).trim() };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(threadOf(page, "grace").getByText("Outdated", { exact: true })).toBeVisible();
  await expect(threadOf(page, "linus")).toBeVisible();
  await expect(threadOf(page, "linus").getByText("Outdated", { exact: true })).toHaveCount(0);
});

test("an unchanged line outside the hunks shows for an unresolved thread on it, and not for a resolved one", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100, 110]);
  await answerGitHub(page, [
    { thread: threadBy("linus", { isResolved: true }), place: onLine(50) },
    { thread: threadBy("grace"), place: onLine(105) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expectDown(line(page, "a 105"), threadOf(page, "grace"), line(page, "a 106"));
  await expect(line(page, "a 50")).toHaveCount(0);
  await expect(threadOf(page, "linus")).toHaveCount(0);
});

test("an unresolved thread on an unchanged line outside the hunks shows it with three either side, and leaves out the rest of its run, and T moves focus to it", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100]);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(50) },
    { thread: threadBy("linus"), place: onLine(150) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expectDown(line(page, "a 50"), threadOf(page, "grace"), line(page, "a 51"));
  await expect(countOver(page, 47, 46)).toBeVisible();
  await expect(countOn(page, 1, 43)).toBeVisible();
  await expect(countOver(page, 147, 43)).toBeVisible();
  await expect(countAtEnd(page, 47)).toBeVisible();

  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();
  await expect(threadOf(page, "linus")).toBeInViewport();
});

test("a thread started on GitHub meanwhile shows within a minute, but isn't asked for while another tab shows", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();

  github.threads.push(threadBy("linus"));
  github.places.set("linus", onSide("new", 3));
  await page.clock.fastForward(minute);

  await expect(threadOf(page, "linus")).toBeVisible();

  await button(page, "New tab").click();
  await page.getByRole("menuitem", { name: /^Agent\b/u }).click();
  await expect(page.getByRole("textbox", { name: "Message agent..." })).toBeVisible();

  const reads = github.reads();

  await page.clock.fastForward(3 * minute);
  await button(page, "Better Diff").click();

  await expect(threadOf(page, "linus")).toBeVisible();
  expect(github.reads() - reads).toBeLessThanOrEqual(1);
});

test("a pull request that isn't GitHub's gives the base alone: none of its threads are asked for, and there's no review of it to open", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["remote", "add", "origin", "https://gitlab.com/octo/sample.git"]);
  remoteBranch(repository, "origin/next", "origin/main");

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }], {
    ...pullRequest,
    branch: "fix-login",
    base: "next",
    host: "gitlab.com",
    isGitHub: false,
  });

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/next...fix-login")).toBeVisible();
  await expect(line(page, "alpha")).toBeVisible();
  await expect(threadOf(page, "grace")).toHaveCount(0);
  await expect(button(page, "Review")).toHaveCount(0);
  expect(github.reads()).toBe(0);
});
