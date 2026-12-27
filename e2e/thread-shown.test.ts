import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import {
  commitBar,
  commitFile,
  commitRow,
  committedBars,
  fact,
  shortOf,
  showTab,
  sinceReviewBar,
} from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { heading, hunkBar } from "./keyboard";
import { changeLines } from "./numbered";
import { box, line } from "./panel";
import { openOverview, openPullOf, paragraphs, pullBar } from "./pull-overview";
import { agentItem } from "./review";
import { changedBars } from "./since-review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onSide,
  pressOnRow,
  pullIn,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

test("a thread pressed in the Pull request tab shows with its line, both whole and clear of the hunk's bar, or where they're taller than the view, with the line right under the bar", async ({
  app,
  page,
  repository,
}) => {
  await page.setViewportSize({ width: 1000, height: 560 });
  changeLines(
    repository,
    Array.from({ length: 80 }, (_, index) => index + 60),
  );
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onSide("new", 100) },
    { thread: threadBy("linus", { body: paragraphs("reason", 40) }), place: onSide("new", 120) },
  ]);
  await app.openPanel();
  await showPull(page);

  // How far below the hunk's bar the line shows.
  function belowBar(text: string): () => Promise<number> {
    return async () => {
      const bar = await box(hunkBar(page, "a.txt"));
      const { y } = await box(line(page, text));

      return Math.round(y - bar.y - bar.height);
    };
  }

  await threadRow(page, "grace").click();

  await expect(threadOf(page, "grace")).toBeInViewport({ ratio: 1 });
  await expect.poll(belowBar("a 100 changed")).toBeGreaterThan(20);

  await threadRow(page, "linus").click();

  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(threadOf(page, "linus")).not.toBeInViewport({ ratio: 1 });
  await expect.poll(belowBar("a 120 changed")).toBeLessThan(10);
  await expect.poll(belowBar("a 120 changed")).toBeGreaterThanOrEqual(0);
});

test("COMMITS's heading, and the pull request's bar in its tab, show the overview from its top each time they're pressed, wherever the view was scrolled to, and right after a thread's shown", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  commitFile(repository, "c.txt", `${paragraphs("line", 80)}\n`, "Add c");
  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);
  await pull.review({
    author: "grace",
    threads: [{ path: "c.txt", line: 119, body: "Why sixty?" }],
  });
  await openOverview(page, app, pull);
  await showPull(page);

  const state = fact(pullBar(page), "State");
  const bar = buttonIn(pullIn(page), "#12 Fix the login");
  const commits = heading(page, "COMMITS (3)");

  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeInViewport();
  await bar.click();
  await expect(state).toBeInViewport();
  await expect(threadOf(page, "grace")).not.toBeInViewport();

  await line(page, "line 60").scrollIntoViewIfNeeded();
  await expect(state).not.toBeInViewport();
  await bar.click();
  await expect(state).toBeInViewport();

  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeInViewport();
  await showTab(page, "Commits");
  await commits.click();
  await expect(state).toBeInViewport();

  await line(page, "line 60").scrollIntoViewIfNeeded();
  await expect(state).not.toBeInViewport();
  await commits.click();
  await expect(state).toBeInViewport();
});

test("a thread whose line has changed here shows with the change, from its row and with T, though what's selected in Commits shows it without: in the uncommitted changes, in those since it was sent to an agent, or once that's committed, in all the branch's", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest, { author: viewer });
  const thread = threadOf(page, "bob");
  const branch = heading(page, "COMMITS (2)");

  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\ndelta\n");
  await openDiscussed(page, app, pull);
  await branch.click();
  await expect(line(page, "Bravo")).toHaveCount(0);
  await showPull(page);
  await threadRow(page, "bob").click();

  await expect(line(page, "Bravo")).toBeVisible();
  await expect(thread).toBeInViewport();

  await showTab(page, "Commits");
  await branch.click();
  await expect(line(page, "Bravo")).toHaveCount(0);
  await page.keyboard.press("t");

  await expect(thread).toBeFocused();
  await expect(line(page, "Bravo")).toBeVisible();

  runGit(repository, ["checkout", "--", "a.txt"]);
  await agents.start("Fixer");
  await showPull(page);
  await expect(threadRow(page, "bob")).not.toContainText("Changed");
  await pressOnRow(page, "bob", "Send to agent");
  await agentItem(page, "Fixer").click();
  // Once it's been sent, as the changes since are from the worktree kept just before.
  await expect(
    listedThread(page, "bob").getByRole("link", { name: "Open Fixer", exact: true }),
  ).toBeVisible();
  writeFile(repository, "a.txt", "kept\nalpha\nBravo, quietly\ncharlie\ndelta\n");

  // Until what's changed since it was sent has been read, the uncommitted changes are what shows it.
  await expect(async () => {
    await showTab(page, "Commits");
    await branch.click();
    await expect(sinceReviewBar(page)).toHaveCount(0);
    await showPull(page);
    await threadRow(page, "bob").click();

    await expect(sinceReviewBar(page)).toHaveText(/^Since the threads sent /u, { timeout: 1000 });
  }).toPass();

  await expect(changedBars(page)).toHaveText([/a\.txt/u]);
  await expect(line(page, "Bravo, quietly")).toBeVisible();
  await expect(thread).toBeInViewport();
});

test("a thread whose line a commit here has changed shows with the change in all the branch's changes, though the commit it's on is selected", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  commitFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\ndelta\n", "Quieten bravo");
  await openDiscussed(page, app, pull);
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();
  await expect(commitBar(page, shortOf(repository, "HEAD~2"))).toBeVisible();
  await expect(line(page, "BRAVO")).toBeVisible();
  await page.keyboard.press("t");

  await expect(threadOf(page, "bob")).toBeFocused();
  await expect(line(page, "Bravo")).toBeVisible();
  await expect(commitBar(page, shortOf(repository, "HEAD~2"))).toHaveCount(0);
  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
});
